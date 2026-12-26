// git show HEAD^:src/conversation-activity.mjs > ./before.mjs
// node scripts/bench-turn-reports.mjs ./before.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { retainTurnEvent, scopedTurnReports as after } from '../src/conversation-activity.mjs';

const { scopedTurnReports: before } = await import(pathToFileURL(process.argv[2]));
const median = samples => samples.toSorted((a, b) => a - b)[Math.floor(samples.length / 2)];
console.log(process.version, process.execArgv);

for (const size of [1, 64, 256, 1024, 2048]) {
  const ledger = {}, deliveries = {};
  for (let i = 0; i < size; i++) {
    const threadId = 'thread-' + i % 16, turnId = 'turn-' + i, noticeId = 'notice-' + i;
    const params = { threadId, turn: { id: turnId, status: 'completed' } };
    retainTurnEvent(ledger, { method: 'turn/completed', params }, '2026-01-01T00:00:00Z');
    deliveries[noticeId] = { noticeId, transport: 'codex-staffmor', status: 'delivered',
      outcome: 'started', turn: { threadId, turnId } };
  }
  const pending = before(ledger, deliveries);
  assert.equal(pending.length, size);
  assert.deepEqual(after(ledger, deliveries), pending);
  for (const { event, noticeIds } of pending) event.reported.push(...noticeIds);

  const old = [], current = [];
  const runs = [[before, old], [after, current]];
  const count = size === 1 ? 1000 : 1;
  for (let i = 0; i < 6; i++) {
    for (const [fn, times] of runs.reverse()) {
      const start = performance.now();
      let reports = 0;
      for (let k = 0; k < count; k++) reports += fn(ledger, deliveries).length;
      const ms = (performance.now() - start) / count;
      assert.equal(reports, 0);
      if (i > 0) times.push(ms);
    }
  }
  console.log(JSON.stringify({ size, beforeMs: median(old), afterMs: median(current),
    speedup: median(old) / median(current), old, current }));
}
