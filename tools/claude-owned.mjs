#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { claudeEnv, probeClaude, turnArgs, turnSettings, claudeEvent, claudeReconcile, launchEvidence, envelopeText, workFolderCheck, isCommand, DECLINED_WORDS, VIA, PROVIDER, DEFAULT_ALLOW, DEFAULT_PERMISSION_MODE, WORK_FOLDER } from './claude-driver.mjs';
import { COMMAND_LINE, commandTargets } from './claude-office-mcp.mjs';
import { listProcesses, processStart, namesSession, privateFolders, treeKill } from './claude-windows.mjs';
import { proofState } from './claude-windows-proof.mjs';
import { observeClaudeOnboarding } from '../src/onboarding.mjs';
import { originalSetupRequestRecords } from '../src/setup-original-request.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OPEN = ['sending', 'started', 'waiting-owner'];
export const CLAUDE_CONFIG_FORMAT = 'staffmor.claude-connection';

const argOf = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const configPath = argOf('--config') ? path.resolve(argOf('--config')) : null;
const parentPid = Number(argOf('--parent')) || null;
let C = null;
const fault = (code) => { try { fs.appendFileSync(C?.logFile || path.join(path.dirname(configPath || '.'), 'claude-connector.log'), new Date().toISOString() + ' CONNECTOR settings-fault code=' + code + '\n'); } catch {   } console.error('claude-owned: settings fault ' + code); process.exit(78); };
let RAW = null;
try { RAW = fs.readFileSync(configPath, 'utf8'); C = JSON.parse(RAW); } catch { fault('config-unreadable'); }
const scopeOf = (c) => { const { claudeBin, office, ...rest } = c || {}; return JSON.stringify(rest); };
const SCOPE = scopeOf(C);
if (C.format !== CLAUDE_CONFIG_FORMAT || C.version !== 1) fault('config-format');
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(C.office || '') || !/^org_[a-z2-7]{20}$/.test(C.orgId || '')) fault('office-or-org');
if (!['all', 'claude-platform'].includes(C.seats) || typeof C.staffmor !== 'boolean' || !Number.isSafeInteger(C.startAfterSeq) || C.startAfterSeq < 0) fault('scope');
if (!C.dir || !fs.existsSync(C.dir) || !C.access) fault('folders');
const home = path.join(C.dir, 'data', 'onboarding', 'claude');
C = {
  heartbeatMs: 30000, settleMs: 150, turnCeilingMs: 30 * 60 * 1000, sigintGraceMs: 60000, unpromptedPerHour: 6, maxTurns: 3,
  usageRetryMs: 15 * 60 * 1000, usageRetryCapMs: 2 * 3600 * 1000, authRetryMs: 30000, authRetryCapMs: 30 * 60 * 1000, authRelaunches: 3,
  busyRetryMs: 30000, busyRetryCapMs: 15 * 60 * 1000, busyRelaunches: 3, probeCacheMs: 60000, stopGraceMs: 1500, watchMs: 1000, exitGraceMs: 3000,
  noticeTries: 5, noticeRetryCapMs: 30 * 60 * 1000,
  outputPollMs: process.platform === 'win32' ? 1000 : 0, outputWatch: true,
  model: null, askTimeoutMs: null, ...C,
  permissionMode: DEFAULT_PERMISSION_MODE, allow: DEFAULT_ALLOW,
  ledger: path.join(home, 'ledger.sqlite'), runsDir: path.join(home, 'runs'), statusFile: path.join(home, 'status.json'), logFile: path.join(home, 'connector.log'),
  retryFile: path.join(home, 'retry.json'), lease: path.join(C.dir, 'data', 'onboarding', 'claude-runtime.json'), workDir: path.join(C.dir, WORK_FOLDER),
  staffmorHome: process.env.STAFFMOR_HOME || path.join(os.homedir(), '.staffmor'),
};
fs.mkdirSync(C.runsDir, { recursive: true, mode: 0o700 });
try { if (!fs.existsSync(C.workDir) && !isLink(C.workDir)) fs.mkdirSync(C.workDir, { mode: 0o700 }); } catch {   }
function isLink(p) { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } }
const keyFile = (name) => path.join(C.access, name + '.header');
const connectorKey = () => { const m = /^Authorization: Bearer (stk_[A-Za-z0-9_-]+)\s*$/.exec(fs.readFileSync(keyFile('connector'), 'utf8')); if (!m) throw new Error('connector-key'); return m[1]; };
try { connectorKey(); } catch { fault('connector-key'); }

const log = (line) => { try { fs.appendFileSync(C.logFile, new Date().toISOString() + ' ' + line + '\n', { mode: 0o600 }); } catch {   } };
const now = () => new Date().toISOString();
const age = (iso) => (iso ? Math.round((Date.now() - Date.parse(iso)) / 1000) : 0);
const code = (e) => String(e?.message || e).replace(/[^\w-]/g, '_').slice(0, 60);

const db = new DatabaseSync(C.ledger);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS attempts(attempt_id TEXT PRIMARY KEY, seat_id TEXT NOT NULL, notice_ids TEXT NOT NULL, state TEXT NOT NULL,
  pid INTEGER, pid_start TEXT, output_path TEXT NOT NULL, err_path TEXT, batch_path TEXT, turn_id TEXT, session_id TEXT,
  prompted INTEGER NOT NULL DEFAULT 1, continues TEXT, started_at TEXT NOT NULL, first_event_at TEXT, ended_at TEXT, exit_code INTEGER,
  usage TEXT, reason TEXT, settled_by TEXT);
CREATE TABLE IF NOT EXISTS pending(notice_id TEXT PRIMARY KEY, seat_id TEXT NOT NULL, seq INTEGER NOT NULL, prompted INTEGER NOT NULL,
  notice TEXT NOT NULL, attempt_id TEXT, cut_by TEXT, seen_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS seats(seat_id TEXT PRIMARY KEY, name TEXT NOT NULL, session_id TEXT, confirmed INTEGER NOT NULL DEFAULT 0, hold_until TEXT);
CREATE TABLE IF NOT EXISTS counts(seat_id TEXT NOT NULL, hour TEXT NOT NULL, turns INTEGER NOT NULL, PRIMARY KEY(seat_id, hour));
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS owed(owed_id TEXT PRIMARY KEY, seat_id TEXT NOT NULL, notice_ids TEXT NOT NULL, words TEXT NOT NULL, at TEXT NOT NULL, told_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS one_inflight_per_seat ON attempts(seat_id) WHERE state IN ('sending','started','waiting-owner');`);
for (const [t, c] of [['attempts', 'evidence TEXT'], ['attempts', 'told_at TEXT'], ['pending', 'resends INTEGER NOT NULL DEFAULT 0'], ['attempts', 'told_words TEXT'], ['seats', 'busy_tries INTEGER NOT NULL DEFAULT 0'],
  ['seats', 'requeue_tries INTEGER NOT NULL DEFAULT 0'], ['seats', 'requeue_next TEXT'], ['owed', 'tries INTEGER NOT NULL DEFAULT 0'], ['owed', 'next_at TEXT'], ['owed', 'label TEXT'],
  ['attempts', 'tell_tries INTEGER NOT NULL DEFAULT 0'], ['attempts', 'tell_next TEXT'], ['attempts', 'label TEXT']]) { try { db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + c); } catch {   } }
const q = (sql) => db.prepare(sql);
const attemptRow = (id) => q('SELECT * FROM attempts WHERE attempt_id = ?').get(id);
const setAttempt = (id, fields) => { const k = Object.keys(fields); q('UPDATE attempts SET ' + k.map((x) => x + ' = ?').join(', ') + ' WHERE attempt_id = ?').run(...k.map((x) => fields[x]), id); };
const meta = (k) => q('SELECT v FROM meta WHERE k = ?').get(k)?.v ?? null;
const setMeta = (k, v) => q('INSERT INTO meta(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, String(v));
const hourKey = () => new Date().toISOString().slice(0, 13);
const seatRow = (id) => q('SELECT * FROM seats WHERE seat_id = ?').get(id);
const seatName = (id) => (seatRow(id)?.name || id).replace(/\s+/g, '_');
const FOREVER = '9999-12-31T00:00:00.000Z';
const noticeBackoff = (n) => Math.min(C.heartbeatMs * 2 ** Math.max(0, n - 1), C.noticeRetryCapMs);
const nextTry = (n) => (n >= C.noticeTries ? FOREVER : new Date(Date.now() + noticeBackoff(n)).toISOString());
const labelOf = (notices) => { const n = notices[0]; if (!n) return null; return JSON.stringify({ quote: String(n.text ?? '').trim().split('\n')[0].replace(/\s+/g, ' ').slice(0, 80), channel: n.channel?.name || null, more: notices.length - 1 }); };
const labelOfIds = (ids) => labelOf(ids.map((id) => q('SELECT notice FROM pending WHERE notice_id = ?').get(id)).filter(Boolean).map((r) => JSON.parse(r.notice)));
const logSeat = (a, from, to) => log('SEAT ' + seatName(a.seat_id) + ' ' + a.attempt_id + ' ' + from + '→' + to + ' pid=' + (a.pid || '-') + ' age=' + age(a.started_at) + (a.reason ? ' reason=' + a.reason : ''));

function seatFor(n) {
  if (n.to?.staffmor) return C.staffmor ? { id: 'staffmor', name: 'Staffmor', header: keyFile('staffmor') } : null;
  const id = n.to?.seatId;
  if (!/^seat_[a-z2-7]{20}$/.test(id || '')) return null;
  if (C.seats === 'claude-platform' && n.to.platform !== 'claude') return null;
  return fs.existsSync(keyFile(id)) ? { id, name: n.to.name || 'Agent', header: keyFile(id) } : null;
}
const headerFor = (id) => keyFile(id === 'staffmor' ? 'staffmor' : id);

let claude = { reachable: false, signedIn: null, reason: 'not-checked', at: 0 };
let hold = (() => { try { return JSON.parse(meta('hold')) || null; } catch { return null; } })();
const tries = () => { try { return JSON.parse(meta('tries')) || {}; } catch { return {}; } };
const backoffMs = (kind, n) => Math.min((kind === 'usage' ? C.usageRetryMs : C.authRetryMs) * 2 ** Math.max(0, n - 1), kind === 'usage' ? C.usageRetryCapMs : C.authRetryCapMs);
let retryTimer = null;
function saveHold(h) {
  hold = h; setMeta('hold', JSON.stringify(h));
  clearTimeout(retryTimer); retryTimer = null;
  if (h?.nextAt) retryTimer = setTimeout(retryHold, Math.max(0, Date.parse(h.nextAt) - Date.now()) + 20);
  writeStatus();
}
function holdSeats(kind) {
  const t = tries(); t[kind] = (t[kind] || 0) + 1; setMeta('tries', JSON.stringify(t));
  const refused = kind === 'auth' && t.auth > C.authRelaunches;
  saveHold({ kind: refused ? 'auth-refused' : kind, at: now(), tries: t[kind], nextAt: refused ? null : new Date(Date.now() + backoffMs(kind, t[kind])).toISOString() });
  log('CONNECTOR hold fault=' + hold.kind + ' tries=' + t[kind] + ' next=' + (hold.nextAt || 'owner-retry'));
  sendBindings();
}
function retryHold() {
  retryTimer = null;
  if (stopping || !hold?.nextAt || Date.parse(hold.nextAt) > Date.now()) return;
  if (hold.kind === 'auth' && !checkClaude({ fresh: true }).signedIn) { saveHold({ ...hold, nextAt: new Date(Date.now() + backoffMs('auth', hold.tries)).toISOString() }); return; }
  log('CONNECTOR retry fault=' + hold.kind + ' tries=' + hold.tries);
  saveHold(null); sendBindings(); admitAll();
}
function ownerRetry() {
  let r; try { r = JSON.parse(fs.readFileSync(C.retryFile, 'utf8')); } catch { return; }
  if (!r?.at || r.at === meta('retryAt')) return;
  setMeta('retryAt', r.at);
  const busy = q('SELECT count(*) AS n FROM seats WHERE busy_tries > 0 OR hold_until IS NOT NULL').get().n;
  const notices = q('SELECT count(*) AS n FROM seats WHERE requeue_tries > 0').get().n + q('SELECT count(*) AS n FROM owed WHERE told_at IS NULL AND tries > 0').get().n
    + q('SELECT count(*) AS n FROM attempts WHERE told_at IS NULL AND tell_tries > 0').get().n;
  if (!hold && !Object.keys(tries()).length && !busy && !notices) return;
  log('CONNECTOR owner-retry fault=' + (hold?.kind || '-') + ' busy-seats=' + busy + ' notices=' + notices);
  q('UPDATE seats SET hold_until = NULL, busy_tries = 0, requeue_tries = 0, requeue_next = NULL').run();
  q('UPDATE owed SET tries = 0, next_at = NULL WHERE told_at IS NULL').run();
  q('UPDATE attempts SET tell_tries = 0, tell_next = NULL WHERE told_at IS NULL').run();
  setMeta('tries', '{}'); windowsTries = 0; saveHold(null); checkClaude({ fresh: true }); sendBindings();
  retellAll().catch((e) => log('CONNECTOR retell-failed code=' + code(e))); reconcileAll(); admitAll();
}
function checkClaude({ fresh = false } = {}) {
  if (!fresh && Date.now() - claude.at < C.probeCacheMs) return claude;
  const r = probeClaude({ binary: C.claudeBin });
  const prev = claude;
  claude = { ...r, at: Date.now() };
  if (prev.reachable !== claude.reachable || prev.reason !== claude.reason) log('CONNECTOR claude reachable=' + claude.reachable + ' signedIn=' + claude.signedIn + ' reason=' + (claude.reason || '-'));
  return claude;
}
const reachable = () => !hold && claude.reachable;

async function api(method, p, body) {
  const r = await fetch(C.office + '/api/orgs/' + C.orgId + p, {
    method, headers: { Authorization: 'Bearer ' + connectorKey(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(stopping ? 1500 : 10000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('office-' + r.status + '-' + (j.code || '')); e.status = r.status; throw e; }
  return j;
}
const quiet = (p, what) => p.catch((e) => log('CONNECTOR office-refused call=' + what + ' code=' + code(e)));

let lastBindingsAt = null;
async function sendBindings() {
  const ids = q('SELECT seat_id, session_id FROM seats').all().filter((s) => s.seat_id === 'staffmor' || fs.existsSync(headerFor(s.seat_id)));
  const ok = reachable() && !stopping;
  try {
    await api('POST', '/connector', { via: VIA, reachable: ok ? ids.map((s) => s.seat_id) : [], unreachable: ok ? [] : ids.map((s) => s.seat_id),
      sessions: ids.filter((s) => s.session_id).map((s) => ({ provider: PROVIDER, seatId: s.seat_id, sessionId: s.session_id })) });
    lastBindingsAt = now();
  } catch (e) { log('CONNECTOR bindings-failed code=' + code(e)); }
}
function rememberSeat(seat) {
  q('INSERT INTO seats(seat_id, name) VALUES (?, ?) ON CONFLICT(seat_id) DO UPDATE SET name = excluded.name').run(seat.id, seat.name);
}
if (C.staffmor) rememberSeat({ id: 'staffmor', name: 'Staffmor' });

let liveUp = false, liveBackoff = 1000, liveReq = null, everUp = false;
function openLive() {
  if (stopping) return;
  const u = new URL(C.office + '/api/orgs/' + C.orgId + '/live');
  let retried = false;
  const retry = () => {
    if (retried) return; retried = true;
    if (liveUp) log('CONNECTOR live down');
    liveUp = false; liveReq = null;
    if (stopping) return;
    setTimeout(openLive, liveBackoff).unref?.();
    liveBackoff = Math.min(liveBackoff * 2, 30000);
  };
  let key;
  try { key = connectorKey(); } catch { return retry(); }
  liveReq = http.get(u, { headers: { Authorization: 'Bearer ' + key, Accept: 'text/event-stream' } }, (res) => {
    if (res.statusCode !== 200) { res.resume(); return retry(); }
    liveUp = true; liveBackoff = 1000;
    log('CONNECTOR live up' + (everUp ? ' again' : ''));
    everUp = true;
    sendBindings().then(() => wake());
    let buf = '';
    res.setEncoding('utf8');
    res.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) { const ev = buf.slice(0, i); buf = buf.slice(i + 2); if (/^data:/m.test(ev)) wake(); }
    });
    res.on('end', retry); res.on('error', retry); res.on('close', retry);
  });
  liveReq.on('error', retry);
}

let wakeTimer = null, draining = false, drainAgain = false, ready = false;
function wake() {
  if (wakeTimer) return;
  wakeTimer = setTimeout(() => { wakeTimer = null; drain(); }, C.settleMs);
}

async function readPage(cur) {
  try { return await api('GET', '/notices?since=' + cur + '&limit=100'); }
  catch (e) { if (!(e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403)) throw e; }
  for (let s = cur, tries = 0; tries < 1000; s++, tries++) {
    try {
      const one = await api('GET', '/notices?since=' + s + '&limit=1');
      if (s > cur) log('CONNECTOR unreadable-notices skipped after=' + cur + ' through=' + s);
      return { ...one, hasMore: true };
    } catch (e) { if (!(e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403)) throw e; }
  }
  throw new Error('unreadable-run-too-long');
}

const promptedNotice = (n) => n.from?.kind === 'person' || ['assignment', 'handoff'].includes(n.kind);
const addPending = (n, seat) => { rememberSeat(seat); return q('INSERT OR IGNORE INTO pending(notice_id, seat_id, seq, prompted, notice, seen_at) VALUES (?, ?, ?, ?, ?, ?)').run(n.id, seat.id, n.seq, promptedNotice(n) ? 1 : 0, JSON.stringify(n), now()).changes; };

async function takeOriginal() {
  const o = C.originalRequest;
  if (!o || !C.staffmor || meta('original') || !C.onboarding) return;
  let rdb;
  try {
    rdb = new DatabaseSync(path.join(C.onboarding.dir, 'data', 'orgs', C.orgId + '.sqlite'), { readOnly: true });
    if (JSON.stringify(originalSetupRequestRecords(rdb, C.orgId, o.messageId, { ownerId: o.ownerId })) !== JSON.stringify(o)) throw new Error('changed');
  } catch (e) { setMeta('original', 'held'); log('CONNECTOR original held code=' + code(e)); return; }
  finally { rdb?.close(); }
  const page = await api('GET', '/notices?messageId=' + encodeURIComponent(o.messageId) + '&limit=100');
  const n = page.notices.find((x) => x.id === o.noticeId && x.to?.staffmor && x.from?.owner && x.channel?.id === o.channelId && x.text === o.text);
  if (!n || n.acked || n.replied || n.claim?.active) { setMeta('original', 'elsewhere'); log('CONNECTOR original skipped why=' + (n ? 'picked-up-elsewhere' : 'unavailable')); return; }
  addPending(n, { id: 'staffmor', name: 'Staffmor' });
  setMeta('original', 'pending');
  log('CONNECTOR original pending');
}

async function drain() {
  if (draining) { drainAgain = true; return; }
  draining = true;
  try {
    do {
      drainAgain = false;
      if (meta('cursor') == null) setMeta('cursor', C.startAfterSeq);
      await takeOriginal();
      let cur = Number(meta('cursor')), page;
      do {
        page = await readPage(cur);
        for (const n of page.notices) {
          const seat = seatFor(n);
          if (!seat || n.acked || n.replied) continue;
          addPending(n, seat);
        }
        cur = page.cursor;
        setMeta('cursor', cur);
      } while (page.hasMore);
      ready = true;
      admitAll();
      writeStatus();
    } while (drainAgain);
  } catch (e) {
    log('CONNECTOR drain-failed code=' + code(e));
  } finally { draining = false; }
}

const admitting = new Set();
function admitAll() { for (const { seat_id: id } of q('SELECT DISTINCT seat_id FROM pending WHERE attempt_id IS NULL').all()) admit(id); }
async function admit(seatId) {
  if (admitting.has(seatId)) return;
  admitting.add(seatId);
  try { await admitOne(seatId); } catch (e) { log('CONNECTOR admit-failed seat=' + seatName(seatId) + ' code=' + code(e)); }
  finally { admitting.delete(seatId); }
}
async function admitOne(seatId) {
  const seat = seatRow(seatId);
  if (!seat || stopping) return;
  if (hold) { writeStatus(); return; }
  if (seat.hold_until && Date.parse(seat.hold_until) > Date.now()) return;
  if (q("SELECT 1 FROM attempts WHERE seat_id = ? AND state IN ('sending','started','waiting-owner')").get(seatId)) return;
  const rows = q('SELECT * FROM pending WHERE seat_id = ? AND attempt_id IS NULL ORDER BY seq').all(seatId);
  if (!rows.length) return;
  if (q("SELECT count(*) AS n FROM attempts WHERE state IN ('sending','started','waiting-owner')").get().n >= C.maxTurns) return;
  const prompted = rows.some((r) => r.prompted);
  if (!prompted && (q('SELECT turns FROM counts WHERE seat_id = ? AND hour = ?').get(seatId, hourKey())?.turns ?? 0) >= C.unpromptedPerHour) { log('CONNECTOR held seat=' + seatName(seatId) + ' reason=cost-bound'); return; }
  if (!checkClaude().reachable || hold) { await sendBindings(); writeStatus(); return; }
  let foreign;
  try { foreign = workFolderCheck(C.workDir, { officeDir: C.dir }); } catch (e) { foreign = ['Agent work could not be checked (' + code(e) + ')']; }
  if (foreign.length) { holdWorkFolder(foreign); return; }
  let procs = null;
  if (process.platform === 'win32') {
    const proof = windowsProof();
    if (proof.state !== 'passed') return holdProof(proof);
    const lines = privateFolders([[C.access, 'The agents\' key folder (data\\access)', { read: true }], [home, 'Staffmor\'s Claude Code records (data\\onboarding\\claude)', { read: true }]]);
    if (lines.length) return holdWindows(lines);
    procs = listProcesses();
    if (!procs.ok) return holdWindows(['Staffmor could not list the programs on this computer: ' + procs.why]);
    windowsTries = 0;
  }

  let sessionId = seat.session_id;
  if (!sessionId) { sessionId = crypto.randomUUID(); q('UPDATE seats SET session_id = ?, confirmed = 0 WHERE seat_id = ?').run(sessionId, seatId); }
  const resume = Boolean(seatRow(seatId).confirmed);
  if (resume && sessionNamedElsewhere(sessionId, procs)) { sessionBusy(seatId, rows.map((r) => r.notice_id), 'ps'); return; }
  const again = rows.filter((r) => r.resends > 0).map((r) => r.notice_id);
  if (again.length) {
    if (seat.requeue_next && Date.parse(seat.requeue_next) > Date.now()) return;
    let recorded = 0;
    try { recorded = (await api('POST', '/notices/ack', { ids: again, via: VIA, outcome: 'requeued' })).recorded ?? 0; }
    catch (e) { log('CONNECTOR requeue-later seat=' + seatName(seatId) + ' code=' + code(e)); return requeueHeld(seatId); }
    if (recorded < again.length) {
      const taken = await takenElsewhere(rows.filter((r) => r.resends > 0));
      for (const id of taken) q('DELETE FROM pending WHERE notice_id = ? AND attempt_id IS NULL').run(id);
      log('CONNECTOR requeue-unconfirmed seat=' + seatName(seatId) + ' recorded=' + recorded + ' of=' + again.length + ' taken-elsewhere=' + taken.length);
      if (!taken.length) return requeueHeld(seatId);
      return setImmediate(() => admit(seatId));
    }
    q('UPDATE seats SET requeue_tries = 0, requeue_next = NULL WHERE seat_id = ?').run(seatId);
    q('DELETE FROM owed WHERE told_at IS NULL AND seat_id = ?').run(seatId);
    if (stopping || hold) return;
  }
  const notices = rows.map((r) => JSON.parse(r.notice));
  const attemptId = 'att_' + crypto.randomBytes(8).toString('hex');
  const base = path.join(C.runsDir, attemptId);
  const out = base + '.jsonl', err = base + '.err', batch = base + '.batch.jsonl', askCtx = base + '.ask.json', mcp = base + '.mcp.json', settings = base + '.settings.json', key = base + '.key';
  fs.writeFileSync(askCtx, JSON.stringify({ attemptId, seatId, seatName: seat.name, claim: null, notices: notices.map((n) => ({ id: n.id, itemId: n.itemId, work: Boolean(n.work), channel: n.channel?.id, channelKind: n.channel?.kind, channelName: n.channel?.name || null, threadId: n.threadId, to: n.to, needsReply: n.kind === 'message' && !n.work && n.from?.kind === 'person',
    quote: String(n.text ?? '').slice(0, 200), from: n.from?.owner ? 'your' : n.from?.name || null })) }, null, 2), { mode: 0o600 });
  fs.copyFileSync(headerFor(seatId), key); fs.chmodSync(key, 0o600);
  const turnEnv = { STAFFMOR_OFFICE: C.office, STAFFMOR_ORG: C.orgId, STAFFMOR_SEAT_HEADER: key, STAFFMOR_SEAT_ID: seatId, STAFFMOR_SEAT_NAME: seat.name, STAFFMOR_VIA: VIA, STAFFMOR_ATTEMPT: attemptId, STAFFMOR_ASK_CONTEXT: askCtx,
    STAFFMOR_DIR: C.dir, STAFFMOR_WORK_DIR: C.workDir, STAFFMOR_GUARD_HOME: C.staffmorHome, ...(C.askTimeoutMs ? { STAFFMOR_ASK_TIMEOUT_MS: String(C.askTimeoutMs) } : {}) };
  fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { staffmor: { type: 'stdio', command: process.execPath, args: [path.join(HERE, 'claude-office-mcp.mjs')], env: turnEnv } } }, null, 2), { mode: 0o600 });
  fs.writeFileSync(settings, JSON.stringify(turnSettings({ dir: C.dir, staffmorHome: C.staffmorHome, allow: C.allow }), null, 2), { mode: 0o600 });
  const text = envelopeText({ seat: { id: seatId, name: seat.name }, attemptId, notices, dir: C.dir });
  fs.writeFileSync(batch, JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } }) + '\n', { mode: 0o600 });

  try {
    q(`INSERT INTO attempts(attempt_id, seat_id, notice_ids, state, output_path, err_path, batch_path, session_id, prompted, continues, started_at, label)
       VALUES (?, ?, ?, 'sending', ?, ?, ?, ?, ?, ?, ?, ?)`).run(attemptId, seatId, JSON.stringify(rows.map((r) => r.notice_id)), out, err, batch, sessionId, prompted ? 1 : 0, null, now(), labelOf(notices));
  } catch (e) { log('CONNECTOR refused-double seat=' + seatName(seatId) + ' code=' + (/UNIQUE/.test(e.message) ? 'one_inflight_per_seat' : 'insert')); return; }
  const mark = q('UPDATE pending SET attempt_id = ?, cut_by = NULL WHERE notice_id = ?');
  for (const r of rows) mark.run(attemptId, r.notice_id);
  if (!prompted) q('INSERT INTO counts(seat_id, hour, turns) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET turns = turns + 1').run(seatId, hourKey());
  logSeat(attemptRow(attemptId), 'pending', 'sending');

  const inFd = fs.openSync(batch, 'r'), outFd = fs.openSync(out, 'a', 0o600), errFd = fs.openSync(err, 'a', 0o600);
  let child;
  try {
    child = spawn(C.claudeBin, turnArgs({ sessionId, resume, mcpConfig: mcp, settings, permissionMode: C.permissionMode, allow: C.allow, model: C.model }),
      { cwd: C.workDir, env: claudeEnv({ env: process.env, binary: C.claudeBin }), detached: true, windowsHide: true, stdio: [inFd, outFd, errFd] });
  } catch { child = null; }
  finally { for (const fd of [inFd, outFd, errFd]) fs.closeSync(fd); }
  if (!child?.pid) { child?.on?.('error', () => {}); setAttempt(attemptId, { state: 'declined', reason: 'spawn-failed', ended_at: now() }); releasePending(attemptId); logSeat(attemptRow(attemptId), 'sending', 'declined'); return; }
  child.on('error', () => {});
  if (process.platform === 'win32') { ownChildren.set(child.pid, child); child.once('exit', () => ownChildren.delete(child.pid)); }
  setAttempt(attemptId, { pid: child.pid, pid_start: pidStart(child.pid) });
  if (process.platform === 'win32' && !attemptRow(attemptId).pid_start) log('CONNECTOR pid-start-unknown attempt=' + attemptId + ' pid=' + child.pid);
  child.unref();
  child.on('exit', (exitCode, signal) => { setAttempt(attemptId, { exit_code: exitCode ?? (signal ? 128 + ({ SIGHUP: 1, SIGINT: 2, SIGKILL: 9, SIGTERM: 15 }[signal] || 0) : null) }); finalize(attemptId); });
  track(attemptId, { orphan: false });
  writeStatus();
}
function releasePending(attemptId) { q('UPDATE pending SET attempt_id = NULL, cut_by = NULL, resends = resends + 1 WHERE attempt_id = ?').run(attemptId); }
function requeueHeld(seatId) {
  const n = (seatRow(seatId)?.requeue_tries || 0) + 1, until = nextTry(n);
  q('UPDATE seats SET requeue_tries = ?, requeue_next = ? WHERE seat_id = ?').run(n, until, seatId);
  if (until !== FOREVER) setTimeout(() => { if (!stopping) admit(seatId); }, Date.parse(until) - Date.now() + 20).unref?.();
  log('CONNECTOR requeue-held seat=' + seatName(seatId) + ' tries=' + n + ' next=' + (until === FOREVER ? 'owner-retry' : until));
  writeStatus();
}

async function tell(attemptId, words, { keep = true } = {}) {
  const a = attemptRow(attemptId), ids = JSON.parse(a.notice_ids);
  let recorded = 0;
  try { recorded = (await api('POST', '/notices/ack', { ids, via: VIA, outcome: 'declined', reason: words })).recorded ?? 0; }
  catch (e) { log('CONNECTOR office-refused call=ack-declined code=' + code(e)); }
  if (recorded === ids.length) { setAttempt(attemptId, { told_at: now(), told_words: null, tell_tries: 0, tell_next: null }); return true; }
  const n = (a.tell_tries || 0) + (stopping ? 0 : 1);
  log('CONNECTOR tell-later attempt=' + attemptId + ' recorded=' + recorded + ' of=' + ids.length + ' tries=' + n);
  if (keep) setAttempt(attemptId, { told_words: words, tell_tries: n, tell_next: stopping ? null : nextTry(n) });
  return false;
}
async function retellAll() {
  for (const a of q('SELECT attempt_id, settled_by FROM attempts WHERE told_words IS NOT NULL AND told_at IS NULL AND (tell_next IS NULL OR tell_next <= ?)').all(now())) {
    const words = attemptRow(a.attempt_id).told_words;
    if (await tell(a.attempt_id, words) && a.settled_by === 'owner-told-later') setAttempt(a.attempt_id, { settled_by: 'owner-told' });
  }
  for (const o of q('SELECT owed_id FROM owed WHERE told_at IS NULL AND (next_at IS NULL OR next_at <= ?)').all(now())) await tellOwed(o.owed_id);
}
async function tellOwed(owedId) {
  const o = q('SELECT * FROM owed WHERE owed_id = ?').get(owedId);
  if (!o || o.told_at) return true;
  const ids = JSON.parse(o.notice_ids);
  let recorded = 0;
  try { recorded = (await api('POST', '/notices/ack', { ids, via: VIA, outcome: 'declined', reason: o.words })).recorded ?? 0; }
  catch (e) { log('CONNECTOR office-refused call=ack-owed code=' + code(e)); }
  if (recorded === ids.length) { q('UPDATE owed SET told_at = ?, next_at = NULL WHERE owed_id = ?').run(now(), owedId); return true; }
  const n = (o.tries || 0) + 1;
  q('UPDATE owed SET tries = ?, next_at = ? WHERE owed_id = ?').run(n, nextTry(n), owedId);
  log('CONNECTOR tell-later owed=' + owedId + ' recorded=' + recorded + ' of=' + ids.length + ' tries=' + n);
  return false;
}
async function takenElsewhere(rows) {
  const out = [];
  for (const r of rows) {
    const n = JSON.parse(r.notice), mid = n.messageId || n.message?.id;
    if (!mid) continue;
    try { const x = ((await api('GET', '/notices?messageId=' + encodeURIComponent(mid) + '&limit=100')).notices || []).find((y) => y.id === r.notice_id); if (x && (x.replied || x.claim?.active)) out.push(r.notice_id); }
    catch (e) { log('CONNECTOR notice-read-failed code=' + code(e)); }
  }
  return out;
}

function holdWorkFolder(foreign) {
  if (hold?.kind === 'workdir' && JSON.stringify(hold.files) === JSON.stringify(foreign)) return;
  log('CONNECTOR hold fault=workdir files=' + foreign.length + ' first=' + JSON.stringify(String(foreign[0]).slice(0, 240)));
  saveHold({ kind: 'workdir', at: now(), tries: 0, nextAt: null, files: foreign.slice(0, 20).map((f) => String(f).slice(0, 240)) });
  sendBindings();
}

let windowsTries = 0;
function holdWindows(lines) {
  windowsTries++;
  const files = lines.slice(0, 20).map((f) => String(f).slice(0, 240));
  log('CONNECTOR hold fault=windows-check lines=' + lines.length + ' tries=' + windowsTries + ' first=' + JSON.stringify(String(lines[0]).slice(0, 240)));
  saveHold({ kind: 'windows-check', at: hold?.kind === 'windows-check' ? hold.at : now(), tries: windowsTries, nextAt: new Date(Date.now() + Math.min(C.heartbeatMs * 2 ** (windowsTries - 1), C.noticeRetryCapMs)).toISOString(), files });
  sendBindings();
}

const windowsProof = () => proofState({ staffmorHome: C.staffmorHome, claudeBin: C.claudeBin, officeDir: C.dir });
function holdProof(proof) {
  const line = 'Setup\'s Windows check ' + (proof.state === 'recheck' ? 'must run again: ' + proof.why : proof.state === 'failed' ? 'did not pass: ' + proof.why : proof.state === 'checking' ? 'is running now' : 'has not been run on this computer');
  if (hold?.kind === 'windows-proof' && hold.files?.[0] === line) return;
  log('CONNECTOR hold fault=windows-proof state=' + proof.state);
  saveHold({ kind: 'windows-proof', at: now(), tries: 0, nextAt: null, files: [line.slice(0, 240)], proof: proof.state });
  sendBindings();
}

function sessionBusy(seatId, noticeIds, why) {
  const n = (seatRow(seatId)?.busy_tries || 0) + 1;
  const capped = n > C.busyRelaunches;
  const until = capped ? '9999-12-31T00:00:00.000Z' : new Date(Date.now() + Math.min(C.busyRetryMs * 2 ** (n - 1), C.busyRetryCapMs)).toISOString();
  q('UPDATE seats SET hold_until = ?, busy_tries = ?, confirmed = 1 WHERE seat_id = ?').run(until, n, seatId);
  if (!capped) setTimeout(() => { if (!stopping) admit(seatId); }, Date.parse(until) - Date.now() + 20).unref?.();
  log('CONNECTOR session-held seat=' + seatName(seatId) + ' by=' + why + ' tries=' + n + ' next=' + (capped ? 'owner-retry' : until));
  if (capped && noticeIds.length) {
    const owedId = 'held-' + seatId + '-' + crypto.createHash('sha256').update(JSON.stringify(noticeIds)).digest('hex').slice(0, 12);
    q('INSERT INTO owed(owed_id, seat_id, notice_ids, words, at, label) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owed_id) DO UPDATE SET words = excluded.words, at = excluded.at, told_at = NULL, tries = 0, next_at = NULL, label = excluded.label')
      .run(owedId, seatId, JSON.stringify(noticeIds), DECLINED_WORDS['session-held'], now(), labelOfIds(noticeIds));
    const mark = q('UPDATE pending SET resends = max(resends, 1) WHERE notice_id = ? AND attempt_id IS NULL');
    for (const id of noticeIds) mark.run(id);
    tellOwed(owedId).catch((e) => log('CONNECTOR tell-owed-failed code=' + code(e)));
  }
  writeStatus();
}
function sessionNamedElsewhere(sessionId, procs = null) {
  if (process.platform === 'win32') return namesSession(procs.rows, sessionId, { ours: openPids(), self: process.pid }).length > 0;
  const r = spawnSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' });
  const ours = new Set(openPids());
  return (r.stdout || '').split('\n').some((l) => { const m = /^\s*(\d+)\s+(.*)$/.exec(l); return m && !ours.has(Number(m[1])) && Number(m[1]) !== process.pid && m[2].includes(sessionId); });
}

const openPids = () => q("SELECT pid FROM attempts WHERE state IN ('sending','started','waiting-owner') AND pid IS NOT NULL").all().map((x) => x.pid);
const ownChildren = new Map(), startSeen = new Map();
function winStart(pid) {
  const c = startSeen.get(pid);
  if (c && Date.now() - c.at < 1000) return c.r;
  const r = processStart(pid);
  startSeen.set(pid, { at: Date.now(), r });
  return r;
}
function pidStart(pid) {
  if (process.platform === 'win32') { const r = winStart(pid); return r.ok ? r.start : null; }
  const r = spawnSync('/bin/ps', ['-p', String(pid), '-o', 'lstart='], { encoding: 'utf8' }); return r.stdout?.trim() || null;
}
function winPidState(pid, start) {
  const own = ownChildren.get(pid);
  if (own) return own.exitCode === null && own.signalCode === null;
  try { process.kill(pid, 0); } catch (e) { if (e.code !== 'EPERM') return false; }
  if (!start) return null;
  const r = winStart(pid);
  return r.ok ? r.start === start : null;
}
function alive(pid, start) {
  if (!pid) return false;
  if (process.platform === 'win32') return winPidState(pid, start) !== false;
  try { process.kill(pid, 0); } catch (e) { if (e.code !== 'EPERM') return false; }
  const s = pidStart(pid);
  return Boolean(s) && (!start || s === start);
}
const signalGroup = (pid, sig, start) => {
  if (process.platform === 'win32') {
    if (winPidState(pid, start) !== true) { log('CONNECTOR stop-skipped pid=' + pid + ' why=not-proven-the-turn'); return; }
    treeKill(pid, { hard: sig !== 'SIGINT' }); return;
  }
  try { process.kill(-pid, sig); } catch { try { process.kill(pid, sig); } catch {   } }
};

const tracked = new Map();
function readLines(file) {
  try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; }
}
function track(attemptId, { orphan }) {
  const a = attemptRow(attemptId);
  const t = { offset: 0, partial: '', watcher: null, timers: [], orphan, exitWatch: null, stopping: false };
  tracked.set(attemptId, t);
  t.readNew = () => {
    let buf;
    try { const fd = fs.openSync(a.output_path, 'r'); const size = fs.fstatSync(fd).size; buf = Buffer.alloc(Math.max(0, size - t.offset)); fs.readSync(fd, buf, 0, buf.length, t.offset); fs.closeSync(fd); t.offset = size; } catch { return; }
    const lines = (t.partial + buf.toString('utf8')).split('\n');
    t.partial = lines.pop();
    for (const l of lines) { let o; try { o = JSON.parse(l); } catch { continue; } onEvent(attemptId, claudeEvent(o)); }
  };
  if (C.outputWatch !== false) { try { t.watcher = fs.watch(a.output_path, t.readNew); } catch {   } }
  if (C.outputPollMs > 0) t.timers.push(setInterval(t.readNew, C.outputPollMs));
  t.readNew();
  t.timers.push(setTimeout(() => stopTurn(attemptId, 'ceiling'), Math.max(0, C.turnCeilingMs - (Date.now() - Date.parse(a.started_at)))));
}
function stopTurn(attemptId, why) {
  const a = attemptRow(attemptId), t = tracked.get(attemptId);
  if (!a || !OPEN.includes(a.state) || !t || t.stopping) return;
  if (why === 'ceiling' && fs.existsSync(path.join(C.runsDir, attemptId + '.asking'))) { t.timers.push(setTimeout(() => stopTurn(attemptId, 'ceiling'), 60000)); return; }
  t.stopping = why;
  log('CONNECTOR stop seat=' + seatName(a.seat_id) + ' attempt=' + attemptId + ' why=' + why);
  signalGroup(a.pid, 'SIGINT', a.pid_start);
  t.timers.push(setTimeout(() => { if (alive(a.pid, a.pid_start)) signalGroup(a.pid, 'SIGTERM', a.pid_start); }, C.sigintGraceMs));
}
function onEvent(attemptId, ev) {
  if (!ev) return;
  const a = attemptRow(attemptId), t = tracked.get(attemptId);
  if (ev.kind === 'started' && a.state === 'sending') {
    setAttempt(attemptId, { state: 'started', first_event_at: now(), turn_id: attemptId });
    q('UPDATE seats SET confirmed = 1 WHERE seat_id = ?').run(a.seat_id);
    logSeat(attemptRow(attemptId), 'sending', 'started');
    const ids = JSON.parse(a.notice_ids);
    quiet(api('POST', '/notices/ack', { ids, via: VIA, outcome: 'started' }), 'ack-started')
      .then(() => sendBindings())
      .then(() => quiet(api('POST', '/activity', { provider: PROVIDER, sessionId: a.session_id, event: 'UserPromptSubmit', turnId: attemptId, noticeIds: ids }), 'activity-start'));
    writeStatus();
  }
  if (ev.kind === 'usage-limit' || ev.kind === 'auth-failed') stopTurn(attemptId, ev.kind);
  if (ev.kind === 'ended' && t?.orphan && !t.exitWatch) {
    let n = 0;
    t.exitWatch = setInterval(() => { if (!alive(a.pid, a.pid_start) || ++n > 600) { clearInterval(t.exitWatch); finalize(attemptId); } }, 1000);
  }
}

const LIFECYCLE = ['disconnected', 'office-closed', 'office-gone', 'scope-changed'];
const finalizing = new Map();
function finalize(attemptId) {
  if (!finalizing.has(attemptId)) finalizing.set(attemptId, finalizeOne(attemptId).catch((e) => log('CONNECTOR finalize-failed attempt=' + attemptId + ' code=' + code(e))).finally(() => finalizing.delete(attemptId)));
  return finalizing.get(attemptId);
}
async function finalizeOne(attemptId) {
  const a = attemptRow(attemptId);
  if (!a || !OPEN.includes(a.state)) return;
  const t = tracked.get(attemptId);
  if (t) { t.readNew?.(); t.watcher?.close(); for (const x of t.timers) clearTimeout(x); if (t.exitWatch) clearInterval(t.exitWatch); tracked.delete(attemptId); }
  let stderr = '';
  try { stderr = fs.readFileSync(a.err_path, 'utf8'); } catch {   }
  const lines = readLines(a.output_path);
  let r = claudeReconcile({ lines, stderr });
  let askCtx = {};
  try { askCtx = JSON.parse(fs.readFileSync(path.join(C.runsDir, attemptId + '.ask.json'), 'utf8')); } catch {   }
  const unanswered = (askCtx.notices || []).filter((n) => n.needsReply && !(askCtx.replied || []).includes(n.threadId) && !(askCtx.handled || []).includes(n.id) && !answeredInOffice(n.threadId, a.started_at));
  if (r.state === 'delivered' && unanswered.length) r = { ...r, state: 'declined', reason: 'no-reply' };
  const usage = r.result ? JSON.stringify({ usage: r.result.usage, durationMs: r.result.durationMs, durationApiMs: r.result.durationApiMs, costUsd: r.result.costUsd, numTurns: r.result.numTurns, permissionDenials: r.result.permissionDenials }) : null;
  const ids = JSON.parse(a.notice_ids), from = attemptRow(attemptId).state, exit = attemptRow(attemptId).exit_code;
  if (lines.some((o) => claudeEvent(o)?.kind === 'started')) q('UPDATE seats SET confirmed = 1 WHERE seat_id = ? AND session_id = ?').run(a.seat_id, a.session_id);
  const ev = launchEvidence(lines);
  const hostCalls = (() => { try { return (fs.readFileSync(path.join(C.runsDir, attemptId + '.ask.log'), 'utf8').match(/ MCP called /g) || []).length; } catch { return 0; } })();
  const record = await officeRecord(attemptId);
  const didNothing = ev.toolUses === 0 && hostCalls === 0 && !(askCtx.replied || []).length && !askCtx.claim && record !== null && !record.any;
  const evidence = JSON.stringify({ started: ev.started, toolUses: ev.toolUses, hostCalls, replied: (askCtx.replied || []).length, claimed: Boolean(askCtx.claim), office: record ? { any: record.any, all: record.all } : 'unreachable', didNothing });
  const stopped = LIFECYCLE.includes(t?.stopping);
  let state = r.state, reason;
  if (state === 'declined' && (r.seatFault === 'auth' || r.seatFault === 'usage')) reason = didNothing ? r.seatFault : r.seatFault + '-after-start';
  else if (state === 'declined') reason = r.reason;
  else if (state === 'uncertain') {
    if (stopped) state = 'stopped';
    reason = t?.stopping ? 'stopped-' + t.stopping : r.reason === 'no-start' ? 'no-start' : exit === 0 ? 'missing-result' : exit > 128 ? 'dead-pid' : exit == null ? 'pid-gone-no-result' : 'no-result-exit-' + exit;
  } else reason = null;
  setAttempt(attemptId, { state, ended_at: now(), usage, reason, evidence });
  logSeat(attemptRow(attemptId), from, state);
  await commandLineAfter(attemptId, lines, askCtx);
  try { fs.rmSync(path.join(C.runsDir, attemptId + '.key'), { force: true }); } catch {   }
  const del = q('DELETE FROM pending WHERE notice_id = ? AND attempt_id IS NULL');
  for (const id of askCtx.handled || []) del.run(id);
  if (state === 'delivered') {
    q('DELETE FROM pending WHERE attempt_id = ?').run(attemptId);
    setMeta('tries', '{}');
    q('UPDATE seats SET busy_tries = 0 WHERE seat_id = ?').run(a.seat_id);
    if (a.seat_id === 'staffmor' && meta('original') === 'pending' && ids.includes(C.originalRequest?.noticeId)) setMeta('original', 'delivered');
    if (a.seat_id === 'staffmor' && C.verify && C.onboarding) verify(a);
  } else if (state === 'declined') {
    const words = DECLINED_WORDS[reason] || 'Claude Code did not finish this turn (' + reason + ').';
    const resend = ['resume-refused', 'session-in-use'].includes(r.seatFault) || ((r.seatFault === 'auth' || r.seatFault === 'usage') && didNothing);
    const told = await tell(attemptId, words, { keep: !resend });
    if (r.seatFault === 'auth' || r.seatFault === 'usage') {
      if (didNothing) releasePending(attemptId); else { q('DELETE FROM pending WHERE attempt_id = ?').run(attemptId); setAttempt(attemptId, { settled_by: told ? 'owner-told' : 'owner-told-later' }); }
      holdSeats(r.seatFault);
    } else if (r.seatFault === 'resume-refused') {
      q('UPDATE seats SET session_id = NULL, confirmed = 0 WHERE seat_id = ?').run(a.seat_id);
      releasePending(attemptId);
    } else if (r.seatFault === 'session-in-use') {
      releasePending(attemptId);
      sessionBusy(a.seat_id, ids, 'claude-code');
    } else q('DELETE FROM pending WHERE attempt_id = ?').run(attemptId);
  } else {
    await quiet(api('POST', '/notices/ack', { ids, via: VIA, outcome: 'uncertain' }), 'ack-uncertain');
    await reconcile(attemptId);
  }
  const stopAct = from !== 'sending' ? quiet(api('POST', '/activity', { provider: PROVIDER, sessionId: a.session_id, event: state === 'delivered' ? 'Stop' : 'StopFailure', turnId: attemptId }), 'activity-stop') : null;
  if (stopping) await stopAct;
  if (!stopping && !hold) { let f; try { f = workFolderCheck(C.workDir, { officeDir: C.dir }); } catch (e) { f = ['Agent work could not be checked (' + code(e) + ')']; } if (f.length) holdWorkFolder(f); }
  writeStatus();
  if (!stopping) setImmediate(admitAll);
}

async function commandLineAfter(attemptId, lines, askCtx) {
  if (askCtx.commandLine || !(askCtx.notices || []).length) return;
  const wanted = lines.some((o) => (o?.type === 'assistant' && Array.isArray(o.message?.content) && o.message.content.some((c) => c?.type === 'tool_use' && isCommand(c.name, c.input)))
    || (o?.type === 'result' && Array.isArray(o.permission_denials) && o.permission_denials.some((d) => isCommand(d?.tool_name, d?.tool_input))));
  if (!wanted) return;
  let key;
  try { const m = /^Authorization: Bearer (stk_[A-Za-z0-9_-]+)\s*$/.exec(fs.readFileSync(path.join(C.runsDir, attemptId + '.key'), 'utf8')); if (!m) throw new Error('key'); key = m[1]; }
  catch (e) { log('CONNECTOR command-line-failed attempt=' + attemptId + ' code=' + code(e)); return; }
  for (const t of commandTargets(askCtx, attemptId)) {
    try {
      const r = await fetch(C.office + '/api/orgs/' + C.orgId + '/channels/' + t.n.channel + '/messages', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: t.clientId, text: COMMAND_LINE, via: VIA, replyTo: t.n.threadId }), signal: AbortSignal.timeout(stopping ? 1500 : 10000) });
      log('CONNECTOR command-line attempt=' + attemptId + ' status=' + r.status);
    } catch (e) { log('CONNECTOR command-line-failed attempt=' + attemptId + ' code=' + code(e)); }
  }
}

async function officeRecord(attemptId) {
  const a = attemptRow(attemptId);
  const rows = q('SELECT notice_id, notice FROM pending WHERE attempt_id = ?').all(attemptId);
  if (!rows.length) return { any: false, all: true, seen: 0 };
  let rdb, any = false, all = true;
  try {
    rdb = new DatabaseSync(path.join(C.dir, 'data', 'orgs', C.orgId + '.sqlite'), { readOnly: true });
    const speaker = a.seat_id === 'staffmor' ? 'speaker_seat_id IS NULL' : 'speaker_seat_id = ?', sp = a.seat_id === 'staffmor' ? [] : [a.seat_id];
    const answered = rdb.prepare("SELECT 1 FROM messages WHERE reply_to = ? AND author = 'assistant' AND created_at >= ? AND " + speaker + " AND (client_id IS NULL OR client_id NOT LIKE 'ask-%') LIMIT 1");
    const line = rdb.prepare("SELECT 1 FROM messages WHERE reply_to = ? AND author = 'assistant' AND created_at >= ? LIMIT 1");
    const step = rdb.prepare('SELECT state, reported_by, updated_at FROM deliveries WHERE message_id = ?');
    const claimed = rdb.prepare("SELECT 1 FROM claims WHERE message_id = ? AND via = 'claude-code' AND claimed_at >= ? LIMIT 1");
    for (const row of rows) {
      const n = JSON.parse(row.notice);
      const d = n.work && n.itemId ? step.get(n.itemId) : null;
      const byUs = d && d.reported_by === 'claude-code' && d.updated_at >= a.started_at;
      const finished = n.work && n.itemId ? Boolean(byUs && ['done', 'failed'].includes(d.state)) : Boolean(answered.get(n.threadId, a.started_at, ...sp));
      any ||= finished || Boolean(line.get(n.threadId, a.started_at)) || Boolean(n.work && n.itemId && (claimed.get(n.itemId, a.started_at) || (byUs && ['working', 'needs-owner'].includes(d.state))));
      all &&= finished;
    }
  } catch { return null; }
  finally { rdb?.close(); }
  return { any, all, seen: rows.length };
}

const reconciling = new Set();
async function reconcile(attemptId) {
  const a = attemptRow(attemptId);
  if (!a || !['uncertain', 'stopped'].includes(a.state) || a.settled_by || reconciling.has(attemptId)) return;
  reconciling.add(attemptId);
  try {
    const record = await officeRecord(attemptId);
    if (!record) return;
    if (record.all) {
      setAttempt(attemptId, { settled_by: 'office-record' });
      log('SEAT ' + seatName(a.seat_id) + ' ' + attemptId + ' ' + a.state + '→settled-by-office');
    } else {
      const words = DECLINED_WORDS[a.state === 'stopped' ? a.reason : 'uncertain'] || DECLINED_WORDS.uncertain;
      const r = await api('POST', '/notices/ack', { ids: JSON.parse(a.notice_ids), via: VIA, outcome: 'declined', reason: words });
      if (r.recorded !== JSON.parse(a.notice_ids).length) throw new Error('not-recorded');
      setAttempt(attemptId, { settled_by: 'owner-told', told_at: now() });
      log('SEAT ' + seatName(a.seat_id) + ' ' + attemptId + ' ' + a.state + '→owner-told');
    }
    q('DELETE FROM pending WHERE attempt_id = ?').run(attemptId);
  } catch (e) {
    const n = (attemptRow(attemptId).tell_tries || 0) + (stopping ? 0 : 1);
    if (!stopping) setAttempt(attemptId, { tell_tries: n, tell_next: nextTry(n) });
    log('CONNECTOR reconcile-later attempt=' + attemptId + ' code=' + code(e) + ' tries=' + n);
  }
  finally { reconciling.delete(attemptId); writeStatus(); }
}
const reconcileAll = () => { for (const { attempt_id: id } of q("SELECT attempt_id FROM attempts WHERE state IN ('uncertain','stopped') AND settled_by IS NULL AND (tell_next IS NULL OR tell_next <= ?)").all(now())) reconcile(id); };

function answeredInOffice(threadId, since) {
  let rdb;
  try {
    rdb = new DatabaseSync(path.join(C.dir, 'data', 'orgs', C.orgId + '.sqlite'), { readOnly: true });
    return Boolean(rdb.prepare("SELECT 1 FROM messages WHERE reply_to = ? AND author = 'assistant' AND created_at >= ? AND (client_id IS NULL OR client_id NOT LIKE 'ask-%') LIMIT 1").get(threadId, since));
  } catch { return true; }
  finally { rdb?.close(); }
}

function verify(a) {
  const { dir, workspaceId, orgId } = C.onboarding;
  if (orgId !== C.orgId) return;
  let rdb;
  try {
    rdb = new DatabaseSync(path.join(dir, 'data', 'orgs', orgId + '.sqlite'), { readOnly: true });
    const s = observeClaudeOnboarding({ dir, manifest: { workspaceId, orgId }, db: rdb, attempt: { noticeIds: JSON.parse(a.notice_ids), startedAt: a.started_at, attemptId: a.attempt_id } });
    if (s?.verification?.attemptId === a.attempt_id) log('CONNECTOR setup verified attempt=' + a.attempt_id);
  } catch (e) { log('CONNECTOR verify-failed code=' + code(e)); }
  finally { rdb?.close(); }
}

function reattach() {
  for (const a of q("SELECT * FROM attempts WHERE state IN ('sending','started','waiting-owner')").all()) {
    if (!a.pid) { setAttempt(a.attempt_id, { state: 'abandoned', reason: 'stopped-before-spawn', ended_at: now() }); releasePending(a.attempt_id); logSeat(attemptRow(a.attempt_id), a.state, 'abandoned'); continue; }
    if (alive(a.pid, a.pid_start)) { log('CONNECTOR reattach seat=' + seatName(a.seat_id) + ' attempt=' + a.attempt_id + ' pid=' + a.pid); track(a.attempt_id, { orphan: true }); continue; }
    finalize(a.attempt_id);
  }
}

let statusTimer = null;
function writeStatusNow() {
  clearTimeout(statusTimer); statusTimer = null;
  const out = { format: 'staffmor.claude-connection-status', version: 1, updatedAt: now(), pid: process.pid, ready, live: liveUp, lastBindingsAt, heartbeatMs: C.heartbeatMs, stopping,
    claude: { reachable: reachable(), signedIn: hold?.kind === 'auth' ? false : claude.signedIn, reason: hold?.kind ?? claude.reason ?? null, fault: hold?.kind ?? null, since: hold?.at ?? null, nextTryAt: hold?.nextAt ?? null, tries: hold?.tries ?? 0, ...(hold?.files ? { files: hold.files } : {}) },
    cursor: Number(meta('cursor') ?? C.startAfterSeq), seats: {} };
  for (const s of q('SELECT * FROM seats').all()) {
    const open = q("SELECT * FROM attempts WHERE seat_id = ? AND state IN ('sending','started','waiting-owner') ORDER BY started_at DESC LIMIT 1").get(s.seat_id);
    const held = s.hold_until && Date.parse(s.hold_until) > Date.now() ? { why: 'session-in-use', until: s.busy_tries > C.busyRelaunches ? null : s.hold_until, tries: s.busy_tries } : null;
    out.seats[s.seat_id] = { name: s.name, session: Boolean(s.session_id), held, running: open ? { attempt: open.attempt_id, state: open.state, alive: alive(open.pid, open.pid_start), since: open.started_at, stopping: tracked.get(open.attempt_id)?.stopping || null } : null,
      pending: q('SELECT count(*) AS n FROM pending WHERE seat_id = ? AND attempt_id IS NULL').get(s.seat_id).n,
      uncertain: q("SELECT count(*) AS n FROM attempts WHERE seat_id = ? AND state IN ('uncertain','stopped') AND settled_by IS NULL").get(s.seat_id).n };
  }
  const lab = (l) => { try { return JSON.parse(l) || null; } catch { return null; } };
  out.notices = {
    requeueHeld: q('SELECT seat_id, name, requeue_tries FROM seats WHERE requeue_next = ?').all(FOREVER).map((s) => ({ seat: s.name, tries: s.requeue_tries,
      message: lab(labelOf(q('SELECT notice FROM pending WHERE seat_id = ? AND attempt_id IS NULL AND resends > 0 ORDER BY seq').all(s.seat_id).map((r) => JSON.parse(r.notice)))) })),
    owed: [...q('SELECT tries, words, label FROM owed WHERE told_at IS NULL AND next_at = ?').all(FOREVER).map((o) => ({ tries: o.tries, words: o.words, message: lab(o.label) })),
      ...q('SELECT state, reason, tell_tries, told_words, label FROM attempts WHERE told_at IS NULL AND tell_next = ?').all(FOREVER).map((a) => ({ tries: a.tell_tries,
        words: a.told_words || DECLINED_WORDS[a.state === 'stopped' ? a.reason : 'uncertain'] || DECLINED_WORDS.uncertain, message: lab(a.label) }))],
    retrying: q('SELECT count(*) AS n FROM seats WHERE requeue_tries > 0 AND requeue_next <> ?').get(FOREVER).n + q('SELECT count(*) AS n FROM owed WHERE told_at IS NULL AND tries > 0 AND next_at <> ?').get(FOREVER).n
      + q('SELECT count(*) AS n FROM attempts WHERE told_at IS NULL AND tell_tries > 0 AND tell_next <> ?').get(FOREVER).n,
  };
  const tmp = C.statusFile + '.' + process.pid + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify(out, null, 2) + '\n', { mode: 0o600 }); fs.renameSync(tmp, C.statusFile); } catch {   }
}
function writeStatus() { if (!statusTimer) statusTimer = setTimeout(writeStatusNow, 50); }

function heartbeat() {
  if (stopping) return;
  ownerRetry();
  if (hold?.nextAt && Date.parse(hold.nextAt) <= Date.now()) retryHold();
  sendBindings();
  for (const [attemptId, t] of tracked) { const a = attemptRow(attemptId); if (t.orphan && a && !alive(a.pid, a.pid_start)) finalize(attemptId); else t.readNew?.(); }
  reconcileAll();
  retellAll().catch((e) => log('CONNECTOR retell-failed code=' + code(e)));
  admitAll();
  writeStatus();
}

let stopping = null;
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
async function shutdown(why) {
  if (stopping) return;
  stopping = why;
  clearInterval(heartbeatTimer); clearInterval(watchTimer); clearTimeout(retryTimer); clearTimeout(wakeTimer);
  try { liveReq?.destroy(); } catch {   }
  const open = q("SELECT * FROM attempts WHERE state IN ('sending','started','waiting-owner')").all();
  log('CONNECTOR stopping why=' + why + ' open=' + open.length);
  for (const a of open) {
    let t = tracked.get(a.attempt_id);
    if (!t && a.pid && alive(a.pid, a.pid_start)) { track(a.attempt_id, { orphan: true }); t = tracked.get(a.attempt_id); }
    if (t) t.stopping = why;
    if (a.pid && alive(a.pid, a.pid_start)) signalGroup(a.pid, 'SIGINT', a.pid_start);
  }
  const gone = async (ms) => { const end = Date.now() + ms; while (open.some((a) => a.pid && alive(a.pid, a.pid_start)) && Date.now() < end) await new Promise((r) => setTimeout(r, 50)); };
  await gone(C.stopGraceMs);
  for (const a of open) if (a.pid && alive(a.pid, a.pid_start)) { log('CONNECTOR kill attempt=' + a.attempt_id + ' pid=' + a.pid); signalGroup(a.pid, 'SIGKILL', a.pid_start); }
  await gone(1000);
  for (const a of open) {
    if (!a.pid) { setAttempt(a.attempt_id, { state: 'abandoned', reason: 'stopped-before-spawn', ended_at: now() }); releasePending(a.attempt_id); continue; }
    await finalize(a.attempt_id);
  }
  await sendBindings();
  log('CONNECTOR stopped why=' + why + ' turns=' + open.length + ' group-alive-after=' + open.filter((a) => a.pid && alive(a.pid, a.pid_start)).length + ' handed-off=unknown');
  writeStatusNow();
  try { const l = JSON.parse(fs.readFileSync(C.lease, 'utf8')); if (l.pid === process.pid) fs.rmSync(C.lease, { force: true }); } catch {   }
  db.close();
  clearInterval(heartbeatTimer); clearInterval(watchTimer); clearTimeout(retryTimer); clearTimeout(wakeTimer); clearTimeout(statusTimer);
  try { liveReq?.destroy(); } catch {   }
  try { process.stdin.removeAllListeners('data'); process.stdin.pause(); process.stdin.destroy(); } catch {   }
  process.exitCode = 0;
  setTimeout(() => { log('CONNECTOR exit forced after=' + C.exitGraceMs + 'ms open=' + JSON.stringify(process.getActiveResourcesInfo?.() ?? null)); process.exit(0); }, C.exitGraceMs).unref();
}
const configNow = () => { try { return fs.readFileSync(configPath, 'utf8'); } catch { return null; } };
function watchOffice() {
  if (stopping) return;
  ownerRetry();
  if (parentPid && (process.ppid !== parentPid || !pidAlive(parentPid))) return shutdown('office-gone');
  if (hold?.kind === 'windows-proof' && windowsProof().state === 'passed') { log('CONNECTOR windows-proof passed'); saveHold(null); sendBindings(); admitAll(); }
  const raw = configNow();
  if (raw === null) return shutdown('disconnected');
  if (raw !== RAW) { let c = null; try { c = JSON.parse(raw); } catch {   } if (scopeOf(c) !== SCOPE) return shutdown('scope-changed'); }
}
process.on('SIGTERM', () => shutdown(configNow() === null ? 'disconnected' : 'office-closed'));
process.on('SIGINT', () => shutdown('office-closed'));
if (process.platform === 'win32') process.on('SIGHUP', () => { log('CONNECTOR console-closed'); shutdown('office-closed'); });
if (parentPid) { process.stdin.on('data', (d) => { if (/\bclose\b/.test(String(d))) shutdown(configNow() === null ? 'disconnected' : 'office-closed'); }); process.stdin.on('end', () => shutdown('office-gone')); process.stdin.on('error', () => shutdown('office-gone')); process.stdin.resume(); }

log('CONNECTOR start pid=' + process.pid + ' office=' + C.office + ' seats=' + C.seats + ' staffmor=' + C.staffmor + ' parent=' + (parentPid || '-') + (hold ? ' hold=' + hold.kind : ''));
if (meta('fence') !== String(C.startAfterSeq)) {
  if (meta('fence') !== null) { q('DELETE FROM pending WHERE attempt_id IS NULL').run(); setMeta('cursor', C.startAfterSeq); setMeta('tries', '{}'); hold = null; setMeta('hold', 'null'); log('CONNECTOR new-connection fence=' + C.startAfterSeq); }
  setMeta('fence', C.startAfterSeq);
}
q('UPDATE attempts SET tell_next = NULL WHERE tell_next IS NOT NULL AND tell_next <> ?').run(FOREVER);
q('UPDATE owed SET next_at = NULL WHERE next_at IS NOT NULL AND next_at <> ?').run(FOREVER);
q('UPDATE seats SET requeue_next = NULL WHERE requeue_next IS NOT NULL AND requeue_next <> ?').run(FOREVER);
checkClaude({ fresh: true });
ownerRetry();
if (hold) saveHold(hold);
reattach();
reconcileAll();
writeStatus();
const heartbeatTimer = setInterval(heartbeat, C.heartbeatMs);
const watchTimer = setInterval(watchOffice, C.watchMs);
openLive();
