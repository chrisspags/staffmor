import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_MAX_AGE_MS = 45_000;
const MAX_ALLOWED_FRESH_MS = 120_000;
const FUTURE_SKEW_MS = 60_000;
const VALID_STATES = new Set(['working', 'waiting', 'idle']);

const parseIso = (v) => {
  if (typeof v !== 'string' || !v.trim()) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
};

const normIso = (v) => {
  const ms = parseIso(v);
  return ms === null ? null : new Date(ms).toISOString();
};

const sanitizeFocus = (raw) => {
  if (typeof raw !== 'string') return null;
  let s = raw
    .replace(/\bBearer\s+\S+/gi, '')
    .replace(/\b(?:sk-|stk_|gh[pousr]_)[A-Za-z0-9_-]{8,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return null;
  if (s.length > 96) s = s.slice(0, 95).replace(/\s+\S*$/, '').trim() + '…';
  return s || null;
};

export function parseAntigravitySnapshot(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const observedMs = parseIso(raw.observedAt);
  if (observedMs === null) return null;
  const freshForSec = Number(raw.freshForSeconds);
  const freshMs = Number.isFinite(freshForSec) && freshForSec > 0
    ? Math.min(MAX_ALLOWED_FRESH_MS, Math.max(10_000, freshForSec * 1000))
    : DEFAULT_MAX_AGE_MS;
  const seats = new Map();
  const src = raw.seats && typeof raw.seats === 'object' && !Array.isArray(raw.seats) ? raw.seats : {};
  for (const [seatId, entry] of Object.entries(src)) {
    if (!seatId || !entry || typeof entry !== 'object') continue;
    const rawState = String(entry.state || (entry.running ? 'working' : 'idle')).toLowerCase();
    const state = VALID_STATES.has(rawState) ? rawState : 'idle';
    const lastActiveAt = normIso(entry.lastActiveAt);
    const startedAt = normIso(entry.startedAt);
    const focus = sanitizeFocus(entry.focus);
    const activeWorkers = Number.isInteger(entry.activeWorkers) && entry.activeWorkers >= 0 ? entry.activeWorkers : 0;
    const seatKey = typeof entry.seatKey === 'string' && entry.seatKey.trim() ? entry.seatKey.trim() : null;
    seats.set(seatId, {
      seatId,
      seatKey,
      state,
      running: state === 'working',
      activeWorkers,
      startedAt,
      lastActiveAt,
      observedAt: new Date(observedMs).toISOString(),
      focus,
    });
  }
  return {
    observedAt: new Date(observedMs).toISOString(),
    observedMs,
    freshMs,
    seats,
  };
}

export function createAntigravityActivityReader({ filePath = null, statThrottleMs = 1000 } = {}) {
  let cached = null;
  let lastStatKey = null;
  let lastCheckedAt = 0;

  const load = (nowMs) => {
    if (!filePath) return null;
    if (lastCheckedAt && nowMs >= lastCheckedAt && nowMs - lastCheckedAt < statThrottleMs) {
      return cached;
    }
    lastCheckedAt = nowMs;
    try {
      const st = fs.statSync(filePath);
      if (!st.isFile() || st.size <= 0 || st.size > 512 * 1024) {
        cached = null;
        lastStatKey = null;
        return null;
      }
      const statKey = st.mtimeMs + ':' + st.size;
      if (statKey === lastStatKey) return cached;
      const text = fs.readFileSync(filePath, 'utf8');
      cached = parseAntigravitySnapshot(JSON.parse(text));
      lastStatKey = statKey;
      return cached;
    } catch {
      cached = null;
      lastStatKey = null;
      return null;
    }
  };

  return {
    filePath: filePath || null,
    readSeat(seatId, nowMs = Date.now()) {
      if (!seatId) return null;
      const snap = load(nowMs);
      if (!snap) return null;
      const entry = snap.seats.get(seatId);
      if (!entry) return null;
      const stale = snap.observedMs > nowMs + FUTURE_SKEW_MS || (nowMs - snap.observedMs) > snap.freshMs;
      if (stale) {
        return {
          seatId,
          seatKey: entry.seatKey,
          state: 'unknown',
          running: false,
          activeWorkers: 0,
          startedAt: null,
          lastActiveAt: entry.lastActiveAt,
          observedAt: snap.observedAt,
          focus: null,
          stale: true,
          provider: 'antigravity',
        };
      }
      return {
        ...entry,
        stale: false,
        provider: 'antigravity',
      };
    },
    signature(seatIds, nowMs = Date.now()) {
      const snap = load(nowMs);
      if (!snap) return '';
      const stale = snap.observedMs > nowMs + FUTURE_SKEW_MS || (nowMs - snap.observedMs) > snap.freshMs;
      const parts = [stale ? 'stale' : 'fresh'];
      for (const id of seatIds) {
        const e = snap.seats.get(id);
        if (!e) continue;
        parts.push(id + '=' + (stale ? 'unknown' : e.state) + ':' + (stale ? 0 : e.activeWorkers) + ':' + (stale ? '' : (e.focus || '')) + ':' + (e.lastActiveAt || ''));
      }
      return parts.join('|');
    },
  };
}

export function defaultAntigravityActivityPath(dataDir = null) {
  if (process.env.STAFFMOR_ANTIGRAVITY_ACTIVITY_FILE) {
    const p = process.env.STAFFMOR_ANTIGRAVITY_ACTIVITY_FILE.trim();
    return p === 'off' || p === 'none' ? null : p;
  }
  if (dataDir && typeof dataDir === 'string') {
    return path.join(path.resolve(dataDir), 'antigravity-seat-activity.json');
  }
  return null;
}
