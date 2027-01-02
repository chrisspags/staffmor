import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { teamUsage } from '../src/team-usage.mjs';

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'usage-orders-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const q = path.join(home, 'queue', 'code');
  for (const state of ['done', 'failed']) await fs.mkdir(path.join(q, state), { recursive: true });
  const usage = teamUsage({ home, runner: home, customcliBin: '', geminiBin: '' });
  const card = async () => (await usage.summary()).accounts.find(a => a.id === 'code');
  const put = async (name, text, seconds = 100) => {
    const file = path.join(q, name);
    await fs.writeFile(file, text);
    await fs.utimes(file, seconds, seconds);
    return file;
  };
  return { q, card, put };
}

test('reads titles only for the three newest completed orders, preserving ties and missing-order fallback', async t => {
  const { q, card, put } = await fixture(t);
  for (let i = 0; i < 20; ++i) {
    await put('done/old-' + i + '.md', '# Old');
    await put('done/old-' + i + '.md.log', '', 5);
  }
  await put('done/a.md', '## First (details)');
  await put('done/a.md.log', '', 50);
  await put('failed/z.txt.log', '### From the log', 50);
  await put('failed/older.txt.log', '### Fourth', 49);
  const completed = await put('direct.md.direct', '# Direct order');
  await put('direct.log', 'START code run order=' + completed + ' -> /jobs/x\nEND run exit=1', 60);
  const reads = [];
  const read = fs.readFile;
  t.mock.method(fs, 'readFile', async (file, ...args) => {
    if (file.startsWith(q + path.sep)) reads.push(path.relative(q, file));
    return read(file, ...args);
  });
  const result = await card();
  assert.deepEqual(result.queue, { waiting: 0, running: 0, done: 21, failed: 0 });
  assert.deepEqual(result.last, [
    { state: 'failed', title: 'Direct order', at: new Date(60000).toISOString() },
    { state: 'done', title: 'First', at: new Date(50000).toISOString() },
    { state: 'failed', title: 'From the log', at: new Date(50000).toISOString() },
  ]);
  assert.deepEqual(reads.sort(), ['.running', 'direct.log', 'direct.md.direct', 'done/a.md', 'failed/z.txt.log']);
});

test('a failed read recovers on the next poll, with live orders and counts intact', async t => {
  const { q, card, put } = await fixture(t);
  const order = await put('active.md.direct', '# Working');
  await put('active.log', 'START code run order=' + order + ' -> /jobs/x');
  await put('waiting.md', '# Queued');
  await put('done/1-old.md.log', '# Old', 50);
  await put('failed/2-new.md.log', '# New', 60);
  const readdir = fs.readdir;
  let disconnected = true;
  t.mock.method(fs, 'readdir', async (dir, ...args) => {
    if (dir === path.join(q, 'failed') && disconnected) throw Object.assign(new Error('disconnected'), { code: 'EIO' });
    return readdir(dir, ...args);
  });
  const before = await card();
  assert.equal(before.running.title, 'Working');
  assert.deepEqual(before.queue, { waiting: 1, running: 1, done: 0, failed: 0 });
  assert.deepEqual(before.last.map(r => r.title), ['Old']);
  disconnected = false;
  assert.deepEqual((await card()).last.map(r => r.title), ['New', 'Old']);
  await put('done/1-old.md', '# Changed');
  await put('done/1-old.md.log', '', 70);
  assert.deepEqual((await card()).last.map(r => r.title), ['Changed', 'New']);
});

test('limits concurrent stats and keeps directory order for tied or unavailable mtimes', async t => {
  const { q, card, put } = await fixture(t);
  for (let i = 0; i < 18; ++i) await put('done/' + ('0' + i).slice(-2) + '.log', '# Result ' + i);
  const entries = await fs.readdir(path.join(q, 'done'));
  const stat = fs.stat;
  let active = 0, peak = 0;
  t.mock.method(fs, 'stat', async (file, ...args) => {
    if (!file.startsWith(q + path.sep)) return stat(file, ...args);
    active++;
    peak = Math.max(active, peak);
    try {
      if (file.endsWith(entries[0])) throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
      if (file.endsWith(entries[1])) await new Promise(resolve => setTimeout(resolve, 15));
      return await stat(file, ...args);
    } finally {
      active--;
    }
  });
  const expected = entries.slice(1, 4).map(name => 'Result ' + parseInt(name, 10));
  assert.deepEqual((await card()).last.map(r => r.title), expected);
  assert.ok(peak > 0 && peak <= 8);
});
