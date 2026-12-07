import { resolveReplyTarget } from './reply-target.mjs';

export function nestDmThreadReplies(rows, repliesByRoot) {
  const byRoot = repliesByRoot instanceof Map ? repliesByRoot : new Map(Object.entries(repliesByRoot || {}));
  if (!byRoot.size) return rows.slice();
  const rootIds = new Set(rows.map((m) => m.id));
  const hasOwnReplies = (id) => rootIds.has(id) && (byRoot.get(id) || []).some((r) => r && r.id !== id);
  const moved = new Set();
  for (const [rootId, list] of byRoot) {
    if (!rootIds.has(rootId)) continue;
    for (const r of list || []) {
      if (!r || !r.id || r.id === rootId || hasOwnReplies(r.id)) continue;
      moved.add(r.id);
    }
  }
  const out = [];
  for (const m of rows) {
    if (moved.has(m.id) && !(byRoot.get(m.id) || []).some((r) => r && r.id !== m.id)) continue;
    out.push(m);
    const list = (byRoot.get(m.id) || []).toSorted((a, b) => (a.seq || 0) - (b.seq || 0));
    const seen = new Set();
    for (const r of list) {
      if (!r || !r.id || r.id === m.id || hasOwnReplies(r.id) || seen.has(r.id)) continue;
      seen.add(r.id);
      out.push(r.dmThreadRoot === m.id ? r : { ...r, dmThreadRoot: m.id });
    }
  }
  return out;
}

const msgIdOf = (x) => (typeof x === 'string' ? x : x && typeof x.id === 'string' ? x.id : null);

export function dmThreadRefreshRootIds(visibleRoots, extraRoots = [], cap = 200) {
  const visible = [];
  const visSeen = new Set();
  for (const item of visibleRoots || []) {
    const id = msgIdOf(item);
    if (!id || visSeen.has(id)) continue;
    visSeen.add(id);
    visible.push(id);
  }
  const cappedVisible = visible.length > cap ? visible.slice(-cap) : visible;
  const keptSet = new Set(cappedVisible);
  const extra = [];
  const extraSeen = new Set();
  for (const item of extraRoots || []) {
    const id = msgIdOf(item);
    if (!id || keptSet.has(id) || extraSeen.has(id)) continue;
    extraSeen.add(id);
    extra.push(id);
  }
  const room = Math.max(0, cap - cappedVisible.length);
  const keptExtra = room === 0 ? [] : extra.length > room ? extra.slice(-room) : extra;
  return [...cappedVisible, ...keptExtra];
}

export function buildDmThreadRequest({
  found = [],
  extraRoots = [],
  channelId = null,
  loadedDm = null,
  stateChannelId = null,
  maxSeq = 0,
  seat = null,
  cap = 200,
} = {}) {
  const firstLoad = loadedDm !== channelId;
  const includedExtra = !firstLoad && stateChannelId === channelId ? extraRoots : [];
  const rootIds = dmThreadRefreshRootIds(found, includedExtra, cap);
  const sinceSeq = firstLoad ? 0 : (Number.isSafeInteger(maxSeq) && maxSeq >= 0 ? maxSeq : 0);
  const params = {
    roots: rootIds.join(','),
    sinceSeq: String(sinceSeq),
    seatRoots: firstLoad ? '1' : '0',
  };
  if (seat) params.seat = seat;
  return { firstLoad, rootIds, sinceSeq, params };
}

export function selectDmOfficeRows(
  rows,
  {
    isAgent,
    toAgent,
    ownRow,
    namesOf = null,
    needs = new Set(),
    answered = new Set(),
    once = new Set(),
    machineBooking = () => false,
    noiseRe = null,
  } = {},
) {
  const list = Array.isArray(rows) ? rows : [];
  const eligible = (m) =>
    Boolean(m) &&
    !machineBooking(m) &&
    m.kind !== 'note' &&
    !(noiseRe && noiseRe.test(String(m.text || '')));
  const byId = new Map(list.map((m) => [m.id, m]));
  const ownerRootsWithReply = new Set();
  const agentRepliesToOwner = new Set();

  for (const m of list) {
    if (!eligible(m) || !isAgent(m) || (m.kind !== 'message' && m.kind !== 'report') || !m.replyTo) continue;
    const threadRoot = byId.get(m.replyTo) || null;
    if (threadRoot && ownRow(threadRoot)) {
      ownerRootsWithReply.add(threadRoot.id);
      agentRepliesToOwner.add(m.id);
      continue;
    }
    const ans = resolveReplyTarget(m, { byId, messages: list, namesOf });
    if (ans && ownRow(ans)) {
      ownerRootsWithReply.add(ans.id);
      agentRepliesToOwner.add(m.id);
    }
  }

  const toHim = (m) =>
    m.replyToMine === true ||
    m.namesMe === true ||
    Boolean(m.replyTo && byId.has(m.replyTo) && ownRow(byId.get(m.replyTo))) ||
    needs.has(m.id) ||
    answered.has(m.id) ||
    once.has(m.id) ||
    agentRepliesToOwner.has(m.id);

  return list.filter((m) =>
    eligible(m) &&
    (ownRow(m)
      ? toAgent(m) || ownerRootsWithReply.has(m.id)
      : isAgent(m) && (m.kind === 'message' || m.kind === 'report') && toHim(m)),
  );
}

export function selectDmExtraRoots(
  dataRoots,
  {
    visibleIds = [],
    repliesByRoot = {},
    officeRows = [],
    isAgent,
    toAgent,
    ownRow,
    needs = new Set(),
  } = {},
) {
  const vis = new Set(visibleIds || []);
  const byId = new Map([...(officeRows || []), ...(dataRoots || [])].map((m) => [m.id, m]));
  const toHim = (m) => Boolean(m.replyTo && byId.has(m.replyTo) && ownRow(byId.get(m.replyTo))) || needs.has(m.id);
  return (dataRoots || []).filter((m) => {
    if (!m || vis.has(m.id)) return false;
    if (ownRow(m)) return toAgent(m) || (repliesByRoot[m.id] || []).some(isAgent);
    return isAgent(m) && (m.kind === 'message' || m.kind === 'report') && toHim(m);
  });
}

export function selectDmThreadRepliesForAnchor({
  anchor,
  threadMessages = [],
  sinceSeq = 0,
  namesOf = null,
  ownRow,
  isAgent,
  machineBooking = () => false,
  noiseRe = null,
  stopAtAnchorIds = null,
} = {}) {
  if (!anchor || !anchor.id) return [];
  const ordered = (threadMessages || []).toSorted((a, b) => (a.seq || 0) - (b.seq || 0));
  const byId = new Map(ordered.map((m) => [m.id, m]));
  const subAnchorIds = new Set([anchor.id]);
  const agentReplyIds = new Set();
  const stop = stopAtAnchorIds instanceof Set ? stopAtAnchorIds : new Set(stopAtAnchorIds || []);
  const out = [];

  for (const r of ordered) {
    if (!r || r.id === anchor.id || (r.seq || 0) <= (anchor.seq || 0)) continue;
    if (stop.has(r.id)) continue;
    if (r.kind === 'note' || machineBooking(r) || (noiseRe && noiseRe.test(String(r.text || '')))) continue;
    const target = resolveReplyTarget(r, { byId, messages: ordered, namesOf });
    if (isAgent(r) && (r.kind === 'message' || r.kind === 'report') && target && subAnchorIds.has(target.id)) {
      agentReplyIds.add(r.id);
      if ((r.seq || 0) > sinceSeq) out.push(r);
    } else if (ownRow(r) && (r.kind === 'message' || r.kind === 'report') && target && (subAnchorIds.has(target.id) || agentReplyIds.has(target.id))) {
      subAnchorIds.add(r.id);
      if ((r.seq || 0) > sinceSeq) out.push(r);
    }
  }
  return out;
}
