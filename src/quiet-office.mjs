import { InputError } from './validate.mjs';
export const DEDUPE_WINDOW_MS = 10 * 60e3;
export function duplicatePost(store, { channelId, speakerSeatId = null, via = null, text, nowMs = null }) {
  const now = nowMs ?? store.clock().getTime();
  const since = new Date(now - DEDUPE_WINDOW_MS).toISOString();
  try {
    const row = speakerSeatId
      ? store.db.prepare("SELECT id, created_at FROM messages WHERE channel_id = ? AND speaker_seat_id = ? AND text = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1").get(channelId, speakerSeatId, text, since)
      : store.db.prepare("SELECT id, created_at FROM messages WHERE channel_id = ? AND author = 'assistant' AND text = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1").get(channelId, text, since);
    return row || null;
  } catch { return null; }
}
export function taskChannelId(store, taskId) {
  try { const r = store.db.prepare('SELECT channel_id FROM messages WHERE id = ?').get(taskId); return r ? r.channel_id : null; } catch { return null; }
}
const OPEN = ['waiting-for-assistant','working','needs-owner','simulated'];
export function retireSeat(store, { seatId, reassignTo = null }) {
  return store.tx(() => {
    const s = store.requireSeat(seatId);
    if (reassignTo != null) {
      const t = store.seat(reassignTo);
      if (!t) throw new InputError('The seat taking over is not part of this organization.', { status: 404, code: 'NOT_FOUND' });
      if (!t.enabled) throw new InputError(t.name + ' is archived and cannot take work.', { code: 'SEAT_ARCHIVED' });
      if (reassignTo === seatId) throw new InputError('A seat cannot take over its own work when it retires.');
    }
    const t = store.clock().toISOString();
    const queued = store.db.prepare('SELECT id FROM notices WHERE seat_id = ? AND acked_at IS NULL').all(seatId).map(r=>r.id);
    for (const id of queued) { try { store.db.prepare('DELETE FROM notice_outcomes WHERE notice_id = ?').run(id); } catch {} store.db.prepare('DELETE FROM notices WHERE id = ?').run(id); }
    const open = store.db.prepare('SELECT message_id FROM deliveries WHERE seat_id = ?').all(seatId).map(r=>r.message_id)
      .filter(id => { const d = store.db.prepare('SELECT state FROM deliveries WHERE message_id = ?').get(id); return d && OPEN.includes(d.state); });
    let reassigned = 0, closed = 0;
    for (const id of open) {
      if (reassignTo) { store.db.prepare('UPDATE deliveries SET seat_id = ?, updated_at = ? WHERE message_id = ?').run(reassignTo, t, id); store.db.prepare('UPDATE messages SET assignee_id = ? WHERE id = ?').run(reassignTo, id); reassigned++; }
      else { store.db.prepare("UPDATE deliveries SET state = 'failed', detail = ?, updated_at = ? WHERE message_id = ?").run('Closed when the seat was retired (no seat took it over).', t, id); closed++; }
    }
    store.db.prepare('UPDATE seats SET reports_to = ?, updated_at = ? WHERE reports_to = ? AND enabled = 1').run(s.reportsTo, t, seatId);
    store.db.prepare('UPDATE seats SET enabled = 0, updated_at = ? WHERE id = ?').run(t, seatId);
    store.touch();
    return { seat: store.seat(seatId), droppedQueued: queued.length, reassigned, closed };
  });
}
