
export function isMsgId(id) {
  return typeof id === 'string' && /^msg_[a-z2-7]{20}$/.test(id);
}

export function resolveAnsweringId({ answering, root, candidate, channelId } = {}) {
  if (!root || !isMsgId(answering) || !candidate) return null;
  if (candidate.retracted_at || candidate.retractedAt) return null;
  const candChan = candidate.channel_id ?? candidate.channelId;
  if (channelId && candChan !== channelId) return null;
  const candReplyTo = candidate.reply_to ?? candidate.replyTo ?? null;
  if (candidate.id !== root.id && candReplyTo !== root.id) return null;
  return candidate.id;
}

export function leadingMentionName(text) {
  const m = /^\s*@([A-Za-z][A-Za-z0-9._-]*)/.exec(String(text || ''));
  if (!m) return null;
  const handle = m[1].replace(/[.,:;!?]+$/, '');
  return handle || null;
}

export function authorMatchesHandle(row, handle, { nameOf = null, namesOf = null } = {}) {
  if (!row || !handle) return false;
  const target = String(handle).trim().toLowerCase();
  if (!target) return false;
  const rawNames = typeof namesOf === 'function'
    ? namesOf(row)
    : typeof nameOf === 'function'
      ? [nameOf(row)]
      : [];
  const list = Array.isArray(rawNames) ? rawNames : [rawNames];
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const full = raw.trim().toLowerCase();
    if (!full) continue;
    if (full === target) return true;
    if (full.replace(/\s+/g, '') === target) return true;
    if (full.replace(/[.\s]+/g, '') === target) return true;
    const words = full.replace(/\./g, '').split(/\s+/).filter(Boolean);
    if (words[0] === target) return true;
    if (words[0] === 'dr' && words[1] === target) return true;
    if (words.length > 1 && words[words.length - 1] === target) return true;
  }
  return false;
}

function isEarlierRow(x, ref, xIdx, refIdx) {
  if (Number.isFinite(x.seq) && Number.isFinite(ref.seq)) return x.seq < ref.seq;
  if (x.createdAt && ref.createdAt) {
    const tx = Date.parse(x.createdAt);
    const tr = Date.parse(ref.createdAt);
    if (Number.isFinite(tx) && Number.isFinite(tr) && tx !== tr) return tx < tr;
  }
  return refIdx >= 0 && xIdx >= 0 && xIdx < refIdx;
}

function isLaterRow(a, b, aIdx, bIdx) {
  if (Number.isFinite(a.seq) && Number.isFinite(b.seq) && a.seq !== b.seq) return a.seq > b.seq;
  if (a.createdAt && b.createdAt) {
    const ta = Date.parse(a.createdAt);
    const tb = Date.parse(b.createdAt);
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta > tb;
  }
  return aIdx > bIdx;
}

export function resolveReplyTarget(m, { byId = null, messages = null, nameOf = null, namesOf = null } = {}) {
  if (!m || !m.replyTo) return null;
  const lookup = byId instanceof Map ? byId : new Map((messages || []).map((x) => [x.id, x]));
  const list = messages ? [...messages] : [...lookup.values()];
  const root = lookup.get(m.replyTo) || null;

  const ansId = m.context && typeof m.context.answering === 'string' ? m.context.answering : null;
  if (ansId) {
    const cand = lookup.get(ansId) || null;
    if (
      cand &&
      cand.id !== m.id &&
      !(cand.retractedAt || cand.retracted_at) &&
      (cand.id === m.replyTo || cand.replyTo === m.replyTo) &&
      (!m.channelId || !cand.channelId || cand.channelId === m.channelId)
    ) {
      return cand;
    }
    return root;
  }

  const handle = leadingMentionName(m.text);
  if (handle && !(root && authorMatchesHandle(root, handle, { nameOf, namesOf }))) {
    const directIdx = list.indexOf(m);
    const mIdx = directIdx >= 0 ? directIdx : list.findIndex((x) => x && x.id === m.id);
    let best = null;
    let bestIdx = -1;
    for (let i = 0; i < list.length; i++) {
      const x = list[i];
      if (!x || x.id === m.id || x.kind === 'note' || x.retractedAt || x.retracted_at) continue;
      if (x.id !== m.replyTo && x.replyTo !== m.replyTo) continue;
      if (m.channelId && x.channelId && x.channelId !== m.channelId) continue;
      if (!isEarlierRow(x, m, i, mIdx)) continue;
      if (!authorMatchesHandle(x, handle, { nameOf, namesOf })) continue;
      if (!best || isLaterRow(x, best, i, bestIdx)) {
        best = x;
        bestIdx = i;
      }
    }
    if (best) return best;
  }

  return root;
}
