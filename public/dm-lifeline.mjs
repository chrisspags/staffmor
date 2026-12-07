import { resolveReplyTarget, leadingMentionName, authorMatchesHandle } from './reply-target.mjs';
import { firstWords } from './dm-where.mjs';

const ROUTE_RECEIPT_RE = /^\s*(?:\S+ (?:turn (?:started|ended)|work queued)\b|completed:\s*no new verified milestone)/i;
const MACHINE_BOOKING_RE = /^\s*(?:Booked|Cleared|Checked in)\b/i;

function isMachineBooking(m) {
  return Boolean(m && (m.machineBooking === true || (m.kind === 'note' && MACHINE_BOOKING_RE.test(String(m.text || '')))));
}

function isWorkingReceipt(m) {
  return /^connector-working-/.test(String(m?.clientId || ''));
}

function isEligibleMessage(m) {
  if (!m || !m.id || m.retractedAt || m.retracted_at) return false;
  if (m.kind === 'note' || m.author === 'simulator') return false;
  if (isMachineBooking(m) || isWorkingReceipt(m)) return false;
  if (ROUTE_RECEIPT_RE.test(String(m.text || ''))) return false;
  return true;
}

function normalizeHandle(s) {
  return String(s || '').trim().toLowerCase();
}

function buildHandleSet(names) {
  const out = new Set();
  for (const raw of names || []) {
    const full = normalizeHandle(raw);
    if (!full) continue;
    out.add(full);
    out.add(full.replace(/\s+/g, ''));
    out.add(full.replace(/[.\s]+/g, ''));
    const words = full.replace(/\./g, '').split(/\s+/).filter(Boolean);
    if (words[0] && words[0] !== 'dr') out.add(words[0]);
    if (words[0] === 'dr' && words[1]) out.add(words[1]);
    if (words.length > 1) out.add(words[words.length - 1]);
  }
  return out;
}

function mentionsHandleInText(text, handleSet) {
  if (!text || !handleSet || !handleSet.size) return false;
  const src = String(text);
  const re = /(^|[\s([{"'.,:;!?])@([A-Za-z][A-Za-z0-9._-]*)/g;
  let match;
  while ((match = re.exec(src)) !== null) {
    const afterAt = match.index + match[1].length + 1 + match[2].length;
    const nextChar = src[afterAt] || '';
    if (nextChar === '@' || nextChar === '/') continue;
    const token = match[2].replace(/[.,:;!?]+$/, '').toLowerCase();
    if (token && handleSet.has(token)) return true;
  }
  return false;
}

export function compareLifelineKey(a, b) {
  const ta = Date.parse(a?.at || '') || 0;
  const tb = Date.parse(b?.at || '') || 0;
  if (ta !== tb) return ta - tb;
  const ia = String(a?.id || '');
  const ib = String(b?.id || '');
  return ia < ib ? -1 : ia > ib ? 1 : 0;
}

export function lifelineRowWins(prev, prevSeq, next, nextSeq) {
  if (!prev) return true;
  if (!next) return false;
  const pc = Date.parse(prev.clearedAt || prev.changeAt || '') || 0;
  const nc = Date.parse(next.clearedAt || next.changeAt || '') || 0;
  if (pc !== nc) return nc > pc;
  if (Number.isSafeInteger(prevSeq) && Number.isSafeInteger(nextSeq) && nextSeq < prevSeq) return false;
  return true;
}

export function encodeLifelineCursor(row) {
  if (!row || !row.at || !row.id) return null;
  return String(row.at) + '|' + String(row.id);
}

export function parseLifelineCursor(before) {
  if (before == null || before === '') return null;
  if (typeof before === 'number') {
    if (!Number.isFinite(before)) return null;
    return { at: new Date(before).toISOString(), id: null, atMs: before };
  }
  const s = String(before);
  const pipe = s.indexOf('|');
  if (pipe >= 0) {
    const at = s.slice(0, pipe);
    const id = s.slice(pipe + 1);
    const ms = Date.parse(at);
    if (!Number.isFinite(ms) || !id) return null;
    return { at: new Date(ms).toISOString(), id, atMs: ms };
  }
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return null;
  return { at: new Date(ms).toISOString(), id: null, atMs: ms };
}

export function isBeforeLifelineCursor(row, cursor) {
  const c = cursor && typeof cursor === 'object' && 'atMs' in cursor ? cursor : parseLifelineCursor(cursor);
  if (!c || !row) return true;
  if (c.id == null) {
    const ms = Date.parse(row.at);
    return Number.isFinite(ms) ? ms < c.atMs : String(row.at) < c.at;
  }
  return compareLifelineKey(row, { at: c.at, id: c.id }) < 0;
}

export function ownerItemChangeAt(item) {
  if (!item) return null;
  return item.clearedAt || item.cleared_at || item.createdAt || item.created_at || null;
}

export function ownerItemChangedSince(item, { sinceSeq = 0, sinceCreatedAt = null } = {}) {
  if (!item || !(sinceSeq > 0)) return false;
  if (Number.isSafeInteger(item.changeSeq)) return item.changeSeq > sinceSeq;
  if (!sinceCreatedAt) return false;
  const sinceMs = Date.parse(sinceCreatedAt);
  if (!Number.isFinite(sinceMs)) return false;
  const created = item.createdAt || item.created_at;
  const cleared = item.clearedAt || item.cleared_at;
  return Boolean((created && Date.parse(created) > sinceMs) || (cleared && Date.parse(cleared) > sinceMs));
}

export function lifelineHref({ orgId, channelId, messageId, threadRootId = null, kind = 'post', officeChannelId = null } = {}) {
  if (!orgId) return null;
  const base = '#/org/' + encodeURIComponent(orgId);
  if (kind === 'approve') {
    return officeChannelId ? base + '/channel/' + encodeURIComponent(officeChannelId) : base + '/inbox';
  }
  if (!channelId) return null;
  const chan = base + '/channel/' + encodeURIComponent(channelId);
  if (!messageId) return chan;
  if (threadRootId) return chan + '/thread/' + encodeURIComponent(threadRootId) + '/' + encodeURIComponent(messageId);
  return chan + '/' + encodeURIComponent(messageId);
}

function resolveSelfId(seatId) {
  return !seatId || seatId === 'staffmor' ? 'staffmor' : seatId;
}

function isStaffmorSelf(selfId) {
  return selfId === 'staffmor';
}

function isSelfAuthor(m, selfId) {
  if (!m) return false;
  if (isStaffmorSelf(selfId)) {
    return (m.author === 'staffmor' && !m.intake) || (m.author === 'assistant' && !m.speakerSeatId);
  }
  return m.author === 'assistant' && m.speakerSeatId === selfId;
}

function isAgentAuthor(m) {
  if (!m) return false;
  if (m.author === 'assistant') return true;
  return m.author === 'staffmor' && !m.intake;
}

function speakerNameOf(m, seatsMap, membersMap, ownerId) {
  if (!m) return '';
  if (m.author === 'owner') {
    const mid = m.memberId || ownerId;
    if (!mid || (ownerId && mid === ownerId)) return 'You';
    return membersMap.get(mid)?.name || 'Teammate';
  }
  if (m.author === 'staffmor') return m.intake?.name || 'Staffmor';
  if (m.author === 'assistant') {
    if (!m.speakerSeatId) return 'Staffmor';
    return m.speakerName || seatsMap.get(m.speakerSeatId)?.name || 'Former agent';
  }
  return 'Simulator';
}

function channelParticipants(ch) {
  if (!ch) return [];
  if (Array.isArray(ch.participants)) return ch.participants;
  if (Array.isArray(ch.participantIds)) return ch.participantIds;
  return [];
}

function a2aHasSelf(ch, selfId) {
  if (!ch || !ch.conversation) return false;
  const parts = channelParticipants(ch);
  return parts.some((p) =>
    p && (isStaffmorSelf(selfId) ? p.kind === 'staffmor' : p.kind === 'seat' && p.id === selfId),
  );
}

function whereLabel({ channel, threadRootId, selfId, seatsMap, membersMap }) {
  if (!channel) return threadRootId ? 'Office · thread' : 'Office';
  if (channel.conversation) {
    const others = channelParticipants(channel)
      .filter((p) => p && !(isStaffmorSelf(selfId) ? p.kind === 'staffmor' : p.kind === 'seat' && p.id === selfId))
      .map((p) => (p.kind === 'staffmor' ? 'Staffmor' : p.kind === 'seat' ? (seatsMap.get(p.id)?.name || 'Agent') : (membersMap.get(p.id)?.name || 'Owner')));
    if (others.length) return 'DM · ' + others.join(', ');
    return channel.title || channel.name || 'DM';
  }
  if (channel.kind === 'direct') return 'DM';
  const base = channel.name === 'general' ? 'Office' : '#' + (channel.name || 'room');
  return threadRootId ? base + ' · thread' : base;
}

function thoughtText(l) {
  if (!l || l.kind === 'result') return '';
  if (l.kind === 'tool') return String(l.tool || 'Tool') + (l.target ? ' · ' + l.target : '');
  if (l.kind === 'text' || l.kind === 'thinking') return String(l.text || '').trim();
  return '';
}

function messageTargetLabel(m, selfHandles, seatsMap, where) {
  if (m.toStaffmor) return 'Staffmor';
  if (m.assigneeId && seatsMap.has(m.assigneeId)) return seatsMap.get(m.assigneeId).name;
  const firstRecipient = Array.isArray(m.recipients) ? m.recipients.find((r) => r && (r.name || r.seatId || r.staffmor)) : null;
  if (firstRecipient) {
    if (firstRecipient.staffmor) return 'Staffmor';
    if (firstRecipient.name) return firstRecipient.name;
    if (firstRecipient.seatId && seatsMap.has(firstRecipient.seatId)) return seatsMap.get(firstRecipient.seatId).name;
  }
  const lead = leadingMentionName(m.text);
  if (lead && !selfHandles.has(lead.toLowerCase())) return lead;
  return where;
}

function targetsSelf(m, { selfId, selfHandles, threadMap, byId, namesOf }) {
  if (!m) return false;
  if (isStaffmorSelf(selfId)) {
    if (m.toStaffmor === true) return true;
    if (Array.isArray(m.recipients) && m.recipients.some((r) => r && r.staffmor === true)) return true;
  } else {
    if (m.assigneeId === selfId) return true;
    if (Array.isArray(m.recipients) && m.recipients.some((r) => r && r.seatId === selfId)) return true;
  }
  if (mentionsHandleInText(m.text, selfHandles)) return true;

  const ansId = m.context && typeof m.context.answering === 'string' ? m.context.answering : null;
  if (m.replyTo) {
    const threadMsgs = threadMap.get(m.replyTo) || [];
    const target = resolveReplyTarget(m, { byId, messages: threadMsgs, namesOf });
    if (ansId) {
      if (target && isSelfAuthor(target, selfId)) return true;
      return false;
    }
    const lead = leadingMentionName(m.text);
    if (lead) {
      if (selfHandles.has(lead.toLowerCase())) return true;
      if (!(target && target.id !== m.replyTo && isSelfAuthor(target, selfId))) return false;
    } else if (target && isSelfAuthor(target, selfId)) {
      return true;
    }
  }

  const noticed = isStaffmorSelf(selfId)
    ? Boolean(m.noticedStaffmor)
    : Array.isArray(m.noticedSeatIds) && m.noticedSeatIds.includes(selfId);
  if (noticed) {
    const lead = leadingMentionName(m.text);
    if (!lead || selfHandles.has(lead.toLowerCase())) return true;
  }
  return false;
}

export function lifelineRows({
  seatId = null,
  ownerId = null,
  orgId = 'org',
  dmChannelId = null,
  officeChannelId = null,
  dmMessages = [],
  officeMessages = [],
  ownerItems = [],
  thoughts = [],
  channels = [],
  seats = [],
  members = [],
} = {}) {
  const selfId = resolveSelfId(seatId);
  const channelsMap = new Map((channels || []).filter(Boolean).map((c) => [c.id, c]));
  const seatsMap = new Map((seats || []).filter(Boolean).map((s) => [s.id, s]));
  const membersMap = new Map((members || []).filter(Boolean).map((m) => [m.id, m]));

  const selfSeat = isStaffmorSelf(selfId) ? { id: 'staffmor', name: 'Staffmor' } : seatsMap.get(selfId);
  const selfName = selfSeat?.name || (isStaffmorSelf(selfId) ? 'Staffmor' : 'Agent');
  const selfHandles = buildHandleSet([selfName]);

  const resolvedDmChannelId = dmChannelId || (channels || []).find((c) => c && c.kind === 'direct' && (isStaffmorSelf(selfId) ? c.staffmor || !c.seatId : c.seatId === selfId))?.id || dmMessages?.[0]?.channelId || null;
  const resolvedOfficeChannelId = officeChannelId || (channels || []).find((c) => c && c.kind === 'room' && !c.conversation && c.name === 'general')?.id || (channels || []).find((c) => c && c.kind === 'room' && !c.conversation)?.id || null;

  const a2aSelfChannels = new Set();
  for (const c of channels || []) {
    if (a2aHasSelf(c, selfId)) a2aSelfChannels.add(c.id);
  }

  const eligibleOffice = (officeMessages || []).filter(isEligibleMessage);
  const allById = new Map((officeMessages || []).filter((x) => x && x.id).map((x) => [x.id, x]));
  const byId = new Map();
  for (const m of eligibleOffice) byId.set(m.id, m);
  const threadMap = new Map();
  for (const m of byId.values()) {
    const tid = m.replyTo || m.id;
    let list = threadMap.get(tid);
    if (!list) {
      list = [];
      if (m.replyTo) {
        const root = byId.get(m.replyTo);
        if (root) list.push(root);
      }
      threadMap.set(tid, list);
    }
    if (list[0] === m) continue;
    list.push(m);
  }

  const namesOf = (r) => {
    if (!r) return [];
    if (r.author === 'owner') {
      const mid = r.memberId || ownerId;
      const nm = mid ? membersMap.get(mid)?.name : null;
      return nm ? [nm, 'the owner', 'Owner'] : ['the owner', 'Owner'];
    }
    if (r.author === 'staffmor') return ['Staffmor'];
    if (r.author === 'assistant') {
      if (!r.speakerSeatId) return ['Staffmor'];
      const nm = r.speakerName || seatsMap.get(r.speakerSeatId)?.name;
      return nm ? [nm] : [];
    }
    return [];
  };

  const rowsById = new Map();
  const putRow = (row) => {
    if (!row || !row.id || !row.at) return;
    if (!rowsById.has(row.id)) rowsById.set(row.id, row);
  };

  for (const m of dmMessages || []) {
    if (!isEligibleMessage(m)) continue;
    const isOwn = m.author === 'owner' && (!ownerId || !m.memberId || m.memberId === ownerId);
    const isSelf = isSelfAuthor(m, selfId);
    if (!isOwn && !isSelf) continue;
    const chId = m.channelId || resolvedDmChannelId;
    putRow({
      kind: 'dm',
      at: m.createdAt,
      id: m.id,
      channelId: chId,
      threadRootId: m.replyTo || null,
      from: isOwn ? 'You' : selfName,
      to: isOwn ? selfName : 'You',
      text: String(m.text || ''),
      href: lifelineHref({ orgId, channelId: chId, messageId: m.id, threadRootId: m.replyTo || null, kind: 'dm' }),
      where: 'DM',
      seq: m.seq ?? null,
      own: isOwn,
    });
  }

  for (const m of eligibleOffice) {
    if (resolvedDmChannelId && m.channelId === resolvedDmChannelId) continue;
    const ch = channelsMap.get(m.channelId) || null;
    const threadRootId = m.replyTo || null;
    const whereShort = whereLabel({ channel: ch, threadRootId, selfId, seatsMap, membersMap });
    const rootLead = threadRootId ? firstWords(allById.get(threadRootId)?.text) : '';
    const where = rootLead ? (whereShort.endsWith(' · thread') ? whereShort : whereShort + ' · thread') + ': ' + rootLead : whereShort;
    const href = lifelineHref({ orgId, channelId: m.channelId, messageId: m.id, threadRootId, kind: 'post' });

    if (isSelfAuthor(m, selfId)) {
      putRow({
        kind: 'post',
        at: m.createdAt,
        id: m.id,
        channelId: m.channelId,
        threadRootId,
        from: selfName,
        to: messageTargetLabel(m, selfHandles, seatsMap, whereShort),
        text: String(m.text || ''),
        href,
        where,
        seq: m.seq ?? null,
        own: false,
      });
      continue;
    }

    const isOwnerMsg = m.author === 'owner';
    if (!isAgentAuthor(m) && !isOwnerMsg) continue;
    const inA2a = !isOwnerMsg && Boolean(ch && ch.conversation && (a2aSelfChannels.has(ch.id) || a2aHasSelf(ch, selfId)));
    const incoming = inA2a || targetsSelf(m, { selfId, selfHandles, threadMap, byId, namesOf });
    if (!incoming) continue;

    putRow({
      kind: 'incoming',
      at: m.createdAt,
      id: m.id,
      channelId: m.channelId,
      threadRootId,
      from: speakerNameOf(m, seatsMap, membersMap, ownerId),
      to: selfName,
      text: String(m.text || ''),
      href,
      where,
      seq: m.seq ?? null,
      own: isOwnerMsg,
    });
  }

  for (const item of ownerItems || []) {
    if (!item || !item.id || item.check || item.is_check || item.kind === 'recovery') continue;
    const itemSeat = item.speakerSeatId ?? item.speaker_seat_id ?? null;
    if (isStaffmorSelf(selfId)) {
      if (itemSeat !== null && itemSeat !== 'staffmor') continue;
    } else if (itemSeat !== selfId) {
      continue;
    }
    const at = item.createdAt || item.created_at;
    if (!at) continue;
    const clearedBy = item.clearedBy ?? item.cleared_by ?? null;
    const approveTab = clearedBy === 'owner-approve' ? 'shipped' : 'foryou';
    const where = approveTab === 'shipped' ? 'Shipped' : 'For You';
    putRow({
      kind: 'approve',
      at,
      id: item.id,
      channelId: resolvedOfficeChannelId,
      threadRootId: null,
      from: selfName,
      to: 'Owner',
      text: String(item.text || ''),
      href: lifelineHref({ orgId, kind: 'approve', officeChannelId: resolvedOfficeChannelId }),
      where,
      seq: null,
      own: false,
      approveTab,
      clearedAt: item.clearedAt || item.cleared_at || null,
      clearedBy,
      changeSeq: Number.isSafeInteger(item.changeSeq) ? item.changeSeq : null,
      changeAt: ownerItemChangeAt(item),
    });
  }

  let lastThoughtAt = null;
  for (let i = 0; i < (thoughts || []).length; i++) {
    const l = thoughts[i];
    if (!l) continue;
    if (l.at && Number.isFinite(Date.parse(l.at))) lastThoughtAt = l.at;
    const text = thoughtText(l);
    if (!text) continue;
    const at = l.at || lastThoughtAt;
    if (!at) continue;
    const tid = l.id || ('th_' + selfId + '_' + (l.n ?? i));
    const isStep = l.kind === 'tool';
    putRow({
      kind: isStep ? 'step' : 'thought',
      at,
      id: tid,
      channelId: resolvedDmChannelId,
      threadRootId: null,
      from: selfName,
      to: null,
      text,
      href: null,
      where: isStep ? 'Step' : 'Thought',
      seq: null,
      own: false,
    });
  }

  return [...rowsById.values()].sort(compareLifelineKey);
}

export function lifelinePage({ limit = 40, before = null, sourceFloor = null, ...opts } = {}) {
  const cap = Math.max(1, Math.min(200, Math.trunc(Number(limit) || 40)));
  let all = lifelineRows(opts);
  if (before != null && before !== '') {
    const cursor = parseLifelineCursor(before);
    if (cursor) all = all.filter((r) => isBeforeLifelineCursor(r, cursor));
  }
  const floor = sourceFloor && sourceFloor.at && sourceFloor.id ? sourceFloor : null;
  if (floor) all = all.filter((r) => compareLifelineKey(r, floor) >= 0);
  const hasMore = all.length > cap || Boolean(floor);
  const rows = all.length > cap ? all.slice(-cap) : all;
  const oldest = rows.length ? rows[0] : floor;
  return {
    rows,
    hasMore,
    oldestAt: oldest ? oldest.at : null,
    oldestId: oldest ? oldest.id : null,
    oldestCursor: oldest ? encodeLifelineCursor(oldest) : null,
    newestAt: rows.length ? rows[rows.length - 1].at : null,
  };
}

export function lifelineDeltaPage({ limit = 40, sinceSeq = 0, completeSeq = null, globalMaxSeq = null, sinceCreatedAt = null, ...opts } = {}) {
  const cap = Math.max(1, Math.min(200, Math.trunc(Number(limit) || 40)));
  const gMax = Number.isSafeInteger(globalMaxSeq) ? globalMaxSeq : (Number.isSafeInteger(completeSeq) ? completeSeq : sinceSeq);
  const cSeq = Number.isSafeInteger(completeSeq) ? completeSeq : gMax;
  const all = lifelineRows(opts);
  const itemById = new Map((opts.ownerItems || []).filter(Boolean).map((i) => [i.id, i]));
  const seqEntries = [];
  const finalApproves = [];
  for (const r of all) {
    if (r.kind === 'approve') {
      const item = itemById.get(r.id) || r;
      if (sinceSeq > 0 && !ownerItemChangedSince(item, { sinceSeq, sinceCreatedAt })) continue;
      const eff = Number.isSafeInteger(item.changeSeq) ? item.changeSeq : (Number.isSafeInteger(r.changeSeq) ? r.changeSeq : null);
      if (eff != null) {
        if (eff > sinceSeq && eff <= cSeq) seqEntries.push({ row: r, effSeq: eff });
      } else {
        finalApproves.push(r);
      }
      continue;
    }
    if (r.seq != null && r.seq > sinceSeq && r.seq <= cSeq) seqEntries.push({ row: r, effSeq: r.seq });
  }
  seqEntries.sort((a, b) => (a.effSeq - b.effSeq) || compareLifelineKey(a.row, b.row));
  const taken = [];
  for (const e of seqEntries) {
    if (taken.length >= cap && e.effSeq !== taken[taken.length - 1].effSeq) break;
    taken.push(e);
  }
  const truncated = seqEntries.length > taken.length;
  const isFinal = !truncated && cSeq >= gMax;
  const rows = [...taken.map((e) => e.row), ...(isFinal ? finalApproves : [])].sort(compareLifelineKey);
  const hasMore = truncated || cSeq < gMax;
  const throughSeq = truncated ? taken[taken.length - 1].effSeq : (cSeq < gMax ? cSeq : Math.max(sinceSeq, gMax));
  return {
    rows,
    hasMore,
    throughSeq,
    oldestAt: rows.length ? rows[0].at : null,
    oldestId: rows.length ? rows[0].id : null,
    oldestCursor: rows.length ? encodeLifelineCursor(rows[0]) : null,
    newestAt: rows.length ? rows[rows.length - 1].at : null,
  };
}
