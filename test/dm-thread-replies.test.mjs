import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { newId } from '../src/ids.mjs';
import { initializeOrganization } from '../src/initializer.mjs';
import { Workspace } from '../src/store.mjs';

test('DM replies stay scoped, ordered and incremental without walking the channel per thread', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'staffmor-dm-'));
  const workspace = new Workspace(dir);
  t.after(() => {
    workspace.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const store = initializeOrganization(workspace, { templateId: 'company-starter' });
  const { db } = store;
  const { seats, channels } = store.snapshot({ totals: false });
  const [seat, peer] = seats.filter(s => s.enabled);
  const [room, elsewhere] = channels.filter(c => c.kind === 'room');
  const memberId = store.ownerMember().id;
  const createdAt = '2026-01-01T00:00:00.000Z';
  const insert = db.prepare(`INSERT INTO messages
    (id, channel_id, author, kind, text, speaker_seat_id, member_id, created_at, reply_to, context, retracted_at)
    VALUES (?, ?, ?, 'message', ?, ?, ?, ?, ?, ?, ?)`);
  function post(text, speaker, parent, { channel = room, answering, retracted = false } = {}) {
    const id = newId('msg');
    const author = speaker ? 'assistant' : 'owner';
    const context = answering ? { answering: answering.id } : null;
    const replyTo = parent?.id ?? null;
    const seq = insert.run(id, channel.id, author, text, speaker?.id ?? null, speaker ? null : memberId,
      createdAt, replyTo, context && JSON.stringify(context), retracted ? createdAt : null).lastInsertRowid;
    return {
      id, seq, channelId: channel.id, author, memberId: speaker ? null : memberId,
      speakerSeatId: speaker?.id ?? null, kind: 'message', text, createdAt, replyTo,
      assigneeId: null, toStaffmor: false, ...(context && { context }),
    };
  }

  db.exec('BEGIN');
  const count = process.env.STAFFMOR_DM_BENCH === '1' ? 100_000 : 0;
  for (let i = 0; i < count; i++) post('Earlier message ' + i, peer);
  const direct = post('Question');
  const first = post('First answer', seat, direct);
  const thread = post('Discussion', peer);
  const anchor = post('Follow-up', null, thread);
  const answer = post('Follow-up answer', seat, thread, { answering: anchor });
  const last = post('Second answer', seat, direct);
  const foreign = post('Another channel', peer, null, { channel: elsewhere });
  post('Cross-channel reply', seat, direct, { channel: elsewhere });
  post('Cross-channel follow-up', seat, thread, { answering: anchor, channel: elsewhere });
  post('Retracted', seat, direct, { retracted: true });
  post('Retracted follow-up', seat, thread, { answering: anchor, retracted: true });
  const intake = post('Private intake', seat, thread, { answering: anchor });
  db.prepare('INSERT INTO intake_notice_only (message_id, client_id, created_at) VALUES (?, ?, ?)').run(intake.id, 'intake', createdAt);
  db.exec('COMMIT');

  const rootIds = [anchor.id, direct.id, anchor.id, foreign.id, newId('msg')];
  const read = (sinceSeq = 0, seatRoots = false) => store.dmThreadReplies({
    channelId: room.id, seatId: seat.id, rootIds, sinceSeq, seatRoots,
  });
  const all = { roots: [], repliesByRoot: { [direct.id]: [first, last], [anchor.id]: [answer] },
    sinceSeq: 0, throughSeq: last.seq };
  const delta = { ...all, sinceSeq: first.seq, repliesByRoot: { [direct.id]: [last], [anchor.id]: [answer] } };
  const watch = new Map();
  db.watch = watch;
  assert.deepEqual(read(), all);
  assert.deepEqual(store.dmThreadReplies({ channelId: room.id, seatId: seat.id, rootIds: [anchor.id], sinceSeq: first.seq }),
    { ...delta, repliesByRoot: { [anchor.id]: [answer] }, throughSeq: answer.seq });
  db.watch = null;
  assert.deepEqual(read(first.seq), delta);
  assert.deepEqual(read(first.seq), delta, 'replaying a cursor returns exactly the same rows');
  assert.deepEqual(read(last.seq), { roots: [], repliesByRoot: {}, sinceSeq: last.seq, throughSeq: last.seq });
  assert.deepEqual(read(0, true), { ...all, roots: [direct, anchor] });
  assert.throws(() => store.dmThreadReplies({ channelId: newId('chan'), rootIds }), { code: 'NOT_FOUND' });

  if (count) {
    const samples = [];
    for (let i = 0; i < 9; i++) {
      const start = performance.now();
      const result = read();
      samples.push(performance.now() - start);
      assert.deepEqual(result, all);
    }
    t.diagnostic(JSON.stringify({ count, samples }));
  }
  // Check the actual prepared statements, independent of machine speed.
  const lookups = [...watch.keys()].filter(sql =>
    sql.startsWith('SELECT ') && sql.includes('FROM messages WHERE') &&
    (sql.includes('(id = ? OR reply_to = ?)') || sql.includes('reply_to IN (SELECT value FROM json_each(?))') ||
      sql.includes('reply_to = ? AND retracted_at IS NULL AND seq > ?')));
  assert.equal(lookups.length, 3);
  for (const sql of lookups) {
    const plan = db.prepare('EXPLAIN QUERY PLAN ' + sql).all().map(r => r.detail);
    assert.ok(plan.some(row => row.includes('reply_to=?')), plan.join('\n'));
  }
});
