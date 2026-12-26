import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const EMPTY = Buffer.alloc(0);
const MAX_HEADER_BYTES = 14; // Base header, extended length and mask key.
export const OP_CONT = 0x0;
export const OP_TEXT = 0x1;
export const OP_BIN = 0x2;
export const OP_CLOSE = 0x8;
export const OP_PING = 0x9;
export const OP_PONG = 0xa;

export function wsAcceptKey(secWebSocketKey) {
  return crypto.createHash('sha1').update(String(secWebSocketKey || '').trim() + WS_GUID).digest('base64');
}

export function encodeFrame(opcode, payload, { mask = false } = {}) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload || '', 'utf8');
  const len = data.length;
  let headerLen = 2;
  if (len >= 126 && len <= 0xffff) headerLen += 2;
  else if (len > 0xffff) headerLen += 8;
  const maskLen = mask ? 4 : 0;
  const out = Buffer.allocUnsafe(headerLen + maskLen + len);
  out[0] = 0x80 | (opcode & 0x0f);
  const maskBit = mask ? 0x80 : 0x00;
  let offset = 2;
  if (len < 126) {
    out[1] = maskBit | len;
  } else if (len <= 0xffff) {
    out[1] = maskBit | 126;
    out.writeUInt16BE(len, 2);
    offset = 4;
  } else {
    out[1] = maskBit | 127;
    out.writeBigUInt64BE(BigInt(len), 2);
    offset = 10;
  }
  if (mask) {
    const maskKey = crypto.randomBytes(4);
    maskKey.copy(out, offset);
    offset += 4;
    for (let i = 0; i < len; i++) out[offset + i] = data[i] ^ maskKey[i & 3];
  } else {
    data.copy(out, offset);
  }
  return out;
}

export class WsConnection extends EventEmitter {
  constructor(socket, { isClient = false, maxPayloadBytes = 16 * 1024 * 1024, initialHead = null } = {}) {
    super();
    this.socket = socket;
    this.isClient = isClient;
    this.maxPayloadBytes = maxPayloadBytes;
    this.closed = false;
    this._buf = EMPTY;
    this._used = 0;
    this._fragOp = null;
    this._fragChunks = [];
    this._fragBytes = 0;

    socket.setNoDelay?.(true);
    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('error', (err) => {
      if (!this.closed) this.emit('error', err);
      this._finishClose(1006, err?.message || 'socket error');
    });
    socket.on('close', () => this._finishClose(1006, 'closed'));
    socket.on('end', () => this._finishClose(1000, 'end'));

    if (initialHead && initialHead.length > 0) {
      queueMicrotask(() => this._onData(initialHead));
    }
  }

  sendText(text) {
    if (this.closed || this.socket.destroyed) return false;
    const frame = encodeFrame(OP_TEXT, Buffer.from(String(text), 'utf8'), { mask: this.isClient });
    this.socket.write(frame);
    return frame.length;
  }

  sendJson(obj) {
    return this.sendText(JSON.stringify(obj));
  }

  sendBinary(buf) {
    if (this.closed || this.socket.destroyed) return false;
    const frame = encodeFrame(OP_BIN, buf, { mask: this.isClient });
    this.socket.write(frame);
    return frame.length;
  }

  ping(payload = '') {
    if (this.closed || this.socket.destroyed) return false;
    const frame = encodeFrame(OP_PING, Buffer.from(payload), { mask: this.isClient });
    this.socket.write(frame);
    return true;
  }

  pong(payload = '') {
    if (this.closed || this.socket.destroyed) return false;
    const frame = encodeFrame(OP_PONG, Buffer.from(payload), { mask: this.isClient });
    this.socket.write(frame);
    return true;
  }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    const reasonBuf = Buffer.from(String(reason || '').slice(0, 120), 'utf8');
    const body = Buffer.allocUnsafe(2 + reasonBuf.length);
    body.writeUInt16BE(code, 0);
    reasonBuf.copy(body, 2);
    try {
      if (!this.socket.destroyed) {
        this.socket.write(encodeFrame(OP_CLOSE, body, { mask: this.isClient }));
        this.socket.end();
      }
    } catch {}
    this._finishClose(code, reason);
  }

  _finishClose(code, reason) {
    if (this.closed) return;
    this.closed = true;
    this._buf = EMPTY;
    this._used = 0;
    this._fragChunks = [];
    this.emit('close', code, reason);
  }

  _onData(chunk) {
    if (this.closed || !chunk || !chunk.length) return;
    if (!this._used) {
      this._buf = Buffer.from(chunk);
    } else {
      // Grow from bytes received, never from a length declared by the peer.
      const end = this._used + chunk.length;
      if (end > this._buf.length) {
        const capacity = Math.max(end, Math.min(this._used * 2, this.maxPayloadBytes + MAX_HEADER_BYTES));
        const next = Buffer.allocUnsafe(capacity);
        this._buf.copy(next, 0, 0, this._used);
        this._buf = next;
      }
      this._buf.set(chunk, this._used);
    }
    this._used += chunk.length;
    // Only the received prefix is initialized.
    while (this._used >= 2 && !this.closed) {
      const b0 = this._buf[0];
      const b1 = this._buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (this._used < 4) break;
        len = this._buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this._used < 10) break;
        const big = this._buf.readBigUInt64BE(2);
        if (big > BigInt(this.maxPayloadBytes)) {
          this.close(1009, 'frame too large');
          return;
        }
        len = Number(big);
        offset = 10;
      }

      if (len > this.maxPayloadBytes) {
        this.close(1009, 'frame too large');
        return;
      }
      if (!this.isClient && !masked) {
        this.close(1002, 'client frames must be masked');
        return;
      }
      const need = offset + (masked ? 4 : 0) + len;
      if (this._used < need) break;

      let maskKey = null;
      if (masked) {
        maskKey = this._buf.subarray(offset, offset + 4);
        offset += 4;
      }
      const payload = Buffer.allocUnsafe(len);
      this._buf.copy(payload, 0, offset, offset + len);
      this._used -= need;
      this._buf = this._used ? this._buf.subarray(need) : EMPTY;

      if (maskKey) {
        for (let i = 0; i < len; i++) payload[i] ^= maskKey[i & 3];
      }

      this._handleFrame(fin, opcode, payload);
    }
    // A partial next frame should not pin a much larger completed batch.
    if (this._buf.buffer.byteLength > Math.max(Buffer.poolSize, this._used * 2)) {
      this._buf = Buffer.from(this._buf.subarray(0, this._used));
    }
  }

  _handleFrame(fin, opcode, payload) {
    if (opcode === OP_PING) {
      this.pong(payload);
      this.emit('ping', payload);
      return;
    }
    if (opcode === OP_PONG) {
      this.emit('pong', payload);
      return;
    }
    if (opcode === OP_CLOSE) {
      let code = 1000;
      let reason = '';
      if (payload.length >= 2) {
        code = payload.readUInt16BE(0);
        reason = payload.subarray(2).toString('utf8');
      }
      this.close(code, reason);
      return;
    }

    if (opcode === OP_TEXT || opcode === OP_BIN) {
      if (fin) {
        this._dispatchMessage(opcode, payload);
      } else {
        this._fragOp = opcode;
        this._fragChunks = [payload];
        this._fragBytes = payload.length;
      }
      return;
    }

    if (opcode === OP_CONT && this._fragOp !== null) {
      this._fragBytes += payload.length;
      if (this._fragBytes > this.maxPayloadBytes) {
        this.close(1009, 'message too large');
        return;
      }
      this._fragChunks.push(payload);
      if (fin) {
        const full = Buffer.concat(this._fragChunks, this._fragBytes);
        const op = this._fragOp;
        this._fragOp = null;
        this._fragChunks = [];
        this._fragBytes = 0;
        this._dispatchMessage(op, full);
      }
    }
  }

  _dispatchMessage(opcode, buf) {
    if (opcode === OP_TEXT) this.emit('message', buf.toString('utf8'), false, buf.length);
    else this.emit('message', buf, true, buf.length);
  }
}

export function upgradeToWebSocket(req, socket, head, opts = {}) {
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade || '').toLowerCase() !== 'websocket') {
    socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return null;
  }
  const accept = wsAcceptKey(key);
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n',
  );
  return new WsConnection(socket, { isClient: false, initialHead: head, ...opts });
}
