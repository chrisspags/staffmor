
const STOP = new Set(
  ('about after again also because been before being both could does doing done each every first from have here into just like make more most much need next only other over please same should some such than that their them then there these they this those today very want week what when where which while will with would your focus priority priorities prioritize prioritise right now not').split(' '),
);
const words = (text) => new Set((String(text).toLowerCase().match(/[a-z0-9][a-z0-9'-]{3,}/g) || []).filter((w) => !STOP.has(w)));
const quoted = (text) => {
  const m = /[“"]([^”"]{3,})[”"]/.exec(text);
  return m ? m[1].toLowerCase() : null;
};

export function prioritySignals(preferences) {
  const direct = (preferences || []).filter((p) => p.confidence === 'direct');
  const pick = (re) => direct.filter((p) => re.test(p.text.trim())).map((p) => ({ id: p.id, text: p.text, words: words(p.text), quoted: quoted(p.text) }));
  return { focus: pick(/^(focus on|priority:|prioriti[sz]e)\b/i), notPriority: pick(/^not a priority\b/i) };
}

export function focusOf(signals, text) {
  const w = words(text);
  return signals.focus.find((s) => [...s.words].some((x) => w.has(x))) || null;
}
export function demotionOf(signals, text) {
  const lower = String(text).toLowerCase();
  const w = words(text);
  return signals.notPriority.find((s) => (s.quoted ? lower.includes(s.quoted) : s.words.size > 0 && [...s.words].every((x) => w.has(x)))) || null;
}

const excerpt = (text, n = 140) => {
  const t = String(text).replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
const quoteOf = (s) => '“' + excerpt(s.text, 80) + '”';
const isNew = (i) => !i.seenRev || i.updatedAt > i.seenRev;

export function mattersNow({ overview, signals, dismissed = new Map(), limit = 5 }) {
  const out = [];
  const add = (i, kind, base, reason) => {
    const text = i.task + ' ' + (i.channel || '');
    const focus = focusOf(signals, text);
    const demoted = demotionOf(signals, text);
    const reasons = [reason];
    if (focus) reasons.push('Matches your priority ' + quoteOf(focus));
    if (demoted) reasons.push('You marked this not a priority');
    out.push({
      key: 'item:' + i.id,
      situation: i.state + '@' + i.updatedAt,
      kind,
      itemId: i.id,
      channelId: i.channelId,
      title: excerpt(i.task, 120),
      who: i.assignee ? i.assignee.name : 'Your team',
      reason: reasons.join(' · '),
      at: i.updatedAt,
      score: base + (focus ? 30 : 0) - (demoted ? 60 : 0),
    });
  };
  for (const i of overview.needsOwner) add(i, 'decision', 100, 'Waiting on your answer');
  for (const i of overview.results) {
    if (!isNew(i)) continue;
    if (i.state === 'failed') add(i, 'failed', 80, "Couldn't be finished");
    else add(i, 'finished', 50, 'Finished since you looked');
  }
  for (const i of overview.inProgress) {
    if (i.state === 'simulated') continue;
    if (focusOf(signals, i.task + ' ' + (i.channel || ''))) add(i, 'working', 40, i.state === 'waiting-for-assistant' ? 'Waiting for your AI app to pick it up' : 'In progress');
  }
  return out
    .filter((m) => dismissed.get(m.key) !== m.situation)
    .sort((a, b) => b.score - a.score || (a.kind === 'decision' && b.kind === 'decision' ? (a.at < b.at ? -1 : 1) : a.at < b.at ? 1 : -1))
    .slice(0, limit);
}

export function nextStep({ matters, readiness, working }) {
  const top = matters[0];
  if (top && top.kind === 'decision') return { text: 'Answer: ' + top.title, reason: top.reason, itemId: top.itemId, channelId: top.channelId };
  if (top && top.kind === 'failed') return { text: 'See why this stopped: ' + top.title, reason: top.reason, itemId: top.itemId, channelId: top.channelId };
  if (!working) return { text: 'Activate this office so your AI app can pick up work.', reason: 'The office is in preview', itemId: null, channelId: null };
  if (readiness.staffmor.state === 'waiting') return { text: 'Open Claude Code or Codex in this office’s folder and say “Check Staffmor for work.”', reason: 'Staffmor hasn’t started yet', itemId: null, channelId: null };
  if (top) return { text: (top.kind === 'finished' ? 'Review: ' : 'Continue: ') + top.title, reason: top.reason, itemId: top.itemId, channelId: top.channelId, key: top.key, situation: top.situation };
  return { text: 'Give your team a new job when you’re ready.', reason: 'Nothing is waiting on you', itemId: null, channelId: null };
}

const NEXT = {
  'needs-owner': 'Your answer',
  'waiting-for-assistant': 'Waiting for your AI app to pick it up',
  working: 'Being worked on',
  simulated: 'Routing check only (simulator)',
};

export function ongoingWork({ overview, signals, dismissed = new Map() }) {
  return [...overview.needsOwner, ...overview.inProgress]
    .filter((i) => dismissed.get('item:' + i.id) !== i.state + '@' + i.updatedAt)
    .map((i) => {
      const text = i.task + ' ' + (i.channel || '');
      const focus = focusOf(signals, text);
      const demoted = demotionOf(signals, text);
      return {
        key: 'item:' + i.id,
        situation: i.state + '@' + i.updatedAt,
        itemId: i.id,
        channelId: i.channelId,
        channel: i.channel,
        title: excerpt(i.task, 120),
        state: i.state,
        next: NEXT[i.state] || i.state,
        holder: i.assignee ? i.assignee.name : 'Your team',
        app: i.claim && !i.claim.expired ? i.claim.via : null,
        latest: i.lastReport ? { text: excerpt(i.lastReport.text), via: i.lastReport.via, at: i.lastReport.createdAt } : null,
        updatedAt: i.updatedAt,
        priority: focus ? 'Matches your priority ' + quoteOf(focus) : demoted ? 'You marked this not a priority' : null,
        rank: (i.state === 'needs-owner' ? 100 : 0) + (focus ? 30 : 0) - (demoted ? 60 : 0),
      };
    })
    .sort((a, b) => b.rank - a.rank || (a.updatedAt < b.updatedAt ? 1 : -1));
}

export const isBetween = (c) => c.kind !== 'direct' && c.conversation === true && Array.isArray(c.seatIds);
export function railRows(channels) {
  const staffmorChat = channels.find((c) => c.kind === 'direct' && c.staffmor) || null;
  const rows = channels.filter((c) => c !== staffmorChat && !isBetween(c));
  return { pins: new Set(rows.map((c) => c.id)), others: new Set(rows.map((c) => c.id)) };
}

export function chatList({ channels, seats = [], states, prefs, settings, overview, signals, lastSeq, latest = new Map() }) {
  const pref = new Map(prefs.map((p) => [p.channelId, p]));
  const unread = new Map(states.map((s) => [s.channelId, s.unread]));
  const lastRead = new Map(states.map(s=>[s.channelId,s.lastReadSeq]));
  const open = new Map();
  for (const i of [...overview.needsOwner, ...overview.inProgress]) {
    if (!open.has(i.channelId)) open.set(i.channelId, []);
    open.get(i.channelId).push(i);
  }
  const idx = new Map(channels.map((c, i) => [c.id, i]));
  const seqOf = (id) => (lastSeq && id ? lastSeq.get(id) || 0 : 0);
  const row = (c) => ({ channelId: c.id, name: c.name, purpose: c.purpose || '', unread: unread.get(c.id) || 0, lastReadSeq:lastRead.get(c.id)||0, lastSeq: seqOf(c.id), kind: c.kind || 'room', seatId: c.seatId || null, staffmor: Boolean(c.staffmor) });
  const staffmorChat = channels.find((c) => c.kind === 'direct' && c.staffmor) || null;
  const between = isBetween;
  const seatName = new Map(seats.map((x) => [x.id, x.name]));
  const conversationsOf = (seatId) =>
    channels
      .filter((c) => between(c) && c.seatIds.includes(seatId))
      .map((c) => ({ channelId: c.id, name: c.name, participants: c.seatIds.map((id) => seatName.get(id) || 'Former agent'), unread: unread.get(c.id) || 0, lastReadSeq:lastRead.get(c.id)||0, lastSeq:seqOf(c.id), last: latest.get(c.id) || null }))
      .sort((a, b) => (b.last ? b.last.seq : 0) - (a.last ? a.last.seq : 0));
  const pinned = channels
    .filter((c) => c !== staffmorChat && !between(c) && pref.get(c.id)?.pinned)
    .filter((c) => !(c.kind === 'direct' && c.seatId && !seatName.has(c.seatId)))  
    .sort((a, b) => pref.get(a.id).position - pref.get(b.id).position)
    .map((c) => (c.kind === 'direct' && c.seatId ? { ...row(c), conversations: conversationsOf(c.seatId) } : row(c)));
  const rest = channels.filter((c) => c !== staffmorChat && !between(c) && !pref.get(c.id)?.pinned && c.kind !== 'direct');
  const directOf = new Map(channels.filter((c) => c.kind === 'direct' && c.seatId).map((c) => [c.seatId, c]));
  const team = seats
    .filter((x) => !(directOf.has(x.id) && pref.get(directOf.get(x.id).id)?.pinned))
    .map((x) => {
      const c = directOf.get(x.id);
      return { seatId: x.id, name: x.name, job: x.job, platform: x.platform, channelId: c ? c.id : null, unread: c ? unread.get(c.id) || 0 : 0, lastReadSeq:c?lastRead.get(c.id)||0:0, lastSeq: c ? seqOf(c.id) : 0, kind: 'direct', conversations: conversationsOf(x.id) };
    }).sort((a,b)=>{const pos=id=>pref.get(id)?.position??Infinity;return pos(a.channelId)-pos(b.channelId);});
  let others;
  if (settings.chatOrder === 'manual') {
    const pos = (c) => (pref.get(c.id) && pref.get(c.id).position != null ? pref.get(c.id).position : Infinity);
    others = rest.slice().sort((a, b) => pos(a) - pos(b) || idx.get(a.id) - idx.get(b.id)).map(row);
  } else {
    others = rest
      .map((c) => {
        const items = open.get(c.id) || [];
        const asks = items.filter((i) => i.state === 'needs-owner').length;
        const text = c.name + ' ' + (c.purpose || '') + ' ' + items.map((i) => i.task).join(' ');
        const focus = focusOf(signals, text);
        const demoted = demotionOf(signals, text);
        const u = unread.get(c.id) || 0;
        const reason = asks ? (asks === 1 ? 'Waiting on your answer' : asks + ' questions waiting on you') : focus ? 'Matches your priority ' + quoteOf(focus) : items.length ? 'Work in progress' : u ? u + ' unread' : null;
        return { ...row(c), reason, score: asks * 100 + (focus ? 50 : 0) + (items.length ? 20 : 0) + (u ? 10 : 0) - (demoted ? 60 : 0), last: lastSeq.get(c.id) || 0, position: idx.get(c.id) };
      })
      .sort((a, b) => b.score - a.score || b.last - a.last || a.position - b.position)
      .map(({ score, last, position, ...r }) => r);
  }
  const agentConversations = Object.fromEntries(seats.map((x) => [x.id, conversationsOf(x.id)]));
  return { mode: settings.chatOrder, collapsed: settings.teamCollapsed, staffmor: staffmorChat ? row(staffmorChat) : null, pinned, others, team, agentConversations };
}
