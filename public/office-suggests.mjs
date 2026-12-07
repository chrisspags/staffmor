
export const MAX_CURATED = 4;
export const ASK_ID = 'sg-ask-staffmor';
export const ASK_LINE = 'Ask Staffmor for the three most valuable next moves';
const HOUR = 3600 * 1000, DAY = 24 * HOUR;

export const SCORE = {
  value: { stopped: 90, routine: 85, handback: 70, nextstep: 65, quiet: 55 },
  kindRank: { stopped: 0, routine: 1, handback: 2, nextstep: 3, quiet: 4 },
  freshBands: [[1, 20], [6, 16], [24, 12], [72, 8], [168, 4]],
  freshOld: 1,
  freeSeatBoost: 10,
  quietPerDay: 2, quietDayCap: 7,
};
const VERBS = new Set(['Restart', 'Fix', 'Retry', 'Follow', 'Start', 'Chase', 'Review']);
export const ANSWERS_ID = 'sg-answers-waiting';

const clip = (t, n = 90) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const at = (i) => Date.parse(i.lastActivityAt || i.updatedAt) || 0;
const revOf = (i) => String(i.updatedAt || i.lastActivityAt || '');
const agentOf = (i) => (i.assignee && i.assignee.name) || (i.assignee && i.assignee.staffmor ? 'Staffmor' : null);
const titleOf = (i) => clip(i.task || i.text || i.title, 80);
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const freshPoints = (ageH) => { for (const [h, p] of SCORE.freshBands) if (ageH <= h) return p; return SCORE.freshOld; };

const UNIT = { m: 6e4, h: 36e5, d: 864e5, w: 6048e5 };
export function routineStatus(item, now) {
  const p = item && item.progress; if (!p || p.type !== 'recurring') return null;
  const t = (x) => (typeof x === 'string' && Number.isFinite(Date.parse(x)) ? Date.parse(x) : null);
  const m = /^([1-9][0-9]{0,2})([mhdw])$/.exec(typeof p.every === 'string' ? p.every : '');
  const every = m ? Number(m[1]) * UNIT[m[2]] : null;
  const lastAt = t(item.lastReport && item.lastReport.createdAt);
  const since = lastAt !== null && lastAt !== undefined ? lastAt : (t(item.claim && item.claimedAt) !== null ? t(item.claim && item.claimedAt) : t(item.updatedAt));
  const failedWhy = item.lastReport && p.sourceMessageId === item.lastReport.id && typeof p.blocker === 'string' ? p.blocker.trim() : '';
  const given = t(p.nextAt);
  const due = given !== null && (since === null || given > since) ? given : (every && since !== null ? since + every : null);
  const grace = every ? Math.min(every / 4, 36e5) : 15 * 6e4;
  if (failedWhy) return { status: 'failed', failedWhy };
  if (due !== null && now > due + grace) return { status: 'late', dueAt: new Date(due).toISOString() };
  return { status: 'healthy' };
}

export const hourBucket = (now) => Math.floor(now / HOUR);
export const nextRotationAt = (now) => (hourBucket(now) + 1) * HOUR;

export function suggests({ overview, seats, now, canAsk, dismissed } = {}) {
  now = Number.isFinite(now) ? now : 0;
  const ov = overview || {};
  const needs = ov.needsOwner || [], prog = ov.inProgress || [], results = ov.results || [];
  const gone = (id, rev) => { if (!dismissed) return false; const v = dismissed instanceof Map ? dismissed.get(id) : dismissed[id]; return v !== undefined && String(v) === String(rev); };
  const seatById = new Map((seats || []).map((s) => [s.id, s]));
  const busy = new Set(prog.filter((i) => ['working', 'simulated'].includes(i.state)).map((i) => i.assignee && i.assignee.seatId).filter(Boolean));
  const openTitles = new Set([...needs, ...prog].map((i) => norm(i.task || i.text)).filter(Boolean));
  const seenIds = new Set(), out = [];
  const push = (c) => {
    if (!c || !c.agent || !VERBS.has(String(c.line || '').split(' ')[0])) return;
    if (!c.itemId || seenIds.has(c.itemId + '|' + c.kind)) return;
    if (gone(c.id, c.rev)) return;
    seenIds.add(c.itemId + '|' + c.kind); out.push(c);
  };
  const score = (kind, i, seatId) => {
    const ageH = Math.max(0, (now - at(i)) / HOUR);
    const seat = seatId ? seatById.get(seatId) : null;
    const start = !seatId ? SCORE.freeSeatBoost : (seat && seat.enabled && !busy.has(seatId) ? SCORE.freeSeatBoost : 0);
    const why = ['value ' + SCORE.value[kind], 'fresh +' + freshPoints(ageH), start ? 'agent free +' + start : 'agent busy +0'];
    return { score: SCORE.value[kind] + freshPoints(ageH) + start, why };
  };
  const base = (kind, i, line, actTap) => {
    const agent = agentOf(i), seatId = (i.assignee && i.assignee.seatId) || null;
    const s = score(kind, i, seatId);
    return { id: 'sg-' + kind + '-' + i.id, kind, line, sub: '', agent, seatId, itemId: i.id, act: actTap, rev: revOf(i), ...s };
  };
  const usable = (i) => Boolean(i && !i.archived && !i.dismissed && i.channelId && String(i.task || i.text || '').trim());
  const ownerWork = (i) => Boolean(i.byOwner || i.state === 'needs-owner');

  const waiting = needs.filter((i) => usable(i) && i.state === 'needs-owner' && !(typeof i.answer?.text === 'string' && i.answer.text));
  for (const i of [...results, ...prog]) {
    if (!usable(i) || !ownerWork(i)) continue;
    const r = routineStatus(i, now);
    if (r && r.status !== 'healthy') {
      const c = base('routine', i, (r.status === 'failed' ? 'Retry ' : 'Fix ') + (agentOf(i) || 'agent') + ': ' + titleOf(i), 'open');
      c.sub = clip(r.failedWhy || ('Due ' + (r.dueAt || '')), 110); push(c); continue;
    }
    if (i.state === 'failed') {
      const c = base('stopped', i, 'Restart ' + (agentOf(i) || 'agent') + ': ' + titleOf(i), 'open');
      c.sub = clip(i.detail || i.lastReport?.text || 'Stopped with no reason recorded.', 110); push(c);
    }
  }
  for (const i of results) {
    if (!usable(i) || !ownerWork(i) || i.state !== 'done' || i.ending?.closedAt) continue;
    const unseen = !i.seenAt || String(i.seenRev || i.seenAt) < String(i.updatedAt || '');
    if (unseen) { const c = base('handback', i, 'Review ' + (agentOf(i) || 'agent') + ': ' + titleOf(i), 'open'); c.sub = clip(i.lastReport?.text, 110); push(c); }
    const next = String(i.progress?.next || '').trim();
    if (next.length >= 8 && !openTitles.has(norm(next))) { const c = base('nextstep', i, 'Start ' + (agentOf(i) || 'agent') + ': ' + clip(next, 80), 'open'); c.sub = 'Named in the finished task: ' + titleOf(i); push(c); }
  }
  for (const i of prog) {
    if (!usable(i) || !ownerWork(i) || routineStatus(i, now)) continue;
    const quietSince = i.ending?.quietSince || (now - at(i) >= DAY ? new Date(at(i)).toISOString() : null);
    if (!quietSince || i.state === 'needs-owner') continue;
    const days = Math.max(1, Math.floor((now - Date.parse(quietSince)) / DAY));
    const c = base('quiet', i, 'Chase ' + (agentOf(i) || 'agent') + ': ' + titleOf(i), 'open');
    c.score += Math.min(days, SCORE.quietDayCap) * SCORE.quietPerDay; c.why.push('quiet ' + days + 'd');
    c.sub = 'Gone quiet · ' + days + (days === 1 ? ' day' : ' days'); push(c);
  }

  const ranked = out.sort((a, b) => b.score - a.score || SCORE.kindRank[a.kind] - SCORE.kindRank[b.kind] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, MAX_CURATED);
  if (ranked.length === 0 && waiting.length > 0) {
    const first = waiting.toSorted((a, b) => at(b) - at(a) || (a.id < b.id ? -1 : 1))[0];
    const rev = waiting.length + ':' + revOf(first);
    if (!gone(ANSWERS_ID, rev)) ranked.push({ id: ANSWERS_ID, kind: 'answers', line: waiting.length + (waiting.length === 1 ? ' answer waiting on you' : ' answers waiting on you'), sub: 'Already shown in For you — tap to open one', agent: 'Staffmor', seatId: null, itemId: first.id, act: 'open', rev, score: 0, why: ['count only: no agent work to suggest'] });
  }
  ranked.push({ id: ASK_ID, kind: 'ask', line: ASK_LINE, sub: 'He reads what the team finished and what is still open, and answers here.', agent: 'Staffmor', seatId: null, itemId: null, act: 'ask', rev: '', score: -1, why: ['pinned, optional, never automatic'], disabled: !canAsk });
  return ranked;
}
