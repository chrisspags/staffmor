import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { claudeModels, claudeModelsAsync } from '../src/agent-models.mjs';

test('expired model discovery reuses only unchanged records, including across overlapping callers', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'staffmor-models-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const sessionsRoot = path.join(tmp, 'sessions');
  const dir = path.join(sessionsRoot, 'account', 'env');
  fs.mkdirSync(dir, { recursive: true });
  const presetsFile = path.join(tmp, 'presets.json');
  const opts = { sessionsRoot, presetsFile, ttlMs: 0 };
  const file = (n) => path.join(dir, 'local_' + n + '.json');
  const write = (n, model) => fs.writeFileSync(file(n), JSON.stringify({ model }));
  const read = t.mock.method(fsp, 'readFile');
  const check = async (expected) => {
    read.mock.resetCalls();
    const [a, b] = await Promise.all([claudeModelsAsync(opts), claudeModelsAsync(opts)]);
    assert.deepEqual(a, claudeModels(opts));
    assert.deepEqual(b, a);
    assert.equal(read.mock.calls.filter(c => c.arguments[0] !== presetsFile).length, expected);
  };

  for (let i = 0; i < 65; i++) write(i, 'claude-test-' + i);
  await check(65);
  await check(0);
  // Same size, different file identity, plus an addition, a deletion and a changed preset.
  write('new', 'claude-test-x');
  fs.renameSync(file('new'), file(0));
  fs.unlinkSync(file(1));
  write(100, 'claude-another');
  fs.writeFileSync(presetsFile, JSON.stringify({ byAccount: { x: { presets: [{ settings: { modelId: 'claude-preset' } }] } } }));
  await check(2);
  fs.writeFileSync(file(100), '{');
  await check(1);
  await check(1);
  write(100, 'claude-repaired');
  await check(1);
  await check(0);
  fs.renameSync(dir, dir + '-moved');
  await check(65);
});
