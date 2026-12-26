import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Workspace } from '../src/store.mjs';
import { initializeOrganization } from '../src/initializer.mjs';
import { newId } from '../src/ids.mjs';
import { assignmentRead, assignmentReads } from '../src/task-assignment-controls.mjs';

test('overview uses bounded root lookups and agrees with individual assignment checks', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-overview-'));
  const now = '2026-01-20T00:00:00.000Z';
  const workspace = new Workspace(dir, { plan: 'team', clock: () => new Date(now) });
  t.after(() => { workspace.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const store = initializeOrganization(workspace, { templateId: 'company-starter', name: 'Tests' });
  const { seats, channels } = store.snapshot({ totals: false });
  const db = store.db, member = store.ownerMember(), room = channels.find(c => c.kind === 'room');
  const seat = seats.find(s => s.enabled);
  const message = db.prepare(`INSERT INTO messages (id, channel_id, kind, author, member_id, assignee_id, task_id, text, created_at)
    VALUES (?,?,?,'owner',?,?,?,'Example task',?)`);
  const delivery = db.prepare(`INSERT INTO deliveries (message_id, seat_id, state, reported_by, detail, updated_at)
    VALUES (?,?,'waiting-for-assistant','staffmor','ready',?)`);
  const add = (kind = 'assignment', root = null) => {
    const id = newId('msg');
    message.run(id, room.id, kind, member.id, seat.id, root, now);
    delivery.run(id, seat.id, now);
    return id;
  };
  db.exec('BEGIN');
  const roots = Array.from({ length: 40 }, () => add());
  const mark = db.prepare('INSERT INTO task_standing(task_id,standing) VALUES(?,1)');
  mark.run(roots[0]);
  db.exec('COMMIT');
  const check = () => {
    const rows = roots.map(id => store.messageRow(id));
    const batch = assignmentReads(store, member, rows);
    for (const row of rows) assert.deepEqual(batch.get(row.id), assignmentRead(store, member, row.id));
    return batch;
  };
  db.watch = new Map();
  const view = store.overview({ forPerson: true });
  const calls = [...db.watch].filter(([sql]) => /SELECT m.id,m.seq FROM messages m | FROM task_standing /.test(sql))
    .reduce((n, [, w]) => n + w.runs, 0);
  db.watch = null;
  assert.equal(view.inProgress.find(x => x.id === roots[0]).standing, true);
  assert.equal(view.inProgress.find(x => x.id === roots[1]).standing, false);
  check();
  const child = add('handoff', roots[2]);
  assert.equal(check().get(roots[2]).stepId, null);
  db.prepare("UPDATE deliveries SET state='handed-off' WHERE message_id=?").run(roots[2]);
  assert.equal(check().get(roots[2]).stepId, child);
  db.prepare('DELETE FROM task_standing WHERE task_id=?').run(roots[0]);
  assert.equal(store.overview({ forPerson: true }).inProgress.find(x => x.id === roots[0]).standing, false);
  // A mistaken association must stay blocked until its audited correction exists.
  db.prepare('UPDATE messages SET task_id=? WHERE id=?').run(roots[4], roots[5]);
  assert.equal(check().get(roots[5]).stepId, null);
  db.prepare(`INSERT INTO task_association_corrections (message_id, effective_task_id, historical_task_id,
    assignee_id, channel_id, member_id, source_event_id, reason, at)
    VALUES (?,?,?,?,?,?,?,'verified',?)`).run(roots[5], roots[5], roots[4], seat.id, room.id, member.id, roots[6], now);
  assert.equal(check().get(roots[5]).stepId, roots[5]);
  // A delivered message outside the partial index forces the older, wider walk.
  const legacy = add('message', roots[3]);
  db.prepare('UPDATE messages SET assignee_id=NULL WHERE id=?').run(legacy);
  store.stepsWhole = undefined;
  assert.equal(store.stepsIndexWhole(), false);
  assert.equal(check().get(roots[3]).stepId, null);
  assert.ok(calls < roots.length, 'step and standing queries must not grow per root, got ' + calls);
});
