export function mergeHistory(existing, incoming, coverage = null) {
  const retained = coverage ? existing.filter(m => m.seq <= coverage.afterSeq || m.seq > coverage.throughSeq) : existing;
  const prior = new Map(existing.map(m => [m.id, m]));
  const byId = new Map(retained.map(m => [m.id, m]));
  for (const m of incoming) {
    const known = prior.get(m.id);
    byId.set(m.id, (known?.edited?.edits || 0) > (m.edited?.edits || 0) ? known : m);
  }
  return [...byId.values()].sort((a, b) => a.seq - b.seq);
}

export function arrivalMetadata(value, sinceSeq, observedThroughSeq = sinceSeq) {
  return value?.version === 1 && value.sinceSeq === sinceSeq && Number.isSafeInteger(value.throughSeq)
    && value.throughSeq >= Math.max(sinceSeq,observedThroughSeq) && Number.isSafeInteger(value.count) && value.count >= 0 ? value : null;
}

export function displayedRow(rect, feed, reading) {
  const top = Math.max(feed.top, reading.top), bottom = Math.min(feed.bottom, reading.bottom);
  if (bottom <= top) return false;
  return rect.top >= top - 1 && rect.bottom <= bottom + 1 || rect.top <= top + 1 && rect.bottom >= bottom - 1;
}

export function mergeCoverage(existing, incoming) {
  if (!incoming || !Number.isSafeInteger(incoming.afterSeq) || !Number.isSafeInteger(incoming.throughSeq) || incoming.afterSeq >= incoming.throughSeq) return existing;
  const out = [];
  for (const range of [...existing, incoming].sort((a, b) => a.afterSeq - b.afterSeq)) {
    const previous = out.at(-1);
    if (previous && range.afterSeq <= previous.throughSeq) previous.throughSeq = Math.max(previous.throughSeq, range.throughSeq);
    else out.push({ ...range });
  }
  return out;
}

export function contiguousReadThrough(messages, ready, memberId) {
  let through = ready.ackedThrough ?? ready.boundary?.lastReadSeq ?? 0;
  const range = (ready.coverage || []).find(x => x.afterSeq <= through && x.throughSeq >= through);
  if (!range) return through;
  if (ready.boundary?.firstUnread && !messages.some(m => m.seq === ready.boundary.firstUnread.seq)) return through;
  for (const m of messages.toSorted((a, b) => a.seq - b.seq)) {
    if (m.seq <= through) continue;
    if (m.seq > range.throughSeq) break;
    const excluded = m.author === 'simulator' || m.author === 'owner' && (!m.memberId || m.memberId === memberId);
    if (!excluded && !ready.seen.has(m.seq)) break;
    through = m.seq;
  }
  return through;
}

export function cacheWindow(messages, anchorId, budget = 256 * 1024) {
  const sorted = messages.toSorted((a, b) => b.seq - a.seq);
  const index = Math.max(0, sorted.findIndex(m => 'msg-' + m.id === anchorId));
  const candidates = sorted.slice(Math.max(0, index - 20), index + 60);
  const out = [];
  let bytes = 0;
  for (const m of candidates.sort((a, b) => Math.abs(sorted.indexOf(a) - index) - Math.abs(sorted.indexOf(b) - index))) {
    const size = new TextEncoder().encode(JSON.stringify(m)).length;
    if (bytes + size > budget) continue;
    out.push(m); bytes += size;
  }
  return out.sort((a, b) => a.seq - b.seq);
}

export function resetArrivalWindow(page) {
  page.revealedThrough = null; page.arrivals = null; page.presentedArrivals = new Set(); page.count = 0;
}
export function arrivalWindowCount(page) {
  const a = page.arrivals;
  if (!a || a.sinceSeq !== page.revealedThrough) return page.revealedThrough == null ? 0 : null;
  return Math.max(0, a.count - [...page.presentedArrivals].filter(seq => seq > a.sinceSeq && seq <= a.throughSeq).length);
}
export function consumeArrivalWindow(page, through) {
  if (!Number.isSafeInteger(through) || through < 0 || through < (page.revealedThrough ?? 0)) return false;
  page.revealedThrough = through;
  page.arrivals = { version: 1, sinceSeq: through, throughSeq: through, count: 0 };
  page.presentedArrivals = new Set(); page.count = 0;
  return true;
}
export function reconcileArrivalRead(page, through) {
  if (!Number.isSafeInteger(through) || page.revealedThrough == null || through <= page.revealedThrough) return;
  const knownThrough = page.arrivals?.throughSeq ?? page.revealedThrough;
  page.revealedThrough = through; page.presentedArrivals = new Set();
  page.arrivals = through >= knownThrough ? { version: 1, sinceSeq: through, throughSeq: through, count: 0 } : null;
  page.count = arrivalWindowCount(page);
}
export function acceptArrivalWindow(page, data) {
  const through = data.readBoundary?.observedThroughSeq;
  if (page.revealedThrough == null) {
    if (Number.isSafeInteger(through) && through >= 0) consumeArrivalWindow(page, through);
    return;
  }
  reconcileArrivalRead(page, data.readBoundary?.lastReadSeq);
  const a = arrivalMetadata(data.arrivals, page.revealedThrough, page.arrivals?.throughSeq ?? page.revealedThrough);
  if (!a) return;
  page.arrivals = a; page.count = arrivalWindowCount(page);
  if (page.count === 0) consumeArrivalWindow(page, a.throughSeq);
}
export function presentArrivalRows(page, rows, seen, memberId) {
  if (page.revealedThrough == null || !page.arrivals) return;
  for (const m of rows) if (seen.has(m.seq) && m.seq > page.revealedThrough && m.seq <= page.arrivals.throughSeq && m.author !== 'simulator' && !(m.author === 'owner' && (!m.memberId || m.memberId === memberId))) page.presentedArrivals.add(m.seq);
  page.count = arrivalWindowCount(page);
  if (page.count === 0) consumeArrivalWindow(page, page.arrivals.throughSeq);
}
