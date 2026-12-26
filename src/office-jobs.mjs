import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { newId } from './ids.mjs';
import { InputError, obj, str, notFound } from './validate.mjs';

const execFileAsync = promisify(execFile);
const HANDBACK_PRE_TICK_GRACE_MS = 5 * 60 * 1000;
const GENERIC_HANDBACK_BASENAMES = new Set([
  'handoff.md', 'readback.md', 'read.md', 'interim.md', 'result.md', 'summary.md', 'out.md', 'report.md', 'order.md',
]);

const refuse = (status, code, message) => new InputError(message, { status, code });
const newJobId = () => 'ojb_' + randomBytes(10).toString('hex');

export const DEFAULT_QUIET_AFTER_MS = 20 * 60 * 1000;
export const DEFAULT_HANDBACK_REMINDER_MS = 60 * 60 * 1000;
const SECRET_PATH_RE = /(\.header$|\.key$|\.pem$|oauth|credential|secret|token|\.env$|\/access\/|auth)/i;
const ALLOWED_LAUNCHER_BINS = new Set([
  'python3', '/usr/bin/python3', '/usr/local/bin/python3', '/opt/homebrew/bin/python3',
  'node', '/bin/bash', '/bin/sh',
]);
const ALLOWED_LAUNCHER_SCRIPTS = new Set([
  'customcli-job.py', 'gemini-job.py', 'worker-job.py', 'run-on-seat.sh', 'seat-queue.sh', 'bouncer.py', 'codex-slot.sh',
]);

export const OFFICE_JOBS_SQL = `
CREATE TABLE IF NOT EXISTS office_jobs (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'cli',
  task_id TEXT,
  channel_id TEXT,
  reply_to TEXT,
  launcher_seat_id TEXT,
  owner_seat_id TEXT,
  cwd TEXT,
  order_path TEXT,
  log_path TEXT,
  relaunch_json TEXT,
  pid INTEGER,
  state TEXT NOT NULL DEFAULT 'running',
  started_at TEXT NOT NULL,
  last_output_at TEXT,
  last_output_line TEXT,
  quiet_after_ms INTEGER NOT NULL DEFAULT ${DEFAULT_QUIET_AFTER_MS},
  quiet_alerted_at TEXT,
  quiet_alert_message_id TEXT,
  ended_at TEXT,
  exit_code INTEGER,
  handback_path TEXT,
  handback_next TEXT,
  handback_at TEXT,
  handback_message_id TEXT,
  handback_reminded_at TEXT,
  handback_reminder_message_id TEXT,
  handback_answered_at TEXT,
  handback_answer_message_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS office_jobs_active ON office_jobs(state, updated_at DESC);
CREATE INDEX IF NOT EXISTS office_jobs_task ON office_jobs(task_id, updated_at DESC);
`;

function ensureOfficeJobColumn(db, col, defSql) {
  const cols = db.prepare('PRAGMA table_info(office_jobs)').all();
  if (!cols.some((c) => c.name === col)) {
    db.exec(`ALTER TABLE office_jobs ADD COLUMN ${col} ${defSql}`);
  }
}

export function ensureOfficeJobs(store) {
  if (store.officeJobsReady) return;
  store.db.exec(OFFICE_JOBS_SQL);
  ensureOfficeJobColumn(store.db, 'handback_path', 'TEXT');
  ensureOfficeJobColumn(store.db, 'handback_next', 'TEXT');
  ensureOfficeJobColumn(store.db, 'handback_at', 'TEXT');
  ensureOfficeJobColumn(store.db, 'handback_message_id', 'TEXT');
  ensureOfficeJobColumn(store.db, 'handback_reminded_at', 'TEXT');
  ensureOfficeJobColumn(store.db, 'handback_reminder_message_id', 'TEXT');
  ensureOfficeJobColumn(store.db, 'handback_answered_at', 'TEXT');
  ensureOfficeJobColumn(store.db, 'handback_answer_message_id', 'TEXT');
  store.officeJobsReady = true;
}

const clip = (s, n = 200) => {
  const t = String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};

function validateWithHints(input, name, allowed, required = [], aliasHint = '') {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InputError(`${name} must be a JSON object. Accepted fields: ${aliasHint || allowed.join(', ')}.`);
  }
  const allowedSet = new Set(allowed);
  const bad = Object.keys(input).filter((k) => !allowedSet.has(k));
  if (bad.length) {
    throw new InputError(`${name} does not accept: ${bad.join(', ')}. Accepted fields: ${aliasHint || allowed.join(', ')}.`);
  }
  const missing = required.filter((k) => input[k] === undefined || input[k] === null || input[k] === '');
  if (missing.length) {
    throw new InputError(`${name} is missing required field(s): ${missing.join(', ')}. Accepted fields: ${aliasHint || allowed.join(', ')}.`);
  }
  return input;
}

const parseJson = (raw, fallback = null) => {
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
};

export function defaultIsPidAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return Boolean(e && e.code === 'EPERM');
  }
}

export function defaultKillPid(pid, signal = 'SIGTERM') {
  if (!Number.isSafeInteger(pid) || pid <= 1 || pid === process.pid) {
    throw refuse(400, 'INVALID_PID', 'Cannot signal that PID.');
  }
  try {
    process.kill(-pid, signal);
    return true;
  } catch (e) {
    if (e && e.code === 'ESRCH') {
      try {
        process.kill(pid, signal);
        return true;
      } catch (e2) {
        if (e2 && e2.code === 'ESRCH') return false;
        throw e2;
      }
    }
    if (e && e.code === 'EPERM') {
      process.kill(pid, signal);
      return true;
    }
    throw e;
  }
}

function readSingleLogInfo(filePath) {
  if (!filePath || SECRET_PATH_RE.test(filePath)) return null;
  let fd;
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile()) return null;
    const size = st.size;
    let lastLine = '';
    if (size > 0) {
      fd = fs.openSync(filePath, 'r');
      const n = Math.min(size, 8192);
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, size - n);
      const lines = buf.toString('utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length) {
        const raw = lines[lines.length - 1];
        if (raw.startsWith('{')) {
          try {
            const j = JSON.parse(raw);
            lastLine = clip(j.text || j.message || j.result || j.content || raw, 220);
          } catch {
            lastLine = clip(raw, 220);
          }
        } else {
          lastLine = clip(raw, 220);
        }
      }
    }
    return { mtimeMs: st.mtimeMs, size, lastLine, path: filePath };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch {}
  }
}

function companionLogPaths(logPath) {
  if (!logPath || SECRET_PATH_RE.test(logPath)) return [];
  const out = [logPath];
  const base = logPath.endsWith('.err') || logPath.endsWith('.last')
    ? logPath.replace(/\.(?:err|last)$/, '')
    : logPath;
  for (const p of [base, base + '.last', base + '.err']) {
    if (!out.includes(p)) out.push(p);
  }
  return out;
}

function runnerJobLogPaths(row, runnerDir = process.env.STAFFMOR_RUNNER_DIR || process.env.STAFFMOR_CLIS_RUNNER || '') {
  if (!runnerDir || !row?.label || !row.label.includes('/')) return [];
  const slash = row.label.indexOf('/');
  const seat = row.label.slice(0, slash).trim();
  const rawName = row.label.slice(slash + 1).trim();
  if (!seat || !rawName || /[\\/]/.test(seat) || /[\\/]/.test(rawName)) return [];
  const seatDir = path.join(runnerDir, 'jobs', seat);
  const stem = rawName.replace(/\.md(?:\.running)?$/, '').replace(/^ORDER-/, '');
  const suffixes = [
    '-' + rawName + '.json',
    '-' + stem + '.json',
    '-' + stem + '.md.running.json',
    '-ORDER-' + stem + '.json',
    '-ORDER-' + stem + '.md.running.json',
  ];
  try {
    const names = fs.readdirSync(seatDir).filter((n) => n.endsWith('.json') && suffixes.some((s) => n.endsWith(s))).sort();
    const latest = names.pop();
    if (!latest) return [];
    const base = path.join(seatDir, latest);
    return [base + '.last', base + '.err', base];
  } catch {
    return [];
  }
}

function readOutDirFreshness(cwd) {
  if (!cwd || SECRET_PATH_RE.test(cwd)) return 0;
  const outDir = path.join(cwd, 'out');
  let maxMs = 0;
  try {
    const dirSt = fs.statSync(outDir);
    if (dirSt.mtimeMs > maxMs) maxMs = dirSt.mtimeMs;
    const entries = fs.readdirSync(outDir, { withFileTypes: true }).slice(0, 40);
    for (const ent of entries) {
      const p = path.join(outDir, ent.name);
      if (SECRET_PATH_RE.test(p)) continue;
      try {
        const st = fs.statSync(p);
        if (st.mtimeMs > maxMs) maxMs = st.mtimeMs;
      } catch {}
    }
  } catch {}
  return maxMs;
}

function readLogTailInfo(logPath, { row = null, runnerDir = process.env.STAFFMOR_RUNNER_DIR || process.env.STAFFMOR_CLIS_RUNNER || '' } = {}) {
  const candidates = [];
  const seen = new Set();
  for (const p of [...companionLogPaths(logPath), ...runnerJobLogPaths(row, runnerDir)]) {
    if (!p || seen.has(p)) continue;
    seen.add(p);
    const info = readSingleLogInfo(p);
    if (info) candidates.push(info);
  }
  const outMtimeMs = row?.cwd ? readOutDirFreshness(row.cwd) : 0;
  if (!candidates.length && !outMtimeMs) return null;
  let bestMtimeMs = outMtimeMs;
  let bestLine = '';
  let bestLineMtime = -1;
  for (const c of candidates) {
    if (c.mtimeMs > bestMtimeMs && (c.size > 0 || bestMtimeMs === 0)) bestMtimeMs = c.mtimeMs;
    if (c.lastLine && (c.mtimeMs > bestLineMtime || (c.mtimeMs === bestLineMtime && c.path.endsWith('.last')))) {
      bestLine = c.lastLine;
      bestLineMtime = c.mtimeMs;
    }
  }
  if (!bestMtimeMs) return null;
  return { mtimeMs: bestMtimeMs, lastLine: bestLine };
}

async function readSingleLogInfoAsync(filePath) {
  if (!filePath || SECRET_PATH_RE.test(filePath)) return null;
  let fh;
  try {
    const st = await fsp.stat(filePath);
    if (!st.isFile()) return null;
    const size = st.size;
    let lastLine = '';
    if (size > 0) {
      fh = await fsp.open(filePath, 'r');
      const n = Math.min(size, 8192);
      const buf = Buffer.alloc(n);
      await fh.read(buf, 0, n, size - n);
      const lines = buf.toString('utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length) {
        const raw = lines[lines.length - 1];
        if (raw.startsWith('{')) {
          try {
            const j = JSON.parse(raw);
            lastLine = clip(j.text || j.message || j.result || j.content || raw, 220);
          } catch {
            lastLine = clip(raw, 220);
          }
        } else {
          lastLine = clip(raw, 220);
        }
      }
    }
    return { mtimeMs: st.mtimeMs, size, lastLine, path: filePath };
  } catch {
    return null;
  } finally {
    if (fh) try { await fh.close(); } catch {}
  }
}

async function runnerJobLogPathsAsync(row, runnerDir = process.env.STAFFMOR_RUNNER_DIR || process.env.STAFFMOR_CLIS_RUNNER || '') {
  if (!runnerDir || !row?.label || !row.label.includes('/')) return [];
  const slash = row.label.indexOf('/');
  const seat = row.label.slice(0, slash).trim();
  const rawName = row.label.slice(slash + 1).trim();
  if (!seat || !rawName || /[\\/]/.test(seat) || /[\\/]/.test(rawName)) return [];
  const seatDir = path.join(runnerDir, 'jobs', seat);
  const stem = rawName.replace(/\.md(?:\.running)?$/, '').replace(/^ORDER-/, '');
  const suffixes = [
    '-' + rawName + '.json',
    '-' + stem + '.json',
    '-' + stem + '.md.running.json',
    '-ORDER-' + stem + '.json',
    '-ORDER-' + stem + '.md.running.json',
  ];
  try {
    const names = (await fsp.readdir(seatDir)).filter((n) => n.endsWith('.json') && suffixes.some((s) => n.endsWith(s))).sort();
    const latest = names.pop();
    if (!latest) return [];
    const base = path.join(seatDir, latest);
    return [base + '.last', base + '.err', base];
  } catch {
    return [];
  }
}

async function readOutDirFreshnessAsync(cwd) {
  if (!cwd || SECRET_PATH_RE.test(cwd)) return 0;
  const outDir = path.join(cwd, 'out');
  let maxMs = 0;
  try {
    const dirSt = await fsp.stat(outDir);
    if (dirSt.mtimeMs > maxMs) maxMs = dirSt.mtimeMs;
    const entries = (await fsp.readdir(outDir, { withFileTypes: true })).slice(0, 40);
    const stats = await Promise.all(entries.map(async (ent) => {
      const p = path.join(outDir, ent.name);
      if (SECRET_PATH_RE.test(p)) return 0;
      try { return (await fsp.stat(p)).mtimeMs; } catch { return 0; }
    }));
    for (const ms of stats) if (ms > maxMs) maxMs = ms;
  } catch {}
  return maxMs;
}

async function readLogTailInfoAsync(logPath, { row = null, runnerDir = process.env.STAFFMOR_RUNNER_DIR || process.env.STAFFMOR_CLIS_RUNNER || '' } = {}) {
  const runnerPaths = await runnerJobLogPathsAsync(row, runnerDir);
  const uniquePaths = [];
  const seen = new Set();
  for (const p of [...companionLogPaths(logPath), ...runnerPaths]) {
    if (!p || seen.has(p)) continue;
    seen.add(p);
    uniquePaths.push(p);
  }
  const [infos, outMtimeMs] = await Promise.all([
    Promise.all(uniquePaths.map((p) => readSingleLogInfoAsync(p))),
    row?.cwd ? readOutDirFreshnessAsync(row.cwd) : Promise.resolve(0),
  ]);
  const candidates = infos.filter(Boolean);
  if (!candidates.length && !outMtimeMs) return null;
  let bestMtimeMs = outMtimeMs;
  let bestLine = '';
  let bestLineMtime = -1;
  for (const c of candidates) {
    if (c.mtimeMs > bestMtimeMs && (c.size > 0 || bestMtimeMs === 0)) bestMtimeMs = c.mtimeMs;
    if (c.lastLine && (c.mtimeMs > bestLineMtime || (c.mtimeMs === bestLineMtime && c.path.endsWith('.last')))) {
      bestLine = c.lastLine;
      bestLineMtime = c.mtimeMs;
    }
  }
  if (!bestMtimeMs) return null;
  return { mtimeMs: bestMtimeMs, lastLine: bestLine };
}

function applyRefreshedJobRow(store, row, { logInfo = null, now, isPidAlive = defaultIsPidAlive }) {
  let state = row.state;
  let endedAt = row.ended_at || null;
  let lastOutputAt = row.last_output_at || null;
  let lastOutputLine = row.last_output_line || null;
  let quietAlertedAt = row.quiet_alerted_at || null;
  let changed = false;

  if (state === 'running' && logInfo) {
    const startedMs = Date.parse(row.started_at || '') || 0;
    const prevMs = Math.max(startedMs, Date.parse(lastOutputAt || '') || 0);
    if (logInfo.mtimeMs > prevMs + 500) {
      lastOutputAt = new Date(logInfo.mtimeMs).toISOString();
      changed = true;
      if (quietAlertedAt) quietAlertedAt = null;
    }
    if (logInfo.lastLine && logInfo.mtimeMs >= startedMs - 5000 && logInfo.lastLine !== lastOutputLine) {
      lastOutputLine = logInfo.lastLine;
      changed = true;
    }
  }

  if (state === 'running' && row.pid && !isPidAlive(row.pid)) {
    state = 'exited';
    endedAt = endedAt || new Date(now).toISOString();
    changed = true;
  }

  if (changed) {
    const t = new Date(now).toISOString();
    store.db.prepare(`
      UPDATE office_jobs
      SET state = ?, ended_at = ?, last_output_at = ?, last_output_line = ?, quiet_alerted_at = ?, updated_at = ?
      WHERE id = ?
    `).run(state, endedAt, lastOutputAt, lastOutputLine, quietAlertedAt, t, row.id);
    row = { ...row, state, ended_at: endedAt, last_output_at: lastOutputAt, last_output_line: lastOutputLine, quiet_alerted_at: quietAlertedAt, updated_at: t };
  }
  return row;
}

async function refreshJobRowAsync(store, row, { now, isPidAlive = defaultIsPidAlive, skipDiskIo = false }) {
  const logInfo = row.state === 'running' && !skipDiskIo ? await readLogTailInfoAsync(row.log_path, { row }) : null;
  return applyRefreshedJobRow(store, row, { logInfo, now, isPidAlive });
}

function resolveSeatRef(store, ref) {
  if (!ref) return null;
  const s = String(ref).trim();
  if (!s) return null;
  return store.seat(s) || store.db.prepare('SELECT * FROM seats WHERE lower(name) = lower(?) AND enabled = 1 LIMIT 1').get(s) || null;
}

function validateRelaunchSpec(spec) {
  if (!spec || typeof spec !== 'object') return null;
  const command = String(spec.command || '').trim();
  const args = Array.isArray(spec.args) ? spec.args.map((a) => String(a)) : [];
  if (!command) throw new InputError('relaunch.command is required.');
  if (SECRET_PATH_RE.test(command) || args.some((a) => SECRET_PATH_RE.test(a))) {
    throw refuse(403, 'SECRET_PATH_REFUSED', 'Job command cannot reference auth or secret files.');
  }
  const base = path.basename(command);
  const binAllowed = ALLOWED_LAUNCHER_BINS.has(command) || ALLOWED_LAUNCHER_BINS.has(base) || command === process.execPath;
  const scriptAllowed = ALLOWED_LAUNCHER_SCRIPTS.has(base);
  if (!binAllowed && !scriptAllowed) {
    throw refuse(403, 'LAUNCHER_NOT_ALLOWED', `Launcher "${base}" is not in the office job allowlist.`);
  }
  if (args.length > 40) throw new InputError('relaunch.args cannot exceed 40 arguments.');
  return { command, args };
}

function refreshJobRow(store, row, { now, isPidAlive = defaultIsPidAlive, skipDiskIo = false }) {
  let state = row.state;
  let endedAt = row.ended_at || null;
  let lastOutputAt = row.last_output_at || null;
  let lastOutputLine = row.last_output_line || null;
  let quietAlertedAt = row.quiet_alerted_at || null;
  let changed = false;

  if (state === 'running' && !skipDiskIo) {
    const startedMs = Date.parse(row.started_at || '') || 0;
    const logInfo = readLogTailInfo(row.log_path, { row });
    if (logInfo) {
      const prevMs = Math.max(startedMs, Date.parse(lastOutputAt || '') || 0);
      if (logInfo.mtimeMs > prevMs + 500) {
        lastOutputAt = new Date(logInfo.mtimeMs).toISOString();
        changed = true;
        if (quietAlertedAt) {
          quietAlertedAt = null;
        }
      }
      if (logInfo.lastLine && logInfo.mtimeMs >= startedMs - 5000 && logInfo.lastLine !== lastOutputLine) {
        lastOutputLine = logInfo.lastLine;
        changed = true;
      }
    }
  }

  if (state === 'running' && row.pid && !isPidAlive(row.pid)) {
    state = 'exited';
    endedAt = endedAt || new Date(now).toISOString();
    changed = true;
  }

  if (changed) {
    const t = new Date(now).toISOString();
    store.db.prepare(`
      UPDATE office_jobs
      SET state = ?, ended_at = ?, last_output_at = ?, last_output_line = ?, quiet_alerted_at = ?, updated_at = ?
      WHERE id = ?
    `).run(state, endedAt, lastOutputAt, lastOutputLine, quietAlertedAt, t, row.id);
    row = { ...row, state, ended_at: endedAt, last_output_at: lastOutputAt, last_output_line: lastOutputLine, quiet_alerted_at: quietAlertedAt, updated_at: t };
  }
  return row;
}

function jobRowView(store, row, { now = store.clock().getTime() } = {}) {
  const ownerSeat = row.owner_seat_id ? store.seat(row.owner_seat_id) : null;
  const launcherSeat = row.launcher_seat_id ? store.seat(row.launcher_seat_id) : null;
  const relaunch = parseJson(row.relaunch_json, null);
  const startedMs = Date.parse(row.started_at || '') || now;
  const lastActMs = Math.max(startedMs, Date.parse(row.last_output_at || '') || 0);
  const quietMs = row.state === 'running' ? Math.max(0, now - lastActMs) : 0;
  const quietMin = Math.floor(quietMs / 60000);
  const quietThresholdMs = row.quiet_after_ms || DEFAULT_QUIET_AFTER_MS;
  const stalled = row.state === 'running' && quietMs >= quietThresholdMs;

  return {
    id: row.id,
    source: 'office',
    label: row.label,
    kind: row.kind,
    taskId: row.task_id || null,
    channelId: row.channel_id || null,
    replyTo: row.reply_to || null,
    ownerSeatId: row.owner_seat_id || null,
    ownerName: ownerSeat?.name || launcherSeat?.name || 'Agent',
    launcherSeatId: row.launcher_seat_id || null,
    launcherName: launcherSeat?.name || ownerSeat?.name || 'Agent',
    cwd: row.cwd || null,
    orderPath: row.order_path || null,
    logPath: row.log_path || null,
    pid: row.pid || null,
    state: row.state,
    startedAt: row.started_at,
    lastOutputAt: row.last_output_at || null,
    lastOutput: row.last_output_line || null,
    quietMin,
    quietAfterMin: Math.round(quietThresholdMs / 60000),
    stalled,
    quietAlertedAt: row.quiet_alerted_at || null,
    endedAt: row.ended_at || null,
    exitCode: row.exit_code ?? null,
    handbackPath: row.handback_path || null,
    handbackNext: row.handback_next || null,
    handbackAt: row.handback_at || null,
    handbackMessageId: row.handback_message_id || null,
    handbackRemindedAt: row.handback_reminded_at || null,
    handbackReminderMessageId: row.handback_reminder_message_id || null,
    handbackAnsweredAt: row.handback_answered_at || null,
    canStop: row.state === 'running' && Boolean(row.pid),
    canRelaunch: Boolean(relaunch && relaunch.command),
    updatedAt: row.updated_at,
  };
}

function clisJobView(j, { now }) {
  const startedAt = j.started || (j.startedMs ? new Date(j.startedMs).toISOString() : null);
  const quietMin = Number.isFinite(j.quietMin) ? j.quietMin : 0;
  return {
    id: 'cli:' + j.id,
    source: 'clis',
    label: j.label,
    kind: j.kind || 'cli',
    taskId: null,
    channelId: null,
    replyTo: null,
    ownerSeatId: null,
    ownerName: j.seat || j.kind || 'CLI',
    launcherSeatId: null,
    launcherName: j.seat || j.kind || 'CLI',
    cwd: j.lane || null,
    orderPath: j.order || null,
    logPath: j.log || null,
    pid: j.pid || null,
    state: j.state || 'running',
    startedAt,
    lastOutputAt: j.lastAt || null,
    lastOutput: j.last || j.summary || null,
    quietMin,
    quietAfterMin: 20,
    stalled: Boolean(j.stalled),
    quietAlertedAt: null,
    endedAt: j.ended || null,
    exitCode: null,
    canStop: j.state === 'running' && Boolean(j.pid),
    canRelaunch: false,
    updatedAt: j.lastAt || startedAt || new Date(now).toISOString(),
  };
}

export function registerOfficeJob(store, rawInput = {}, { viewer = null } = {}) {
  ensureOfficeJobs(store);
  const aliasHint = 'label (or name), kind, pid, taskId (or task), channelId (or channel), replyTo, ownerSeat (or owner), launcherSeat (or launcher), cwd (or workspace), orderPath (or order), logPath (or log), relaunch, state, lastOutput, quietAfterMin, quietAfterMs';
  const allowedKeys = [
    'id', 'jobId', 'label', 'name', 'kind', 'taskId', 'task', 'channelId', 'channel', 'replyTo',
    'ownerSeatId', 'ownerSeat', 'owner', 'launcherSeatId', 'launcherSeat', 'launcher',
    'cwd', 'workspace', 'dir', 'orderPath', 'order', 'logPath', 'log', 'relaunch',
    'pid', 'state', 'exitCode', 'lastOutput', 'quietAfterMs', 'quietAfterMin',
  ];
  validateWithHints(rawInput, 'The office job', allowedKeys, [], aliasHint);

  const input = {
    ...rawInput,
    label: rawInput.label ?? rawInput.name,
    taskId: rawInput.taskId ?? rawInput.task,
    channelId: rawInput.channelId ?? rawInput.channel,
    ownerSeat: rawInput.ownerSeat ?? rawInput.owner,
    launcherSeat: rawInput.launcherSeat ?? rawInput.launcher,
    cwd: rawInput.cwd ?? rawInput.workspace ?? rawInput.dir,
    orderPath: rawInput.orderPath ?? rawInput.order,
    logPath: rawInput.logPath ?? rawInput.log,
  };
  if (!input.label || !String(input.label).trim()) {
    throw new InputError(`The office job requires label (or name). Accepted fields: ${aliasHint}.`);
  }

  const label = str(input.label, 'Job label', { min: 1, max: 160 });
  const kind = str(input.kind || (label.includes('/') ? label.split('/')[0] : 'cli'), 'Job kind', { min: 1, max: 32 }).toLowerCase();
  const launcherSeat = resolveSeatRef(store, input.launcherSeatId || input.launcherSeat || viewer?.seatId);
  const ownerSeat = resolveSeatRef(store, input.ownerSeatId || input.ownerSeat || launcherSeat?.id || viewer?.seatId);
  if (input.logPath && SECRET_PATH_RE.test(String(input.logPath))) throw refuse(403, 'SECRET_PATH_REFUSED', 'logPath cannot point to a secret/auth file.');
  if (input.orderPath && SECRET_PATH_RE.test(String(input.orderPath))) throw refuse(403, 'SECRET_PATH_REFUSED', 'orderPath cannot point to a secret/auth file.');
  const relaunch = input.relaunch ? validateRelaunchSpec(input.relaunch) : null;

  let pid = null;
  if (input.pid != null) {
    pid = Number(input.pid);
    if (!Number.isSafeInteger(pid) || pid <= 1) throw new InputError('pid must be an integer > 1.');
  }
  const quietAfterMs = input.quietAfterMs != null
    ? Math.max(5000, Math.min(24 * 3600e3, Number(input.quietAfterMs) || DEFAULT_QUIET_AFTER_MS))
    : input.quietAfterMin != null
      ? Math.max(1, Math.min(1440, Number(input.quietAfterMin) || 20)) * 60000
      : DEFAULT_QUIET_AFTER_MS;

  const t = store.clock().toISOString();
  const state = ['running', 'queued', 'stopped', 'exited', 'completed', 'failed'].includes(String(input.state || 'running'))
    ? String(input.state || 'running')
    : 'running';
  const endedAt = ['stopped', 'exited', 'completed', 'failed'].includes(state) ? t : null;
  const exitCode = input.exitCode != null && Number.isFinite(Number(input.exitCode)) ? Number(input.exitCode) : null;

  const existingId = input.id || input.jobId || null;
  const row = store.tx(() => {
    const existing = existingId
      ? store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(String(existingId))
      : (pid
          ? store.db.prepare("SELECT * FROM office_jobs WHERE lower(label) = lower(?) AND (pid = ? OR state = 'running') ORDER BY updated_at DESC LIMIT 1").get(label, pid)
          : null);
    if (existing) {
      store.db.prepare(`
        UPDATE office_jobs
        SET kind = COALESCE(?, kind),
            task_id = COALESCE(?, task_id),
            channel_id = COALESCE(?, channel_id),
            reply_to = COALESCE(?, reply_to),
            launcher_seat_id = COALESCE(?, launcher_seat_id),
            owner_seat_id = COALESCE(?, owner_seat_id),
            cwd = COALESCE(?, cwd),
            order_path = COALESCE(?, order_path),
            log_path = COALESCE(?, log_path),
            relaunch_json = COALESCE(?, relaunch_json),
            pid = COALESCE(?, pid),
            state = ?,
            last_output_at = CASE WHEN ? IS NOT NULL THEN ? ELSE last_output_at END,
            last_output_line = COALESCE(?, last_output_line),
            ended_at = COALESCE(?, ended_at),
            exit_code = COALESCE(?, exit_code),
            updated_at = ?
        WHERE id = ?
      `).run(
        kind, input.taskId || null, input.channelId || null, input.replyTo || null,
        launcherSeat?.id || null, ownerSeat?.id || null,
        input.cwd || null, input.orderPath || null, input.logPath || null,
        relaunch ? JSON.stringify(relaunch) : null, pid, state,
        input.lastOutput ? t : null, input.lastOutput ? t : null,
        input.lastOutput ? clip(input.lastOutput, 220) : null,
        endedAt, exitCode, t, existing.id,
      );
      store.touch();
      return store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(existing.id);
    }
    const id = newJobId();
    store.db.prepare(`
      INSERT INTO office_jobs (
        id, label, kind, task_id, channel_id, reply_to, launcher_seat_id, owner_seat_id,
        cwd, order_path, log_path, relaunch_json, pid, state, started_at,
        last_output_at, last_output_line, quiet_after_ms, ended_at, exit_code, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, label, kind,
      input.taskId || null, input.channelId || null, input.replyTo || null,
      launcherSeat?.id || null, ownerSeat?.id || null,
      input.cwd || null, input.orderPath || null, input.logPath || null,
      relaunch ? JSON.stringify(relaunch) : null,
      pid, state, t,
      input.lastOutput ? t : null,
      input.lastOutput ? clip(input.lastOutput, 220) : null,
      quietAfterMs, endedAt, exitCode, t, t,
    );
    store.touch();
    return store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(id);
  });

  return { job: jobRowView(store, row) };
}

function handbackDedupHash(handbackPath, handbackNext) {
  return createHash('sha256')
    .update(String(handbackPath || '').trim() + '\n' + String(handbackNext || '').trim())
    .digest('hex')
    .slice(0, 12);
}

function resolveLauncherTarget(store, row, fallbackSeatId = null) {
  const targetSeatId = row.launcher_seat_id || row.owner_seat_id || fallbackSeatId || null;
  const targetSeat = targetSeatId ? store.seat(targetSeatId) : null;
  const targetChannel = (row.channel_id && store.channel(row.channel_id))
    || (targetSeat && store.db.prepare("SELECT * FROM channels WHERE kind = 'direct' AND seat_id = ? LIMIT 1").get(targetSeat.id))
    || generalRoom(store);
  return { targetSeatId: targetSeat?.id || targetSeatId, targetSeat, targetChannel };
}

function postHandbackNotice(store, row, {
  handbackPath = '',
  handbackNext = '',
  kind = 'initial',
  now = store.clock().getTime(),
  fallbackSeatId = null,
  onMessage = null,
} = {}) {
  const { targetSeatId, targetSeat, targetChannel } = resolveLauncherTarget(store, row, fallbackSeatId);
  if (!targetChannel) {
    return { notified: false, deduplicated: false, messageId: null, noticeId: null, channelId: null, targetSeatId };
  }

  const t = new Date(now).toISOString();
  const hash12 = handbackDedupHash(handbackPath, handbackNext);
  const cid = (kind === 'reminder' ? 'office-job-handback-reminder:' : 'office-job-handback:') + row.id + ':' + hash12;
  const mention = targetSeat ? '@' + targetSeat.name : 'Lead';
  const taskPart = row.task_id ? ` (task ${row.task_id})` : '';
  const pathPart = handbackPath ? `Hand-back: ${handbackPath}` : '';
  const nextClean = clip(handbackNext || '', 300);
  const nextPart = nextClean
    ? (/^(?:next|needs?\s+(?:a\s+)?decision|decide|stop)/i.test(nextClean) ? nextClean : `NEXT: ${nextClean}`)
    : 'No NEXT line found — review the hand-back file.';

  const text = kind === 'reminder'
    ? [
        `${mention} Hand-back reminder (still unanswered after 60 min) — "${row.label}" (${row.id}${taskPart}).`,
        pathPart,
        nextPart,
        '(Launcher-only final reminder; owner was not pinged.)',
      ].filter(Boolean).join('\n')
    : [
        `${mention} Job hand-back ready — "${row.label}" (${row.id}${taskPart}).`,
        pathPart,
        nextPart,
        '(Launcher-only notice; owner was not pinged.)',
      ].filter(Boolean).join('\n');

  let posted = null;
  let mid = null;
  let noticeId = null;
  let deduplicated = false;

  store.tx(() => {
    const dup = store.db.prepare('SELECT id FROM messages WHERE channel_id = ? AND client_id = ?').get(targetChannel.id, cid);
    if (dup?.id) {
      mid = dup.id;
      deduplicated = true;
      if (targetSeat) {
        const existingNtc = store.db.prepare('SELECT id FROM notices WHERE message_id = ? AND seat_id = ? AND to_staffmor = 0 LIMIT 1').get(mid, targetSeat.id);
        noticeId = existingNtc?.id || null;
      }
    } else {
      mid = newId('msg');
      const replyTo = targetChannel.kind !== 'direct'
        ? (kind === 'reminder' ? (row.reply_to || row.handback_message_id || null) : (row.reply_to || null))
        : null;
      const ctx = JSON.stringify({
        officeJobHandback: {
          version: 1,
          kind,
          jobId: row.id,
          label: row.label,
          path: handbackPath || null,
          next: nextClean || null,
        },
      });
      store.db.prepare("INSERT INTO messages (id, channel_id, author, kind, text, reply_to, created_at, context, client_id) VALUES (?, ?, 'staffmor', 'message', ?, ?, ?, ?, ?)")
        .run(mid, targetChannel.id, text, replyTo, t, ctx, cid);
      if (targetSeat && targetSeat.enabled && store.visible({ seatId: targetSeat.id }, targetChannel)) {
        const ntc = store.addNotice({ messageId: mid, seatId: targetSeat.id, staffmor: false, stepId: mid, t });
        noticeId = ntc?.id || store.db.prepare('SELECT id FROM notices WHERE message_id = ? AND seat_id = ? AND to_staffmor = 0 LIMIT 1').get(mid, targetSeat.id)?.id || null;
      }
      posted = store.messageView(store.messageRow(mid));
    }

    if (kind === 'reminder') {
      store.db.prepare('UPDATE office_jobs SET handback_reminded_at = ?, handback_reminder_message_id = ?, updated_at = ? WHERE id = ?')
        .run(t, mid, t, row.id);
    } else {
      const isNewHandback = !row.handback_message_id || row.handback_message_id !== mid;
      store.db.prepare(`
        UPDATE office_jobs
        SET handback_path = ?,
            handback_next = ?,
            handback_at = COALESCE(CASE WHEN ? = 1 THEN ? ELSE handback_at END, ?),
            handback_message_id = ?,
            handback_reminded_at = CASE WHEN ? = 1 THEN NULL ELSE handback_reminded_at END,
            handback_reminder_message_id = CASE WHEN ? = 1 THEN NULL ELSE handback_reminder_message_id END,
            handback_answered_at = CASE WHEN ? = 1 THEN NULL ELSE handback_answered_at END,
            handback_answer_message_id = CASE WHEN ? = 1 THEN NULL ELSE handback_answer_message_id END,
            updated_at = ?
        WHERE id = ?
      `).run(
        handbackPath || null, nextClean || null,
        isNewHandback ? 1 : 0, t, t,
        mid,
        isNewHandback ? 1 : 0, isNewHandback ? 1 : 0, isNewHandback ? 1 : 0, isNewHandback ? 1 : 0,
        t, row.id,
      );
    }
    store.touch();
  });

  if (posted) onMessage?.(targetChannel.id, posted);
  return {
    notified: Boolean(noticeId),
    deduplicated,
    messageId: mid,
    noticeId,
    channelId: targetChannel.id,
    targetSeatId,
    message: posted,
  };
}

export function handbackOfficeJob(store, id, rawInput = {}, { viewer = null, onMessage = null } = {}) {
  ensureOfficeJobs(store);
  const aliasHint = 'path (or handbackPath/handoffPath), next (or nextLine/handbackNext), state, exitCode, lastOutput (or summary), launcherSeat (or launcher), channelId (or channel), replyTo, taskId, kind, createIfMissing';
  const allowedKeys = [
    'path', 'handbackPath', 'handoffPath', 'next', 'nextLine', 'handbackNext',
    'state', 'exitCode', 'lastOutput', 'summary',
    'launcherSeatId', 'launcherSeat', 'launcher', 'ownerSeatId', 'ownerSeat', 'owner',
    'channelId', 'channel', 'replyTo', 'taskId', 'task', 'kind', 'createIfMissing',
  ];
  validateWithHints(rawInput || {}, 'The job hand-back', allowedKeys, [], aliasHint);

  const handbackPath = String(rawInput.path ?? rawInput.handbackPath ?? rawInput.handoffPath ?? '').trim();
  const handbackNext = String(rawInput.next ?? rawInput.nextLine ?? rawInput.handbackNext ?? '').trim();
  if (!handbackPath && !handbackNext) {
    throw new InputError(`The job hand-back requires path or next. Accepted fields: ${aliasHint}.`);
  }
  if (handbackPath && SECRET_PATH_RE.test(handbackPath)) {
    throw refuse(403, 'SECRET_PATH_REFUSED', 'Hand-back path cannot point to a secret or auth file.');
  }

  const key = String(id || '').trim();
  let row = store.db.prepare('SELECT * FROM office_jobs WHERE id = ? OR lower(label) = lower(?) ORDER BY updated_at DESC LIMIT 1').get(key, key);
  const now = store.clock().getTime();
  const t = new Date(now).toISOString();

  const resolvedLauncher = resolveSeatRef(store, rawInput.launcherSeatId || rawInput.launcherSeat || rawInput.launcher || viewer?.seatId);
  const resolvedOwner = resolveSeatRef(store, rawInput.ownerSeatId || rawInput.ownerSeat || rawInput.owner || resolvedLauncher?.id || viewer?.seatId);
  const explicitChannelId = rawInput.channelId || rawInput.channel || null;

  if (!row) {
    if (rawInput.createIfMissing === false || !key) throw notFound('That office job');
    if (!resolvedLauncher && !resolvedOwner) throw notFound('That office job');
    const reg = registerOfficeJob(store, {
      label: key,
      kind: rawInput.kind || (key.includes('/') ? key.split('/')[0] : 'cli'),
      taskId: rawInput.taskId || rawInput.task || undefined,
      channelId: explicitChannelId || undefined,
      replyTo: rawInput.replyTo || undefined,
      launcherSeatId: resolvedLauncher?.id || undefined,
      ownerSeatId: resolvedOwner?.id || undefined,
      state: ['completed', 'failed', 'exited', 'stopped'].includes(String(rawInput.state || '').toLowerCase()) ? String(rawInput.state).toLowerCase() : 'completed',
      exitCode: rawInput.exitCode != null ? Number(rawInput.exitCode) : 0,
      lastOutput: rawInput.lastOutput ?? rawInput.summary ?? (handbackNext || handbackPath),
    }, { viewer });
    row = store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(reg.job.id);
  } else {
    const exitCode = rawInput.exitCode != null && Number.isFinite(Number(rawInput.exitCode)) ? Number(rawInput.exitCode) : row.exit_code;
    const rawState = String(rawInput.state || '').trim().toLowerCase();
    const nextState = ['completed', 'failed', 'exited', 'stopped'].includes(rawState)
      ? rawState
      : (row.state === 'running' || row.state === 'queued' ? (exitCode != null && exitCode !== 0 ? 'failed' : 'completed') : row.state);
    const lastOut = rawInput.lastOutput ?? rawInput.summary ?? null;
    store.tx(() => {
      store.db.prepare(`
        UPDATE office_jobs
        SET state = ?,
            exit_code = ?,
            ended_at = COALESCE(ended_at, ?),
            launcher_seat_id = COALESCE(?, launcher_seat_id),
            channel_id = COALESCE(?, channel_id),
            reply_to = COALESCE(?, reply_to),
            last_output_at = CASE WHEN ? IS NOT NULL THEN ? ELSE last_output_at END,
            last_output_line = COALESCE(?, last_output_line),
            updated_at = ?
        WHERE id = ?
      `).run(
        nextState, exitCode ?? null, t,
        (rawInput.launcherSeatId || rawInput.launcherSeat || rawInput.launcher) ? (resolvedLauncher?.id || null) : null,
        explicitChannelId,
        rawInput.replyTo || null,
        lastOut ? t : null, lastOut ? t : null, lastOut ? clip(lastOut, 220) : null,
        t, row.id,
      );
      store.touch();
    });
    row = store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(row.id);
  }

  const noticeRes = postHandbackNotice(store, row, {
    handbackPath,
    handbackNext,
    kind: 'initial',
    now,
    fallbackSeatId: resolvedLauncher?.id || viewer?.seatId || null,
    onMessage,
  });

  const fresh = store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(row.id);
  return {
    handback: true,
    notified: noticeRes.notified,
    deduplicated: noticeRes.deduplicated,
    messageId: noticeRes.messageId,
    noticeId: noticeRes.noticeId,
    channelId: noticeRes.channelId,
    targetSeatId: noticeRes.targetSeatId,
    job: jobRowView(store, fresh, { now }),
  };
}

export function completeOfficeJob(store, id, rawInput = {}, { viewer = null, onMessage = null } = {}) {
  ensureOfficeJobs(store);
  validateWithHints(
    rawInput || {},
    'The job completion',
    ['state', 'exitCode', 'lastOutput', 'summary', 'path', 'handbackPath', 'handoffPath', 'next', 'nextLine', 'handbackNext'],
    [],
    'state (completed|failed|exited|stopped), exitCode, lastOutput (or summary), optional path (hand-back path) and next (NEXT line)',
  );
  const key = String(id || '').trim();
  const row = store.db.prepare('SELECT * FROM office_jobs WHERE id = ? OR lower(label) = lower(?) ORDER BY updated_at DESC LIMIT 1').get(key, key);
  if (!row) throw notFound('That office job');
  const now = store.clock().getTime();
  const t = new Date(now).toISOString();
  const exitCode = rawInput.exitCode != null && Number.isFinite(Number(rawInput.exitCode)) ? Number(rawInput.exitCode) : row.exit_code;
  const rawState = String(rawInput.state || '').trim().toLowerCase();
  const nextState = ['completed', 'failed', 'exited', 'stopped'].includes(rawState)
    ? rawState
    : (exitCode != null && exitCode !== 0 ? 'failed' : 'completed');
  const lastOut = rawInput.lastOutput ?? rawInput.summary ?? null;
  const handbackPath = String(rawInput.path ?? rawInput.handbackPath ?? rawInput.handoffPath ?? '').trim();
  const handbackNext = String(rawInput.next ?? rawInput.nextLine ?? rawInput.handbackNext ?? '').trim();
  if (handbackPath && SECRET_PATH_RE.test(handbackPath)) {
    throw refuse(403, 'SECRET_PATH_REFUSED', 'Hand-back path cannot point to a secret or auth file.');
  }

  let updated = store.tx(() => {
    store.db.prepare(`
      UPDATE office_jobs
      SET state = ?, exit_code = ?, ended_at = COALESCE(ended_at, ?),
          last_output_at = CASE WHEN ? IS NOT NULL THEN ? ELSE last_output_at END,
          last_output_line = COALESCE(?, last_output_line),
          updated_at = ?
      WHERE id = ?
    `).run(nextState, exitCode ?? null, t, lastOut ? t : null, lastOut ? t : null, lastOut ? clip(lastOut, 220) : null, t, row.id);
    store.touch();
    return store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(row.id);
  });

  let handback = null;
  if (handbackPath || handbackNext) {
    handback = postHandbackNotice(store, updated, {
      handbackPath,
      handbackNext,
      kind: 'initial',
      now,
      fallbackSeatId: viewer?.seatId || null,
      onMessage,
    });
    updated = store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(row.id);
  }

  return {
    completed: true,
    ...(handback ? { handback: { notified: handback.notified, deduplicated: handback.deduplicated, messageId: handback.messageId, noticeId: handback.noticeId, channelId: handback.channelId, targetSeatId: handback.targetSeatId } } : {}),
    job: jobRowView(store, updated, { now }),
  };
}

function localJobView(store, j, { now }) {
  const startedMs = Number.isFinite(j.ageMs) && j.ageMs > 0 ? now - j.ageMs : now;
  const seat = j.seatHint ? resolveSeatRef(store, j.seatHint) : null;
  const kind = j.label.includes('/') ? j.label.split('/')[0].toLowerCase() : 'cli';
  return {
    id: 'live:' + j.label.replace(/[^A-Za-z0-9._-]/g, '-'),
    source: 'live-ps',
    label: j.label,
    kind,
    taskId: null,
    channelId: null,
    replyTo: null,
    ownerSeatId: seat?.id || null,
    ownerName: seat?.name || j.seatHint || kind,
    launcherSeatId: seat?.id || null,
    launcherName: seat?.name || j.seatHint || kind,
    cwd: null,
    orderPath: null,
    logPath: null,
    pid: j.pid || null,
    state: 'running',
    startedAt: new Date(startedMs).toISOString(),
    lastOutputAt: null,
    lastOutput: clip(j.cmdPreview || '', 160) || null,
    quietMin: 0,
    quietAfterMin: 20,
    stalled: false,
    quietAlertedAt: null,
    endedAt: null,
    exitCode: null,
    canStop: Boolean(j.pid),
    canRelaunch: false,
    updatedAt: new Date(now).toISOString(),
  };
}

export function listOfficeJobs(store, {
  clisSnapshot = null,
  localJobs = null,
  taskId = null,
  channelId = null,
  state = null,
  ownerSeatId = null,
  skipDiskIo = false,
  now = store.clock().getTime(),
  isPidAlive = defaultIsPidAlive,
} = {}) {
  ensureOfficeJobs(store);
  const rawRows = state === 'running'
    ? store.db.prepare("SELECT * FROM office_jobs WHERE state = 'running' ORDER BY updated_at DESC LIMIT 150").all()
    : store.db.prepare('SELECT * FROM office_jobs ORDER BY updated_at DESC LIMIT 150').all();
  const jobs = [];
  const seenLabels = new Set();
  const seenPids = new Set();

  for (const r of rawRows) {
    const fresh = refreshJobRow(store, r, { now, isPidAlive, skipDiskIo });
    const v = jobRowView(store, fresh, { now });
    seenLabels.add(v.label.toLowerCase());
    if (v.pid) seenPids.add(v.pid);
    if (taskId && v.taskId !== taskId) continue;
    if (channelId && v.channelId !== channelId) continue;
    if (ownerSeatId && v.ownerSeatId !== ownerSeatId && v.launcherSeatId !== ownerSeatId) continue;
    if (state && state !== 'all' && v.state !== state) continue;
    jobs.push(v);
  }

  if (!taskId && !channelId && clisSnapshot && Array.isArray(clisSnapshot.jobs)) {
    for (const cj of clisSnapshot.jobs) {
      if (!cj || !cj.label) continue;
      if (seenLabels.has(String(cj.label).toLowerCase())) continue;
      if (cj.pid && seenPids.has(cj.pid)) continue;
      const v = clisJobView(cj, { now });
      seenLabels.add(v.label.toLowerCase());
      if (v.pid) seenPids.add(v.pid);
      if (ownerSeatId && v.ownerSeatId !== ownerSeatId) continue;
      if (state && state !== 'all' && v.state !== state) continue;
      jobs.push(v);
    }
  }

  if (!taskId && !channelId && Array.isArray(localJobs)) {
    for (const lj of localJobs) {
      if (!lj || !lj.label) continue;
      if (seenLabels.has(String(lj.label).toLowerCase())) continue;
      if (lj.pid && seenPids.has(lj.pid)) continue;
      const v = localJobView(store, lj, { now });
      seenLabels.add(v.label.toLowerCase());
      if (v.pid) seenPids.add(v.pid);
      if (ownerSeatId && v.ownerSeatId !== ownerSeatId) continue;
      if (state && state !== 'all' && v.state !== state) continue;
      jobs.push(v);
    }
  }

  const counts = {
    total: jobs.length,
    running: jobs.filter((j) => j.state === 'running').length,
    quiet: jobs.filter((j) => j.stalled).length,
    stopped: jobs.filter((j) => j.state === 'stopped' || j.state === 'exited').length,
  };
  return { jobs, counts };
}

export function jobsForTask(store, taskId, { now = store.clock().getTime(), isPidAlive = defaultIsPidAlive } = {}) {
  if (!taskId) return [];
  ensureOfficeJobs(store);
  const rows = store.db.prepare('SELECT * FROM office_jobs WHERE task_id = ? ORDER BY updated_at DESC LIMIT 20').all(taskId);
  return rows.map((r) => jobRowView(store, refreshJobRow(store, r, { now, isPidAlive }), { now }));
}

export function stopOfficeJob(store, id, {
  viewer = null,
  clisSnapshot = null,
  killFn = defaultKillPid,
  isPidAlive = defaultIsPidAlive,
} = {}) {
  ensureOfficeJobs(store);
  const key = String(id || '').trim();
  let row = store.db.prepare('SELECT * FROM office_jobs WHERE id = ? OR lower(label) = lower(?) ORDER BY updated_at DESC LIMIT 1').get(key, key);

  if (!row && key.startsWith('cli:') && clisSnapshot && Array.isArray(clisSnapshot.jobs)) {
    const cliId = key.slice(4);
    const cj = clisSnapshot.jobs.find((j) => j.id === cliId || j.label === cliId);
    if (cj) {
      const reg = registerOfficeJob(store, {
        label: cj.label,
        kind: cj.kind || 'cli',
        cwd: cj.lane || undefined,
        orderPath: cj.order || undefined,
        logPath: cj.log || undefined,
        pid: cj.pid || undefined,
        state: cj.state || 'running',
      }, { viewer });
      row = store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(reg.job.id);
    }
  }
  if (!row) throw notFound('That office job');

  const now = store.clock().getTime();
  const t = new Date(now).toISOString();
  let signalled = false;
  if (row.pid && isPidAlive(row.pid)) {
    signalled = Boolean(killFn(row.pid, 'SIGTERM'));
  }

  const updated = store.tx(() => {
    store.db.prepare("UPDATE office_jobs SET state = 'stopped', ended_at = ?, updated_at = ? WHERE id = ?")
      .run(t, t, row.id);
    store.touch();
    return store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(row.id);
  });
  return { stopped: true, signalled, job: jobRowView(store, updated, { now }) };
}

export function relaunchOfficeJob(store, id, {
  viewer = null,
  spawnFn = spawn,
  killFn = defaultKillPid,
  isPidAlive = defaultIsPidAlive,
} = {}) {
  ensureOfficeJobs(store);
  const key = String(id || '').trim();
  const row = store.db.prepare('SELECT * FROM office_jobs WHERE id = ? OR lower(label) = lower(?) ORDER BY updated_at DESC LIMIT 1').get(key, key);
  if (!row) throw notFound('That office job');

  const rawRelaunch = parseJson(row.relaunch_json, null);
  const spec = validateRelaunchSpec(rawRelaunch);
  if (!spec) throw refuse(409, 'NO_RELAUNCH_SPEC', `Job "${row.label}" has no relaunch command recorded.`);

  if (row.pid && isPidAlive(row.pid)) {
    try { killFn(row.pid, 'SIGTERM'); } catch {}
  }

  const cwd = row.cwd && fs.existsSync(row.cwd) ? row.cwd : process.cwd();
  const logPath = row.log_path || path.join(cwd, 'office-job-' + row.id + '.log');
  if (SECRET_PATH_RE.test(logPath)) throw refuse(403, 'SECRET_PATH_REFUSED', 'Invalid job log path.');
  fs.mkdirSync(path.dirname(logPath), { recursive: true });

  const outFd = fs.openSync(logPath, 'a');
  let child;
  try {
    child = spawnFn(spec.command, spec.args, {
      cwd,
      detached: true,
      shell: false,
      stdio: ['ignore', outFd, outFd],
      env: { ...process.env, STAFFMOR_OFFICE_JOB_ID: row.id },
    });
    child.unref?.();
  } finally {
    try { fs.closeSync(outFd); } catch {}
  }

  const newPid = Number(child?.pid) || null;
  if (!newPid) throw refuse(500, 'RELAUNCH_FAILED', `Could not spawn relaunch command for "${row.label}".`);

  const now = store.clock().getTime();
  const t = new Date(now).toISOString();
  const updated = store.tx(() => {
    store.db.prepare(`
      UPDATE office_jobs
      SET pid = ?, state = 'running', log_path = ?, started_at = ?, last_output_at = ?,
          quiet_alerted_at = NULL, quiet_alert_message_id = NULL,
          handback_path = NULL, handback_next = NULL, handback_at = NULL, handback_message_id = NULL,
          handback_reminded_at = NULL, handback_reminder_message_id = NULL,
          handback_answered_at = NULL, handback_answer_message_id = NULL,
          ended_at = NULL, exit_code = NULL, updated_at = ?
      WHERE id = ?
    `).run(newPid, logPath, t, t, t, row.id);
    store.touch();
    return store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(row.id);
  });

  return { relaunched: true, pid: newPid, job: jobRowView(store, updated, { now }) };
}

function generalRoom(store) {
  return store.db.prepare("SELECT * FROM channels WHERE kind = 'room' AND lower(name) = 'general' ORDER BY created_at LIMIT 1").get()
    || store.db.prepare("SELECT * FROM channels WHERE kind = 'room' ORDER BY created_at LIMIT 1").get()
    || null;
}

export function ackOfficeJobHandback(store, id, rawInput = {}, { viewer = null } = {}) {
  ensureOfficeJobs(store);
  validateWithHints(
    rawInput || {},
    'The job hand-back acknowledgement',
    ['messageId', 'commit', 'note', 'reason'],
    [],
    'optional messageId, commit, note, reason',
  );
  const key = String(id || '').trim();
  const row = store.db.prepare('SELECT * FROM office_jobs WHERE id = ? OR lower(label) = lower(?) ORDER BY updated_at DESC LIMIT 1').get(key, key);
  if (!row) throw notFound('That office job');
  const now = store.clock().getTime();
  const t = new Date(now).toISOString();
  const alreadyAnswered = Boolean(row.handback_answered_at);
  const marker = String(
    rawInput.messageId
    || (rawInput.commit ? 'commit:' + String(rawInput.commit).trim().slice(0, 40) : '')
    || ('ack:' + (viewer?.seatId || 'owner')),
  ).trim().slice(0, 120);

  const updated = store.tx(() => {
    if (!alreadyAnswered) {
      store.db.prepare('UPDATE office_jobs SET handback_answered_at = ?, handback_answer_message_id = ?, updated_at = ? WHERE id = ?')
        .run(t, marker, t, row.id);
      store.touch();
    }
    return store.db.prepare('SELECT * FROM office_jobs WHERE id = ?').get(row.id);
  });
  return {
    acknowledged: true,
    alreadyAnswered,
    answerRef: updated.handback_answer_message_id || marker,
    job: jobRowView(store, updated, { now }),
  };
}

export function isAutomatedJobWatcherMessage(msg) {
  const cid = String(msg?.client_id ?? msg?.clientId ?? '').trim();
  if (/^(?:mw|nw|cw|jobwatch)-/i.test(cid)) return true;
  const text = String(msg?.text || '').trim();
  if (/^(?:contributor|contributor|Gemini)\s+job\s+[^:\n]+:\s*(?:hand-back|exited|quiet|waiting on|handed back and quiet|started)\b/i.test(text)) {
    return true;
  }
  if (/^@\S+\s+Job\s+\S+\s+\(pid\s+\d+\)/i.test(text)) return true;
  return false;
}

export function jobLabelFamily(label) {
  const raw = String(label || '').trim().toLowerCase().replace(/\.md(?:\.running)?$/, '');
  if (!raw) return '';
  return raw.replace(/[-_](?:r|v|round|pass|try)\d+$/, '');
}

function unprefixedLabelStem(label) {
  const raw = String(label || '').trim();
  if (!raw) return '';
  const slash = raw.indexOf('/');
  const tail = (slash >= 0 ? raw.slice(slash + 1) : raw).trim();
  return tail.replace(/\.md(?:\.running)?$/i, '').replace(/^ORDER-/i, '').trim();
}

export function jobAnswerNeedles(row) {
  const out = [];
  const add = (val, minLen = 4) => {
    const s = String(val || '').trim();
    if (s.length < minLen) return;
    const low = s.toLowerCase();
    if (!out.includes(low)) out.push(low);
  };
  add(row?.id, 4);
  add(row?.label, 4);
  const stem = unprefixedLabelStem(row?.label);
  add(stem, 4);
  if (row?.handback_path) {
    add(row.handback_path, 6);
    const hbBase = path.basename(String(row.handback_path).trim());
    if (hbBase && !GENERIC_HANDBACK_BASENAMES.has(hbBase.toLowerCase())) add(hbBase, 6);
  }
  if (row?.order_path) {
    const ordBase = path.basename(String(row.order_path).trim());
    if (ordBase && !GENERIC_HANDBACK_BASENAMES.has(ordBase.toLowerCase())) add(ordBase, 8);
  }
  return out;
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesJobNeedle(text, needle) {
  if (!text || !needle) return false;
  const hay = String(text).toLowerCase();
  const n = String(needle).toLowerCase();
  if (!hay.includes(n)) return false;
  const prefix = /^[a-z0-9]/.test(n) ? '(?<![a-z0-9])' : '';
  const suffix = /[a-z0-9]$/.test(n) ? '(?![a-z0-9])' : '';
  if (!prefix && !suffix) return true;
  return new RegExp(prefix + escapeRe(n) + suffix, 'i').test(hay);
}

function commitSubjectNeedles(row) {
  const out = [];
  const add = (val, minLen = 4) => {
    const s = String(val || '').trim();
    if (s.length < minLen) return;
    const low = s.toLowerCase();
    if (!out.includes(low)) out.push(low);
  };
  add(row?.id, 4);
  add(row?.label, 4);
  add(unprefixedLabelStem(row?.label), 4);
  return out;
}

function candidateGitDirsForJob(row) {
  const cwd = String(row?.cwd || '').trim();
  if (!cwd || SECRET_PATH_RE.test(cwd)) return [];
  const dirs = [cwd, path.join(cwd, 'lab'), path.join(cwd, 'repo')];
  const uniq = [];
  const seen = new Set();
  for (const d of dirs) {
    const norm = path.resolve(d);
    if (seen.has(norm) || SECRET_PATH_RE.test(norm)) continue;
    seen.add(norm);
    uniq.push(norm);
  }
  return uniq;
}

function parseMatchingGitCommit(stdout, row, gitDir) {
  const needles = commitSubjectNeedles(row);
  if (!needles.length || !stdout) return null;
  const startedMs = Date.parse(row.started_at || '') || 0;
  const handbackMs = Date.parse(row.handback_at || '') || startedMs;
  const minCommitMs = Math.max(startedMs, handbackMs - HANDBACK_PRE_TICK_GRACE_MS);

  for (const rawLine of String(stdout).split(/\r?\n/)) {
    if (!rawLine.trim()) continue;
    const [sha, committedAt, ...subjParts] = rawLine.split('\x1f');
    const subject = subjParts.join('\x1f').trim();
    if (!sha || !committedAt || !subject) continue;
    const commitMs = Date.parse(committedAt);
    if (!Number.isFinite(commitMs) || commitMs < minCommitMs) continue;
    if (needles.some((n) => matchesJobNeedle(subject, n))) {
      return {
        id: 'commit:' + sha.trim().slice(0, 10),
        created_at: new Date(commitMs).toISOString(),
        reason: 'git_commit',
        commitSha: sha.trim(),
        commitSubject: subject,
        gitDir,
      };
    }
  }
  return null;
}

function findJobCommitResolution(row) {
  const dirs = candidateGitDirsForJob(row);
  if (!dirs.length) return null;
  for (const dir of dirs) {
    try {
      if (!fs.existsSync(path.join(dir, '.git'))) continue;
      const args = ['-C', dir, 'log', '-n', '25', '--format=%H%x1f%cI%x1f%s'];
      const out = execFileSync('git', args, { encoding: 'utf8', timeout: 1500, maxBuffer: 256 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
      const hit = parseMatchingGitCommit(out, row, dir);
      if (hit) return hit;
    } catch {}
  }
  return null;
}

async function findJobCommitResolutionAsync(row, gitLogs, sharedMisses) {
  const dirs = candidateGitDirsForJob(row);
  if (!dirs.length) return null;
  let reusedLog = false;
  for (const dir of dirs) {
    try {
      let stdout = gitLogs?.get(dir);
      if (stdout !== undefined) {
        reusedLog = true;
      } else {
        await fsp.access(path.join(dir, '.git'));
        const args = ['-C', dir, 'log', '-n', '25', '--format=%H%x1f%cI%x1f%s'];
        ({ stdout } = await execFileAsync('git', args, { encoding: 'utf8', timeout: 1500, maxBuffer: 256 * 1024 }));
        // Bound retained logs to eight successful reads per sweep.
        if (gitLogs && gitLogs.size < 8) gitLogs.set(dir, stdout);
      }
      const hit = parseMatchingGitCommit(stdout, row, dir);
      // Recheck all directories in priority order before accepting a shared hit.
      if (hit) return reusedLog ? findJobCommitResolutionAsync(row) : hit;
    } catch {}
  }
  if (reusedLog) sharedMisses?.push(row);
  return null;
}

function extractJobRoundNumber(label) {
  const raw = String(label || '').trim().toLowerCase().replace(/\.md(?:\.running)?$/, '');
  const m = raw.match(/[-_](?:r|v|round|pass|try)(\d+)$/);
  return m ? Number(m[1]) : null;
}

function findSuccessorOfficeJob(store, row, targetSeatId) {
  const family = jobLabelFamily(row?.label);
  if (!family || family.length < 4 || !targetSeatId) return null;
  const createdMs = Date.parse(row.created_at || row.started_at || '') || 0;
  const startedMs = Date.parse(row.started_at || '') || createdMs;
  const handbackMs = Date.parse(row.handback_at || '') || startedMs;
  const minSuccMs = Math.max(createdMs, startedMs, handbackMs - HANDBACK_PRE_TICK_GRACE_MS);
  const rowRound = extractJobRoundNumber(row.label);

  const candidates = store.db.prepare(`
    SELECT id, label, cwd, launcher_seat_id, owner_seat_id, created_at
    FROM office_jobs
    WHERE id != ?
      AND created_at > ?
      AND (launcher_seat_id = ? OR (launcher_seat_id IS NULL AND owner_seat_id = ?))
    ORDER BY created_at ASC
    LIMIT 40
  `).all(row.id, row.created_at || row.started_at || '', targetSeatId, targetSeatId);

  const rowLabelLow = String(row.label || '').trim().toLowerCase();
  const rowCwdNorm = row.cwd ? path.resolve(String(row.cwd)) : '';

  for (const succ of candidates) {
    const succMs = Date.parse(succ.created_at || '');
    if (!Number.isFinite(succMs) || succMs < minSuccMs) continue;
    if (jobLabelFamily(succ.label) !== family) continue;
    const succRound = extractJobRoundNumber(succ.label);
    if (rowRound !== null && succRound !== null && succRound < rowRound) continue;
    const succLabelLow = String(succ.label || '').trim().toLowerCase();
    const isNextRound = succLabelLow !== rowLabelLow;
    const isSameWorkspaceRerun = Boolean(rowCwdNorm && succ.cwd && path.resolve(String(succ.cwd)) === rowCwdNorm && succMs > handbackMs);
    if (isNextRound || isSameWorkspaceRerun) {
      return {
        id: 'job:' + succ.id,
        created_at: succ.created_at,
        reason: 'successor_job',
        successorJobId: succ.id,
        successorLabel: succ.label,
      };
    }
  }
  return null;
}

function findLauncherHandbackAnswerFromDb(store, row, targetSeatId) {
  if (!row.handback_message_id || !row.handback_at || !targetSeatId) return null;
  const hbMsg = store.db.prepare('SELECT id, channel_id, reply_to, seq, created_at FROM messages WHERE id = ?').get(row.handback_message_id);
  if (!hbMsg) return null;
  const threadRootId = hbMsg.reply_to || hbMsg.id;

  const threadReplies = store.db.prepare(`
    SELECT id, created_at, client_id, text FROM messages
    WHERE channel_id = ? AND author = 'assistant' AND speaker_seat_id = ?
      AND seq > ? AND (reply_to = ? OR reply_to = ?)
    ORDER BY seq ASC LIMIT 10
  `).all(hbMsg.channel_id, targetSeatId, hbMsg.seq, hbMsg.id, threadRootId);
  const threadReply = threadReplies.find((m) => !isAutomatedJobWatcherMessage(m));
  if (threadReply) return { id: threadReply.id, created_at: threadReply.created_at, reason: 'thread_reply' };

  const ch = store.channel(hbMsg.channel_id);
  if (ch && ch.kind === 'direct') {
    const dmReplies = store.db.prepare(`
      SELECT id, created_at, client_id, text FROM messages
      WHERE channel_id = ? AND author = 'assistant' AND speaker_seat_id = ? AND seq > ?
      ORDER BY seq ASC LIMIT 10
    `).all(hbMsg.channel_id, targetSeatId, hbMsg.seq);
    const dmReply = dmReplies.find((m) => !isAutomatedJobWatcherMessage(m));
    if (dmReply) return { id: dmReply.id, created_at: dmReply.created_at, reason: 'dm_reply' };
  }

  const needles = jobAnswerNeedles(row);
  if (needles.length) {
    const roomMsgs = store.db.prepare(`
      SELECT m.id, m.created_at, m.client_id, m.text, m.channel_id
      FROM messages m
      JOIN channels c ON c.id = m.channel_id
      WHERE m.speaker_seat_id = ?
        AND m.created_at >= ?
        AND m.seq > ?
        AND m.author = 'assistant'
        AND (c.kind = 'room' OR m.channel_id = ?)
      ORDER BY m.seq ASC
      LIMIT 200
    `).all(targetSeatId, hbMsg.created_at || '', hbMsg.seq, hbMsg.channel_id);
    for (const m of roomMsgs) {
      if (isAutomatedJobWatcherMessage(m)) continue;
      if (needles.some((n) => matchesJobNeedle(m.text, n))) {
        return { id: m.id, created_at: m.created_at, reason: 'room_post', channelId: m.channel_id };
      }
    }
  }

  const succ = findSuccessorOfficeJob(store, row, targetSeatId);
  if (succ) return succ;

  return null;
}

export function findLauncherHandbackAnswer(store, row, targetSeatId) {
  return findLauncherHandbackAnswerFromDb(store, row, targetSeatId) || findJobCommitResolution(row);
}

export async function findLauncherHandbackAnswerAsync(store, row, targetSeatId) {
  return findLauncherHandbackAnswerFromDb(store, row, targetSeatId) || await findJobCommitResolutionAsync(row);
}

export function sweepQuietOfficeJobs(store, {
  now = store.clock().getTime(),
  isPidAlive = defaultIsPidAlive,
  handbackReminderMs = DEFAULT_HANDBACK_REMINDER_MS,
  onMessage = null,
} = {}) {
  ensureOfficeJobs(store);
  const running = store.db.prepare("SELECT * FROM office_jobs WHERE state = 'running' ORDER BY started_at ASC LIMIT 100").all();
  const alerted = [];
  const exited = [];
  const handbackReminded = [];
  const handbackAnswered = [];
  const pushed = [];
  const t = new Date(now).toISOString();

  for (const r of running) {
    const fresh = refreshJobRow(store, r, { now, isPidAlive });
    if (fresh.state !== 'running') {
      exited.push({ id: fresh.id, label: fresh.label });
      continue;
    }
    const v = jobRowView(store, fresh, { now });
    if (!v.stalled || fresh.quiet_alerted_at) continue;

    const targetSeatId = fresh.launcher_seat_id || fresh.owner_seat_id || null;
    const targetSeat = targetSeatId ? store.seat(targetSeatId) : null;
    const targetChannel = (fresh.channel_id && store.channel(fresh.channel_id))
      || (targetSeat && store.db.prepare("SELECT * FROM channels WHERE kind = 'direct' AND seat_id = ? LIMIT 1").get(targetSeat.id))
      || generalRoom(store);
    if (!targetChannel) continue;

    const isGpt = String(targetSeat?.platform || '').toLowerCase() === 'chatgpt';
    const mention = targetSeat ? '@' + targetSeat.name : 'Team';
    const taskPart = fresh.task_id ? ` (task ${fresh.task_id})` : '';
    const lastPart = v.lastOutput ? ` Last output: ${clip(v.lastOutput, 140)}` : '';
    const text = isGpt
      ? `${mention} Job quiet alert for ${fresh.label} (${fresh.id}${taskPart}): quiet for ${v.quietMin} min. Stop or relaunch from office jobs if stuck.`
      : `${mention} Quiet job alert — "${fresh.label}" (${fresh.id}${taskPart}) has produced no output for ${v.quietMin} min.${lastPart}\nUse office jobs to stop or relaunch it (launcher-only alert; owner was not pinged).`;

    const cid = 'office-job-quiet:' + fresh.id + ':' + fresh.started_at;
    let posted = null;
    store.tx(() => {
      const dup = store.db.prepare('SELECT id FROM messages WHERE channel_id = ? AND client_id = ?').get(targetChannel.id, cid);
      let mid = dup?.id || null;
      if (!mid) {
        mid = newId('msg');
        const replyTo = targetChannel.kind !== 'direct' ? (fresh.reply_to || null) : null;
        const ctx = JSON.stringify({ officeJobQuiet: { version: 1, jobId: fresh.id, label: fresh.label, quietMin: v.quietMin } });
        store.db.prepare("INSERT INTO messages (id, channel_id, author, kind, text, reply_to, created_at, context, client_id) VALUES (?, ?, 'staffmor', 'message', ?, ?, ?, ?, ?)")
          .run(mid, targetChannel.id, text, replyTo, t, ctx, cid);
        if (targetSeat && targetSeat.enabled && store.visible({ seatId: targetSeat.id }, targetChannel)) {
          store.addNotice({ messageId: mid, seatId: targetSeat.id, staffmor: false, stepId: mid, t });
        }
        posted = store.messageView(store.messageRow(mid));
      }
      store.db.prepare('UPDATE office_jobs SET quiet_alerted_at = ?, quiet_alert_message_id = ?, updated_at = ? WHERE id = ?')
        .run(t, mid, t, fresh.id);
      store.touch();
    });
    if (posted) pushed.push({ channelId: targetChannel.id, message: posted });
    alerted.push({ id: fresh.id, label: fresh.label, targetSeatId, quietMin: v.quietMin });
  }

  const pendingHandbacks = store.db.prepare(`
    SELECT * FROM office_jobs
    WHERE handback_at IS NOT NULL
      AND handback_message_id IS NOT NULL
      AND handback_reminded_at IS NULL
      AND handback_answered_at IS NULL
    ORDER BY handback_at ASC LIMIT 100
  `).all();

  for (const hb of pendingHandbacks) {
    const targetSeatId = hb.launcher_seat_id || hb.owner_seat_id || null;
    const answer = findLauncherHandbackAnswer(store, hb, targetSeatId);
    if (answer) {
      store.tx(() => {
        store.db.prepare('UPDATE office_jobs SET handback_answered_at = ?, handback_answer_message_id = ?, updated_at = ? WHERE id = ?')
          .run(answer.created_at || t, answer.id, t, hb.id);
        store.touch();
      });
      handbackAnswered.push({ id: hb.id, label: hb.label, answerMessageId: answer.id, ...(answer.reason ? { reason: answer.reason } : {}) });
      continue;
    }

    const hbMs = Date.parse(hb.handback_at || '');
    if (!Number.isFinite(hbMs) || now - hbMs < handbackReminderMs) continue;

    const rem = postHandbackNotice(store, hb, {
      handbackPath: hb.handback_path || '',
      handbackNext: hb.handback_next || '',
      kind: 'reminder',
      now,
      onMessage: (chId, msg) => pushed.push({ channelId: chId, message: msg }),
    });
    if (rem.messageId) {
      handbackReminded.push({
        id: hb.id,
        label: hb.label,
        targetSeatId: rem.targetSeatId,
        messageId: rem.messageId,
        noticeId: rem.noticeId,
      });
    }
  }

  for (const p of pushed) onMessage?.(p.channelId, p.message);
  return { alerted, exited, handbackReminded, handbackAnswered };
}

export async function sweepQuietOfficeJobsAsync(store, {
  now = store.clock().getTime(),
  isPidAlive = defaultIsPidAlive,
  handbackReminderMs = DEFAULT_HANDBACK_REMINDER_MS,
  onMessage = null,
} = {}) {
  ensureOfficeJobs(store);
  const running = store.db.prepare("SELECT * FROM office_jobs WHERE state = 'running' ORDER BY started_at ASC LIMIT 100").all();
  const logInfos = await Promise.all(running.map((r) => readLogTailInfoAsync(r.log_path, { row: r }).catch(() => null)));
  const alerted = [];
  const exited = [];
  const handbackReminded = [];
  const handbackAnswered = [];
  const pushed = [];
  const t = new Date(now).toISOString();

  for (let i = 0; i < running.length; i++) {
    const fresh = applyRefreshedJobRow(store, running[i], { logInfo: logInfos[i], now, isPidAlive });
    if (fresh.state !== 'running') {
      exited.push({ id: fresh.id, label: fresh.label });
      continue;
    }
    const v = jobRowView(store, fresh, { now });
    if (!v.stalled || fresh.quiet_alerted_at) continue;

    const targetSeatId = fresh.launcher_seat_id || fresh.owner_seat_id || null;
    const targetSeat = targetSeatId ? store.seat(targetSeatId) : null;
    const targetChannel = (fresh.channel_id && store.channel(fresh.channel_id))
      || (targetSeat && store.db.prepare("SELECT * FROM channels WHERE kind = 'direct' AND seat_id = ? LIMIT 1").get(targetSeat.id))
      || generalRoom(store);
    if (!targetChannel) continue;

    const isGpt = String(targetSeat?.platform || '').toLowerCase() === 'chatgpt';
    const mention = targetSeat ? '@' + targetSeat.name : 'Team';
    const taskPart = fresh.task_id ? ` (task ${fresh.task_id})` : '';
    const lastPart = v.lastOutput ? ` Last output: ${clip(v.lastOutput, 140)}` : '';
    const text = isGpt
      ? `${mention} Job quiet alert for ${fresh.label} (${fresh.id}${taskPart}): quiet for ${v.quietMin} min. Stop or relaunch from office jobs if stuck.`
      : `${mention} Quiet job alert — "${fresh.label}" (${fresh.id}${taskPart}) has produced no output for ${v.quietMin} min.${lastPart}\nUse office jobs to stop or relaunch it (launcher-only alert; owner was not pinged).`;

    const cid = 'office-job-quiet:' + fresh.id + ':' + fresh.started_at;
    let posted = null;
    store.tx(() => {
      const dup = store.db.prepare('SELECT id FROM messages WHERE channel_id = ? AND client_id = ?').get(targetChannel.id, cid);
      let mid = dup?.id || null;
      if (!mid) {
        mid = newId('msg');
        const replyTo = targetChannel.kind !== 'direct' ? (fresh.reply_to || null) : null;
        const ctx = JSON.stringify({ officeJobQuiet: { version: 1, jobId: fresh.id, label: fresh.label, quietMin: v.quietMin } });
        store.db.prepare("INSERT INTO messages (id, channel_id, author, kind, text, reply_to, created_at, context, client_id) VALUES (?, ?, 'staffmor', 'message', ?, ?, ?, ?, ?)")
          .run(mid, targetChannel.id, text, replyTo, t, ctx, cid);
        if (targetSeat && targetSeat.enabled && store.visible({ seatId: targetSeat.id }, targetChannel)) {
          store.addNotice({ messageId: mid, seatId: targetSeat.id, staffmor: false, stepId: mid, t });
        }
        posted = store.messageView(store.messageRow(mid));
      }
      store.db.prepare('UPDATE office_jobs SET quiet_alerted_at = ?, quiet_alert_message_id = ?, updated_at = ? WHERE id = ?')
        .run(t, mid, t, fresh.id);
      store.touch();
    });
    if (posted) pushed.push({ channelId: targetChannel.id, message: posted });
    alerted.push({ id: fresh.id, label: fresh.label, targetSeatId, quietMin: v.quietMin });
  }

  const pendingHandbacks = store.db.prepare(`
    SELECT * FROM office_jobs
    WHERE handback_at IS NOT NULL
      AND handback_message_id IS NOT NULL
      AND handback_reminded_at IS NULL
      AND handback_answered_at IS NULL
    ORDER BY handback_at ASC LIMIT 100
  `).all();

  const checkHandback = async (hb, gitLogs, sharedMisses) => {
    const targetSeatId = hb.launcher_seat_id || hb.owner_seat_id || null;
    const hbMs = Date.parse(hb.handback_at || '');
    const beforeReminder = now - hbMs < handbackReminderMs;
    // A due reminder must see commits that arrived during this pass.
    const answer = findLauncherHandbackAnswerFromDb(store, hb, targetSeatId)
      || await findJobCommitResolutionAsync(hb, beforeReminder ? gitLogs : null, sharedMisses);
    if (!answer && (!Number.isFinite(hbMs) || beforeReminder)) return;

    // An acknowledgement, reminder or replacement can land while Git runs.
    const pending = store.db.prepare(`
      SELECT 1 FROM office_jobs WHERE id = ? AND handback_message_id = ? AND handback_at = ?
        AND handback_answered_at IS NULL AND handback_reminded_at IS NULL
    `).get(hb.id, hb.handback_message_id, hb.handback_at);
    if (!pending) return;
    if (answer) {
      store.tx(() => {
        store.db.prepare('UPDATE office_jobs SET handback_answered_at = ?, handback_answer_message_id = ?, updated_at = ? WHERE id = ?')
          .run(answer.created_at || t, answer.id, t, hb.id);
        store.touch();
      });
      handbackAnswered.push({ id: hb.id, label: hb.label, answerMessageId: answer.id, ...(answer.reason ? { reason: answer.reason } : {}) });
      return;
    }

    const rem = postHandbackNotice(store, hb, {
      handbackPath: hb.handback_path || '',
      handbackNext: hb.handback_next || '',
      kind: 'reminder',
      now,
      onMessage: (chId, msg) => pushed.push({ channelId: chId, message: msg }),
    });
    if (rem.messageId) {
      handbackReminded.push({
        id: hb.id,
        label: hb.label,
        targetSeatId: rem.targetSeatId,
        messageId: rem.messageId,
        noticeId: rem.noticeId,
      });
    }
  };

  // A matching commit could arrive mid-sweep and leave the 25-commit
  // window by the next tick. Refresh shared misses once before returning.
  const gitLogs = new Map();
  const sharedMisses = [];
  for (const hb of pendingHandbacks) await checkHandback(hb, gitLogs, sharedMisses);
  if (sharedMisses.length) {
    gitLogs.clear();
    for (const hb of sharedMisses) await checkHandback(hb, gitLogs);
    const order = new Map(pendingHandbacks.map((hb, i) => [hb.id, i]));
    handbackAnswered.sort((a, b) => order.get(a.id) - order.get(b.id));
  }

  for (const p of pushed) onMessage?.(p.channelId, p.message);
  return { alerted, exited, handbackReminded, handbackAnswered };
}
