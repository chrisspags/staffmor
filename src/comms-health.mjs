import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SEAT_ID_RE = /^seat_[a-z2-7]{20}$/;
const DESKTOP_SESSION_ID_RE = /^local_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const CACHE_TTL_MS = 5_000;
const DEFAULT_STUCK_AFTER_MS = 3 * 60 * 1000;
const DEFAULT_BRIDGE_OFFLINE_AFTER_MS = 90 * 1000;
const MAX_STATE_BYTES = 16 * 1024 * 1024;
const MAX_SMALL_JSON_BYTES = 1024 * 1024;
const STUCK_STATUSES = new Set([
  'not-sent',
  'uncertain',
  'waiting',
  'sending',
  'delivered-unconfirmed',
]);

const cacheByStore = new WeakMap();

function defaultPidAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code === 'EPERM';
  }
}

function resolveConfiguredPath(optVal, envVal, fallback) {
  if (optVal !== undefined) {
    return typeof optVal === 'string' && optVal.trim() ? optVal.trim() : null;
  }
  if (typeof envVal === 'string') {
    const trimmed = envVal.trim();
    if (trimmed === 'off' || trimmed === 'none') return null;
    if (trimmed) return trimmed;
  }
  return fallback;
}

function readJsonSafe(filePath, maxBytes = MAX_SMALL_JSON_BYTES) {
  if (!filePath || typeof filePath !== 'string') return null;
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size <= 0 || st.size > maxBytes) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function parseTsMs(val) {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^\d{12,}$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isFinite(n) ? n : null;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function fmtCommsAge(ms) {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  if (safe < 60_000) return Math.max(1, Math.round(safe / 1000)) + 's';
  const totalMin = Math.floor(safe / 60_000);
  if (totalMin < 60) return totalMin + 'm';
  const totalHr = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHr < 24) return remMin ? `${totalHr}h ${remMin}m` : `${totalHr}h`;
  const days = Math.floor(totalHr / 24);
  const remHr = totalHr % 24;
  return remHr ? `${days}d ${remHr}h` : `${days}d`;
}

export function humanizeBridgeError(row) {
  const raw = [
    row?.error,
    row?.lastAttempt?.why,
    row?.recovery?.why,
    row?.skip?.why,
    row?.waitFor,
    row?.heldMode,
  ]
    .filter((v) => typeof v === 'string' && v.trim())
    .join(' | ');

  if (/thread\/resume|already has an active writer|busy-elsewhere|holds the writer|busy writer/i.test(raw)) {
    return { priority: 1, text: 'ChatGPT desktop app lock or stalled resume' };
  }
  if (/no unique live session|no live session|session is stopped|no active session|inbox is unavailable/i.test(raw)) {
    return { priority: 1, text: 'Desktop session offline' };
  }
  if (/route is off/i.test(raw)) {
    return { priority: 1, text: 'Delivery route is turned off' };
  }
  if (/working directory differs|folder mismatch/i.test(raw)) {
    return { priority: 1, text: 'Desktop session working folder mismatch' };
  }
  if (/identity no longer matches/i.test(raw)) {
    return { priority: 1, text: 'Desktop session identity changed' };
  }
  if (/native reconciliation|awaits reconciliation|awaiting reconciliation|reconciliation/i.test(raw)) {
    return { priority: 2, text: 'Waiting behind an earlier unconfirmed delivery' };
  }
  if (/desktop-busy|earlier turn|active turn|owned-digest/i.test(raw)) {
    return { priority: 2, text: 'Waiting for an active desktop turn to finish' };
  }
  if (/selected-guides/i.test(raw)) {
    return { priority: 2, text: 'Waiting to load seat guidance' };
  }
  if (row?.status === 'delivered-unconfirmed') {
    return { priority: 2, text: 'Delivered but awaiting office confirmation' };
  }
  if (row?.status === 'uncertain') {
    return { priority: 2, text: 'Previous delivery outcome unconfirmed' };
  }
  if (row?.status === 'sending') {
    return { priority: 3, text: 'Delivery in progress without confirmation' };
  }
  if (row?.status === 'not-sent') {
    return { priority: 3, text: 'Queued delivery has not been sent yet' };
  }
  return { priority: 4, text: 'Waiting in bridge delivery queue' };
}

function readEnabledSeats(store) {
  try {
    if (store?.db?.prepare) {
      return store.db
        .prepare('SELECT id, name, platform, enabled FROM seats WHERE enabled = 1 ORDER BY position')
        .all()
        .filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string');
    }
  } catch {
  }
  try {
    const snap = typeof store?.snapshot === 'function' ? store.snapshot({ totals: false }) : null;
    if (Array.isArray(snap?.seats)) {
      return snap.seats.filter((s) => s && s.enabled && typeof s.id === 'string' && typeof s.name === 'string');
    }
  } catch {
  }
  return [];
}

function readLiveClaudeSessions(claudeSessionsDir, pidAlive) {
  const liveSessionIds = new Set();
  const liveDesktopIds = new Set();
  if (!claudeSessionsDir || typeof claudeSessionsDir !== 'string') {
    return { liveSessionIds, liveDesktopIds };
  }
  let names;
  try {
    names = fs.readdirSync(claudeSessionsDir);
  } catch {
    return { liveSessionIds, liveDesktopIds };
  }
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const entry = readJsonSafe(path.join(claudeSessionsDir, name), 256 * 1024);
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rawPid = Number.isSafeInteger(entry.pid) && entry.pid > 0
      ? entry.pid
      : (/^\d+\.json$/.test(name) ? Number(name.slice(0, -5)) : null);
    if (!rawPid || !pidAlive(rawPid)) continue;
    if (typeof entry.sessionId === 'string' && entry.sessionId.trim()) {
      liveSessionIds.add(entry.sessionId.trim());
    }
    if (typeof entry.hostSessionId === 'string' && entry.hostSessionId.trim()) {
      liveDesktopIds.add(entry.hostSessionId.trim());
    }
  }
  return { liveSessionIds, liveDesktopIds };
}

function inspectStuckDeliveries({ bridgeStateFile, storeId, enabledById, enabledByName, nowMs, stuckAfterMs }) {
  const state = readJsonSafe(bridgeStateFile, MAX_STATE_BYTES);
  if (!state || typeof state !== 'object') return [];
  const rawDeliveries = state.deliveries;
  const list = Array.isArray(rawDeliveries)
    ? rawDeliveries
    : (rawDeliveries && typeof rawDeliveries === 'object' ? Object.values(rawDeliveries) : []);
  if (!list.length) return [];

  const bySeat = new Map();
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    if (!STUCK_STATUSES.has(row.status)) continue;
    if (row.connector?.phase === 'merged') continue;
    if (storeId && row.notice?.orgId && row.notice.orgId !== storeId) continue;

    const explicitSeatId = row.notice?.to?.seatId || row.seat || row.seatId || null;
    let seat = null;
    if (explicitSeatId) {
      seat = enabledById.get(explicitSeatId) || null;
    } else if (!row.notice?.to?.staffmor && typeof row.to === 'string' && row.to.trim()) {
      seat = enabledByName.get(row.to.trim().toLowerCase()) || null;
    }
    if (!seat) continue;

    const ts =
      parseTsMs(row.heldAt)
      ?? parseTsMs(row.sentAt)
      ?? parseTsMs(row.notice?.sentAt)
      ?? parseTsMs(row.uncertainSince)
      ?? parseTsMs(row.at)
      ?? parseTsMs(row.skip?.since);
    if (ts === null) continue;
    const ageMs = nowMs - ts;
    if (ageMs <= stuckAfterMs) continue;

    let bucket = bySeat.get(seat.id);
    if (!bucket) {
      bucket = { seat, rows: [] };
      bySeat.set(seat.id, bucket);
    }
    bucket.rows.push({ row, ts, cause: humanizeBridgeError(row) });
  }

  const issues = [];
  for (const { seat, rows } of bySeat.values()) {
    const count = rows.length;
    const oldestMs = rows.reduce((min, r) => (r.ts < min ? r.ts : min), rows[0].ts);
    const ageMs = Math.max(0, nowMs - oldestMs);
    const severity = count >= 3 || ageMs >= 15 * 60 * 1000 ? 'error' : 'warn';

    const causeMap = new Map();
    for (const item of rows) {
      const prev = causeMap.get(item.cause.text);
      if (!prev || item.cause.priority < prev.priority || (item.cause.priority === prev.priority && item.ts < prev.ts)) {
        causeMap.set(item.cause.text, { priority: item.cause.priority, ts: item.ts, text: item.cause.text });
      }
    }
    const orderedCauses = [...causeMap.values()]
      .sort((a, b) => a.priority - b.priority || a.ts - b.ts)
      .map((c) => c.text);
    const causeLine = orderedCauses.slice(0, 2).join('; ');

    issues.push({
      severity,
      code: 'STUCK_DELIVERIES',
      seatId: seat.id,
      seatName: seat.name,
      count,
      oldestAt: new Date(oldestMs).toISOString(),
      ageMs,
      summary: `${seat.name} has ${count} waiting`,
      detail: `${causeLine} (oldest ${fmtCommsAge(ageMs)} ago).`,
    });
  }

  issues.sort((a, b) =>
    (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1)
    || b.count - a.count
    || b.ageMs - a.ageMs
    || a.seatName.localeCompare(b.seatName));
  return issues;
}

function isValidDynamicClaudeRoute(r, storeId) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  if (r.version !== 2 || typeof r.enabled !== 'boolean') return false;
  if (typeof r.orgId !== 'string' || !r.orgId) return false;
  if (storeId && r.orgId !== storeId) return false;
  if (typeof r.seatId !== 'string' || !SEAT_ID_RE.test(r.seatId)) return false;
  if (typeof r.sessionId !== 'string' || !UUID_RE.test(r.sessionId)) return false;
  if (typeof r.nativeDesktopId !== 'string' || !DESKTOP_SESSION_ID_RE.test(r.nativeDesktopId)) return false;
  if (typeof r.cwd !== 'string' || !r.cwd.startsWith('/') || r.cwd.length > 1024 || r.cwd.includes('\0') || r.cwd.split('/').includes('..')) return false;
  return true;
}

function readEffectiveClaudeRoutes({ bridgeConfigFile, dynamicRoutesFile, storeId, enabledById }) {
  const staticSeats = new Set();
  const staticSessions = new Set();
  const staticDesktops = new Set();
  const merged = [];

  const cfg = readJsonSafe(bridgeConfigFile, MAX_SMALL_JSON_BYTES);
  if (cfg && typeof cfg === 'object' && !Array.isArray(cfg) && (!storeId || !cfg.orgId || cfg.orgId === storeId) && Array.isArray(cfg.officeClaudeRoutes)) {
    for (const r of cfg.officeClaudeRoutes) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      if (storeId) {
        const routeOrg = r.orgId || cfg.orgId || null;
        if (routeOrg !== storeId) continue;
      }
      if (typeof r.seatId === 'string') staticSeats.add(r.seatId);
      if (typeof r.sessionId === 'string') staticSessions.add(r.sessionId);
      if (typeof r.nativeDesktopId === 'string') staticDesktops.add(r.nativeDesktopId);
      merged.push(r);
    }
  }

  const dyn = readJsonSafe(dynamicRoutesFile, MAX_SMALL_JSON_BYTES);
  if (dyn && typeof dyn === 'object' && !Array.isArray(dyn) && dyn.version === 1 && Array.isArray(dyn.claudeRoutes)) {
    const dynSeats = new Set();
    const dynSessions = new Set();
    const dynDesktops = new Set();
    for (const r of dyn.claudeRoutes) {
      if (!isValidDynamicClaudeRoute(r, storeId)) continue;
      if (staticSeats.has(r.seatId) || staticSessions.has(r.sessionId) || staticDesktops.has(r.nativeDesktopId)) continue;
      if (dynSeats.has(r.seatId) || dynSessions.has(r.sessionId) || dynDesktops.has(r.nativeDesktopId)) continue;
      dynSeats.add(r.seatId);
      dynSessions.add(r.sessionId);
      dynDesktops.add(r.nativeDesktopId);
      merged.push(r);
    }
  }

  const activeRoutes = [];
  const seen = new Set();
  for (const r of merged) {
    if (!r || typeof r !== 'object' || r.enabled !== true) continue;
    if (typeof r.seatId !== 'string' || !enabledById.has(r.seatId)) continue;
    if (seen.has(r.seatId)) continue;
    seen.add(r.seatId);
    activeRoutes.push(r);
  }
  return activeRoutes;
}

function inspectClaudeDesktopRoutes({ bridgeConfigFile, dynamicRoutesFile, claudeSessionsDir, storeId, enabledById, pidAlive }) {
  const activeRoutes = readEffectiveClaudeRoutes({ bridgeConfigFile, dynamicRoutesFile, storeId, enabledById });
  if (!activeRoutes.length) return null;

  const { liveSessionIds, liveDesktopIds } = readLiveClaudeSessions(claudeSessionsDir, pidAlive);
  const offlineSeats = [];
  for (const r of activeRoutes) {
    const live = (typeof r.sessionId === 'string' && liveSessionIds.has(r.sessionId))
      || (typeof r.nativeDesktopId === 'string' && liveDesktopIds.has(r.nativeDesktopId));
    if (!live) {
      offlineSeats.push(enabledById.get(r.seatId));
    }
  }
  if (!offlineSeats.length) return null;

  const seatIds = offlineSeats.map((s) => s.id);
  const seatNames = offlineSeats.map((s) => s.name);
  const count = offlineSeats.length;
  return {
    severity: 'warn',
    code: 'CLAUDE_DESKTOP_OFFLINE',
    seatIds,
    seatNames,
    count,
    summary: count === 1
      ? `${seatNames[0]} (Claude Desktop) is asleep`
      : `${count} Claude Desktop seats asleep`,
    detail: `Claude Desktop has no live session for ${seatNames.join(', ')} — open each chat once in Claude Desktop to wake it.`,
  };
}

function inspectAgSidecar({ agActivityFile, nowMs }) {
  const ag = readJsonSafe(agActivityFile, MAX_SMALL_JSON_BYTES);
  if (!ag || typeof ag !== 'object' || Array.isArray(ag)) return null;
  const observedMs = parseTsMs(ag.observedAt);
  if (observedMs === null) return null;
  const freshSec = Number(ag.freshForSeconds);
  const effectiveFreshSec = Number.isFinite(freshSec) && freshSec > 0 ? freshSec : 45;
  const staleLimitMs = Math.max(90_000, effectiveFreshSec * 2000);
  const ageMs = nowMs - observedMs;
  if (ageMs <= staleLimitMs) return null;
  return {
    severity: 'warn',
    code: 'AG_SIDECAR_STALE',
    observedAt: new Date(observedMs).toISOString(),
    ageMs,
    summary: 'Antigravity live activity feed is stale',
    detail: `Last sidecar update was ${fmtCommsAge(ageMs)} ago.`,
  };
}

function inspectBridgeHeartbeat({ store, nowMs, bridgeOfflineAfterMs }) {
  let lastBridgeMs = null;
  if (typeof store?.connectorStatus === 'function') {
    try {
      const st = store.connectorStatus();
      lastBridgeMs = parseTsMs(st?.lastSeenAt ?? st?.observedAt ?? st?.lastAt ?? st?.at);
    } catch {
    }
  }
  if (lastBridgeMs === null && store?.presence instanceof Map && store.presence.size > 0) {
    for (const entry of store.presence.values()) {
      const ts = parseTsMs(entry?.at);
      if (ts !== null && (lastBridgeMs === null || ts > lastBridgeMs)) {
        lastBridgeMs = ts;
      }
    }
  }
  if (lastBridgeMs === null) return null;
  const ageMs = nowMs - lastBridgeMs;
  if (ageMs <= bridgeOfflineAfterMs) return null;
  return {
    severity: 'error',
    code: 'BRIDGE_OFFLINE',
    lastSeenAt: new Date(lastBridgeMs).toISOString(),
    ageMs,
    summary: 'Notice bridge offline',
    detail: `Last bridge check-in was ${fmtCommsAge(ageMs)} ago.`,
  };
}

export function clearCommsHealthCache(store) {
  if (store && typeof store === 'object') cacheByStore.delete(store);
}

export function readCommsHealth(store, opts = {}) {
  const safeNowMs = (() => {
    try {
      if (typeof opts?.nowMs === 'number' && Number.isFinite(opts.nowMs)) return opts.nowMs;
      if (typeof store?.clock === 'function') {
        const t = store.clock().getTime();
        if (Number.isFinite(t)) return t;
      }
    } catch {
    }
    return Date.now();
  })();

  try {
    const dataDir = opts?.dataDir !== undefined ? opts.dataDir : (store?.dataDir ?? null);
    const bridgeStateFile = resolveConfiguredPath(
      opts?.bridgeStateFile,
      process.env.STAFFMOR_BRIDGE_STATE_FILE,
      dataDir ? path.resolve(dataDir, '..', 'bridge', 'notice-state.json') : null,
    );
    const bridgeConfigFile = resolveConfiguredPath(
      opts?.bridgeConfigFile,
      process.env.STAFFMOR_BRIDGE_CONFIG_FILE,
      dataDir ? path.resolve(dataDir, '..', 'bridge', 'bridge.json') : null,
    );
    const dynamicRoutesFile = resolveConfiguredPath(
      opts?.dynamicRoutesFile,
      process.env.STAFFMOR_DYNAMIC_ROUTES_FILE,
      dataDir ? path.resolve(dataDir, '..', 'bridge', 'dynamic-routes.json') : null,
    );
    const claudeSessionsDir = resolveConfiguredPath(
      opts?.claudeSessionsDir,
      process.env.STAFFMOR_CLAUDE_SESSIONS_DIR,
      path.join(os.homedir(), '.claude', 'sessions'),
    );
    const agActivityFile = resolveConfiguredPath(
      opts?.agActivityFile,
      process.env.STAFFMOR_AG_ACTIVITY_FILE ?? process.env.STAFFMOR_ANTIGRAVITY_ACTIVITY_FILE,
      dataDir ? path.join(dataDir, 'antigravity-seat-activity.json') : null,
    );
    const stuckAfterMs = typeof opts?.stuckAfterMs === 'number' && Number.isFinite(opts.stuckAfterMs) && opts.stuckAfterMs >= 0
      ? opts.stuckAfterMs
      : DEFAULT_STUCK_AFTER_MS;
    const bridgeOfflineAfterMs = typeof opts?.bridgeOfflineAfterMs === 'number' && Number.isFinite(opts.bridgeOfflineAfterMs) && opts.bridgeOfflineAfterMs >= 0
      ? opts.bridgeOfflineAfterMs
      : DEFAULT_BRIDGE_OFFLINE_AFTER_MS;
    const customPidAlive = typeof opts?.pidAlive === 'function';
    const pidAlive = customPidAlive ? opts.pidAlive : defaultPidAlive;
    const noCache = opts?.noCache === true || customPidAlive;

    const cacheKey = JSON.stringify([
      bridgeStateFile || '',
      bridgeConfigFile || '',
      dynamicRoutesFile || '',
      claudeSessionsDir || '',
      agActivityFile || '',
      stuckAfterMs,
      bridgeOfflineAfterMs,
    ]);

    if (!noCache && store && typeof store === 'object') {
      const hit = cacheByStore.get(store);
      if (hit && hit.key === cacheKey && safeNowMs >= hit.atMs && safeNowMs - hit.atMs < CACHE_TTL_MS) {
        return hit.result;
      }
    }

    const enabledSeats = readEnabledSeats(store);
    const enabledById = new Map();
    const enabledByName = new Map();
    for (const s of enabledSeats) {
      enabledById.set(s.id, s);
      enabledByName.set(s.name.trim().toLowerCase(), s);
    }

    const storeId = typeof store?.id === 'string' && store.id ? store.id : null;
    const issues = [];
    const blockedSeatIds = [];
    const seatReasons = {};

    const bridgeIssue = inspectBridgeHeartbeat({ store, nowMs: safeNowMs, bridgeOfflineAfterMs });
    if (bridgeIssue) issues.push(bridgeIssue);

    const stuckIssues = inspectStuckDeliveries({
      bridgeStateFile,
      storeId,
      enabledById,
      enabledByName,
      nowMs: safeNowMs,
      stuckAfterMs,
    });
    for (const iss of stuckIssues) {
      issues.push(iss);
      if (iss.seatId) {
        blockedSeatIds.push(iss.seatId);
        seatReasons[iss.seatId] = {
          code: 'STUCK_DELIVERIES',
          shortLabel: 'delivery waiting',
          detail: iss.detail,
          wakeable: false,
        };
      }
    }

    const claudeIssue = inspectClaudeDesktopRoutes({
      bridgeConfigFile,
      dynamicRoutesFile,
      claudeSessionsDir,
      storeId,
      enabledById,
      pidAlive,
    });
    if (claudeIssue) {
      issues.push(claudeIssue);
      for (const id of claudeIssue.seatIds) {
        blockedSeatIds.push(id);
        seatReasons[id] = {
          code: 'CLAUDE_DESKTOP_OFFLINE',
          shortLabel: 'Claude Desktop asleep',
          detail: 'Open this chat once in Claude Desktop to wake it.',
          wakeable: true,
        };
      }
    }

    const agIssue = inspectAgSidecar({ agActivityFile, nowMs: safeNowMs });
    if (agIssue) issues.push(agIssue);

    issues.sort((a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1));

    const result = {
      ok: issues.length === 0,
      observedAt: new Date(safeNowMs).toISOString(),
      blockedSeatIds: [...new Set(blockedSeatIds)],
      seatReasons,
      issues,
    };

    if (!noCache && store && typeof store === 'object') {
      cacheByStore.set(store, { atMs: safeNowMs, key: cacheKey, result });
    }
    return result;
  } catch {
    return {
      ok: true,
      observedAt: new Date(safeNowMs).toISOString(),
      blockedSeatIds: [],
      seatReasons: {},
      issues: [],
    };
  }
}

function readClaudeDesktopSessionTitle(sessionsRoot, nativeDesktopId) {
  if (!sessionsRoot || typeof sessionsRoot !== 'string') return null;
  if (typeof nativeDesktopId !== 'string' || !DESKTOP_SESSION_ID_RE.test(nativeDesktopId)) return null;
  try {
    for (const acct of fs.readdirSync(sessionsRoot)) {
      const acctDir = path.join(sessionsRoot, acct);
      let envs;
      try { envs = fs.readdirSync(acctDir); } catch { continue; }
      for (const env of envs) {
        const file = path.join(acctDir, env, nativeDesktopId + '.json');
        const entry = readJsonSafe(file, 256 * 1024);
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const raw = typeof entry.title === 'string' && entry.title.trim()
          ? entry.title.trim()
          : (typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : null);
        if (raw) return raw.replace(/\s+/g, ' ').slice(0, 80);
      }
    }
  } catch {
  }
  return null;
}

export async function wakeSleepingClaudeSeat(store, seatId = 'all', opts = {}) {
  try {
    if (!store || typeof store !== 'object') {
      return {
        ok: false,
        code: 'STORE_UNAVAILABLE',
        wokenSeats: [],
        wokenSeatIds: [],
        method: 'none',
        message: 'Could not inspect seats for this office.',
      };
    }

    const requestedId = seatId == null || String(seatId).trim() === '' ? 'all' : String(seatId).trim();
    const enabledSeats = readEnabledSeats(store);
    const enabledById = new Map(enabledSeats.map((s) => [s.id, s]));

    if (requestedId !== 'all' && !enabledById.has(requestedId)) {
      return {
        ok: false,
        code: 'SEAT_NOT_FOUND',
        wokenSeats: [],
        wokenSeatIds: [],
        method: 'none',
        message: 'That seat was not found or is disabled in this office.',
      };
    }

    const dataDir = opts?.dataDir !== undefined ? opts.dataDir : (store?.dataDir ?? null);
    const bridgeConfigFile = resolveConfiguredPath(
      opts?.bridgeConfigFile,
      process.env.STAFFMOR_BRIDGE_CONFIG_FILE,
      dataDir ? path.resolve(dataDir, '..', 'bridge', 'bridge.json') : null,
    );
    const dynamicRoutesFile = resolveConfiguredPath(
      opts?.dynamicRoutesFile,
      process.env.STAFFMOR_DYNAMIC_ROUTES_FILE,
      dataDir ? path.resolve(dataDir, '..', 'bridge', 'dynamic-routes.json') : null,
    );
    const claudeSessionsDir = resolveConfiguredPath(
      opts?.claudeSessionsDir,
      process.env.STAFFMOR_CLAUDE_SESSIONS_DIR,
      path.join(os.homedir(), '.claude', 'sessions'),
    );
    const claudeDesktopSessionsRoot = resolveConfiguredPath(
      opts?.claudeDesktopSessionsRoot,
      process.env.STAFFMOR_CLAUDE_SESSIONS,
      path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude-code-sessions'),
    );
    const pidAlive = typeof opts?.pidAlive === 'function' ? opts.pidAlive : defaultPidAlive;
    const storeId = typeof store?.id === 'string' && store.id ? store.id : null;

    const activeRoutes = readEffectiveClaudeRoutes({
      bridgeConfigFile,
      dynamicRoutesFile,
      storeId,
      enabledById,
    });

    const { liveSessionIds, liveDesktopIds } = readLiveClaudeSessions(claudeSessionsDir, pidAlive);
    const isRouteLive = (r) =>
      (typeof r.sessionId === 'string' && liveSessionIds.has(r.sessionId))
      || (typeof r.nativeDesktopId === 'string' && liveDesktopIds.has(r.nativeDesktopId));

    let targets = [];
    if (requestedId !== 'all') {
      const seat = enabledById.get(requestedId);
      const route = activeRoutes.find((r) => r.seatId === requestedId);
      if (!route) {
        return {
          ok: false,
          code: 'NO_CLAUDE_ROUTE',
          wokenSeats: [],
          wokenSeatIds: [],
          method: 'none',
          message: `${seat.name} does not use a Claude Desktop chat route.`,
        };
      }
      if (isRouteLive(route)) {
        return {
          ok: true,
          alreadyAwake: true,
          wokenSeats: [],
          wokenSeatIds: [],
          method: 'none',
          message: `${seat.name}’s Claude Desktop session is already awake.`,
        };
      }
      targets = [{ seat, route }];
    } else {
      for (const route of activeRoutes) {
        if (!isRouteLive(route)) {
          targets.push({ seat: enabledById.get(route.seatId), route });
        }
      }
      if (!targets.length) {
        return {
          ok: true,
          alreadyAwake: true,
          wokenSeats: [],
          wokenSeatIds: [],
          method: 'none',
          message: 'All Claude Desktop seats are already awake.',
        };
      }
    }

    const wokenSeats = targets.map(({ seat, route }) => {
      const metaTitle = readClaudeDesktopSessionTitle(claudeDesktopSessionsRoot, route.nativeDesktopId);
      return {
        seatId: seat.id,
        name: seat.name,
        chatTitle: metaTitle || seat.name,
      };
    });
    const wokenSeatIds = wokenSeats.map((s) => s.seatId);
    const names = wokenSeats.map((s) => s.name).join(', ');
    const sessionWord = wokenSeats.length === 1 ? 'its local session' : 'their local sessions';
    const message = `Opened Claude Desktop — click ${names} once to wake ${sessionWord}.`;

    const hasCustomExec = typeof opts?.execFileFn === 'function';
    const dryRun = opts?.dryRun !== undefined
      ? Boolean(opts.dryRun)
      : (!hasCustomExec && /^(1|true|yes)$/i.test(String(process.env.STAFFMOR_WAKE_DRY_RUN || '')));

    if (dryRun) {
      clearCommsHealthCache(store);
      return {
        ok: true,
        wokenSeats,
        wokenSeatIds,
        method: 'dry-run',
        message,
      };
    }

    const platform = typeof opts?.platform === 'string' ? opts.platform : process.platform;
    if (!hasCustomExec && platform !== 'darwin') {
      return {
        ok: false,
        code: 'UNSUPPORTED_PLATFORM',
        wokenSeats: [],
        wokenSeatIds: [],
        method: 'none',
        message: 'Opening Claude Desktop automatically is only supported on macOS.',
      };
    }

    const runExec = hasCustomExec ? opts.execFileFn : execFileAsync;
    try {
      await runExec('open', ['-a', 'Claude'], { timeout: 10_000 });
    } catch {
      return {
        ok: false,
        code: 'WAKE_FAILED',
        wokenSeats: [],
        wokenSeatIds: [],
        method: 'open-app',
        message: `Could not open Claude Desktop. Open Claude Desktop manually and click ${names} once to wake ${sessionWord}.`,
      };
    }

    clearCommsHealthCache(store);
    return {
      ok: true,
      wokenSeats,
      wokenSeatIds,
      method: 'open-app',
      message,
    };
  } catch {
    return {
      ok: false,
      code: 'WAKE_FAILED',
      wokenSeats: [],
      wokenSeatIds: [],
      method: 'none',
      message: 'Could not open Claude Desktop right now.',
    };
  }
}
