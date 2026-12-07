import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import { WsConnection, wsAcceptKey } from './cloud-ws-proto.mjs';

export const CLOUD_RELAY_FILE = 'cloud-relay.json';

function configPath(dataDir) {
  return path.join(path.resolve(dataDir), CLOUD_RELAY_FILE);
}

export function validateBrokerUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) throw Object.assign(new Error('Give a Cloud Relay broker URL starting with wss:// (or ws:// for local testing).'), { status: 422, code: 'INVALID_INPUT' });
  let u;
  try { u = new URL(s); } catch {
    throw Object.assign(new Error('Cloud Relay broker URL is not a valid URL.'), { status: 422, code: 'INVALID_INPUT' });
  }
  if (u.protocol !== 'wss:' && u.protocol !== 'ws:') {
    throw Object.assign(new Error('Cloud Relay broker URL must use wss:// or ws://.'), { status: 422, code: 'INVALID_INPUT' });
  }
  if (u.username || u.password) {
    throw Object.assign(new Error('Cloud Relay broker URL must not contain embedded credentials.'), { status: 422, code: 'INVALID_INPUT' });
  }
  return u.toString();
}

export function inspectRelayToken(token) {
  const s = String(token || '').trim();
  if (!s) return { officeId: null, expiresAt: null };
  const parts = s.split('.');
  if (parts.length !== 3 || !parts[1]) return { officeId: null, expiresAt: null };
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const officeId = typeof payload?.officeId === 'string' && payload.officeId.trim() ? payload.officeId.trim() : null;
    const exp = Number(payload?.exp);
    const expiresAt = Number.isFinite(exp) && exp > 0 ? new Date(exp * 1000).toISOString() : null;
    return { officeId, expiresAt };
  } catch {
    return { officeId: null, expiresAt: null };
  }
}

export function deriveRemoteUrl(brokerUrl, officeId) {
  if (!brokerUrl || !officeId) return null;
  try {
    const u = new URL(brokerUrl);
    const proto = u.protocol === 'ws:' ? 'http:' : 'https:';
    return `${proto}//${u.host}/o/${encodeURIComponent(officeId)}/`;
  } catch {
    return null;
  }
}

export function readCloudRelayConfig(dataDir) {
  if (!dataDir) return null;
  const file = configPath(dataDir);
  if (!fs.existsSync(file)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!raw || typeof raw !== 'object') return null;
    const brokerUrl = typeof raw.brokerUrl === 'string' ? raw.brokerUrl.trim() : '';
    const token = typeof raw.token === 'string' ? raw.token.trim() : '';
    if (!brokerUrl || !token) return null;
    return {
      enabled: raw.enabled !== false,
      brokerUrl,
      token,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    };
  } catch {
    return null;
  }
}

function summarizeConfig(cfg) {
  if (!cfg) {
    return {
      configured: false,
      enabled: false,
      brokerUrl: null,
      hasToken: false,
      officeId: null,
      expiresAt: null,
      remoteUrl: null,
      updatedAt: null,
    };
  }
  const meta = inspectRelayToken(cfg.token);
  return {
    configured: true,
    enabled: cfg.enabled !== false,
    brokerUrl: cfg.brokerUrl,
    hasToken: Boolean(cfg.token),
    officeId: meta.officeId,
    expiresAt: meta.expiresAt,
    remoteUrl: deriveRemoteUrl(cfg.brokerUrl, meta.officeId),
    updatedAt: cfg.updatedAt || null,
  };
}

export function saveCloudRelayConfig(dataDir, { brokerUrl, token, enabled = true } = {}) {
  if (!dataDir) throw Object.assign(new Error('Workspace data directory is required.'), { status: 500, code: 'INTERNAL' });
  const prev = readCloudRelayConfig(dataDir);
  const nextUrl = validateBrokerUrl(brokerUrl ?? prev?.brokerUrl ?? '');
  const nextToken = String(token != null && String(token).trim() ? token : prev?.token || '').trim();
  if (!nextToken || nextToken.length > 4096) {
    throw Object.assign(new Error('Give a valid Cloud Relay token.'), { status: 422, code: 'INVALID_INPUT' });
  }
  const dir = path.resolve(dataDir);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const record = {
    version: 1,
    enabled: Boolean(enabled),
    brokerUrl: nextUrl,
    token: nextToken,
    updatedAt: new Date().toISOString(),
  };
  const file = configPath(dir);
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  return summarizeConfig(record);
}

export function clearCloudRelayConfig(dataDir) {
  if (!dataDir) return false;
  const file = configPath(dataDir);
  const existed = fs.existsSync(file);
  fs.rmSync(file, { force: true });
  return existed;
}

function connectRawWebSocket(urlStr, headers = {}, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const isTls = u.protocol === 'wss:';
    const port = Number(u.port || (isTls ? 443 : 80));
    const key = crypto.randomBytes(16).toString('base64');
    const expectedAccept = wsAcceptKey(key);

    let settled = false;
    const done = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(val);
    };

    const socket = isTls
      ? tls.connect({ host: u.hostname, port, servername: u.hostname })
      : net.connect({ host: u.hostname, port });

    const timer = setTimeout(() => {
      socket.destroy();
      done(reject, Object.assign(new Error('WebSocket handshake timed out'), { status: 0, code: 'TIMEOUT' }));
    }, timeoutMs);
    timer.unref?.();

    let headerBuf = Buffer.alloc(0);

    const onData = (chunk) => {
      headerBuf = headerBuf.length ? Buffer.concat([headerBuf, chunk]) : Buffer.from(chunk);
      const idx = headerBuf.indexOf('\r\n\r\n');
      if (idx < 0) {
        if (headerBuf.length > 16384) {
          socket.destroy();
          done(reject, new Error('WebSocket handshake response too large'));
        }
        return;
      }
      socket.off('data', onData);
      const headText = headerBuf.subarray(0, idx).toString('utf8');
      const remainder = headerBuf.subarray(idx + 4);
      const [statusLine, ...rawHdrs] = headText.split('\r\n');
      const statusMatch = /^HTTP\/\d\.\d (\d{3})/.exec(statusLine || '');
      const status = statusMatch ? Number(statusMatch[1]) : 0;
      const respHeaders = {};
      for (const line of rawHdrs) {
        const sep = line.indexOf(':');
        if (sep > 0) respHeaders[line.slice(0, sep).trim().toLowerCase()] = line.slice(sep + 1).trim();
      }
      if (status !== 101 || respHeaders['sec-websocket-accept'] !== expectedAccept) {
        let bodyCode = null;
        try {
          bodyCode = JSON.parse(remainder.toString('utf8'))?.error?.code || null;
        } catch {}
        socket.destroy();
        done(
          reject,
          Object.assign(new Error('Broker refused upgrade (HTTP ' + status + ')'), {
            status,
            code: bodyCode,
            retryAfterSec: Number(respHeaders['retry-after']) || 0,
          }),
        );
        return;
      }
      const ws = new WsConnection(socket, { isClient: true, initialHead: remainder });
      done(resolve, ws);
    };

    socket.on('data', onData);
    socket.on('error', (err) => done(reject, Object.assign(err, { status: 0, code: 'NETWORK' })));
    socket.on(isTls ? 'secureConnect' : 'connect', () => {
      const reqLines = [
        `GET ${u.pathname}${u.search} HTTP/1.1`,
        `Host: ${u.host}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${key}`,
        'Sec-WebSocket-Version: 13',
        ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
        '',
        '',
      ];
      socket.write(reqLines.join('\r\n'));
    });
  });
}

export function createDesignCTunnelClient({
  brokerUrl,
  token,
  localOrigin,
  autoReconnect = true,
  onState = () => {},
} = {}) {
  const local = new URL(localOrigin);
  let ws = null;
  let closed = false;
  let reconnectTimer = null;
  let attempts = 0;
  const activeReqs = new Map();
  let state = { connected: false, lastError: null, stoppedReason: null };

  function setState(patch) {
    state = { ...state, ...patch };
    onState(state);
  }

  function abortAllLocal() {
    for (const [id, req] of activeReqs) {
      try { req.destroy(); } catch {}
      activeReqs.delete(id);
    }
  }

  function handleMessage(raw, isBinary) {
    if (isBinary) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'req-start') {
      const headers = { ...(msg.headers || {}), host: local.host };
      const localReq = http.request(
        {
          hostname: local.hostname,
          port: Number(local.port || 80),
          method: msg.method || 'GET',
          path: msg.path || '/',
          headers,
        },
        (localRes) => {
          ws?.sendJson({
            type: 'res-head',
            id: msg.id,
            status: localRes.statusCode || 200,
            headers: localRes.headers,
          });
          localRes.on('data', (chunk) => {
            if (!ws || ws.closed) {
              localRes.destroy();
              return;
            }
            ws.sendJson({ type: 'res-chunk', id: msg.id, b64: chunk.toString('base64') });
          });
          localRes.on('end', () => {
            activeReqs.delete(msg.id);
            ws?.sendJson({ type: 'res-end', id: msg.id });
          });
          localRes.on('error', (err) => {
            activeReqs.delete(msg.id);
            ws?.sendJson({ type: 'res-error', id: msg.id, message: err?.message || 'local response error' });
          });
        },
      );
      localReq.on('error', (err) => {
        activeReqs.delete(msg.id);
        ws?.sendJson({ type: 'res-error', id: msg.id, message: err?.message || 'local office unreachable' });
      });
      activeReqs.set(msg.id, localReq);
      return;
    }

    if (msg.type === 'req-chunk') {
      const localReq = activeReqs.get(msg.id);
      if (localReq) localReq.write(Buffer.from(String(msg.b64 || ''), 'base64'));
      return;
    }

    if (msg.type === 'req-end') {
      const localReq = activeReqs.get(msg.id);
      if (localReq) localReq.end();
      return;
    }

    if (msg.type === 'req-abort') {
      const localReq = activeReqs.get(msg.id);
      if (localReq) {
        activeReqs.delete(msg.id);
        localReq.destroy();
      }
    }
  }

  function scheduleReconnect(delayMs) {
    if (closed || !autoReconnect) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectOnce().catch(() => {});
    }, delayMs);
    reconnectTimer.unref?.();
  }

  async function connectOnce() {
    if (closed) return null;
    const tok = typeof token === 'function' ? token() : token;
    try {
      const conn = await connectRawWebSocket(brokerUrl, { Authorization: 'Bearer ' + tok });
      ws = conn;
      attempts = 0;
      setState({ connected: true, lastError: null, stoppedReason: null });
      conn.on('message', handleMessage);
      conn.on('close', (code, reason) => {
        abortAllLocal();
        if (ws === conn) ws = null;
        if (code === 4403) {
          setState({ connected: false, lastError: reason || 'SUBSCRIPTION_INACTIVE', stoppedReason: 'SUBSCRIPTION_INACTIVE' });
          return;
        }
        if (code === 4429) {
          setState({ connected: false, lastError: reason || 'OFFICE_MONTHLY_CAP', stoppedReason: 'OFFICE_MONTHLY_CAP' });
          scheduleReconnect(60 * 60 * 1000);
          return;
        }
        setState({ connected: false, lastError: reason || 'closed' });
        attempts++;
        const backoff = Math.min(60_000, 1000 * Math.pow(2, Math.min(attempts, 6)));
        scheduleReconnect(Math.round(backoff * (0.8 + Math.random() * 0.4)));
      });
      conn.on('error', () => {});
      return conn;
    } catch (err) {
      setState({ connected: false, lastError: err.message });
      if (err.status === 403 || err.code === 'SUBSCRIPTION_INACTIVE') {
        setState({ stoppedReason: 'SUBSCRIPTION_INACTIVE' });
        return null;
      }
      if (err.status === 429 || err.code === 'OFFICE_MONTHLY_CAP') {
        const waitMs = Math.min(60 * 60 * 1000, Math.max(60_000, (err.retryAfterSec || 3600) * 1000));
        setState({ stoppedReason: 'OFFICE_MONTHLY_CAP' });
        scheduleReconnect(waitMs);
        return null;
      }
      attempts++;
      const backoff = Math.min(60_000, 1000 * Math.pow(2, Math.min(attempts, 6)));
      scheduleReconnect(Math.round(backoff * (0.8 + Math.random() * 0.4)));
      return null;
    }
  }

  function close() {
    closed = true;
    clearTimeout(reconnectTimer);
    abortAllLocal();
    if (ws) {
      ws.close(1000, 'client shutdown');
      ws = null;
    }
    setState({ connected: false });
  }

  return {
    start: connectOnce,
    status: () => ({ ...state }),
    close,
  };
}

export function createCloudTunnel({ dataDir, getLocalOrigin = null, isLocalOnly = () => false, log = () => {}, autoReconnect = true } = {}) {
  let localOrigin = null;
  let client = null;
  let runtime = { connected: false, lastError: null, stoppedReason: null };
  let closed = false;

  function resolveOrigin() {
    return localOrigin || (typeof getLocalOrigin === 'function' ? getLocalOrigin() : null);
  }

  function stopClient() {
    if (!client) return;
    const prev = client;
    client = null;
    try { prev.close(); } catch {}
    runtime = { connected: false, lastError: null, stoppedReason: null };
  }

  async function sync() {
    stopClient();
    const origin = resolveOrigin();
    if (closed || !origin) return status();
    if (isLocalOnly()) {
      runtime = { connected: false, lastError: 'Remote access is disabled in local-only conversation mode.', stoppedReason: 'LOCAL_ONLY' };
      return status();
    }
    const cfg = readCloudRelayConfig(dataDir);
    if (!cfg || !cfg.enabled) return status();
    const active = createDesignCTunnelClient({
      brokerUrl: cfg.brokerUrl,
      token: () => readCloudRelayConfig(dataDir)?.token || cfg.token,
      localOrigin: origin,
      autoReconnect,
      onState: (next) => {
        if (client !== active) return;
        const prevConnected = runtime.connected;
        runtime = { ...next };
        if (next.connected && !prevConnected) log('cloud relay connected to ' + cfg.brokerUrl);
        else if (!next.connected && prevConnected) log('cloud relay disconnected: ' + (next.lastError || 'closed'));
      },
    });
    client = active;
    await active.start();
    return status();
  }

  function status() {
    const cfg = summarizeConfig(readCloudRelayConfig(dataDir));
    const localOnly = Boolean(isLocalOnly());
    return {
      ...cfg,
      localOnly,
      connected: Boolean(client && runtime.connected),
      lastError: localOnly && cfg.enabled ? 'Remote access is disabled in local-only conversation mode.' : runtime.lastError,
      stoppedReason: localOnly && cfg.enabled ? 'LOCAL_ONLY' : runtime.stoppedReason,
    };
  }

  return {
    async start(origin) {
      if (origin) localOrigin = origin;
      return sync();
    },
    async configure(input) {
      saveCloudRelayConfig(dataDir, input);
      return sync();
    },
    disconnect(clear = true) {
      stopClient();
      if (clear) {
        clearCloudRelayConfig(dataDir);
      } else {
        const prev = readCloudRelayConfig(dataDir);
        if (prev) saveCloudRelayConfig(dataDir, { ...prev, enabled: false });
      }
      return status();
    },
    status,
    close() {
      closed = true;
      stopClient();
    },
  };
}
