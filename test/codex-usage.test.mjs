import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { readCodexUsage, readCodexUsageAsync } from '../src/codex-usage.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'usage-scan-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const day = path.join(root, 'sessions', '2024', '01', '02');
  const archive = path.join(root, 'archived_sessions');
  for (const dir of [day, archive]) await fs.mkdir(dir, { recursive: true });
  const put = async (dir, id, time) => {
    const file = path.join(dir, 'rollout-' + id + '.jsonl');
    const rate_limits = { primary: { used_percent: id, window_minutes: 300 } };
    await fs.writeFile(file, JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', rate_limits } }));
    await fs.utimes(file, time, time);
  };
  return { root, day, archive, put };
}

test('bounded metadata batches preserve tied file order and the twelve-read limit', async t => {
  const { root, day, archive, put } = await fixture(t);
  for (let i = 0; i < 19; i++) await put(day, i, 50);
  await put(archive, 20, 50);
  await fs.writeFile(path.join(day, 'unrelated.jsonl'), '');
  const expected = readCodexUsage(root);
  const first = (await fs.readdir(day)).filter(name => name.startsWith('rollout-'));
  const stat = fs.stat, open = fs.open;
  let pending = 0, peak = 0;
  const opened = [];
  t.mock.method(fs, 'stat', async file => {
    pending++;
    peak = Math.max(peak, pending);
    try {
      if (path.basename(file) === first[0]) await wait(20);
      return await stat(file);
    } finally { pending--; }
  });
  t.mock.method(fs, 'open', async (file, ...args) => {
    opened.push(path.basename(file));
    return open(file, ...args);
  });
  assert.deepEqual(await readCodexUsageAsync(root), expected);
  assert.deepEqual(opened, first.slice(0, 12));
  assert.ok(peak > 1 && peak <= 2, 'unexpected concurrent stats: ' + peak);
});

test('rechecks old days and archives after a failed stat and a missing directory', async t => {
  const { root, day, archive, put } = await fixture(t);
  await put(day, 10, 10);
  await put(day, 20, 20);
  await put(archive, 30, 30);
  const stat = fs.stat, readdir = fs.readdir;
  let failed = true;
  t.mock.method(fs, 'stat', async file => {
    if (failed && file.endsWith('rollout-20.jsonl')) throw Object.assign(new Error(), { code: 'ETIMEDOUT' });
    return stat(file);
  });
  t.mock.method(fs, 'readdir', async dir => {
    if (failed && dir === archive) throw Object.assign(new Error(), { code: 'EIO' });
    return readdir(dir);
  });
  const used = async () => (await readCodexUsageAsync(root)).primary.usedPercent;
  assert.equal(await used(), 10);
  failed = false;
  assert.equal(await used(), 30);
  await put(day, 40, 40);
  assert.equal(await used(), 40);
});
