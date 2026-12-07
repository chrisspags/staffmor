import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { InputError } from './validate.mjs';
import { seatProviderInfo } from './swarms-store.mjs';

const refuse = (status, code, message) => new InputError(message, { status, code });
const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');

const COUNT_KEYS = Object.freeze([
  'activeDays',
  'enabledSeats',
  'distinctProviders',
  'asksCreated',
  'asksApproved',
  'asksRevised',
  'asksDenied',
  'redTeamDispatched',
  'redTeamNotes',
  'harnessRunsTotal',
  'harnessRunsGreen',
  'harnessRunsAlerted',
  'swarmsStarted',
]);

export function ensurePilotUsageTables(store) {
  if (store.pilotUsageReady) return;
  store.db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_usage_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      opt_in INTEGER NOT NULL DEFAULT 0,
      label TEXT,
      report_url TEXT,
      report_token TEXT,
      ingest_token_hash TEXT,
      last_sent_at TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pilot_usage_reports (
      id TEXT PRIMARY KEY,
      office_hash TEXT NOT NULL,
      label TEXT,
      period_days INTEGER NOT NULL DEFAULT 7,
      window_start TEXT NOT NULL,
      window_end TEXT NOT NULL,
      counts_json TEXT NOT NULL,
      active_days INTEGER NOT NULL DEFAULT 0,
      generated_at TEXT NOT NULL,
      received_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS pilot_usage_reports_by_office ON pilot_usage_reports(office_hash, received_at DESC);
    CREATE INDEX IF NOT EXISTS pilot_usage_reports_by_time ON pilot_usage_reports(received_at DESC);
  `);
  if (!store.db.inTransaction) store.pilotUsageReady = true;
}

function hasTable(store, name) {
  try {
    return Boolean(store.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
  } catch { return false; }
}

function safeCount(store, sql, params = []) {
  try {
    const row = store.db.prepare(sql).get(...params);
    return Number(row?.n || 0);
  } catch { return 0; }
}

function safeDays(store, sql, params = []) {
  try {
    return store.db.prepare(sql).all(...params).map((r) => String(r.day || '')).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  } catch { return []; }
}

function seatWithConn(store, seat) {
  if (!seat) return null;
  if (seat.connector != null) return seat;
  if (typeof store?.withConnector === 'function') {
    try { return store.withConnector(seat); } catch {}
  }
  return seat;
}

export function officeUsageHash(orgId) {
  return sha256(String(orgId || '') + ':staffmor-weekly-usage').slice(0, 16);
}

export function getPilotUsageConfig(store) {
  ensurePilotUsageTables(store);
  const row = store.db.prepare('SELECT * FROM pilot_usage_config WHERE id = 1').get();
  if (!row) {
    return {
      optIn: false,
      label: null,
      reportUrl: null,
      hasReportToken: false,
      hasIngestToken: false,
      lastSentAt: null,
      updatedAt: null,
    };
  }
  return {
    optIn: Number(row.opt_in) === 1,
    label: row.label || null,
    reportUrl: row.report_url || null,
    hasReportToken: Boolean(row.report_token),
    hasIngestToken: Boolean(row.ingest_token_hash),
    lastSentAt: row.last_sent_at || null,
    updatedAt: row.updated_at || null,
  };
}

export function setPilotUsageOptIn(store, { optIn, label = undefined, reportUrl = undefined, reportToken = undefined, rotateIngestToken = false } = {}) {
  ensurePilotUsageTables(store);
  const cur = store.db.prepare('SELECT * FROM pilot_usage_config WHERE id = 1').get();
  const nextOptIn = optIn !== undefined ? (optIn ? 1 : 0) : Number(cur?.opt_in || 0);
  const cleanLabel = label !== undefined
    ? (label == null || String(label).trim() === '' ? null : String(label).trim().slice(0, 64))
    : (cur?.label || null);
  let cleanUrl = cur?.report_url || null;
  if (reportUrl !== undefined) {
    if (reportUrl == null || String(reportUrl).trim() === '') {
      cleanUrl = null;
    } else {
      const raw = String(reportUrl).trim();
      let parsed;
      try { parsed = new URL(raw); } catch { throw refuse(422, 'INVALID_INPUT', 'reportUrl must be a valid http(s) URL.'); }
      if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'))) {
        throw refuse(422, 'INVALID_INPUT', 'reportUrl must use https:// (or http://127.0.0.1 for local testing).');
      }
      cleanUrl = parsed.toString();
    }
  }
  const cleanReportToken = reportToken !== undefined
    ? (reportToken == null || String(reportToken).trim() === '' ? null : String(reportToken).trim().slice(0, 200))
    : (cur?.report_token || null);

  let issuedIngestToken = null;
  let nextIngestHash = cur?.ingest_token_hash || null;
  if (rotateIngestToken) {
    issuedIngestToken = 'plt_' + randomBytes(24).toString('base64url');
    nextIngestHash = sha256(issuedIngestToken);
  }

  const t = store.clock().toISOString();
  store.db.prepare(`
    INSERT INTO pilot_usage_config (id, opt_in, label, report_url, report_token, ingest_token_hash, last_sent_at, updated_at)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      opt_in = excluded.opt_in,
      label = excluded.label,
      report_url = excluded.report_url,
      report_token = excluded.report_token,
      ingest_token_hash = excluded.ingest_token_hash,
      updated_at = excluded.updated_at
  `).run(nextOptIn, cleanLabel, cleanUrl, cleanReportToken, nextIngestHash, cur?.last_sent_at || null, t);
  store.touch();
  return {
    config: getPilotUsageConfig(store),
    ...(issuedIngestToken ? { ingestToken: issuedIngestToken } : {}),
  };
}

export function verifyPilotIngestToken(store, rawToken) {
  if (!rawToken || !String(rawToken).startsWith('plt_')) return false;
  ensurePilotUsageTables(store);
  const row = store.db.prepare('SELECT ingest_token_hash FROM pilot_usage_config WHERE id = 1').get();
  if (!row?.ingest_token_hash) return false;
  const a = Buffer.from(sha256(String(rawToken).trim()), 'hex');
  const b = Buffer.from(String(row.ingest_token_hash), 'hex');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function computeWeeklyUsage(store, { days = 7 } = {}) {
  const periodDays = Math.max(1, Math.min(90, Math.floor(Number(days) || 7)));
  const now = store.clock();
  const windowEnd = now.toISOString();
  const windowStart = new Date(now.getTime() - periodDays * 86400e3).toISOString();
  const cfg = getPilotUsageConfig(store);

  const activeDaySet = new Set([
    ...safeDays(store, "SELECT DISTINCT substr(created_at, 1, 10) AS day FROM messages WHERE created_at >= ? AND author IN ('owner', 'assistant')", [windowStart]),
    ...safeDays(store, "SELECT DISTINCT substr(created_at, 1, 10) AS day FROM owner_items WHERE created_at >= ? AND is_check = 0 AND kind = 'ask'", [windowStart]),
    ...(hasTable(store, 'harness_runs') ? safeDays(store, 'SELECT DISTINCT substr(ran_at, 1, 10) AS day FROM harness_runs WHERE ran_at >= ?', [windowStart]) : []),
    ...(hasTable(store, 'swarms') ? safeDays(store, 'SELECT DISTINCT substr(created_at, 1, 10) AS day FROM swarms WHERE created_at >= ?', [windowStart]) : []),
  ]);

  const seats = typeof store.snapshot === 'function' ? (store.snapshot({ totals: false }).seats || []) : [];
  const activeSeats = seats.filter((s) => s && s.enabled && !s.staffmor);
  const providers = new Set(activeSeats.map((s) => seatProviderInfo(seatWithConn(store, s)).key).filter(Boolean));

  const counts = {
    activeDays: activeDaySet.size,
    enabledSeats: activeSeats.length,
    distinctProviders: providers.size,
    asksCreated: safeCount(store, "SELECT count(*) AS n FROM owner_items WHERE created_at >= ? AND is_check = 0 AND kind = 'ask'", [windowStart]),
    asksApproved: safeCount(store, "SELECT count(*) AS n FROM owner_items WHERE cleared_at >= ? AND is_check = 0 AND kind = 'ask' AND cleared_by = 'owner-approve'", [windowStart]),
    asksRevised: safeCount(store, "SELECT count(*) AS n FROM owner_items WHERE cleared_at >= ? AND is_check = 0 AND kind = 'ask' AND cleared_by = 'owner-revise'", [windowStart]),
    asksDenied: safeCount(store, "SELECT count(*) AS n FROM owner_items WHERE cleared_at >= ? AND is_check = 0 AND kind = 'ask' AND cleared_by = 'owner-deny'", [windowStart]),
    redTeamDispatched: hasTable(store, 'owner_item_redteam')
      ? safeCount(store, 'SELECT count(*) AS n FROM owner_item_redteam WHERE dispatched_at >= ?', [windowStart])
      : 0,
    redTeamNotes: hasTable(store, 'owner_item_notes')
      ? safeCount(store, 'SELECT count(*) AS n FROM owner_item_notes WHERE created_at >= ?', [windowStart])
      : 0,
    harnessRunsTotal: hasTable(store, 'harness_runs')
      ? safeCount(store, 'SELECT count(*) AS n FROM harness_runs WHERE ran_at >= ?', [windowStart])
      : 0,
    harnessRunsGreen: hasTable(store, 'harness_runs')
      ? safeCount(store, 'SELECT count(*) AS n FROM harness_runs WHERE ran_at >= ? AND ok = 1 AND alert_triggered = 0', [windowStart])
      : 0,
    harnessRunsAlerted: hasTable(store, 'harness_runs')
      ? safeCount(store, 'SELECT count(*) AS n FROM harness_runs WHERE ran_at >= ? AND (ok = 0 OR alert_triggered = 1)', [windowStart])
      : 0,
    swarmsStarted: hasTable(store, 'swarms')
      ? safeCount(store, 'SELECT count(*) AS n FROM swarms WHERE created_at >= ?', [windowStart])
      : 0,
  };

  return {
    format: 'staffmor.weekly-usage',
    version: 1,
    officeHash: officeUsageHash(store.id),
    ...(cfg.label ? { label: cfg.label } : {}),
    periodDays,
    windowStart,
    windowEnd,
    counts,
    generatedAt: windowEnd,
  };
}

export async function sendOptInWeeklyUsage(store, { days = 7, fetchImpl = fetch } = {}) {
  ensurePilotUsageTables(store);
  const row = store.db.prepare('SELECT * FROM pilot_usage_config WHERE id = 1').get();
  if (!row || Number(row.opt_in) !== 1) {
    throw refuse(409, 'NOT_OPTED_IN', 'Weekly usage reporting is opt-in and currently OFF. Enable optIn first.');
  }
  if (!row.report_url) {
    throw refuse(422, 'MISSING_REPORT_URL', 'No reportUrl is configured for opt-in weekly usage reporting.');
  }
  const summary = computeWeeklyUsage(store, { days });
  const headers = { 'Content-Type': 'application/json' };
  if (row.report_token) headers.Authorization = 'Bearer ' + row.report_token;
  const res = await fetchImpl(row.report_url, {
    method: 'POST',
    headers,
    body: JSON.stringify(summary),
  });
  if (!res.ok) {
    throw refuse(502, 'REPORT_FAILED', `Opt-in usage collector answered HTTP ${res.status}.`);
  }
  const t = store.clock().toISOString();
  store.db.prepare('UPDATE pilot_usage_config SET last_sent_at = ?, updated_at = ? WHERE id = 1').run(t, t);
  store.touch();
  return { sent: true, sentAt: t, summary };
}

export function ingestPilotUsageReport(store, payload) {
  ensurePilotUsageTables(store);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw refuse(400, 'INVALID_INPUT', 'Provide a weekly usage summary JSON object.');
  }
  if (payload.format !== 'staffmor.weekly-usage' || Number(payload.version) !== 1) {
    throw refuse(422, 'INVALID_INPUT', 'Expected format "staffmor.weekly-usage" version 1.');
  }
  const officeHash = String(payload.officeHash || '').trim();
  if (!/^[a-f0-9]{8,64}$/i.test(officeHash)) {
    throw refuse(422, 'INVALID_INPUT', 'officeHash must be an 8 to 64 character hex hash.');
  }
  const label = payload.label != null && String(payload.label).trim() !== ''
    ? String(payload.label).trim().slice(0, 64)
    : null;
  const periodDays = Math.max(1, Math.min(90, Math.floor(Number(payload.periodDays) || 7)));
  const windowStart = String(payload.windowStart || '').trim();
  const windowEnd = String(payload.windowEnd || '').trim();
  const generatedAt = String(payload.generatedAt || windowEnd || store.clock().toISOString()).trim();
  if (!Number.isFinite(Date.parse(windowStart)) || !Number.isFinite(Date.parse(windowEnd))) {
    throw refuse(422, 'INVALID_INPUT', 'windowStart and windowEnd must be ISO timestamps.');
  }
  if (!payload.counts || typeof payload.counts !== 'object' || Array.isArray(payload.counts)) {
    throw refuse(422, 'INVALID_INPUT', 'counts must be a numeric object.');
  }
  const counts = {};
  for (const k of COUNT_KEYS) {
    const v = Number(payload.counts[k] ?? 0);
    if (!Number.isFinite(v) || v < 0 || v > 1e7) {
      throw refuse(422, 'INVALID_INPUT', `counts.${k} must be a non-negative integer.`);
    }
    counts[k] = Math.floor(v);
  }

  const id = 'pur_' + randomBytes(10).toString('hex');
  const receivedAt = store.clock().toISOString();
  store.db.prepare(`
    INSERT INTO pilot_usage_reports (
      id, office_hash, label, period_days, window_start, window_end,
      counts_json, active_days, generated_at, received_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, officeHash.toLowerCase(), label, periodDays, windowStart, windowEnd, JSON.stringify(counts), counts.activeDays, generatedAt, receivedAt);
  store.touch();
  return {
    id,
    officeHash: officeHash.toLowerCase(),
    label,
    periodDays,
    windowStart,
    windowEnd,
    counts,
    stillActiveThisWeek: counts.activeDays >= 1,
    generatedAt,
    receivedAt,
  };
}

export function listPilotUsageReports(store, { limit = 100 } = {}) {
  ensurePilotUsageTables(store);
  const lim = Math.max(1, Math.min(500, Math.floor(Number(limit) || 100)));
  const rows = store.db.prepare('SELECT * FROM pilot_usage_reports ORDER BY received_at DESC LIMIT ?').all(lim);
  const history = rows.map((r) => {
    let counts = {};
    try { counts = JSON.parse(r.counts_json); } catch {}
    return {
      id: r.id,
      officeHash: r.office_hash,
      label: r.label || null,
      periodDays: Number(r.period_days || 7),
      windowStart: r.window_start,
      windowEnd: r.window_end,
      counts,
      stillActiveThisWeek: Number(r.active_days || 0) >= 1,
      generatedAt: r.generated_at,
      receivedAt: r.received_at,
    };
  });
  const latestByOffice = new Map();
  for (const rep of history) {
    if (!latestByOffice.has(rep.officeHash)) latestByOffice.set(rep.officeHash, rep);
  }
  const offices = [...latestByOffice.values()];
  return {
    officeCount: offices.length,
    activeThisWeekCount: offices.filter((o) => o.stillActiveThisWeek).length,
    offices,
    history,
  };
}
