import test from 'node:test';
import assert from 'node:assert/strict';
import { ThoughtsViewers, THOUGHTS_TAIL_BYTES } from '../src/thoughts.mjs';

const record = text => Buffer.from(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } }) + '\n');

function logReader() {
  let log = Buffer.alloc(0);
  const notices = [];
  const handle = {
    async stat() { return { size: log.length }; },
    async read(buf, offset, size, pos) { return { bytesRead: log.copy(buf, offset, pos, pos + size) }; },
    async close() {},
  };
  const readers = new ThoughtsViewers({
    fsImpl: { open: async () => handle },
    onLines: (_org, _viewer, n) => notices.push(n),
  });
  const v = { id: 'v', file: 'test.log', offset: 0, rest: Buffer.alloc(0), n: 0, lines: [], read: 0, known: 0, unknown: 0 };
  readers.viewers.set(v.id, v);
  return { readers, v, notices, handle, async read(...parts) {
    log = Buffer.concat(parts);
    await readers.more(v);
  } };
}

test('a completed burst leaves no backing buffer, even after an interrupted UTF-8 character', async () => {
  const { read, v, notices } = logReader();
  const batch = Buffer.concat(Array(1024).fill(record('a'.repeat(256))));
  const next = record('café');
  const split = next.indexOf('é') + 1;
  const head = next.subarray(0, split);
  await read(batch, head);
  assert.equal(v.n, 1024);
  assert.deepEqual(v.rest, head);
  assert.equal(v.rest.buffer.byteLength, head.length);
  await read(batch, next);
  assert.equal(v.lines.at(-1).text, 'café');
  assert.deepEqual(notices, [1024, 1025]);
  assert.equal(v.rest.buffer.byteLength, 0);
});

test('truncation resets the previous fragment and oversized partial lines stay bounded', async () => {
  const { read, v } = logReader();
  const partial = Buffer.alloc(THOUGHTS_TAIL_BYTES, 97);
  await read(partial);
  assert.equal(v.rest.length, partial.length);
  await read(partial, Buffer.from('a'));
  assert.equal(v.rest.length, 0);
  await read(partial);
  await read(record('new'));
  assert.deepEqual(v.lines.map(l => l.text), ['new']);
  assert.equal(v.rest.buffer.byteLength, 0);
});

test('closing during a pending read leaves the viewer empty and silent', async () => {
  const { readers, read, handle, v, notices } = logReader();
  const started = Promise.withResolvers(), resume = Promise.withResolvers();
  const original = handle.read;
  handle.read = async (...args) => {
    started.resolve();
    await resume.promise;
    return original(...args);
  };
  const pending = read(record('late'), Buffer.from('partial'));
  await started.promise;
  readers.close(v.id);
  resume.resolve();
  await pending;
  assert.deepEqual(v.lines, []);
  assert.deepEqual(notices, []);
  assert.equal(v.rest.buffer.byteLength, 0);
});
