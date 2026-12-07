const t = x => (typeof x === 'string' && Number.isFinite(Date.parse(x)) ? Date.parse(x) : null);
export function latestActivityAt({ lastReportAt = null, doingAt = null, observedAt = null, messageAt = null } = {}) {
  const all = [lastReportAt, doingAt, observedAt, messageAt].map(t).filter(v => v !== null);
  return all.length ? new Date(Math.max(...all)).toISOString() : null;
}
export function isSuperseded(task, latestAt) {
  if (!task || !latestAt) return false;
  const since = t(task.since), latest = t(latestAt);
  return since !== null && latest !== null && latest > since;
}
export function railCurrent({ running = false, ready = false, needsYouCount = 0, held = [], needsYou = [], pending = [], latestAt = null }) {
  const candidate = held[0] || needsYou[0] || pending[0] || null;
  if (needsYouCount) return { state: 'needs-you', task: needsYou[0] || candidate, superseded: false };
  if (running) return { state: 'working', task: held[0] || null, superseded: false };
  if (candidate && !isSuperseded(candidate, latestAt)) {
    return { state: candidate.state === 'assigned' ? 'assigned' : 'working', task: candidate, superseded: false };
  }
  if (candidate && isSuperseded(candidate, latestAt)) return { state: 'recent', task: null, superseded: true, latestAt };
  if (latestAt) return { state: 'recent', task: null, superseded: false, latestAt };
  if (ready) return { state: 'free', task: null, superseded: false };
  return { state: 'unknown', task: null, superseded: false };
}
export function currentOpenBySeat(tasks = [], latestBySeat = new Map()) {
  const bySeat = new Map();
  for (const task of tasks) {
    const latest = latestBySeat.get(task.assigneeId) || null;
    if (isSuperseded(task, latest)) continue;
    if (!bySeat.has(task.assigneeId)) bySeat.set(task.assigneeId, []);
    bySeat.get(task.assigneeId).push(task);
  }
  return bySeat;
}
