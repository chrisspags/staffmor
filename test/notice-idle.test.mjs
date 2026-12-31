import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('idle polls leave the last successful checkpoint alone and recover from failed writes', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-poll-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const config = { relay: root, office: 'http://unused.invalid', orgId: 'test', state: path.join(root, 'state.json') };
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, JSON.stringify(config));
  fs.writeFileSync(path.join(root, 'agent-delivery.mjs'), '');
  fs.writeFileSync(path.join(root, 'codex-delivery.mjs'), '');
  fs.writeFileSync(path.join(root, 'store.mjs'), 'export const seats = [];');
  const fixture = path.join(root, 'fixture.mjs');
  // Exercise the actual CLI loop without an office, providers or network access.
  fs.writeFileSync(fixture, `
    import fs from 'node:fs';
    const file = ${JSON.stringify(config.state)};
    const rename = fs.renameSync;
    let attempts = 0, writes = 0, polls = 0;
    fs.renameSync = (src, dest) => {
      if (dest === file) {
        attempts++;
        if (polls === 4) throw new Error('disk unavailable');
        writes++;
      }
      return rename(src, dest);
    };
    globalThis.fetch = async url => {
      const ok = body => ({ ok: true, json: async () => body });
      if (!url.includes('/notices?')) return ok({ seats: [] });
      polls++;
      if (polls === 2) fs.writeFileSync(file + '.first', fs.readFileSync(file));
      if (polls === 3) {
        fs.writeFileSync(file + '.second', fs.readFileSync(file));
        throw new Error('dropped connection');
      }
      if (polls === 6) {
        fs.writeFileSync(file + '.other', '{}');
        rename(file + '.other', file);
      }
      if (polls === 8) return ok({ cursor: 2, notices: [{ id: 'done', seq: 2, acked: true, to: { name: 'Demo' } }] });
      if (polls === 9) {
        console.log(JSON.stringify({attempts, writes}));
        process.exit(0);
      }
      return ok({ cursor: polls < 4 ? 0 : 1, notices: [], hasMore: false });
    };
    await import(${JSON.stringify(new URL('../tools/notice-bridge.mjs', import.meta.url).href)});
  `);
  function run() {
    const child = spawnSync(process.execPath, [fixture, '--config', file, '--interval', '1'], {
      encoding: 'utf8', timeout: 20000,
    });
    assert.equal(child.status, 0, child.stderr || String(child.error));
    return JSON.parse(child.stdout.trim().split('\n').at(-1));
  }
  const counts = run();
  const first = JSON.parse(fs.readFileSync(config.state + '.first'));
  assert.ok(first.firstRunAfter > 0);
  const last = JSON.parse(fs.readFileSync(config.state));
  assert.equal(last.firstRunAfter, first.firstRunAfter);
  assert.equal(last.cursor, 2);
  assert.equal(last.deliveries.done.status, 'confirmed-elsewhere');
  // First poll, failed watermark save, retry, repair of a replacement, then a notice.
  assert.deepEqual(counts, { attempts: 5, writes: 4 });
  fs.writeFileSync(config.state, JSON.stringify({ ...first, deliveries: {
    demo: { status: 'sending' },
    later: { status: 'retry', waitFor: 'transport', nextTryAt: Date.now() + 3600000 },
  } }));
  // The second empty page persists the retry transition, even at the same cursor.
  assert.deepEqual(run(), { attempts: 6, writes: 5 });
  assert.equal(JSON.parse(fs.readFileSync(config.state + '.second')).deliveries.later.status, 'waiting');
  assert.equal(JSON.parse(fs.readFileSync(config.state + '.first')).deliveries.demo.status, 'uncertain');
});
