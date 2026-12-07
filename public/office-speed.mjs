export const SPEED_BUDGET_MS = 200;
const KEEP = 400, PRESS_WINDOW_MS = 60;

export const controlName = (el) => {
  let at = el && el.nodeType === 1 ? el : null, hops = 0;
  while (at && hops++ < 4 && !(at.id || (at.getAttribute && at.getAttribute('aria-label')))) at = at.parentElement;
  const raw = at ? (at.id || at.getAttribute('aria-label') || '') : '';
  return String(raw).replace(/[A-Za-z]+_[A-Za-z0-9]{8,}/g, '…').replace(/\s+/g, ' ').trim().slice(0, 48) || (el && el.tagName ? el.tagName.toLowerCase() : 'page');
};
export const routeName = (method, url) => {
  let path = String(url || '');
  try { path = new URL(path, 'http://x').pathname; } catch {   }
  return String(method || 'GET').toUpperCase() + ' ' + path.replace(/[A-Za-z]+_[A-Za-z0-9]{8,}/g, ':id').replace(/\/\d+(?=\/|$)/g, '/:n').slice(0, 80);
};
export function speedStats(rows, { budget = SPEED_BUDGET_MS, untimed = 0, floor = 16 } = {}) {
  const ms = rows.map((r) => r.ms).sort((a, b) => a - b), n = ms.length + untimed;
  if (!n) return { n: 0, over: 0 };
  const at = (q) => { const i = Math.min(n - 1, Math.floor(q * n)) - untimed; return i < 0 ? null : ms[i]; };
  const worst = rows.reduce((a, r) => (a && a.ms >= r.ms ? a : r), null);
  return { n, typical: at(0.5), slow: at(0.95), worst: worst ? worst.ms : null, worstWhat: worst ? worst.what : null, worstAt: worst ? worst.at : null, over: ms.filter((x) => x > budget).length, floor };
}
const words = (s, unit) => {
  if (!s.n) return 'Nothing measured yet in this window.';
  const t = s.typical === null ? 'under ' + s.floor + ' ms' : s.typical + ' ms';
  return 'Typical ' + t + (s.worst === null ? '' : ' · slowest ' + s.worst + ' ms' + (s.worstWhat ? ' (' + s.worstWhat + ')' : '')) + ' · ' + (s.over ? s.over + ' of ' + s.n + ' over ' + SPEED_BUDGET_MS + ' ms' : 'none of ' + s.n + ' ' + unit + ' over ' + SPEED_BUDGET_MS + ' ms');
};
export const speedRows = (summary) => [
  ['Clicks, to the screen', words(summary.paint, 'clicks')],
  ['Clicks, to the office\'s answer', words(summary.answer, 'clicks')],
  ['Office requests', words(summary.call, 'requests')],
];

export function createOfficeSpeed({ budget = SPEED_BUDGET_MS, now = () => performance.now(), wall = () => Date.now(), Observer = globalThis.PerformanceObserver, target = globalThis, interactions = () => (globalThis.performance && globalThis.performance.interactionCount) || 0 } = {}) {
  const paint = [], answer = [], call = [], seen = new Map();
  let seq = 0;
  const push = (list, row) => { list.push(row); if (list.length > KEEP) list.shift(); };
  let press = null, started = false, base = 0, lcpMs = null, cls = 0;
  const onPress = (e) => { press = { t: now(), what: controlName(e.target), used: false }; };
  const onClick = () => { if (press && !press.used && now() - press.t < 2000) press.last = now(); };
  const onEvents = (list) => {
    for (const e of list.getEntries()) {
      if (!e.interactionId) continue;
      const ms = Math.round(e.duration), row = seen.get(e.interactionId);
      if (row) { if (ms > row.ms) row.ms = ms; continue; }
      const made = { ms, what: controlName(e.target), at: wall(), n: ++seq };
      seen.set(e.interactionId, made); push(paint, made);
      if (seen.size > KEEP) seen.delete(seen.keys().next().value);
    }
  };
  return {
    budget,
    start() {
      if (started) return false;
      started = true; base = interactions();
      try { if (Observer) new Observer(onEvents).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch {   }
      try { if (Observer) new Observer((list) => { const all = list.getEntries(); const last = all[all.length - 1]; if (last) lcpMs = Math.round(last.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
      try { if (Observer) new Observer((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput && typeof e.value === 'number') cls = +(cls + e.value).toFixed(4); }).observe({ type: 'layout-shift', buffered: true }); } catch {}
      try { for (const type of ['pointerdown', 'keydown']) target.addEventListener(type, onPress, { capture: true, passive: true }); target.addEventListener('click', onClick, { capture: true, passive: true }); } catch {   }
      return true;
    },
    began(method, url) {
      const t = now(), mine = press && !press.used && t - (press.last ?? press.t) <= PRESS_WINDOW_MS ? press : null;
      if (mine) mine.used = true;
      return { t, what: routeName(method, url), press: mine };
    },
    ended(token) {
      if (!token) return;
      const t = now();
      push(call, { ms: Math.round(t - token.t), what: token.what, at: wall(), n: ++seq, t: token.t });
      if (token.press) push(answer, { ms: Math.round(t - token.press.t), what: token.press.what, at: wall(), n: ++seq });
    },
    summary() {
      const total = Math.max(0, interactions() - base), untimed = Math.max(0, Math.min(KEEP, total) - paint.length);
      return { budget, paint: speedStats(paint, { budget, untimed }), answer: speedStats(answer, { budget }), call: speedStats(call, { budget }), vitals: { lcpMs, cls } };
    },
    rows: () => ({ paint: paint.slice(), answer: answer.slice(), call: call.slice() }),
  };
}

export const SPEED_SEND_MS = 60000, WOKE_MS = 10000;
const SEND_MAX = 200;
const NETS = new Set(['wifi', 'cellular', 'ethernet', 'bluetooth', 'wimax', 'other', 'none', 'unknown', 'slow-2g', '2g', '3g', '4g']);
export const netName = (nav = globalThis.navigator) => {
  const c = nav && nav.connection, v = c && (c.type || c.effectiveType);
  return NETS.has(v) ? v : 'unknown';
};
const pathOf = (u) => { try { return new URL(u, 'http://x').pathname; } catch { return ''; } };
export function connectionOf(row, entries) {
  if (!row || typeof row.t !== 'number') return null;
  const path = row.what.slice(row.what.indexOf(' ') + 1);
  let best = null;
  for (const e of entries) {
    if (Math.abs(e.startTime - row.t) > 50 || !e.connectEnd) continue;
    if (routeName('GET', pathOf(e.name)).slice(4) !== path) continue;
    if (!best || Math.abs(e.startTime - row.t) < Math.abs(best.startTime - row.t)) best = e;
  }
  if (!best) return null;
  const ms = Math.max(0, Math.round(best.connectEnd - best.connectStart));
  return { fresh: best.connectEnd > best.connectStart ? 1 : 0, connectMs: ms };
}

export function navigationOf(entry, paints = [], controlled = false) {
  if (!entry) return null;
  const ms = v => Number.isFinite(v) && v >= 0 && v <= 600000 ? Math.round(v) : null;
  const start = Number.isFinite(entry.startTime) ? entry.startTime : 0;
  const span = (a,b) => Number.isFinite(entry[a]) && Number.isFinite(entry[b]) && entry[b] >= entry[a] ? ms(entry[b]-entry[a]) : null;
  const mark = k => Number.isFinite(entry[k]) && entry[k] > 0 ? ms(entry[k]-start) : null;
  const fcp = paints.find(e => e.name === 'first-contentful-paint');
  return {
    redirect: span('redirectStart','redirectEnd'), dns: span('domainLookupStart','domainLookupEnd'),
    connect: span('connectStart','connectEnd'), tls: entry.secureConnectionStart === 0 ? 0 : span('secureConnectionStart','connectEnd'),
    requestToFirstByte: span('requestStart','responseStart'), response: span('responseStart','responseEnd'),
    domContentLoaded: mark('domContentLoadedEventEnd'), load: mark('loadEventEnd'),
    firstContentfulPaint: fcp ? ms(fcp.startTime-start) : null,
    transferSize: Number.isSafeInteger(entry.transferSize) && entry.transferSize >= 0 && entry.transferSize <= 1099511627776 ? entry.transferSize : null,
    nextHopProtocol: typeof entry.nextHopProtocol === 'string' && /^[a-zA-Z0-9.\/-]{0,32}$/.test(entry.nextHopProtocol) ? entry.nextHopProtocol : null,
    serviceWorkerControlled: controlled ? 1 : 0, workerStart: entry.workerStart === 0 ? 0 : mark('workerStart'),
  };
}
const documentNavigation = () => navigationOf(globalThis.performance?.getEntriesByType?.('navigation')?.[0], globalThis.performance?.getEntriesByType?.('paint') || [], Boolean(globalThis.navigator?.serviceWorker?.controller));

export function createSpeedReport({ meter, url, navigation = documentNavigation, navigationAllowed = () => true, defer = fn => setTimeout(fn, 0), wall = () => Date.now(), net = netName, entries = () => (globalThis.performance && globalThis.performance.getEntriesByType ? globalThis.performance.getEntriesByType('resource') : []), sendBeaconFn = (u, blob) => globalThis.navigator && globalThis.navigator.sendBeacon ? globalThis.navigator.sendBeacon(u, blob) : false, post = (u, body) => globalThis.fetch(u, { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body }) } = {}) {
  let last = 0, sent = 0, navSent = false, navPending = false;
  const dispatch = b => {
    if (!b) return false;
    sent++;
    let went = false;
    try { went = sendBeaconFn(b.url, new Blob([b.body], { type: 'application/json' })) === true; } catch {   }
    if (!went) { try { Promise.resolve(post(b.url, b.body)).catch(() => {}); } catch {   } }
    return true;
  };
  const wakes = [];
  const wokeAt = (at) => (wakes.some((w) => at >= w && at - w <= WOKE_MS) ? 1 : 0);
  return {
    woke() { wakes.push(wall()); if (wakes.length > 20) wakes.shift(); },
    take({ pressed = false } = {}) {
      const where = typeof url === 'function' ? url() : url;
      if (!where) return null;
      const rows = meter.rows(), now = wall(), seen = entries();
      const fresh = [...rows.paint.map((r) => ['paint', r]), ...rows.answer.map((r) => ['answer', r]), ...rows.call.map((r) => ['call', r])]
        .filter(([, r]) => r.n > last).sort((a, b) => a[1].n - b[1].n).slice(-SEND_MAX);
      if (!fresh.length || (pressed && !fresh.some(([kind]) => kind !== 'call'))) return null;
      last = fresh[fresh.length - 1][1].n;
      const samples = fresh.map(([kind, r]) => {
        const s = { kind, ms: Math.max(0, Math.min(600000, Math.round(r.ms))), woke: wokeAt(r.at), ago: Math.max(0, Math.min(3600, Math.round((now - r.at) / 1000))) };
        if (kind === 'call') { s.route = r.what; const c = connectionOf(r, seen); if (c) Object.assign(s, c); }
        return s;
      });
      return { url: where, body: JSON.stringify({ net: net(), samples }) };
    },
    successfulCall() {
      if (navSent || navPending) return;
      navPending = true;
      defer(() => { navPending = false; this.sendNav(); });
    },
    takeNav() {
      const where = typeof url === 'function' ? url() : url;
      if (navSent || !where || !navigationAllowed()) return null;
      let nav; try { nav = navigation(); } catch { return null; }
      if (!nav) return null;
      navSent = true;
      return { url: where, body: JSON.stringify({net: net(), samples: [{kind: 'nav', ms: nav.load ?? nav.domContentLoaded ?? 0, woke: 0, ago: 0, nav}]}) };
    },
    sendNav() { return dispatch(this.takeNav()); },
    send(opts) { const nav = this.sendNav(); return dispatch(this.take(opts)) || nav; },
    sent: () => sent,
  };
}
