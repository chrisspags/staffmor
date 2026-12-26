import test from 'node:test';
import assert from 'node:assert/strict';
import { retainTurnEvent, scopedTurnReports } from '../src/conversation-activity.mjs';

function receipt(noticeId, threadId, turnId) {
  return { noticeId, transport: 'codex-staffmor', status: 'delivered', outcome: 'started', turn: { threadId, turnId } };
}

test('reports stay in event order, then delivery order, including duplicate notice IDs', () => {
  const ledger = {};
  const params = { threadId: 'A', turn: { id: '1' }, status: { activeFlags: ['waitingOnApproval'] } };
  for (const method of ['thread/status/changed', 'staffmor/approval-unavailable', 'turn/completed']) {
    assert.ok(retainTurnEvent(ledger, { method, params }, '2026-01-01T00:00:00Z'));
  }
  const [end] = Object.values(ledger);
  const [wait, unavailable] = end.priorPending;
  wait.reported.push('two');
  unavailable.reported.push('one', 'two');
  const next = { threadId: 'B', turnId: '1', reported: [] };
  ledger.next = next;
  const reports = scopedTurnReports(ledger, {
    other: receipt('three', 'B', '1'), first: receipt('one', 'A', '1'),
    second: receipt('two', 'A', '1'), duplicate: receipt('one', 'A', '1'),
  });
  assert.deepEqual(reports.map(r => r.noticeIds), [['one'], ['one'], ['one'], ['two'], ['one'], ['three']]);
  const expected = [wait, wait, end, end, end, next];
  reports.forEach(({ event }, i) => assert.equal(event, expected[i]));
});

test('only delivered starts with matching thread and turn IDs are eligible', () => {
  const target = { threadId: 'a:b', turnId: 'c', reported: [] };
  const match = receipt('keep', 'a:b', 'c');
  const deliveries = {
    match, sameTurn: receipt('other', 'other', 'c'), sameThread: receipt('other', 'a:b', 'd'),
    joinedKeyCollision: receipt('other', 'a', 'b:c'), missing: {}, noTurn: { ...match, turn: undefined },
    partial: { ...match, turn: { threadId: 'a:b' } }, noThread: { ...match, turn: { turnId: 'c' } },
    wrong: { ...match, transport: 'codex-proxy' }, unconfirmed: { ...match, status: 'delivered-unconfirmed' },
    steered: { ...match, outcome: 'steered' }, failed: { ...match, status: 'failed' },
  };
  assert.deepEqual(scopedTurnReports({ target }, deliveries), [{ event: target, noticeIds: ['keep'] }]);
  assert.deepEqual(scopedTurnReports({}, deliveries), []);
  assert.deepEqual(scopedTurnReports({ target }, {}), []);
  assert.deepEqual(scopedTurnReports({ target: { ...target, turnId: 1 } }, [receipt('x', 'a:b', '1')]), []);
});

test('a failed send remains pending on reconnect, a confirmed one stays suppressed', () => {
  const ledger = { a: { threadId: 't', turnId: 'u', reported: [] } };
  const deliveries = [receipt('ok', 't', 'u'), receipt('retry', 't', 'u')];
  const [confirmed, dropped] = scopedTurnReports(ledger, deliveries);
  confirmed.event.reported.push(...confirmed.noticeIds);
  assert.deepEqual(dropped.noticeIds, ['retry']);
  const restored = JSON.parse(JSON.stringify(ledger));
  deliveries.push(receipt('new', 't', 'u'));
  const retry = scopedTurnReports(restored, deliveries);
  assert.deepEqual(retry.map(r => r.noticeIds), [['retry'], ['new']]);
  for (const { event, noticeIds } of retry) event.reported.push(...noticeIds);
  assert.deepEqual(scopedTurnReports(restored, deliveries), []);
});

test('a history with many turns enumerates the delivery table once per poll', () => {
  const ledger = {}, deliveries = {};
  for (let i = 0; i < 128; i++) {
    const id = 'id-' + i;
    ledger[id] = { threadId: id, turnId: 'shared', reported: [id] };
    deliveries[id] = receipt(id, id, 'shared');
  }
  let scans = 0;
  const table = new Proxy(deliveries, { ownKeys(target) { scans++; return Reflect.ownKeys(target); } });
  assert.deepEqual(scopedTurnReports(ledger, table), []);
  assert.equal(scans, 1);
});
