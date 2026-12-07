import { deliveryStage, OWNER_AFTER_MS } from '../public/delivery-stage.mjs';
import { quietRepairNoticeDecision } from './quiet-waits-policy.mjs';
import { addOwnerItem, clearOwnerItem } from './owner-items.mjs';
import { officeTeamLine } from './intake.mjs';
import { firstHearers, hearerLead, hearerNames, nameList } from './quiet-hearers.mjs';
import { REPAIR_WINDOW_MS, requestRepair, repairOf } from './quiet-repair.mjs';
import { newId } from './ids.mjs';
import { loopLag } from './staffmor-loop-lag.mjs';
import { summarizeNoticeSubject } from './notice-subject.mjs';

export const QUIET_WAITS_SQL = `
CREATE TABLE IF NOT EXISTS quiet_waits (
  message_id TEXT NOT NULL,
  seat_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  since_at TEXT NOT NULL,
  team_message_id TEXT,
  team_at TEXT,
  owner_item_id TEXT,
  owner_at TEXT,
  cleared_at TEXT,
  cleared_by TEXT,
  PRIMARY KEY (message_id, seat_id)
);
CREATE TABLE IF NOT EXISTS quiet_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
-- Round 1026SF: one repair request per quiet message (src/quiet-repair.mjs writes the rest of its rows).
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
);
-- A seat's newest message (its sign of life, read for every recipient line) and a person's recent messages (the sweep).
CREATE INDEX IF NOT EXISTS messages_assistant_by_speaker ON messages(speaker_seat_id, created_at) WHERE author = 'assistant';
CREATE INDEX IF NOT EXISTS messages_owner_by_time ON messages(created_at) WHERE author = 'owner';`;

const WINDOW_MS = 48 * 3600e3;
const iso = (ms) => new Date(ms).toISOString();

export function lifeOf(store, seatId, at, pre = null) {
  if (!seatId) return null;
  const a = store.activity?.get(seatId)?.observedAt || null;
  let said = null;
  if (pre && pre.seatLastMessageAt && pre.seatLastMessageAt.has(seatId)) {
    const maxAt = pre.seatLastMessageAt.get(seatId);
    said = maxAt && maxAt > (at || '') ? maxAt : null;
  } else {
    try { said = store.db.prepare("SELECT created_at FROM messages WHERE author = 'assistant' AND speaker_seat_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1").get(seatId, at || '')?.created_at || null; } catch {   }
  }
  const best = [a, said].filter((x) => x && (!at || Date.parse(x) > Date.parse(at))).sort().at(-1);
  return best || null;
}
export function postedSince(store, seatId, at) {
  try { return Boolean(store.db.prepare("SELECT 1 FROM messages WHERE author = 'assistant' AND speaker_seat_id = ? AND created_at > ? LIMIT 1").get(seatId, at || '')); } catch { return false; }
}
export function stageFor(store, row, seatId, m = null, pre = null) {
  try {
    const room = m ? (pre && pre.channels ? pre.channels.get(m.channel_id) : store.channel(m.channel_id)) : null;
    if (m && seatId && !['replied', 'declined'].includes(row.state) && room?.kind === 'direct') {
      const said = store.db.prepare("SELECT created_at FROM messages WHERE channel_id = ? AND author = 'assistant' AND speaker_seat_id = ? AND seq > ? ORDER BY seq LIMIT 1").get(m.channel_id, seatId, m.seq);
      if (said) row = { ...row, state: 'replied', at: said.created_at };
    }
    return deliveryStage(row, { now: store.clock().getTime(), lastLifeAt: lifeOf(store, seatId, row.at, pre), floor: store.bootAt });
  } catch { return null; }
}

const clock12 = (ms) => { const d = new Date(ms), h = d.getHours(); return ((h % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM'); };
const WHY = { unreachable: 'its app can’t be reached', 'not-started': 'received, not started', silent: 'working, no sign of life for 15 minutes' };
function placeOf(store, m) {
  const c = store.channel(m.channel_id);
  if (!c) return 'the office';
  const v = store.channelView(c);
  return c.kind === 'direct' ? 'your conversation with ' + v.name : '#' + v.name;
}
function personOf(store, m) {
  const owner = store.ownerMember();
  if (!m.member_id || m.member_id === owner.id) return { owner: true, name: 'the owner' };
  const r = store.db.prepare('SELECT name FROM members WHERE id = ?').get(m.member_id);
  return { owner: false, name: r?.name || 'A person' };
}

export function sweepQuiet(store) {
  const now = store.clock().getTime(), out = { raised: [], told: [], cleared: [] };
  let since = store.db.prepare("SELECT v FROM quiet_meta WHERE k = 'since'").get()?.v;
  if (!since) { since = iso(now); store.db.prepare("INSERT INTO quiet_meta (k, v) VALUES ('since', ?)").run(since); }
  const from = new Date(Math.max(Date.parse(since), now - WINDOW_MS)).toISOString();
  const ids = store.db.prepare("SELECT m.id FROM messages m WHERE m.author = 'owner' AND m.created_at >= ? AND m.kind = 'message' AND EXISTS (SELECT 1 FROM notices n WHERE n.message_id = m.id AND n.seat_id IS NOT NULL) ORDER BY m.created_at").all(from).map((r) => r.id);
  const seen = new Set();
  for (const id of ids) {
    const m = store.db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
    if (!m) continue;
    const rows = store.recipientStates(m) || [];
    const seats = store.db.prepare('SELECT seat_id FROM notices WHERE message_id = ? ORDER BY seq').all(id).map((r) => r.seat_id);
    rows.forEach((row, i) => {
      const seatId = seats[i];
      if (!seatId) return;
      seen.add(id + '|' + seatId);
      const wait = store.db.prepare('SELECT * FROM quiet_waits WHERE message_id = ? AND seat_id = ?').get(id, seatId);
      const stage = row.stage || stageFor(store, row, seatId, m);
      const answered = stage?.stage === 'replied' || stage?.stage === 'declined';
      if (wait && !wait.cleared_at && !wait.team_at) {
        const repair = repairOf(store, id, seatId);
        const rDec = quietRepairNoticeDecision({ repair });
        if (rDec.clearWait && !rDec.postNote) {
          store.db.prepare('UPDATE quiet_waits SET cleared_at = ?, cleared_by = ? WHERE message_id = ? AND seat_id = ?').run(iso(now), rDec.clearedBy, id, seatId);
          out.cleared.push({ messageId: id, seatId, by: rDec.clearedBy, note: null });
          return;
        }
      }
      if (wait && !wait.cleared_at && (answered || !stage?.quiet)) {
        store.db.prepare('UPDATE quiet_waits SET cleared_at = ?, cleared_by = ? WHERE message_id = ? AND seat_id = ?').run(iso(now), answered ? 'answer' : 'life', id, seatId);
        if (wait.owner_item_id) clearOwnerItem(store, { source: 'quiet', clientId: 'quiet-' + id + '-' + seatId }, answered ? 'answer' : 'life');
        out.cleared.push({ messageId: id, seatId, by: answered ? 'answer' : 'life' });
        return;
      }
      if (answered || !stage?.quiet) return;
      const seat = store.seat(seatId);
      if (!seat || !seat.enabled) return;
      if (!wait && stage.quiet.kind === 'silent' && postedSince(store, seatId, row.at || m.created_at)) return;
      if (!wait) {
        const noticeId = store.db.prepare('SELECT id FROM notices WHERE message_id = ? AND seat_id = ?').get(id, seatId)?.id || null;
        store.db.prepare('INSERT INTO quiet_waits (message_id, seat_id, kind, since_at) VALUES (?, ?, ?, ?)').run(id, seatId, stage.quiet.kind, iso(stage.quiet.since));
        requestRepair(store, { messageId: id, seatId, kind: stage.quiet.kind, noticeId });
        out.raised.push({ messageId: id, seatId, kind: stage.quiet.kind, repair: 'requested' });
        return;
      }
      if (wait.cleared_at || wait.owner_item_id) return;
      if (!wait.team_at) {
        const repair = repairOf(store, id, seatId);
        const expired = repair && repair.state === 'requested' && now - Date.parse(repair.requested_at) >= REPAIR_WINDOW_MS;
        const rDec = quietRepairNoticeDecision({ repair });
        if (rDec.clearWait && !rDec.postNote) {
          store.db.prepare('UPDATE quiet_waits SET cleared_at = ?, cleared_by = ? WHERE message_id = ? AND seat_id = ?').run(iso(now), rDec.clearedBy, id, seatId);
          out.cleared.push({ messageId: id, seatId, by: rDec.clearedBy, note: null });
          return;
        }
        if (!repair || (repair.state !== 'failed' && !expired)) return;
        const cause = repair.state === 'failed' ? (repair.cause || 'the bridge gave no cause') : 'the bridge did not answer the repair request within ' + Math.round(REPAIR_WINDOW_MS / 60000) + ' minutes';
        const hearers = firstHearers(store, seatId);
        const who = personOf(store, m), place = placeOf(store, m);
        const subj = summarizeNoticeSubject(store, { messageRow: m, seatId });
        const aboutPart = subj.detail ? ' about ' + subj.detail : '';
        const lead = hearerLead(store, hearers) || 'Team: ';
        const text = lead + seat.name + ' has not answered ' + who.name + '’s message' + aboutPart + ' in ' + place.replace(/^your conversation with/, 'their conversation with') + ' from ' + clock12(Date.parse(m.created_at)) + ' (' + WHY[wait.kind] + '). Staffmor tried to repair it and could not: ' + cause + '.';
        const team = officeTeamLine(store, { clientId: 'quiet-' + id + '-' + seatId, text, hearerIds: hearers });
        store.db.prepare('UPDATE quiet_waits SET team_message_id = ?, team_at = ? WHERE message_id = ? AND seat_id = ?').run(team?.messageId || null, iso(now), id, seatId);
        out.raised.push({ messageId: id, seatId, kind: wait.kind, team: team?.told ?? 0, repair: 'failed', cause });
        return;
      }
      if (now - Date.parse(wait.team_at) < OWNER_AFTER_MS) return;
      const who = personOf(store, m);
      if (!who.owner) return;
      const toldNames = nameList(hearerNames(store, firstHearers(store, seatId)));
      const subj = summarizeNoticeSubject(store, { messageRow: m, seatId });
      const aboutPart = subj.title ? ' ("' + subj.title + '"' + (subj.taskId ? ', task ' + subj.taskId : '') + ')' : '';
      const text = seat.name + ' has not answered your message' + aboutPart + ' in ' + placeOf(store, m) + ' from ' + clock12(Date.parse(m.created_at)) + ' (' + WHY[wait.kind] + '). ' + (toldNames ? toldNames + ' ' + (hearerNames(store, firstHearers(store, seatId)).length === 1 ? 'was' : 'were') + ' told at ' : 'The first hearers were told at ') + clock12(Date.parse(wait.team_at)) + '.';
      const r = addOwnerItem(store, { kind: 'alert', source: 'quiet', clientId: 'quiet-' + id + '-' + seatId, text, speakerSeatId: seatId });
      store.db.prepare('UPDATE quiet_waits SET owner_item_id = ?, owner_at = ? WHERE message_id = ? AND seat_id = ?').run(r.item.id, iso(now), id, seatId);
      out.told.push({ messageId: id, seatId, item: r.item.id });
    });
  }
  for (const w of store.db.prepare('SELECT * FROM quiet_waits WHERE cleared_at IS NULL').all()) {
    if (seen.has(w.message_id + '|' + w.seat_id)) continue;
    store.db.prepare("UPDATE quiet_waits SET cleared_at = ?, cleared_by = 'gone' WHERE message_id = ? AND seat_id = ?").run(iso(now), w.message_id, w.seat_id);
    if (w.owner_item_id) clearOwnerItem(store, { source: 'quiet', clientId: 'quiet-' + w.message_id + '-' + w.seat_id }, 'gone');
    out.cleared.push({ messageId: w.message_id, seatId: w.seat_id, by: 'gone' });
  }
  if (out.raised.length || out.told.length || out.cleared.length) store.touch();
  return out;
}
export function startQuietWaits(workspace, { everyMs = 60e3 } = {}) {
  const tick = () => {
    for (const o of workspace.list()) {
      try { const s = workspace.get(o.id); s.tx(() => sweepQuiet(s)); } catch (e) { console.error('[staffmor] no answer yet: ' + e.message); }
    }
  };
  const timer = setInterval(loopLag.named('timer:startQuietWaits.tick', tick), everyMs);
  timer.unref?.();
  return { tick, stop: () => clearInterval(timer) };
}
