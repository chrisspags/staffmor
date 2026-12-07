import { InputError } from './validate.mjs';
import { acceptFromForYouMarks } from './task-ends.mjs';
export const FORYOU_AWAY_SQL = `
CREATE TABLE foryou_away (
 member_id TEXT NOT NULL REFERENCES members(id), kind TEXT NOT NULL CHECK(kind IN ('done','hidden')), key TEXT NOT NULL,
 seq INTEGER, t INTEGER, raw TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(member_id,kind,key)
);
`;
const KINDS = ['done', 'hidden'], CAP = 300;
const ms = (x) => { const t = Date.parse(x); return Number.isFinite(t) ? t : null; };
const whole = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
export function stampOf(rev) {
  if (typeof rev === 'number') return whole(rev) == null ? null : { seq: rev, t: null };
  if (typeof rev === 'string') return rev.length <= 64 && ms(rev) != null ? { seq: null, t: ms(rev) } : null;
  if (rev && typeof rev === 'object' && !Array.isArray(rev)) {
    const seq = whole(rev.seq), t = typeof rev.t === 'string' ? ms(rev.t) : whole(rev.t);
    return seq == null && t == null ? null : { seq, t };
  }
  return null;
}
export const isNewer = (a, b) => (a.seq != null && b.seq != null ? b.seq > a.seq : a.t != null && b.t != null ? b.t > a.t : false);
export function readForYouAway(store, memberId) {
  const out = { done: {}, hidden: {} };
  for (const r of store.db.prepare('SELECT kind,key,raw FROM foryou_away WHERE member_id=?').all(memberId)) { try { out[r.kind][r.key] = JSON.parse(r.raw); } catch {} }
  return out;
}
export function mergeForYouAway(store, memberId, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError('Send the marks as {done, hidden}.', { status: 400, code: 'BAD_MARKS' });
  const add = [];
  for (const kind of KINDS) {
    const marks = input[kind] ?? {};
    if (!marks || typeof marks !== 'object' || Array.isArray(marks) || Object.keys(marks).length > 2000) throw new InputError('Too many marks.', { status: 400, code: 'BAD_MARKS' });
    for (const [key, rev] of Object.entries(marks)) {
      const s = stampOf(rev), raw = JSON.stringify(rev);
      if (!key || key.length > 120 || !s || raw.length > 200) continue;
      add.push({ kind, key, s, raw });
    }
  }
  const now = store.clock().toISOString();
  const fresh = [];
  store.db.exec('BEGIN IMMEDIATE');
  try {
    const had = new Map(store.db.prepare('SELECT kind,key,seq,t FROM foryou_away WHERE member_id=?').all(memberId).map((r) => [r.kind + '\u0000' + r.key, { seq: r.seq, t: r.t }]));
    const put = store.db.prepare('INSERT INTO foryou_away(member_id,kind,key,seq,t,raw,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(member_id,kind,key) DO UPDATE SET seq=excluded.seq,t=excluded.t,raw=excluded.raw,updated_at=excluded.updated_at');
    for (const m of add) { const old = had.get(m.kind + '\u0000' + m.key); if (!old || isNewer(old, m.s)) { put.run(memberId, m.kind, m.key, m.s.seq, m.s.t, m.raw, now); if (m.kind === 'done') fresh.push(m.key); } }
    for (const kind of KINDS) {
      const rows = store.db.prepare('SELECT key FROM foryou_away WHERE member_id=? AND kind=? ORDER BY coalesce(t,0) DESC, coalesce(seq,0) DESC, updated_at DESC').all(memberId, kind);
      const del = store.db.prepare('DELETE FROM foryou_away WHERE member_id=? AND kind=? AND key=?');
      for (const r of rows.slice(CAP)) del.run(memberId, kind, r.key);
    }
    store.db.exec('COMMIT');
  } catch (e) { store.db.exec('ROLLBACK'); throw e; }
  if (fresh.length) { try { acceptFromForYouMarks(store, memberId, fresh); } catch (e) { console.error('[staffmor] task ends: an acceptance was not recorded: ' + e.message); } }
  return readForYouAway(store, memberId);
}
