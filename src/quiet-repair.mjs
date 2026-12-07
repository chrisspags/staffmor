import { InputError } from './validate.mjs';

export const REPAIR_WINDOW_MS = 10 * 60e3;
export const QUIET_REPAIR_SQL = `
CREATE TABLE IF NOT EXISTS quiet_repairs (
  message_id TEXT NOT NULL,
  seat_id TEXT NOT NULL,
  notice_id TEXT,
  kind TEXT NOT NULL,
  state TEXT NOT NULL,
  did TEXT,
  cause TEXT,
  requested_at TEXT NOT NULL,
  answered_at TEXT,
  PRIMARY KEY (message_id, seat_id)
);`;

const refuse = (status, code, message) => new InputError(message, { status, code });
function bridgeOnly(viewer) {
  if (!viewer || !viewer.connector) throw refuse(403, 'BRIDGE_ONLY', 'Only the office’s message bridge, with its connector key, reads and answers repair requests.');
}

export function requestRepair(store, { messageId, seatId, kind, noticeId }) {
  const t = store.clock().toISOString();
  store.db.prepare("INSERT INTO quiet_repairs (message_id, seat_id, notice_id, kind, state, requested_at) VALUES (?, ?, ?, ?, 'requested', ?) ON CONFLICT(message_id, seat_id) DO NOTHING")
    .run(messageId, seatId, noticeId || null, kind, t);
  return repairOf(store, messageId, seatId);
}
export function repairOf(store, messageId, seatId) {
  try { return store.db.prepare('SELECT * FROM quiet_repairs WHERE message_id = ? AND seat_id = ?').get(messageId, seatId) || null; } catch { return null; }
}
export function pendingRepairs(store, viewer) {
  bridgeOnly(viewer);
  const rows = store.db.prepare("SELECT message_id, seat_id, notice_id, kind, requested_at FROM quiet_repairs WHERE state = 'requested' ORDER BY requested_at LIMIT 20").all();
  return { repairs: rows.map((r) => ({ messageId: r.message_id, seatId: r.seat_id, noticeId: r.notice_id, kind: r.kind, requestedAt: r.requested_at })) };
}
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export function answerRepair(store, viewer, input) {
  bridgeOnly(viewer);
  if (!input || typeof input !== 'object') throw new InputError('The repair answer must be an object.');
  const { messageId, seatId, ok } = input;
  if (typeof messageId !== 'string' || typeof seatId !== 'string' || typeof ok !== 'boolean') throw new InputError('The repair answer names its message, seat and whether it worked.');
  const row = repairOf(store, messageId, seatId);
  if (!row) throw refuse(404, 'NOT_FOUND', 'This office has no repair request with that message and seat.');
  if (row.state !== 'requested') return { messageId, seatId, state: row.state, duplicate: true };
  const t = store.clock().toISOString();
  if (ok) store.db.prepare("UPDATE quiet_repairs SET state = 'done', did = ?, answered_at = ? WHERE message_id = ? AND seat_id = ?").run(clean(input.did, 200) || 'repaired it', t, messageId, seatId);
  else store.db.prepare("UPDATE quiet_repairs SET state = 'failed', cause = ?, answered_at = ? WHERE message_id = ? AND seat_id = ?").run(clean(input.cause, 300) || 'the bridge gave no cause', t, messageId, seatId);
  store.touch();
  return { messageId, seatId, state: ok ? 'done' : 'failed', duplicate: false };
}
