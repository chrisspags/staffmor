import {newId} from './ids.mjs';
import {InputError,str,clientId as checkClientId} from './validate.mjs';
import {requestTaskStop} from './task-execution-stop.mjs';
import {isStandingTask} from './task-plans.mjs';

export const DAY = 24 * 3600 * 1000;
export const NUDGE_AFTER = 2 * DAY, PUT_AWAY_AFTER = 2 * DAY;
const OPEN = ['waiting-for-assistant', 'working', 'simulated'];
const fail = (code, message, status = 409) => { throw new InputError(message, {code, status}); };

function ensure(store) {
  if (store.taskZeroReady) return;
  store.db.exec(`CREATE TABLE IF NOT EXISTS task_zero (
    message_id TEXT PRIMARY KEY, nudged_at TEXT, nudged_for TEXT, put_away_at TEXT, put_away_by TEXT, reason TEXT, client_id TEXT
  )`);
  store.taskZeroReady = true;
}

function openStep(store, id) {
  const r = store.messageRow(id), d = r && store.db.prepare('SELECT * FROM deliveries WHERE message_id=?').get(id);
  if (!r || !d) fail('NOT_FOUND', 'That task was not found.', 404);
  return {r, d};
}

function apply(store, {r, d, by, seatId = null, reason, clientId = null, t}) {
  const owner = store.ownerMember();
  if (!owner) fail('NO_OWNER', 'This office has no owner to put the task away for.');
  const v = {id: r.id, revision: d.updated_at};
  requestTaskStop(store, v, owner.id, t);
  store.db.prepare(`INSERT INTO task_visibility(member_id,message_id,revision,archived_at) VALUES(?,?,1,?)
    ON CONFLICT(member_id,message_id) DO UPDATE SET revision=revision+1,archived_at=excluded.archived_at`).run(owner.id, r.id, t);
  const text = 'Put away by ' + by + ': ' + reason + '\nRestore it from Tasks › Archived to bring it back.';
  const author = seatId ? 'assistant' : 'staffmor';
  store.db.prepare(`INSERT INTO messages(id,channel_id,author,kind,text,speaker_seat_id,reply_to,task_id,created_at,context) VALUES(?,?,?,'note',?,?,?,?,?,?)`)
    .run(newId('msg'), r.channel_id, author, text, seatId, r.id, r.task_id || r.id, t, JSON.stringify({taskControl: {version: 1, op: 'put-away', itemId: r.id, by}}));
  store.db.prepare(`INSERT INTO task_zero(message_id,put_away_at,put_away_by,reason,client_id) VALUES(?,?,?,?,?)
    ON CONFLICT(message_id) DO UPDATE SET put_away_at=excluded.put_away_at,put_away_by=excluded.put_away_by,reason=excluded.reason,client_id=excluded.client_id`)
    .run(r.id, t, by, reason, clientId);
}

export function putAway(store, {messageId, seatId, reason, clientId}) {
  ensure(store);
  checkClientId(clientId, 'The retry key');
  const why = str(reason, 'The reason', {min: 3, max: 400});
  return store.tx(() => {
    const prior = store.db.prepare('SELECT * FROM task_zero WHERE message_id=? AND client_id=?').get(messageId, clientId);
    if (prior) return {putAway: messageId, at: prior.put_away_at, replayed: true};
    const {r, d} = openStep(store, messageId);
    if (r.to_staffmor === 1 || r.assignee_id !== seatId) fail('NOT_ALLOWED', 'Only the agent the task is assigned to can put it away.', 403);
    if (!OPEN.includes(d.state)) fail('TASK_CLOSED', 'This task is not open (' + d.state + ').');
    if (isStandingTask(store, r.task_id || r.id)) fail('STANDING_TASK', 'This is standing work; the owner ends it.');
    if (store.db.prepare("SELECT 1 FROM work_blockers WHERE item_id=? AND state NOT IN ('resolved','superseded') LIMIT 1").get(r.id)) fail('WAITS_ON_OWNER', 'This task waits on the owner. Leave it until he answers.');
    const owner = store.ownerMember(), seen = owner && store.db.prepare('SELECT archived_at FROM task_visibility WHERE member_id=? AND message_id=?').get(owner.id, r.id);
    if (seen?.archived_at) fail('ALREADY_PUT_AWAY', 'This task is already put away.');
    const t = store.clock().toISOString(), seat = store.seat(seatId);
    apply(store, {r, d, by: seat?.name || 'its agent', seatId, reason: why, clientId, t});
    store.touch();
    return {putAway: r.id, at: t, replayed: false};
  });
}

export function sweepPlan(store, now = store.clock().getTime()) {
  ensure(store);
  const owner = store.ownerMember(); if (!owner) return [];
  const o = store.overview({memberId: owner.id, forPerson: true});
  const plan = [];
  for (const i of o.inProgress || []) {
    if (!OPEN.includes(i.state) || i.standing || i.archived || i.running) continue;
    const r = store.messageRow(i.id); if (!r || r.to_staffmor === 1 || !r.assignee_id) continue;
    if (store.db.prepare("SELECT 1 FROM work_blockers WHERE item_id=? AND state NOT IN ('resolved','superseded') LIMIT 1").get(i.id)) continue;
    const seat = store.seat(r.assignee_id), last = Date.parse(i.lastActivityAt || i.updatedAt) || 0;
    const z = store.db.prepare('SELECT * FROM task_zero WHERE message_id=?').get(i.id);
    if (!seat || !seat.enabled) { plan.push({id: i.id, act: 'put-away', reason: (seat?.name || 'Its agent') + ' is retired, so nobody is working on it.'}); continue; }
    const nudgedFor = z?.nudged_for === (i.lastActivityAt || i.updatedAt);
    if (nudgedFor && now - Date.parse(z.nudged_at) >= PUT_AWAY_AFTER) plan.push({id: i.id, act: 'put-away', reason: 'no update from ' + seat.name + ' in ' + Math.floor((now - last) / DAY) + ' days, including 2 days after Staffmor asked.'});
    else if (!nudgedFor && now - last >= NUDGE_AFTER) plan.push({id: i.id, act: 'nudge', seatId: seat.id, at: i.lastActivityAt || i.updatedAt});
  }
  return plan;
}

export function sweep(store, {dryRun = false} = {}) {
  const plan = sweepPlan(store);
  if (dryRun || !plan.length) return plan;
  store.tx(() => {
    const t = store.clock().toISOString();
    for (const p of plan) {
      const {r, d} = openStep(store, p.id);
      if (!OPEN.includes(d.state)) continue;
      if (p.act === 'put-away') { apply(store, {r, d, by: 'Staffmor', reason: p.reason, t}); continue; }
      const id = newId('msg');
      store.db.prepare(`INSERT INTO messages(id,channel_id,author,kind,text,reply_to,task_id,created_at,context) VALUES(?,?,'staffmor','note',?,?,?,?,?)`)
        .run(id, r.channel_id, 'No update on this task in 2 days. Finish it and report done, report one line on what is left, or put it away if it is no longer needed (POST /work/' + r.id + '/put-away {"clientId","reason"}). With no update in 2 more days Staffmor puts it away; the owner can restore it.', r.id, r.task_id || r.id, t, JSON.stringify({taskZero: {version: 1, op: 'nudge', itemId: r.id}}));
      store.addNotice({messageId: id, seatId: p.seatId, staffmor: false, stepId: r.id, t});
      store.db.prepare(`INSERT INTO task_zero(message_id,nudged_at,nudged_for) VALUES(?,?,?)
        ON CONFLICT(message_id) DO UPDATE SET nudged_at=excluded.nudged_at,nudged_for=excluded.nudged_for`).run(r.id, t, p.at);
    }
    store.touch();
  });
  return plan;
}
