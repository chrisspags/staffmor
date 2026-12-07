import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { newId } from './ids.mjs';
import { validateListener, evaluate, dedupe, settle, expired, isDeniedPath, insideRoots, isHealthListener } from './listeners-core.mjs';
import { loopLag } from './staffmor-loop-lag.mjs';

export const URL_BODY_CAP = 256 * 1024;

export function resolveRealPath(p) {
  try { return fs.realpathSync(p); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    const dir = path.dirname(p);
    if (dir === p) throw e;
    return path.join(resolveRealPath(dir), path.basename(p));
  }
}
function enforceReadable(realPath, readableRoots) {
  if (isDeniedPath(realPath)) { const e = new Error('That path is denied for listeners (credential material): ' + realPath); e.code = 'DENIED_PATH'; e.status = 400; throw e; }
  if (readableRoots && !insideRoots(realPath, readableRoots.map((r) => { try { return fs.realpathSync(r); } catch { return r; } }))) { const e = new Error('That path is outside the readable roots for this seat: ' + realPath); e.code = 'OUTSIDE_ROOTS'; e.status = 400; throw e; }
  return realPath;
}
export function canManageListener(actor, seatId) {
  if (!actor || seatId == null) return false;
  return actor.isOwner === true || actor.isStaffmor === true || (actor.seatId != null && String(actor.seatId) === String(seatId));
}
function assertCanManage(actor, seatId) {
  if (actor == null) return;
  if (!canManageListener(actor, seatId)) { const e = new Error('A listener may be added or removed only by that seat itself or the owner.'); e.code = 'NOT_ALLOWED'; e.status = 403; throw e; }
}

export const LISTENERS_SQL = `
CREATE TABLE IF NOT EXISTS listeners (
  id TEXT PRIMARY KEY,
  seat_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  target TEXT NOT NULL,
  condition_name TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  until_ms INTEGER,
  once INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  prev TEXT,
  alerted TEXT NOT NULL DEFAULT '{"alerted":[]}',
  last_check TEXT,
  last_error TEXT,
  last_fired_at TEXT,
  done INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS listeners_active ON listeners(done);
`;

export function ensureListeners(db) {
  db.exec(LISTENERS_SQL);
}

const rowView = (r) => ({
  id: r.id,
  seatId: r.seat_id,
  kind: r.kind,
  target: JSON.parse(r.target),
  condition: r.condition_name,
  message: r.message,
  until: r.until_ms,
  once: Boolean(r.once),
  createdBy: r.created_by,
  createdAt: r.created_at,
  lastCheck: r.last_check,
  lastError: r.last_error,
  lastFiredAt: r.last_fired_at,
  done: Boolean(r.done),
});

export function listListeners(store) {
  ensureListeners(store.db);
  return store.db.prepare('SELECT * FROM listeners ORDER BY created_at').all().map(rowView);
}

export function getProcessStartTime(pid, deps = {}) {
  if (deps.getStartTime) return deps.getStartTime(pid);
  return new Promise((resolve) => {
    execFile('ps', ['-p', String(pid), '-o', 'lstart='], { timeout: 5000 }, (err, stdout) => resolve(err ? null : String(stdout).trim() || null));
  });
}

export function createListener(store, input, deps = {}) {
  ensureListeners(store.db);
  const l = validateListener(input, { readableRoots: deps.readableRoots ?? null, customerBuild: Boolean(deps.customerBuild), allowLoopback: Boolean(deps.allowLoopback) });
  const seat = store.db.prepare('SELECT * FROM seats WHERE id = ? OR name = ?').get(l.seat, l.seat);
  if (!seat) {
    const e = new Error('That seat is not part of this organization: ' + l.seat);
    e.code = 'NOT_FOUND';
    e.status = 404;
    throw e;
  }
  assertCanManage(deps.actor ?? null, seat.id);
  const roots = deps.readableRoots ?? null;
  if (l.kind === 'file') l.target.path = enforceReadable(resolveRealPath(l.target.path), roots);
  if (l.kind === 'process') {
    if (l.target.log) l.target.log = enforceReadable(resolveRealPath(l.target.log), roots);
    const exitKey = l.target.exitPath ? 'exitPath' : l.target.exitCodePath ? 'exitCodePath' : null;
    if (exitKey) l.target[exitKey] = enforceReadable(resolveRealPath(l.target[exitKey]), roots);
    if (l.target.pid != null && !l.target.startTime) {
      try {
        const injected = deps.getStartTime ? deps.getStartTime(l.target.pid) : null;
        l.target.startTime = typeof injected === 'string' && injected ? injected : String(execFileSync('ps', ['-p', String(l.target.pid), '-o', 'lstart='], { timeout: 5000, encoding: 'utf8' })).trim() || null;
      } catch { l.target.startTime = null; }
    }
  }
  const id = l.id || newId('lst');
  const t = new Date().toISOString();
  store.db.prepare(
    'INSERT INTO listeners (id, seat_id, kind, target, condition_name, message, until_ms, once, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(id, seat.id, l.kind, JSON.stringify(l.target), l.condition, l.message, typeof l.until === 'number' ? l.until : l.until ? Date.parse(l.until) : null, l.once ? 1 : 0, l.createdBy, t);
  return rowView(store.db.prepare('SELECT * FROM listeners WHERE id = ?').get(id));
}

export function getListener(store, id) {
  ensureListeners(store.db);
  const r = store.db.prepare('SELECT * FROM listeners WHERE id = ?').get(id);
  return r ? rowView(r) : null;
}

export function removeListener(store, id, opts = {}) {
  ensureListeners(store.db);
  const existing = store.db.prepare('SELECT * FROM listeners WHERE id = ?').get(id);
  if (!existing) return false;
  assertCanManage(opts.actor ?? null, existing.seat_id);
  return store.db.prepare('DELETE FROM listeners WHERE id = ?').run(id).changes > 0;
}


async function resolveRealPathAsync(p) {
  try { return await fsp.realpath(p); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    const dir = path.dirname(p);
    if (dir === p) throw e;
    return path.join(await resolveRealPathAsync(dir), path.basename(p));
  }
}

async function enforceReadableAsync(realPath, readableRoots) {
  if (isDeniedPath(realPath)) { const e = new Error('That path is denied for listeners (credential material): ' + realPath); e.code = 'DENIED_PATH'; e.status = 400; throw e; }
  if (readableRoots) {
    const resolvedRoots = await Promise.all(readableRoots.map(async (r) => { try { return await fsp.realpath(r); } catch { return r; } }));
    if (!insideRoots(realPath, resolvedRoots)) { const e = new Error('That path is outside the readable roots for this seat: ' + realPath); e.code = 'OUTSIDE_ROOTS'; e.status = 400; throw e; }
  }
  return realPath;
}

async function fileObservation(target, deps = {}) {
  const real = target.path ? await resolveRealPathAsync(target.path) : target.path;
  if (deps.readableRoots) await enforceReadableAsync(real, deps.readableRoots);
  try {
    const st = await fsp.stat(real);
    return { exists: true, size: st.size, mtimeMs: st.mtimeMs, nowMs: Date.now() };
  } catch (e) {
    if (e.code === 'ENOENT') return { exists: false, nowMs: Date.now() };
    throw e;
  }
}

async function tailOf(file, lines = 5) {
  try {
    const text = await fsp.readFile(file, 'utf8');
    return text.split('\n').filter(Boolean).slice(-lines).join('\n') || null;
  } catch {
    return null;
  }
}

async function readExitCode(target) {
  const sidecar = target.exitPath || target.exitCodePath || (target.log ? target.log + '.exit' : null);
  if (!sidecar) return null;
  try {
    const n = parseInt(String(await fsp.readFile(sidecar, 'utf8')).trim(), 10);
    return Number.isInteger(n) ? n : null;
  } catch { return null; }
}

async function processObservation(target, deps = {}) {
  if (target.pid != null) {
    let alive = true;
    try { process.kill(target.pid, 0); } catch (e) { alive = e.code !== 'ESRCH' ? true : false; if (e.code === 'EPERM') alive = true; }
    let startMismatch = false;
    let observedStartTime = null;
    if (alive) {
      observedStartTime = await getProcessStartTime(target.pid, deps);
      if (target.startTime && observedStartTime && observedStartTime !== target.startTime) { alive = false; startMismatch = true; }
    }
    return { alive, startMismatch, observedStartTime, exitCode: !alive ? await readExitCode(target) : null, logTail: !alive && target.log ? await tailOf(target.log) : null };
  }
  return new Promise((resolve) => {
    (deps.runPs || ((cb) => execFile('ps', ['ax', '-o', 'pid=,command='], { timeout: 5000 }, cb)))((err, stdout) => {
      if (err) { resolve({ alive: false, exitCode: null, logTail: null, psError: err.message }); return; }
      const alive = String(stdout).split('\n').some((line) => line.includes(target.match));
      if (alive) { resolve({ alive: true, exitCode: null, logTail: null }); return; }
      Promise.all([readExitCode(target), target.log ? tailOf(target.log) : null]).then(([exitCode, logTail]) => resolve({ alive: false, exitCode, logTail }));
    });
  });
}

async function readBodyCapped(res) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = []; let total = 0; let truncated = false;
    for (;;) { const { done, value } = await reader.read(); if (done) break; total += value.length; if (total <= URL_BODY_CAP) chunks.push(value); else truncated = true; if (total > URL_BODY_CAP) { try { await reader.cancel(); } catch {} break; } }
    return { text: Buffer.concat(chunks).toString('utf8'), bodySize: total, bodyTruncated: truncated || total > URL_BODY_CAP };
  }
  const body = await res.text().catch(() => '');
  return { text: body.slice(0, URL_BODY_CAP), bodySize: Buffer.byteLength(body), bodyTruncated: Buffer.byteLength(body) > URL_BODY_CAP };
}

async function urlObservation(target, fetchImpl) {
  const doFetch = fetchImpl || fetch;
  try {
    const res = await doFetch(target.url, { method: 'GET', signal: AbortSignal.timeout(5000), redirect: 'manual' });
    const { text, bodySize, bodyTruncated } = await readBodyCapped(res);
    return { ok: res.status >= 200 && res.status < 400, status: res.status, bodyHash: createHash('sha256').update(text).digest('hex'), bodySize, bodyTruncated };
  } catch (e) {
    return { ok: false, status: null, bodyHash: null, error: (e.cause && e.cause.message) || e.message || String(e) };
  }
}

function officeObservation(store, target) {
  const rows = store.db.prepare(
    `SELECT m.id AS id, m.text AS text, m.author AS author, m.client_id AS clientId, c.name AS channel FROM messages m JOIN channels c ON c.id = m.channel_id
     WHERE m.kind = 'message' ORDER BY m.seq DESC LIMIT 50`,
  ).all().reverse();
  return { messages: rows.map((r) => ({ ...r, listenerId: typeof r.clientId === 'string' && r.clientId.startsWith('listener:') ? r.clientId.split(':')[1] : null })) };
}

export async function gatherObservation(store, listener, deps = {}) {
  if (listener.kind === 'file') return fileObservation(listener.target, deps);
  if (listener.kind === 'process') return processObservation(listener.target, deps);
  if (listener.kind === 'url') return urlObservation(listener.target, deps.fetchImpl);
  if (listener.kind === 'office') return officeObservation(store, listener.target);
  return { nowMs: Date.now() };
}

function generalChannel(store) {
  const general = store.db.prepare("SELECT id FROM channels WHERE name = 'general'").get() || store.db.prepare('SELECT id FROM channels ORDER BY position LIMIT 1').get();
  if (!general) throw new Error('This office has no channel to deliver a listener notice into.');
  return general;
}

export function deliverNotice(store, listener, fire, atIso) {
  const general = generalChannel(store);
  const seat = store.db.prepare('SELECT name FROM seats WHERE id = ?').get(listener.seatId ?? listener.seat_id);
  const msgId = newId('msg');
  const clientId = 'listener:' + (listener.id || 'unknown') + ':' + msgId;
  store.db.prepare("INSERT INTO messages (id, channel_id, author, kind, text, created_at, client_id) VALUES (?, ?, 'staffmor', 'message', ?, ?, ?)").run(msgId, general.id, fire.text, atIso, clientId);
  store.db.prepare("INSERT INTO mentions (message_id, target_kind, target_id) VALUES (?, 'seat', ?) ON CONFLICT DO NOTHING").run(msgId, listener.seatId ?? listener.seat_id);
  store.addNotice({ messageId: msgId, seatId: listener.seatId ?? listener.seat_id, staffmor: false, stepId: msgId, t: atIso });
  return { messageId: msgId, seatName: seat ? seat.name : null, deliveryPath: 'office-notice-bridge (office DB message + notice row the connector polls)' };
}

export function deliverSystemNotice(store, listener, fire, atIso) {
  const general = generalChannel(store);
  const seat = store.db.prepare('SELECT name FROM seats WHERE id = ?').get(listener.seatId ?? listener.seat_id);
  const msgId = newId('msg');
  const clientId = 'listener:' + (listener.id || 'unknown') + ':' + msgId;
  store.db.prepare("INSERT INTO messages (id, channel_id, author, kind, text, created_at, client_id) VALUES (?, ?, 'staffmor', 'message', ?, ?, ?)").run(msgId, general.id, fire.text, atIso, clientId);
  console.error('[staffmor] listener ' + (listener.id || '') + ' (health, system notice): ' + fire.text);
  return { messageId: msgId, seatName: seat ? seat.name : null, deliveryPath: 'office-db-direct (system notice: office DB message row + office log; no notice-bridge row)' };
}

export async function tickListeners(workspace, deps = {}) {
  const fired = [];
  for (const org of workspace.list()) {
    const store = workspace.get(org.id);
    ensureListeners(store.db);
    const rows = store.db.prepare('SELECT * FROM listeners WHERE done = 0').all();
    for (const row of rows) {
      const listener = rowView(row);
      const at = new Date().toISOString();
      const atMs = Date.parse(at);
      try {
        if (expired({ until: listener.until }, atMs)) {
          store.db.prepare('UPDATE listeners SET done = 1, last_check = ?, last_error = NULL WHERE id = ?').run(at, row.id);
          continue;
        }
        const prev = row.prev ? JSON.parse(row.prev) : null;
        const nowMs = deps.now ? deps.now() : Date.now();
        if (listener.kind === 'url' && prev && prev.nextCheckAtMs && nowMs < prev.nextCheckAtMs) continue;
        const coreListener = { id: listener.id, seat: listener.seatId, kind: listener.kind, target: listener.target, condition: listener.condition, message: listener.message, once: listener.once };
        const observation = await gatherObservation(store, listener, deps);
        if (observation && observation.psError) throw new Error('ps failed: ' + observation.psError);
        if (listener.kind === 'process' && listener.target.pid != null && !listener.target.startTime && observation.observedStartTime) {
          const pinned = { ...listener.target, startTime: observation.observedStartTime };
          store.db.prepare('UPDATE listeners SET target = ? WHERE id = ?').run(JSON.stringify(pinned), row.id);
          listener.target = pinned; coreListener.target = pinned;
        }
        const result = evaluate(coreListener, observation, prev);
        if (result.next && listener.kind === 'url') result.next.nextCheckAtMs = result.next.nextDelayMs ? nowMs + result.next.nextDelayMs : null;
        let state = JSON.parse(row.alerted || '{"alerted":[]}');
        const kept = dedupe(result.fires, state);
        let lastFired = row.last_fired_at;
        for (const fire of kept) {
          const delivery = deps.deliver ? deps.deliver(store, listener, fire, at) : isHealthListener(listener) ? deliverSystemNotice(store, listener, fire, at) : deliverNotice(store, listener, fire, at);
          fired.push({ orgId: org.id, listenerId: row.id, seatId: listener.seatId, deliveryPath: delivery && delivery.deliveryPath ? delivery.deliveryPath : (isHealthListener(listener) ? 'office-db-direct (system notice: office DB message row + office log; no notice-bridge row)' : 'office-notice-bridge (office DB message + notice row the connector polls)'), ...fire });
          lastFired = at;
        }
        state = settle(state, kept);
        const done = listener.once && kept.some((f) => f.phase === 'alert') ? 1 : row.done;
        const errText = observation && observation.error ? String(observation.error) : null;
        store.db.prepare('UPDATE listeners SET prev = ?, alerted = ?, last_check = ?, last_error = ?, last_fired_at = ?, done = ? WHERE id = ?')
          .run(JSON.stringify(result.next), JSON.stringify(state), at, errText, lastFired, done, row.id);
      } catch (e) {
        const text = (e.code ? e.code + ': ' : '') + (e.message || String(e));
        store.db.prepare('UPDATE listeners SET last_check = ?, last_error = ? WHERE id = ?').run(at, text, row.id);
      }
    }
  }
  return fired;
}

export function startListenerRunner(workspace, { tickMs = 15000, deps = {} } = {}) {
  let stopped = false;
  let running = false;
  const tick = async () => {
    if (stopped || running) return;
    running = true;
    try { await tickListeners(workspace, deps); } catch (e) { console.error('[staffmor] listeners tick failed: ' + ((e.code || '') + ' ' + (e.message || e)).trim()); }
    finally { running = false; }
  };
  const scheduled = loopLag.named('timer:listeners.tick', () => { void tick(); });
  const first = setTimeout(scheduled, 1000);
  first.unref?.();
  const timer = setInterval(scheduled, tickMs);
  timer.unref?.();
  return {
    tick,
    close() { stopped = true; clearTimeout(first); clearInterval(timer); },
  };
}
