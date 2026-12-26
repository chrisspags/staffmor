import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newId } from '../src/ids.mjs';
import { Workspace } from '../src/store.mjs';
import { initializeOrganization } from '../src/initializer.mjs';

test('notice pages batch lookups without carrying claims or visibility between reads', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notices-'));
  const at = '2026-01-01T00:00:00.000Z', until = '2026-01-01T00:01:00.000Z';
  let now = at;
  const workspace = new Workspace(dir, { plan: 'team', clock: () => new Date(now) });
  t.after(() => { workspace.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const store = initializeOrganization(workspace, { templateId: 'company-starter', name: 'Test' });
  const db = store.db, owner = store.ownerMember(), snapshot = store.snapshot({ totals: false });
  const [seat, other] = snapshot.seats.filter(s => s.enabled);
  const room = snapshot.channels.find(c => c.kind === 'room');
  const message = db.prepare(`INSERT INTO messages (id, channel_id, author, kind, text, member_id, created_at, context)
    VALUES (?, ?, 'owner', 'message', 'Question', ?, ?, ?)`);
  const notice = db.prepare('INSERT INTO notices (id, message_id, seat_id, step_id, created_at) VALUES (?,?,?,?,?)');
  const since = db.prepare('SELECT coalesce(max(seq),0) AS seq FROM notices').get().seq;
  const ids = Array.from({ length: 32 }, () => newId('msg'));
  db.exec('BEGIN');
  for (const id of ids) {
    message.run(id, room.id, owner.id, at, id === ids[1] ? '{"blockerAction":{"revision":1}}' : null);
    notice.run(newId('ntc'), id, seat.id, id === ids[1] ? ids[0] : id, at);
  }
  notice.run(newId('ntc'), ids[0], other.id, ids[0], at);
  db.prepare(`INSERT INTO claims (claim_id, message_id, via, worker, pickup, client_id, claimed_at, lease_until)
    VALUES (?, ?, 'codex', 'worker', 'manual', 'client', ?, ?)`).run(newId('claim'), ids[0], at, until);
  const resolved = db.prepare(`INSERT INTO work_blockers
    (request_id,item_id,code,reason,action_kind,action_text,state,created_at,updated_at,recovery_id)
    VALUES (?,?,'ask',?,'question','answer','resolved',?,?,?)`);
  resolved.run(ids[2], ids[0], 'Earlier question', at, at, ids[1]);
  resolved.run(ids[3], ids[0], 'Latest question', at, until, ids[1]);
  db.exec('COMMIT');

  const options = { since, viewer: { seatId: seat.id } };
  const watch = db.watch = new Map();
  const page = store.notices(options);
  db.watch = null;
  assert.deepEqual(page.notices.map(n => n.messageId), ids);
  assert.equal(page.notices[0].from.name, owner.name);
  assert.equal(page.notices[0].claim.expired, false);
  assert.deepEqual(page.notices[1].claim, page.notices[0].claim);
  assert.match(page.notices[1].text, /Latest question/);
  assert.doesNotMatch(page.notices[1].text, /Earlier question/);
  assert.equal(page.notices[2].claim, null);
  assert.equal(page.notices[2].work, false);
  const runs = pattern => [...watch].reduce((n, [sql, w]) => n + (pattern.test(sql) ? w.runs : 0), 0);
  assert.equal(runs(/FROM claims\b/i), 1);
  assert.equal(runs(/FROM work_blockers\b/i), 1);
  assert.equal(runs(/SELECT 1 FROM deliveries WHERE message_id/i), 0);

  now = until;
  const targeted = db.watch = new Map();
  const filtered = store.notices({ ...options, messageId: ids[1] });
  db.watch = null;
  assert.equal(filtered.notices.length, 1);
  assert.equal(filtered.notices[0].claim.expired, true);
  const query = [...targeted.keys()].find(sql => sql.includes('FROM notices n'));
  const plan = db.prepare('EXPLAIN QUERY PLAN ' + query).all();
  assert.ok(plan.some(row => /SEARCH n .*\(message_id=\?/.test(row.detail)), JSON.stringify(plan));
  assert.equal(store.notices({ since, viewer: { seatId: other.id } }).notices.length, 1);
  db.prepare('UPDATE claims SET ended_at=? WHERE message_id=?').run(now, ids[0]);
  db.prepare("UPDATE notices SET acked_at=?, acked_via='codex' WHERE message_id=?").run(now, ids[0]);
  assert.equal(store.notices({ ...options, messageId: ids[1] }).notices[0].claim, null);
  assert.equal(store.notices({ ...options, messageId: ids[0], pending: true }).notices.length, 0);
  assert.equal(store.notices({ ...options, since: page.cursor }).notices.length, 0);

  // A sibling assignment must not inherit another task's context. Once an
  // audited correction exists, its explicit reply belongs to the fixed root.
  const link = db.prepare('INSERT INTO conversation_tasks (task_id, conversation_id, created_at) VALUES (?,?,?)');
  db.prepare(`INSERT INTO deliveries (message_id, seat_id, state, reported_by, detail, updated_at)
    VALUES (?, ?, 'waiting-for-assistant', 'staffmor', 'queued', ?)`).run(ids[0], seat.id, at);
  link.run(ids[0], room.id, at);
  db.prepare("UPDATE messages SET kind='assignment', assignee_id=?, task_id=? WHERE id=?").run(seat.id, ids[0], ids[4]);
  db.prepare('UPDATE messages SET task_id=?, reply_to=? WHERE id=?').run(ids[0], ids[4], ids[5]);
  db.prepare('UPDATE notices SET step_id=? WHERE message_id=?').run(ids[4], ids[6]);
  const read = messageId => store.notices({ ...options, messageId }).notices[0];
  assert.equal(read(ids[0]).work, true);
  assert.equal(read(ids[0]).taskContext.taskId, ids[0]);
  assert.equal(read(ids[1]).work, true);
  assert.equal(read(ids[4]).taskId, null);
  assert.equal(read(ids[6]).taskAssociation.code, 'TASK_ASSOCIATION_CORRECTION_REQUIRED');
  db.prepare(`INSERT INTO task_association_corrections (message_id, effective_task_id, historical_task_id,
      assignee_id, channel_id, member_id, source_event_id, reason, at)
    VALUES (?,?,?,?,?,?,?,'verified',?)`).run(ids[4], ids[4], ids[0], seat.id, room.id, owner.id, ids[7], at);
  link.run(ids[4], room.id, at);
  assert.equal(read(ids[5]).taskId, ids[4]);
  assert.equal(read(ids[6]).taskAssociation, undefined);
});
