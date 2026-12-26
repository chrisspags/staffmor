import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { StaffmorCodex } from '../tools/codex-owned.mjs';

const delivery = (threadId, turnId) => ({ seat: 'staffmor', status: 'delivered', turn: { threadId, turnId } });
const reply = (id, turns) => ({ thread: { id, turns } });
const completed = id => ({ id, status: 'completed' });

function fakeClient(read) {
  const reads = [];
  const client = new StaffmorCodex({
    watchBinary: false, sleep: async () => {},
    open: () => ({
      child: new EventEmitter(), initialize: async () => {},
      async request(method, { threadId, includeTurns }) {
        assert.equal(method, 'thread/read');
        assert.equal(includeTurns, true);
        reads.push(threadId);
        return read(threadId, reads.length);
      }
    })
  });
  return { client, reads };
}

test('onboarding reads each thread once per pass, keeping first matches and refreshing the next pass', async () => {
  const turns = Array.from({ length: 512 }, (_, i) => completed(String(i)));
  const { client, reads } = fakeClient(id => reply(id, id === 'a'
    ? [...turns, { id: '0', status: 'failed' }] : [{ id: 'other', status: 'failed', error: 'failure' }]));
  const rows = turns.map(t => delivery('a', t.id));
  rows.splice(1, 0, delivery('b', 'other'));
  rows.push(delivery('a', 'missing'), { ...delivery('c', 'c'), status: 'waiting' },
    { ...delivery('d', 'd'), seat: 'another' }, { seat: 'staffmor' });
  const first = await client.onboardingTurnResults(rows);
  assert.deepEqual(reads, ['a', 'b']);
  assert.equal(first.size, 514);
  assert.equal(first.get('0').status, 'completed');
  assert.equal(first.get('missing'), null);
  assert.deepEqual(first.get('other'), { threadId: 'b', status: 'failed', error: 'failure' });
  turns[0].status = 'interrupted';
  assert.equal((await client.onboardingTurnResults(rows)).get('0').status, 'interrupted');
  assert.deepEqual(reads, ['a', 'b', 'a', 'b']);
  assert.equal(client.turns.size, 0);
});

test('live events override snapshots and still reject a different thread', async () => {
  const { client, reads } = fakeClient(id => {
    if (id === 'b') client.notice({ method: 'turn/started', params: { threadId: 'a', turn: { id: '2' } } });
    return reply(id, [completed('1'), completed('2')]);
  });
  const results = await client.onboardingTurnResults([delivery('a', '1'), delivery('b', 'x'), delivery('a', '2')]);
  assert.equal(results.get('2').status, 'inProgress');
  await assert.rejects(client.onboardingTurnResults([delivery('b', '2')]), /another thread/);
  assert.deepEqual(reads, ['a', 'b']);
});

test('a notification received during a thread read overrides its stale response', async () => {
  const { client, reads } = fakeClient(id => {
    client.notice({ method: 'turn/completed', params: { threadId: id, turn: { id: '1', status: 'failed' } } });
    return reply(id, [completed('1')]);
  });
  const results = await client.onboardingTurnResults([delivery('a', '1')]);
  assert.equal(results.get('1').status, 'failed');
  assert.deepEqual(reads, ['a']);
});

test('a dropped connection retries, discards old snapshots and never masks an invalid response', async () => {
  const { client, reads } = fakeClient((id, n) => {
    if (n === 2) throw Object.assign(new Error('disconnected'), { code: 'CLOSED' });
    if (n === 5) return reply('wrong', []);
    if (n === 6) throw new Error('timeout');
    return reply(id, [completed(String(n))]);
  });
  const results = await client.onboardingTurnResults([
    delivery('a', '1'), delivery('b', '3'), delivery('b', 'missing'), delivery('a', '4')
  ]);
  assert.deepEqual(reads, ['a', 'b', 'b', 'a']);
  assert.equal(results.get('3').status, 'completed');
  assert.equal(results.get('4').status, 'completed');
  await assert.rejects(client.onboardingTurnResults([delivery('a', '5')]), /another thread/);
  await assert.rejects(client.onboardingTurnResults([delivery('a', '6')]), /timeout/);
  assert.equal(client.inFlight, 0);
});

test('ordinary turn checks still read fresh server state on every call', async () => {
  const { client, reads } = fakeClient((id, n) => reply(id, [completed(String(n))]));
  assert.equal((await client.turnResult('a', '1')).status, 'completed');
  assert.equal(await client.turnResult('a', '1'), null);
  assert.deepEqual(reads, ['a', 'a']);
});

test('a malformed tail does not invalidate an earlier match or enter the snapshot', async () => {
  const { client, reads } = fakeClient((id, n) =>
    reply(id, n === 1 ? [completed('first'), null] : [completed('next')]));
  const results = await client.onboardingTurnResults([delivery('a', 'first'), delivery('a', 'next')]);
  assert.equal(results.get('first').status, 'completed');
  assert.equal(results.get('next').status, 'completed');
  assert.deepEqual(reads, ['a', 'a']);
});

test('a malformed entry before the requested turn still fails the read', async () => {
  const { client } = fakeClient(id => reply(id, [null, completed('later')]));
  await assert.rejects(client.onboardingTurnResults([delivery('a', 'later')]), TypeError);
});
