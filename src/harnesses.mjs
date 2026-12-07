import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { InputError } from './validate.mjs';
import { newId } from './ids.mjs';
import { syncPipelineFromHarnessRun, findPipelineRow } from './pipelines.mjs';

const refuse = (status, code, message) => new InputError(message, { status, code });
const SECRET_PATH_RE = /(?:^|\/)(?:access\/|\.env(?:\.[^/]+)?$|[^/]*\.(?:header|key|pem|p12|pfx|jks|netrc)$|\.?credentials\.json$|\.?auth\.json$|\.?tokens?\.json$|\.?secrets?\.json$|client_secret[^/]*\.json$|id_(?:rsa|ed25519)(?:\.pub)?$)/i;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{1,79}$/;
const SCHEDULE_RE = /^(\d{1,4})([mhdw])$/i;
const VALID_OPS = new Set(['>', '>=', '<', '<=', '==', '!=']);
const VALID_TRIGGERS = new Set(['manual', 'schedule', 'pre-approve', 'api']);
export const VALID_RECEIPT_MODES = new Set(['structured_json', 'exit_code']);
const DEFAULT_RECEIPT_MODE = 'structured_json';

const runningHarnesses = new Set();

function ensureColumn(db, table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

export function ensureHarnessTables(store) {
  if (store.harnessesReady) return;
  store.db.exec(`
    CREATE TABLE IF NOT EXISTS office_harnesses (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      lane TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      command_json TEXT NOT NULL,
      cwd TEXT NOT NULL,
      schedule_every TEXT,
      wake_seat_id TEXT,
      channel_id TEXT,
      timeout_sec INTEGER NOT NULL DEFAULT 60,
      alert_rules_json TEXT NOT NULL DEFAULT '[]',
      receipt_mode TEXT NOT NULL DEFAULT 'structured_json',
      enabled INTEGER NOT NULL DEFAULT 1,
      last_run_id TEXT,
      last_run_at TEXT,
      next_run_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS harness_runs (
      id TEXT PRIMARY KEY,
      harness_id TEXT NOT NULL REFERENCES office_harnesses(id),
      harness_name TEXT NOT NULL,
      lane TEXT NOT NULL DEFAULT '',
      trigger TEXT NOT NULL DEFAULT 'manual',
      triggered_by_seat_id TEXT,
      exit_code INTEGER NOT NULL,
      ok INTEGER NOT NULL,
      receipt_mode TEXT NOT NULL DEFAULT 'structured_json',
      receipt_valid INTEGER,
      receipt_error TEXT,
      alert_triggered INTEGER NOT NULL DEFAULT 0,
      alerts_json TEXT NOT NULL DEFAULT '[]',
      commit_sha TEXT,
      corpus_sha256 TEXT,
      gates_json TEXT NOT NULL DEFAULT '[]',
      metrics_json TEXT NOT NULL DEFAULT '{}',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      report_path TEXT,
      stdout_excerpt TEXT,
      stderr_excerpt TEXT,
      wake_message_id TEXT,
      wake_notice_id TEXT,
      ran_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS harness_runs_by_harness ON harness_runs(harness_id, ran_at DESC);
    CREATE INDEX IF NOT EXISTS harness_runs_by_time ON harness_runs(ran_at DESC);
    CREATE TABLE IF NOT EXISTS owner_item_harnesses (
      owner_item_id TEXT PRIMARY KEY REFERENCES owner_items(id),
      harness_run_id TEXT NOT NULL REFERENCES harness_runs(id),
      attached_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS owner_item_harnesses_by_run ON owner_item_harnesses(harness_run_id);
  `);
  ensureColumn(store.db, 'office_harnesses', 'receipt_mode', "receipt_mode TEXT NOT NULL DEFAULT 'structured_json'");
  ensureColumn(store.db, 'harness_runs', 'receipt_mode', "receipt_mode TEXT NOT NULL DEFAULT 'structured_json'");
  ensureColumn(store.db, 'harness_runs', 'receipt_valid', 'receipt_valid INTEGER');
  ensureColumn(store.db, 'harness_runs', 'receipt_error', 'receipt_error TEXT');
  ensureColumn(store.db, 'harness_runs', 'pipeline_id', 'pipeline_id TEXT');
  ensureColumn(store.db, 'harness_runs', 'cycle_deadline_at', 'cycle_deadline_at TEXT');
  ensureColumn(store.db, 'harness_runs', 'candidate_ref', 'candidate_ref TEXT');
  ensureColumn(store.db, 'harness_runs', 'baseline_ref', 'baseline_ref TEXT');
  ensureColumn(store.db, 'harness_runs', 'scope', 'scope TEXT');
  ensureColumn(store.db, 'harness_runs', 'export_sha256', 'export_sha256 TEXT');
  ensureColumn(store.db, 'harness_runs', 'graded_file_sha256', 'graded_file_sha256 TEXT');
  if (!store.db.inTransaction) store.harnessesReady = true;
}

function validateReceiptMode(raw, fallback = DEFAULT_RECEIPT_MODE) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const mode = String(raw).trim().toLowerCase();
  if (!VALID_RECEIPT_MODES.has(mode)) {
    throw refuse(422, 'INVALID_INPUT', 'receiptMode must be "structured_json" or "exit_code".');
  }
  return mode;
}

export function parseScheduleEveryMs(every) {
  if (every == null || String(every).trim() === '') return null;
  const s = String(every).trim();
  const m = SCHEDULE_RE.exec(s);
  if (!m) throw refuse(422, 'INVALID_INPUT', 'scheduleEvery must be a number followed by m, h, d, or w (e.g. "1d", "6h", "30m").');
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  const mult = unit === 'm' ? 60e3 : unit === 'h' ? 3600e3 : unit === 'd' ? 86400e3 : 7 * 86400e3;
  const ms = n * mult;
  if (ms < 60e3 || ms > 30 * 86400e3) throw refuse(422, 'INVALID_INPUT', 'scheduleEvery must be between 1m and 30d.');
  return { raw: `${n}${unit}`, ms };
}

function validateCommand(command) {
  if (!Array.isArray(command) || command.length < 1 || command.length > 20) {
    throw refuse(422, 'INVALID_INPUT', 'command must be a non-empty argv array of 1 to 20 strings (no shell strings).');
  }
  const clean = [];
  for (const raw of command) {
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 500) {
      throw refuse(422, 'INVALID_INPUT', 'Each command argument must be a non-empty string up to 500 characters.');
    }
    if (/[\r\n\0]/.test(raw)) throw refuse(422, 'INVALID_INPUT', 'Command arguments cannot contain control characters.');
    if (SECRET_PATH_RE.test(raw)) throw refuse(403, 'SECRET_PATH_REFUSED', 'Harness command cannot reference auth or secret files.');
    clean.push(raw);
  }
  return clean;
}

function validateCwd(cwd) {
  const s = String(cwd ?? '').trim();
  if (!s || !path.isAbsolute(s) || s.length > 500) {
    throw refuse(422, 'INVALID_INPUT', 'cwd must be an existing absolute directory path.');
  }
  if (SECRET_PATH_RE.test(s)) throw refuse(403, 'SECRET_PATH_REFUSED', 'Harness cwd cannot reference auth or secret paths.');
  let st = null;
  try { st = fs.statSync(s); } catch {}
  if (!st || !st.isDirectory()) throw refuse(422, 'INVALID_INPUT', 'Harness cwd directory does not exist.');
  return s;
}

function validateAlertRules(rules) {
  if (rules == null) return [];
  if (!Array.isArray(rules) || rules.length > 25) {
    throw refuse(422, 'INVALID_INPUT', 'alertRules must be an array of up to 25 threshold rules.');
  }
  return rules.map((r) => {
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw refuse(422, 'INVALID_INPUT', 'Each alert rule must be an object.');
    const metric = String(r.metric ?? '').trim();
    if (!/^[A-Za-z0-9_.-]{1,80}$/.test(metric)) throw refuse(422, 'INVALID_INPUT', 'Alert rule metric must be 1 to 80 letters, digits, ., _, or -.');
    const op = String(r.op ?? '').trim();
    if (!VALID_OPS.has(op)) throw refuse(422, 'INVALID_INPUT', 'Alert rule op must be one of >, >=, <, <=, ==, !=.');
    const val = r.value;
    if (typeof val !== 'number' && typeof val !== 'boolean' && typeof val !== 'string') {
      throw refuse(422, 'INVALID_INPUT', 'Alert rule value must be a number, boolean, or string.');
    }
    if (typeof val === 'number' && !Number.isFinite(val)) {
      throw refuse(422, 'INVALID_INPUT', 'Alert rule numeric value must be finite.');
    }
    const label = r.label != null ? String(r.label).trim().slice(0, 120) : null;
    return { metric, op, value: val, ...(label ? { label } : {}) };
  });
}

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function formatRunRow(r) {
  if (!r) return null;
  const gates = safeJsonParse(r.gates_json, []);
  const metrics = safeJsonParse(r.metrics_json, {});
  const alerts = safeJsonParse(r.alerts_json, []);
  const gatesTotal = Array.isArray(gates) ? gates.length : 0;
  const gatesPassed = Array.isArray(gates) ? gates.filter((g) => g && g.ok === true).length : 0;
  return {
    id: r.id,
    harnessId: r.harness_id,
    harnessName: r.harness_name,
    lane: r.lane || '',
    trigger: r.trigger || 'manual',
    triggeredBySeatId: r.triggered_by_seat_id || null,
    exitCode: Number(r.exit_code),
    ok: Number(r.ok) === 1,
    receiptMode: VALID_RECEIPT_MODES.has(r.receipt_mode) ? r.receipt_mode : DEFAULT_RECEIPT_MODE,
    receiptValid: r.receipt_valid === null || r.receipt_valid === undefined ? null : Number(r.receipt_valid) === 1,
    ...(r.receipt_error ? { receiptError: r.receipt_error } : {}),
    alertTriggered: Number(r.alert_triggered) === 1,
    alerts,
    ...(r.commit_sha ? { commitSha: r.commit_sha } : {}),
    ...(r.corpus_sha256 ? { corpusSha256: r.corpus_sha256 } : {}),
    ...(r.pipeline_id ? { pipelineId: r.pipeline_id } : {}),
    ...(r.cycle_deadline_at ? { cycleDeadlineAt: r.cycle_deadline_at } : {}),
    ...(r.candidate_ref ? { candidateRef: r.candidate_ref } : {}),
    ...(r.baseline_ref ? { baselineRef: r.baseline_ref } : {}),
    ...(r.scope ? { scope: r.scope } : {}),
    ...(r.export_sha256 ? { exportSha256: r.export_sha256 } : {}),
    ...(r.graded_file_sha256 ? { gradedFileSha256: r.graded_file_sha256 } : {}),
    gates,
    gatesPassed,
    gatesTotal,
    metrics,
    durationMs: Number(r.duration_ms || 0),
    ...(r.report_path ? { reportPath: r.report_path } : {}),
    ...(r.stdout_excerpt ? { stdoutExcerpt: r.stdout_excerpt } : {}),
    ...(r.stderr_excerpt ? { stderrExcerpt: r.stderr_excerpt } : {}),
    ...(r.wake_message_id ? { wakeMessageId: r.wake_message_id } : {}),
    ...(r.wake_notice_id ? { wakeNoticeId: r.wake_notice_id } : {}),
    ranAt: r.ran_at,
  };
}

function formatHarnessRow(store, row) {
  if (!row) return null;
  const lastRun = row.last_run_id
    ? formatRunRow(store.db.prepare('SELECT * FROM harness_runs WHERE id = ?').get(row.last_run_id))
    : null;
  const wakeSeat = row.wake_seat_id && typeof store.seat === 'function' ? store.seat(row.wake_seat_id) : null;
  return {
    id: row.id,
    name: row.name,
    lane: row.lane || '',
    description: row.description || '',
    command: safeJsonParse(row.command_json, []),
    cwd: row.cwd,
    scheduleEvery: row.schedule_every || null,
    wakeSeatId: row.wake_seat_id || null,
    wakeSeatName: wakeSeat?.name || null,
    channelId: row.channel_id || null,
    timeoutSec: Number(row.timeout_sec || 60),
    alertRules: safeJsonParse(row.alert_rules_json, []),
    receiptMode: VALID_RECEIPT_MODES.has(row.receipt_mode) ? row.receipt_mode : DEFAULT_RECEIPT_MODE,
    enabled: Number(row.enabled) === 1,
    lastRunId: row.last_run_id || null,
    lastRunAt: row.last_run_at || null,
    nextRunAt: row.next_run_at || null,
    ...(lastRun ? { lastRun } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function validateHarnessRegistrationInput(input) {
  const name = String(input?.name ?? '').trim();
  if (!NAME_RE.test(name)) {
    throw refuse(422, 'INVALID_INPUT', 'Harness name must be 2 to 80 letters, digits, ., _, :, or - (e.g. "grade-nba").');
  }
  const lane = String(input?.lane ?? '').trim().slice(0, 60);
  const description = String(input?.description ?? '').trim().slice(0, 400);
  const command = validateCommand(input?.command);
  const cwd = validateCwd(input?.cwd);
  const sched = parseScheduleEveryMs(input?.scheduleEvery ?? null);
  const timeoutSec = input?.timeoutSec == null ? 60 : Math.floor(Number(input.timeoutSec));
  if (!Number.isFinite(timeoutSec) || timeoutSec < 5 || timeoutSec > 300) {
    throw refuse(422, 'INVALID_INPUT', 'timeoutSec must be between 5 and 300 seconds.');
  }
  const alertRules = validateAlertRules(input?.alertRules ?? []);
  const receiptMode = validateReceiptMode(input?.receiptMode, DEFAULT_RECEIPT_MODE);
  const enabled = input?.enabled === false ? false : true;
  const wakeSeatId = input?.wakeSeatId ? String(input.wakeSeatId).trim() : null;
  const channelId = input?.channelId ? String(input.channelId).trim() : null;
  return {
    name,
    lane,
    description,
    command,
    cwd,
    scheduleEvery: sched ? sched.raw : null,
    scheduleMs: sched ? sched.ms : null,
    wakeSeatId,
    channelId,
    timeoutSec,
    alertRules,
    receiptMode,
    enabled,
  };
}

export function createHarness(store, input) {
  ensureHarnessTables(store);
  const v = validateHarnessRegistrationInput(input);
  const { name, lane, description, command, cwd, timeoutSec } = v;
  const sched = v.scheduleEvery ? { raw: v.scheduleEvery, ms: v.scheduleMs } : null;
  const wakeSeatId = input?.wakeSeatId ? String(input.wakeSeatId).trim() : null;
  if (wakeSeatId && !store.seat?.(wakeSeatId)) {
    throw refuse(422, 'INVALID_INPUT', 'wakeSeatId must name an existing seat.');
  }
  const channelId = input?.channelId ? String(input.channelId).trim() : null;
  if (channelId && !store.db.prepare('SELECT 1 FROM channels WHERE id = ?').get(channelId)) {
    throw refuse(422, 'INVALID_INPUT', 'channelId must name an existing channel.');
  }
  const alertRules = validateAlertRules(input?.alertRules ?? []);
  const receiptMode = validateReceiptMode(input?.receiptMode, DEFAULT_RECEIPT_MODE);
  const enabled = input?.enabled === false ? 0 : 1;

  const dup = store.db.prepare('SELECT id FROM office_harnesses WHERE name = ?').get(name);
  if (dup) throw refuse(409, 'DUPLICATE_NAME', `A harness named "${name}" already exists.`);

  const now = store.clock();
  const t = now.toISOString();
  const nextRunAt = enabled && sched ? new Date(now.getTime() + sched.ms).toISOString() : null;
  const id = 'hrn_' + randomBytes(10).toString('hex');

  store.db.prepare(`
    INSERT INTO office_harnesses (
      id, name, lane, description, command_json, cwd, schedule_every,
      wake_seat_id, channel_id, timeout_sec, alert_rules_json, receipt_mode, enabled,
      next_run_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, name, lane, description, JSON.stringify(command), cwd, sched?.raw || null,
    wakeSeatId, channelId, timeoutSec, JSON.stringify(alertRules), receiptMode, enabled,
    nextRunAt, t, t,
  );
  store.touch();
  return formatHarnessRow(store, store.db.prepare('SELECT * FROM office_harnesses WHERE id = ?').get(id));
}

export function updateHarness(store, id, input) {
  ensureHarnessTables(store);
  const existing = store.db.prepare('SELECT * FROM office_harnesses WHERE id = ?').get(String(id));
  if (!existing) throw refuse(404, 'NOT_FOUND', 'That harness is not here.');

  const lane = input.lane !== undefined ? String(input.lane ?? '').trim().slice(0, 60) : existing.lane;
  const description = input.description !== undefined ? String(input.description ?? '').trim().slice(0, 400) : existing.description;
  const command = input.command !== undefined ? validateCommand(input.command) : safeJsonParse(existing.command_json, []);
  const cwd = input.cwd !== undefined ? validateCwd(input.cwd) : existing.cwd;
  const sched = input.scheduleEvery !== undefined
    ? parseScheduleEveryMs(input.scheduleEvery)
    : (existing.schedule_every ? parseScheduleEveryMs(existing.schedule_every) : null);
  const timeoutSec = input.timeoutSec !== undefined ? Math.floor(Number(input.timeoutSec)) : Number(existing.timeout_sec || 60);
  if (!Number.isFinite(timeoutSec) || timeoutSec < 5 || timeoutSec > 300) {
    throw refuse(422, 'INVALID_INPUT', 'timeoutSec must be between 5 and 300 seconds.');
  }
  const wakeSeatId = input.wakeSeatId !== undefined ? (input.wakeSeatId ? String(input.wakeSeatId).trim() : null) : existing.wake_seat_id;
  if (wakeSeatId && !store.seat?.(wakeSeatId)) throw refuse(422, 'INVALID_INPUT', 'wakeSeatId must name an existing seat.');
  const channelId = input.channelId !== undefined ? (input.channelId ? String(input.channelId).trim() : null) : existing.channel_id;
  if (channelId && !store.db.prepare('SELECT 1 FROM channels WHERE id = ?').get(channelId)) {
    throw refuse(422, 'INVALID_INPUT', 'channelId must name an existing channel.');
  }
  const alertRules = input.alertRules !== undefined ? validateAlertRules(input.alertRules) : safeJsonParse(existing.alert_rules_json, []);
  const receiptMode = input.receiptMode !== undefined
    ? validateReceiptMode(input.receiptMode)
    : (VALID_RECEIPT_MODES.has(existing.receipt_mode) ? existing.receipt_mode : DEFAULT_RECEIPT_MODE);
  const enabled = input.enabled !== undefined ? (input.enabled ? 1 : 0) : Number(existing.enabled);

  const now = store.clock();
  const t = now.toISOString();
  const nextRunAt = enabled && sched
    ? (input.scheduleEvery !== undefined || (!existing.next_run_at && enabled) ? new Date(now.getTime() + sched.ms).toISOString() : existing.next_run_at)
    : null;

  store.db.prepare(`
    UPDATE office_harnesses
    SET lane = ?, description = ?, command_json = ?, cwd = ?, schedule_every = ?,
        wake_seat_id = ?, channel_id = ?, timeout_sec = ?, alert_rules_json = ?,
        receipt_mode = ?, enabled = ?, next_run_at = ?, updated_at = ?
    WHERE id = ?
  `).run(
    lane, description, JSON.stringify(command), cwd, sched?.raw || null,
    wakeSeatId, channelId, timeoutSec, JSON.stringify(alertRules),
    receiptMode, enabled, nextRunAt, t, existing.id,
  );
  store.touch();
  return formatHarnessRow(store, store.db.prepare('SELECT * FROM office_harnesses WHERE id = ?').get(existing.id));
}

export function deleteHarness(store, id) {
  ensureHarnessTables(store);
  const existing = store.db.prepare('SELECT * FROM office_harnesses WHERE id = ?').get(String(id));
  if (!existing) throw refuse(404, 'NOT_FOUND', 'That harness is not here.');
  const runCount = store.db.prepare('SELECT count(*) AS n FROM harness_runs WHERE harness_id = ?').get(existing.id).n;
  if (runCount > 0) {
    store.db.prepare('UPDATE office_harnesses SET enabled = 0, next_run_at = NULL, updated_at = ? WHERE id = ?')
      .run(store.clock().toISOString(), existing.id);
    store.touch();
    return { id: existing.id, disabled: true, deleted: false, preservedRuns: runCount };
  }
  store.db.prepare('DELETE FROM office_harnesses WHERE id = ?').run(existing.id);
  store.touch();
  return { id: existing.id, disabled: false, deleted: true, preservedRuns: 0 };
}

export function listHarnesses(store, { includeDisabled = false } = {}) {
  try {
    ensureHarnessTables(store);
    const rows = store.db.prepare(
      includeDisabled
        ? 'SELECT * FROM office_harnesses ORDER BY enabled DESC, name ASC'
        : 'SELECT * FROM office_harnesses WHERE enabled = 1 ORDER BY name ASC',
    ).all();
    return rows.map((r) => formatHarnessRow(store, r));
  } catch { return []; }
}

export function listHarnessRuns(store, harnessId, { limit = 30 } = {}) {
  ensureHarnessTables(store);
  const h = store.db.prepare('SELECT id FROM office_harnesses WHERE id = ?').get(String(harnessId));
  if (!h) throw refuse(404, 'NOT_FOUND', 'That harness is not here.');
  const lim = Math.max(1, Math.min(100, Math.floor(Number(limit) || 30)));
  return store.db.prepare('SELECT * FROM harness_runs WHERE harness_id = ? ORDER BY ran_at DESC LIMIT ?')
    .all(h.id, lim)
    .map(formatRunRow);
}

export function getHarnessRun(store, runId) {
  ensureHarnessTables(store);
  const row = store.db.prepare('SELECT * FROM harness_runs WHERE id = ?').get(String(runId));
  if (!row) throw refuse(404, 'NOT_FOUND', 'That harness run is not here.');
  return formatRunRow(row);
}

export function parseReceiptStdout(stdout) {
  const raw = String(stdout || '').trim();
  if (!raw) return null;
  try {
    const whole = JSON.parse(raw);
    if (whole && typeof whole === 'object' && !Array.isArray(whole)) return whole;
  } catch {}
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].startsWith('{')) continue;
    try {
      const obj = JSON.parse(lines[i]);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch {}
  }
  return null;
}

const MAX_STORED_GATES = 60;
const MAX_EVALUATED_GATES = 1000;

function extractGateStatus(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { valid: false, ok: false };
  }
  const vals = [];
  for (const key of ['ok', 'passed', 'pass']) {
    if (Object.prototype.hasOwnProperty.call(item, key) && item[key] !== undefined) {
      if (typeof item[key] !== 'boolean') return { valid: false, ok: false };
      vals.push(item[key]);
    }
  }
  if (vals.length === 0) return { valid: false, ok: false };
  if (vals.some((v) => v !== vals[0])) return { valid: false, ok: false };
  return { valid: true, ok: vals[0] };
}

export function validateStructuredReceipt(rawParsed) {
  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    return { valid: false, errors: ['missing or malformed JSON receipt on stdout'], error: 'missing or malformed JSON receipt on stdout' };
  }
  const errors = [];
  if (typeof rawParsed.ok !== 'boolean') errors.push('ok must be boolean');
  if (typeof rawParsed.lane !== 'string' || !rawParsed.lane.trim()) errors.push('lane must be a non-empty string');
  if (typeof rawParsed.commitSha !== 'string' || !rawParsed.commitSha.trim()) errors.push('commitSha must be a non-empty string');
  if (typeof rawParsed.corpusSha256 !== 'string' || !rawParsed.corpusSha256.trim()) errors.push('corpusSha256 must be a non-empty string');

  const g = rawParsed.gates;
  if (Array.isArray(g)) {
    if (g.length === 0) {
      errors.push('gates must contain at least one gate');
    } else if (g.length > MAX_EVALUATED_GATES) {
      errors.push(`gates exceeds maximum of ${MAX_EVALUATED_GATES} entries`);
    } else {
      for (let i = 0; i < g.length; i++) {
        const item = g[i];
        const status = extractGateStatus(item);
        const hasName = item && typeof item === 'object' && typeof (item.name ?? item.id) === 'string' && String(item.name ?? item.id).trim().length > 0;
        if (!status.valid || !hasName) {
          errors.push(`gates[${i}] must be an object with non-empty name and strictly boolean ok`);
          break;
        }
      }
    }
  } else if (g && typeof g === 'object') {
    const entries = Object.entries(g);
    if (entries.length === 0) {
      errors.push('gates must contain at least one gate');
    } else if (entries.length > MAX_EVALUATED_GATES) {
      errors.push(`gates exceeds maximum of ${MAX_EVALUATED_GATES} entries`);
    } else {
      for (const [k, v] of entries) {
        const validBool = typeof v === 'boolean' || extractGateStatus(v).valid;
        if (!String(k).trim() || !validBool) {
          errors.push(`gates.${k} must have a strictly boolean ok value`);
          break;
        }
      }
    }
  } else {
    errors.push('gates must be a non-empty array or object');
  }

  if (!rawParsed.metrics || typeof rawParsed.metrics !== 'object' || Array.isArray(rawParsed.metrics)) {
    errors.push('metrics must be a plain object');
  }
  if (typeof rawParsed.durationMs !== 'number' || !Number.isFinite(rawParsed.durationMs) || rawParsed.durationMs < 0) {
    errors.push('durationMs must be a non-negative finite number');
  }

  return errors.length
    ? { valid: false, errors, error: `Invalid structured receipt: ${errors.join('; ')}` }
    : { valid: true, errors: [], error: null };
}

function normalizeAllGates(rawGates) {
  if (Array.isArray(rawGates)) {
    return rawGates.slice(0, MAX_EVALUATED_GATES).map((g, idx) => {
      if (typeof g === 'string') return { name: g.slice(0, 80), ok: true, detail: '' };
      if (!g || typeof g !== 'object') return { name: `gate_${idx + 1}`, ok: false, detail: '' };
      const st = extractGateStatus(g);
      return {
        name: String(g.name || g.id || `gate_${idx + 1}`).slice(0, 80),
        ok: st.valid ? st.ok : false,
        detail: String(g.detail ?? g.message ?? g.summary ?? '').slice(0, 240),
      };
    });
  }
  if (rawGates && typeof rawGates === 'object') {
    return Object.entries(rawGates).slice(0, MAX_EVALUATED_GATES).map(([k, v]) => {
      if (v && typeof v === 'object') {
        const st = extractGateStatus(v);
        return { name: String(k).slice(0, 80), ok: st.valid ? st.ok : false, detail: String(v.detail ?? v.message ?? '').slice(0, 240) };
      }
      return { name: String(k).slice(0, 80), ok: v === true, detail: '' };
    });
  }
  return [];
}

function capStoredGates(allGates) {
  if (allGates.length <= MAX_STORED_GATES) return allGates;
  const failed = allGates.filter((g) => g.ok === false);
  if (failed.length >= MAX_STORED_GATES) return failed.slice(0, MAX_STORED_GATES);
  const passed = allGates.filter((g) => g.ok !== false).slice(0, MAX_STORED_GATES - failed.length);
  return [...failed, ...passed];
}

function normalizeMetrics(rawMetrics) {
  if (!rawMetrics || typeof rawMetrics !== 'object' || Array.isArray(rawMetrics)) return {};
  const out = {};
  for (const [k, v] of Object.entries(rawMetrics).slice(0, 60)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') out[k] = v.slice(0, 120);
  }
  return out;
}

function resolveMetricValue(metrics, key) {
  if (!metrics || typeof metrics !== 'object') return undefined;
  if (Object.prototype.hasOwnProperty.call(metrics, key)) return metrics[key];
  const parts = String(key).split('.');
  let cur = metrics;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, p)) return undefined;
    cur = cur[p];
  }
  return cur;
}

export function evaluateAlertRules(rules, metrics) {
  const tripped = [];
  for (const r of Array.isArray(rules) ? rules : []) {
    const actual = resolveMetricValue(metrics, r.metric);
    if (actual === undefined) continue;
    let hit = false;
    if (typeof r.value === 'number' && typeof actual === 'number') {
      if (r.op === '>') hit = actual > r.value;
      else if (r.op === '>=') hit = actual >= r.value;
      else if (r.op === '<') hit = actual < r.value;
      else if (r.op === '<=') hit = actual <= r.value;
      else if (r.op === '==') hit = actual === r.value;
      else if (r.op === '!=') hit = actual !== r.value;
    } else if (r.op === '==') {
      hit = actual === r.value;
    } else if (r.op === '!=') {
      hit = actual !== r.value;
    }
    if (hit) {
      tripped.push({
        metric: r.metric,
        op: r.op,
        threshold: r.value,
        actual,
        label: r.label || `${r.metric} (${actual}) ${r.op} ${r.value}`,
      });
    }
  }
  return tripped;
}

function buildSafeChildEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined) continue;
    if (/(?:TOKEN|SECRET|API_KEY|PASSWORD|COOKIE|PRIVATE_KEY|AUTH)/i.test(k)) continue;
    env[k] = v;
  }
  env.STAFFMOR_HARNESS_RUN = '1';
  return env;
}

function execLocalCommand(command, { cwd, timeoutMs }) {
  return new Promise((resolve) => {
    const started = Date.now();
    execFile(command[0], command.slice(1), {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
      env: buildSafeChildEnv(),
      shell: false,
    }, (err, stdout, stderr) => {
      const elapsed = Math.max(0, Date.now() - started);
      let exitCode = 0;
      if (err) {
        if (typeof err.code === 'number') exitCode = err.code;
        else if (err.killed) exitCode = 124;
        else exitCode = 1;
      }
      resolve({
        exitCode,
        stdout: String(stdout || ''),
        stderr: String(stderr || (err && !stderr ? err.message : '') || ''),
        elapsedMs: elapsed,
      });
    });
  });
}

export async function runHarness(store, harnessId, {
  trigger = 'manual',
  seatId = null,
  wakeOnFail = true,
  pipelineId = null,
  pipelineName = null,
  cycleDeadlineAt = null,
  candidateRef = null,
  baselineRef = null,
} = {}) {
  ensureHarnessTables(store);
  const h = store.db.prepare('SELECT * FROM office_harnesses WHERE id = ? OR name = ?').get(String(harnessId), String(harnessId));
  if (!h) throw refuse(404, 'NOT_FOUND', 'That harness is not here.');
  if (Number(h.enabled) !== 1) throw refuse(409, 'HARNESS_DISABLED', `Harness "${h.name}" is disabled.`);
  const cleanTrigger = VALID_TRIGGERS.has(trigger) ? trigger : 'manual';
  let resolvedPipelineId = null;
  let resolvedCycleDeadlineAt = cycleDeadlineAt ? String(cycleDeadlineAt).trim().slice(0, 80) : null;
  if (pipelineId || pipelineName) {
    const pip = findPipelineRow(store, pipelineId || pipelineName);
    if (!pip) throw refuse(404, 'PIPELINE_NOT_FOUND', `Delivery pipeline "${pipelineId || pipelineName}" was not found.`);
    resolvedPipelineId = pip.id;
    if (!resolvedCycleDeadlineAt) resolvedCycleDeadlineAt = pip.deadline_at || null;
  }
  const pinnedCandidateRef = candidateRef ? String(candidateRef).trim().slice(0, 160) : null;
  const pinnedBaselineRef = baselineRef ? String(baselineRef).trim().slice(0, 160) : null;

  const lockKey = `${store.id}:${h.id}`;
  if (runningHarnesses.has(lockKey)) {
    throw refuse(409, 'HARNESS_BUSY', `Harness "${h.name}" is already running.`);
  }
  runningHarnesses.add(lockKey);

  let execRes;
  try {
    const command = safeJsonParse(h.command_json, []);
    execRes = await execLocalCommand(command, {
      cwd: h.cwd,
      timeoutMs: Math.max(5, Math.min(300, Number(h.timeout_sec || 60))) * 1000,
    });
  } finally {
    runningHarnesses.delete(lockKey);
  }

  const receiptMode = VALID_RECEIPT_MODES.has(h.receipt_mode) ? h.receipt_mode : DEFAULT_RECEIPT_MODE;
  const rawParsed = parseReceiptStdout(execRes.stdout);
  const parsed = rawParsed || {};
  const receiptCheck = receiptMode === 'structured_json' ? validateStructuredReceipt(rawParsed) : null;
  const receiptValid = receiptCheck ? (receiptCheck.valid ? 1 : 0) : null;
  const receiptError = receiptCheck && !receiptCheck.valid ? receiptCheck.error.slice(0, 400) : null;
  const allGates = normalizeAllGates(parsed.gates);
  const gates = capStoredGates(allGates);
  const metrics = normalizeMetrics(parsed.metrics);
  const alertRules = safeJsonParse(h.alert_rules_json, []);
  const alerts = evaluateAlertRules(alertRules, metrics);
  const failedGate = allGates.some((g) => g.ok === false);
  const ok = receiptMode === 'structured_json'
    ? (execRes.exitCode === 0 && Boolean(receiptCheck?.valid) && rawParsed?.ok === true && !failedGate)
    : (execRes.exitCode === 0 && parsed.ok !== false && !failedGate);
  const alertTriggered = alerts.length > 0;
  const lane = String(parsed.lane || h.lane || '').trim().slice(0, 60);
  const commitSha = parsed.commitSha ? String(parsed.commitSha).trim().slice(0, 64) : null;
  const corpusSha256 = parsed.corpusSha256 ? String(parsed.corpusSha256).trim().slice(0, 128) : null;
  const runCandidateRef = pinnedCandidateRef || (parsed.candidateRef ? String(parsed.candidateRef).trim().slice(0, 160) : null);
  const runBaselineRef = pinnedBaselineRef || (parsed.baselineRef ? String(parsed.baselineRef).trim().slice(0, 160) : null);
  const runScope = parsed.scope ? String(parsed.scope).trim().slice(0, 80) : null;
  const exportSha256 = parsed.exportSha256 ? String(parsed.exportSha256).trim().slice(0, 128) : null;
  const gradedFileSha256 = parsed.gradedFileSha256 ? String(parsed.gradedFileSha256).trim().slice(0, 128) : null;
  const durationMs = Number.isFinite(Number(parsed.durationMs)) && Number(parsed.durationMs) >= 0
    ? Math.round(Number(parsed.durationMs))
    : execRes.elapsedMs;
  let reportPath = parsed.reportPath ? String(parsed.reportPath).trim().slice(0, 400) : null;
  if (reportPath && SECRET_PATH_RE.test(reportPath)) reportPath = null;

  const stdoutExcerpt = execRes.stdout.trim().slice(0, 1200) || null;
  const stderrExcerpt = execRes.stderr.trim().slice(0, 1200) || null;
  const now = store.clock();
  const t = now.toISOString();
  const runId = 'hrun_' + randomBytes(10).toString('hex');
  const sched = h.schedule_every ? parseScheduleEveryMs(h.schedule_every) : null;
  const nextRunAt = sched ? new Date(now.getTime() + sched.ms).toISOString() : null;

  return store.tx(() => {
    let wakeMessageId = null;
    let wakeNoticeId = null;
    let wakeRoomId = null;
    let wakeSuppressedDuplicate = false;
    const prevRun = h.last_run_id ? store.db.prepare('SELECT ok, receipt_error, alert_triggered, alerts_json, gates_json, wake_message_id FROM harness_runs WHERE id = ?').get(h.last_run_id) : null;
    const incidentKeyOf = (isOk, alertList, gateList, rErr) => JSON.stringify({
      ok: Boolean(isOk),
      receiptError: rErr || null,
      alerts: (Array.isArray(alertList) ? alertList : []).map((a) => `${a.metric}:${a.op}:${a.threshold}`).sort(),
      badGates: (Array.isArray(gateList) ? gateList : []).filter((g) => g && g.ok === false).map((g) => g.name).sort(),
    });
    const curIncidentKey = (!ok || alertTriggered) ? incidentKeyOf(ok, alerts, gates, receiptError) : null;
    const prevIncidentKey = prevRun && (Number(prevRun.ok) === 0 || Number(prevRun.alert_triggered) === 1)
      ? incidentKeyOf(Number(prevRun.ok) === 1, safeJsonParse(prevRun.alerts_json, []), safeJsonParse(prevRun.gates_json, []), prevRun.receipt_error)
      : null;
    const sameOngoingScheduledIncident = cleanTrigger === 'schedule' && curIncidentKey != null && curIncidentKey === prevIncidentKey;
    if (sameOngoingScheduledIncident) wakeSuppressedDuplicate = true;

    if (wakeOnFail && !sameOngoingScheduledIncident && (!ok || alertTriggered) && h.wake_seat_id && store.enabledSeat?.(h.wake_seat_id)) {
      const owner = store.ownerMember();
      let roomId = h.channel_id || null;
      if (!roomId && owner) {
        let dm = store.db.prepare("SELECT id FROM channels WHERE kind = 'direct' AND seat_id = ? AND member_id = ?").get(h.wake_seat_id, owner.id);
        if (!dm && typeof store.openDirect === 'function') {
          try {
            const opened = store.openDirect({ seatId: h.wake_seat_id, memberId: owner.id });
            if (opened?.channel?.id) dm = { id: opened.channel.id };
          } catch {}
        }
        roomId = dm?.id || null;
      }
      if (roomId) {
        wakeRoomId = roomId;
        wakeMessageId = newId('msg');
        const statusWord = !ok ? 'FAILED' : 'ALERT';
        const reasonParts = [];
        if (execRes.exitCode !== 0) reasonParts.push(`exit ${execRes.exitCode}`);
        if (receiptError) reasonParts.push(receiptError);
        const badGates = gates.filter((g) => !g.ok).map((g) => g.detail ? `${g.name} (${g.detail})` : g.name);
        if (badGates.length) reasonParts.push('failed gates: ' + badGates.join(', '));
        if (alerts.length) reasonParts.push('tripped alerts: ' + alerts.map((a) => a.label).join('; '));
        const lines = [
          `$0 Harness ${statusWord}: ${h.name}${lane ? ` (${lane})` : ''} — run ${runId}`,
          reasonParts.length ? reasonParts.join(' · ') : 'Deterministic grader reported failure.',
          ...(commitSha ? [`Commit: ${commitSha}`] : []),
          ...(reportPath ? [`Report: ${reportPath}`] : []),
        ];
        const ctx = {
          harnessWake: {
            version: 1,
            harnessId: h.id,
            harnessName: h.name,
            runId,
            ok,
            receiptMode,
            receiptValid: receiptValid === null ? null : receiptValid === 1,
            ...(receiptError ? { receiptError } : {}),
            alertTriggered,
            alerts,
          },
        };
        store.db.prepare("INSERT INTO messages(id,channel_id,author,kind,text,created_at,context) VALUES(?,?,'staffmor','note',?,?,?)")
          .run(wakeMessageId, roomId, lines.join('\n'), t, JSON.stringify(ctx));
        const n = store.addNotice({ messageId: wakeMessageId, seatId: h.wake_seat_id, staffmor: false, stepId: wakeMessageId, t });
        wakeNoticeId = n?.id || null;
      }
    }

    store.db.prepare(`
      INSERT INTO harness_runs (
        id, harness_id, harness_name, lane, trigger, triggered_by_seat_id,
        exit_code, ok, receipt_mode, receipt_valid, receipt_error,
        alert_triggered, alerts_json, commit_sha, corpus_sha256,
        pipeline_id, cycle_deadline_at, candidate_ref, baseline_ref, scope, export_sha256, graded_file_sha256,
        gates_json, metrics_json, duration_ms, report_path, stdout_excerpt, stderr_excerpt,
        wake_message_id, wake_notice_id, ran_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      runId, h.id, h.name, lane, cleanTrigger, seatId || null,
      execRes.exitCode, ok ? 1 : 0, receiptMode, receiptValid, receiptError,
      alertTriggered ? 1 : 0, JSON.stringify(alerts),
      commitSha, corpusSha256,
      resolvedPipelineId, resolvedCycleDeadlineAt, runCandidateRef, runBaselineRef, runScope, exportSha256, gradedFileSha256,
      JSON.stringify(gates), JSON.stringify(metrics),
      durationMs, reportPath, stdoutExcerpt, stderrExcerpt,
      wakeMessageId, wakeNoticeId, t,
    );

    store.db.prepare('UPDATE office_harnesses SET last_run_id = ?, last_run_at = ?, next_run_at = ?, updated_at = ? WHERE id = ?')
      .run(runId, t, nextRunAt, t, h.id);
    store.touch();

    const runRow = store.db.prepare('SELECT * FROM harness_runs WHERE id = ?').get(runId);
    const formattedRun = formatRunRow(runRow);
    try { syncPipelineFromHarnessRun(store, { ...formattedRun, harnessLane: h.lane || null }); } catch {}
    const wakeRow = wakeMessageId && typeof store.messageRow === 'function' ? store.messageRow(wakeMessageId) : null;
    return {
      run: formattedRun,
      wake: wakeMessageId ? {
        woke: true,
        seatId: h.wake_seat_id,
        roomId: wakeRoomId,
        messageId: wakeMessageId,
        noticeId: wakeNoticeId,
        message: wakeRow && typeof store.messageView === 'function' ? store.messageView(wakeRow) : null,
      } : { woke: false, ...(wakeSuppressedDuplicate ? { suppressedOngoingIncident: true } : {}) },
    };
  });
}

export function attachHarnessRunToAsk(store, ownerItemId, harnessRunId) {
  ensureHarnessTables(store);
  const cleanId = String(harnessRunId || '').trim();
  if (!cleanId) return null;
  const run = store.db.prepare('SELECT * FROM harness_runs WHERE id = ?').get(cleanId);
  if (!run) throw refuse(404, 'NOT_FOUND', `Harness run "${cleanId}" was not found in this office.`);
  const t = store.clock().toISOString();
  store.db.prepare('INSERT OR REPLACE INTO owner_item_harnesses (owner_item_id, harness_run_id, attached_at) VALUES (?, ?, ?)')
    .run(String(ownerItemId), run.id, t);
  return formatRunRow(run);
}

export function itemHarnessReceipt(store, ownerItemId) {
  try {
    const row = store.db.prepare(`
      SELECT r.*
      FROM owner_item_harnesses l
      JOIN harness_runs r ON r.id = l.harness_run_id
      WHERE l.owner_item_id = ?
    `).get(String(ownerItemId));
    return row ? formatRunRow(row) : null;
  } catch { return null; }
}

export function harnessReceiptsByItems(store, itemIds) {
  const map = new Map();
  if (!itemIds.length) return map;
  try {
    for (let i = 0; i < itemIds.length; i += 200) {
      const rows = store.db.prepare(`
        SELECT l.owner_item_id, r.*
        FROM owner_item_harnesses l
        JOIN harness_runs r ON r.id = l.harness_run_id
        WHERE l.owner_item_id IN (SELECT value FROM json_each(?))
      `).all(JSON.stringify(itemIds.slice(i, i + 200)));
      for (const row of rows) {
        map.set(row.owner_item_id, formatRunRow(row));
      }
    }
  } catch {   }
  return map;
}

export async function sweepDueHarnesses(store, { onWake = null } = {}) {
  let due = [];
  try {
    const hasTable = store.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'office_harnesses'").get();
    if (!hasTable) return [];
    const nowIso = store.clock().toISOString();
    due = store.db.prepare(
      'SELECT id FROM office_harnesses WHERE enabled = 1 AND schedule_every IS NOT NULL AND next_run_at IS NOT NULL AND next_run_at <= ? ORDER BY next_run_at ASC LIMIT 5',
    ).all(nowIso);
  } catch { return []; }

  const results = [];
  for (const row of due) {
    try {
      const res = await runHarness(store, row.id, { trigger: 'schedule', seatId: null, wakeOnFail: true });
      if (res.wake?.woke && res.wake.message && res.wake.roomId && typeof onWake === 'function') {
        try { onWake(res.wake.roomId, res.wake.message); } catch {}
      }
      results.push(res);
    } catch {
    }
  }
  return results;
}
