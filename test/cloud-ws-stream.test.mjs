import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { WsConnection, encodeFrame, OP_BIN, OP_CONT, OP_PING, OP_PONG, OP_TEXT } from '../src/cloud-ws-proto.mjs';

function connect(options = {}) {
  const socket = new EventEmitter();
  const sent = [], messages = [], closes = [];
  socket.write = data => sent.push(data);
  socket.end = () => {};
  const ws = new WsConnection(socket, { isClient: true, ...options });
  ws.on('message', (...args) => messages.push(args));
  ws.on('close', code => closes.push(code));
  return { ws, sent, messages, closes, feed: bytes => socket.emit('data', bytes), drop: () => socket.emit('close') };
}

test('small reads grow receive storage geometrically and release it after dispatch', () => {
  const { feed, ws, messages } = connect();
  const data = Buffer.alloc(256 * 1024, 42);
  const frame = encodeFrame(OP_BIN, data);
  let last, replacements = 0;
  for (let at = 0; at < frame.length; at += 1024) {
    feed(frame.subarray(at, at + 1024));
    if (at + 1024 < frame.length) assert.equal(messages.length, 0);
    if (last !== ws._buf.buffer) replacements++;
    last = ws._buf.buffer;
  }
  assert.deepEqual(messages, [[data, true, data.length]]);
  assert.ok(replacements < 20, 'backing storage changed ' + replacements + ' times');
  assert.equal(ws._buf.buffer.byteLength, 0);
});

test('a leftover header byte does not pin an entire batch', () => {
  const { feed, ws, messages } = connect();
  const first = encodeFrame(OP_BIN, Buffer.alloc(256 * 1024));
  const next = encodeFrame(OP_TEXT, 'next');
  feed(Buffer.concat([first, next.subarray(0, 1)]));
  assert.ok(ws._buf.buffer.byteLength <= Buffer.poolSize);
  feed(next.subarray(1));
  assert.deepEqual(messages[1], ['next', false, 4]);
});

test('split masked lengths, fragmented text, ping and coalesced frames stay ordered', async () => {
  const masked = (op, input) => encodeFrame(op, input, { mask: true });
  const text = Buffer.from('abc🌱');
  const first = masked(OP_TEXT, text.subarray(0, 5));
  first[0] &= 0x7f;
  const medium = Buffer.alloc(126, 23);
  const large = Buffer.alloc(65536, 42);
  const batch = Buffer.concat([first, masked(OP_PING, 'ok'), masked(OP_CONT, text.subarray(5)),
    masked(OP_BIN, medium), masked(OP_BIN, large), masked(OP_TEXT, '')]);
  const { feed, messages, sent } = connect({ isClient: false, initialHead: batch.subarray(0, 1) });
  await Promise.resolve();
  for (let i = 1; i < 200; i++) feed(batch.subarray(i, i + 1));
  feed(batch.subarray(200));
  assert.deepEqual(sent, [encodeFrame(OP_PONG, 'ok')]);
  assert.deepEqual(messages, [['abc🌱', false, text.length], [medium, true, 126], [large, true, 65536], ['', false, 0]]);
});

test('frame, masking and fragment limits still close once before delivery', () => {
  const first = encodeFrame(OP_TEXT, 'abcd');
  first[0] &= 0x7f;
  for (const [frame, code] of [
    [encodeFrame(OP_TEXT, '123456').subarray(0, 2), 1009],
    [encodeFrame(OP_BIN, Buffer.alloc(65536)).subarray(0, 10), 1009],
    [Buffer.concat([first, encodeFrame(OP_CONT, 'ef')]), 1009],
    [encodeFrame(OP_TEXT, 'hi'), 1002],
  ]) {
    const { feed, closes, messages } = connect({ isClient: code !== 1002, maxPayloadBytes: 5 });
    for (const byte of frame) feed(Buffer.of(byte));
    feed(encodeFrame(OP_TEXT, 'late'));
    assert.deepEqual(closes, [code]);
    assert.deepEqual(messages, []);
  }
});

test('declared length does not reserve the body and a lost connection discards partial data', () => {
  const { feed, drop, ws, messages, closes } = connect();
  const header = Buffer.of(0x82, 127, 0, 0, 0, 0, 1, 0, 0, 0);
  feed(header);
  feed(Buffer.of(1));
  assert.ok(ws._buf.buffer.byteLength <= Buffer.poolSize);
  drop();
  feed(encodeFrame(OP_TEXT, 'late'));
  assert.equal(ws._buf.buffer.byteLength, 0);
  assert.deepEqual(closes, [1006]);
  assert.deepEqual(messages, []);
});
