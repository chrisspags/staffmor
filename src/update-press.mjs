import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { checkRelease, installedRelease, installedReleaseAsync, releaseSource } from './release-check.mjs';
import { downgradeOf } from './release-lineage.mjs';
import { updates } from './update-guard.mjs';
import { recheck } from './update-fetch.mjs';
import { identity, sameProcess, officeHolder } from './update-proc.mjs';
import { lockOffice, officeLockHeld, isBridgeFor } from './app-switch.mjs';

export const PRESS = path.join('.staffmor-updates', 'press');
const FIRST_MS = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 60 * 60 * 1000;
export const BUSY = Object.freeze(['starting', 'downloading', 'approval', 'ready', 'stopping', 'updating']);
export const FINAL = Object.freeze(['updated', 'failed', 'unknown']);
export const OPEN = Object.freeze(['backing-up', 'ready', 'applying', 'applied', 'migrated', 'restoring']);

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}
export function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
export const pressFiles = (dir) => {
  const p = path.join(dir, PRESS);
  return { dir: p, run: path.join(p, 'run.json'), status: path.join(p, 'status.json'), go: path.join(p, 'go.json'), seen: path.join(p, 'seen.json'), keeper: path.join(p, 'keeper.json'), log: path.join(p, 'worker.log') };
};

export function runJournal(dir, run) {
  return updates(dir).filter((j) => j.to === run.to && j.createdAt >= run.pressedAt).pop() || null;
}
const clean = (s) => String(s || '').trim().replace(/[.\s]+$/, '');

export function recoveryPlan(dir, run, pin, env = process.env) {
  const app = path.join(dir, 'app');
  const setup = path.join(app, 'setup.mjs');
  const open = updates(dir).filter((u) => OPEN.includes(u.state)).pop() || null;
  const bridge = Boolean(open && ((open.place?.plan && isBridgeFor(setup, open.place.plan.id)) || (open.restoring?.plan && isBridgeFor(setup, open.restoring.plan.id))));
  let now = null;
  if (!bridge) { try { now = installedRelease(app); } catch {} }
  const ours = bridge || (open
    ? now && (now === open.to || (now === open.from && ['backing-up', 'ready', 'applying', 'restoring'].includes(open.state)))
    : now && [run.from, run.to].includes(now));
  if (ours) return { kind: 'start', argv: [setup, dir, '--no-open'], say: 'starting the office on the app in place (' + (bridge ? 'the update\'s switch, part way' : now) + ')' };
  const over = 'Another version of Staffmor was put in this office’s app folder while it was updating';
  if (!open) return { kind: 'none', line: over + ', so Staffmor did not start it.', say: 'app/ is ' + (now || 'not a version Staffmor can verify') + ', neither ' + run.from + ' nor ' + run.to + ', and no update is unfinished: nothing started' };
  if (!pin?.folder) return { kind: 'none', line: over + ', so Staffmor did not start it.', say: 'app/ is ' + (now || 'unverifiable') + ' over an unfinished update, and no downloaded release is kept: nothing started' };
  try { recheck(pin, env); } catch (e) {
    return { kind: 'none', line: over + ', so Staffmor did not start it, and the downloaded update has changed since it was checked, so nothing from it was run either.', say: 'app/ is ' + (now || 'unverifiable') + ' and the pinned release no longer checks (' + e.message + '): nothing run' };
  }
  return { kind: 'settle', argv: [path.join(pin.folder, 'setup.mjs'), dir, '--no-start', '--no-open'], say: 'app/ is ' + (now || 'unverifiable') + ', not this update\'s: asking the downloaded release (' + pin.name + ') to settle the unfinished update, with nothing started' };
}

export function launchLogged(log, argv, { cwd, env }) {
  const start = fs.existsSync(log) ? fs.statSync(log).size : 0;
  const fd = fs.openSync(log, 'a', 0o600);
  const child = spawn(process.execPath, argv, { cwd, env, detached: true, stdio: ['ignore', fd, fd], windowsHide: true });
  fs.closeSync(fd);
  child.unref();
  let exited = null;
  child.on('exit', (code, signal) => { exited = { code, signal }; });
  child.on('error', (e) => { exited = { code: 1, error: e.message }; });
  let offset = start, rest = '';
  const lines = [];
  return {
    child,
    lines,
    exited: () => exited,
    ready: () => lines.some((l) => /^STAFFMOR_READY /.test(l)),
    last: () => (lines.filter((l) => l.trim() && !/^STAFFMOR_READY /.test(l)).pop() || '').trim() || null,
    read() {
      const size = fs.statSync(log).size;
      if (size <= offset) return;
      const fd2 = fs.openSync(log, 'r');
      const buf = Buffer.alloc(size - offset);
      fs.readSync(fd2, buf, 0, buf.length, offset);
      fs.closeSync(fd2);
      offset = size;
      rest += buf.toString('utf8');
      let i;
      while ((i = rest.indexOf('\n')) >= 0) { const l = rest.slice(0, i).replace(/\r$/, ''); rest = rest.slice(i + 1); if (!/^\[(update|keeper) /.test(l)) lines.push(l); }
    },
  };
}
export async function answering(port) {
  if (!port) return false;
  try { return (await fetch('http://127.0.0.1:' + port + '/api/health', { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; }
}
export const RECOVERY_TRIES = 3;
const RECOVERY_GAPS_MS = [10 * 1000, 15 * 1000];
const START_LIMIT_MS = 5 * 60 * 1000;
export async function bringBack({ dir, run, pin, env, log, note, until, stop = () => false, onTry = () => {} }) {
  let tries = 0, last = null, nextAt = 0;
  const cleanEnv = { ...env };
  delete cleanEnv.STAFFMOR_UPDATE_TRIAL;
  while (Date.now() < until) {
    if (stop()) return { ok: false, handedOver: true, tries, last };
    const up = await answering(run.port);
    if (up && !OPEN.includes(runJournal(dir, run)?.state)) return { ok: true, tries, last };
    if (up || officeLockHeld(dir) || Date.now() < nextAt) { await sleep(500); continue; }
    if (tries >= RECOVERY_TRIES) return { ok: false, tries, last };
    const plan = recoveryPlan(dir, run, pin, env);
    if (plan.kind === 'none') {
      note(plan.say);
      return { ok: false, tries, last: { code: null, signal: null, line: plan.line, kind: 'none', at: new Date().toISOString() } };
    }
    tries++;
    note(plan.say + ' (try ' + tries + ' of ' + RECOVERY_TRIES + ')');
    const c = launchLogged(log, plan.argv, { cwd: dir, env: cleanEnv });
    onTry(plan, c.child, tries);
    const t = Date.now() + START_LIMIT_MS;
    while (Date.now() < t && !c.ready() && !c.exited()) { c.read(); await sleep(250); }
    c.read();
    if (c.ready() || !c.exited()) continue;
    last = { code: c.exited().code, signal: c.exited().signal || null, line: c.last(), kind: plan.kind, at: new Date().toISOString() };
    note('try ' + tries + ' ended (' + (last.signal || 'exit ' + last.code) + '): ' + (last.line || 'no output'));
    if (plan.kind === 'settle' || [2, 3].includes(last.code)) return { ok: false, tries, last };
    nextAt = Date.now() + RECOVERY_GAPS_MS[Math.min(tries - 1, RECOVERY_GAPS_MS.length - 1)];
  }
  return { ok: false, tries, last, timedOut: true };
}

export function windowsCommands({ dir, node, origin }) {
  const installer = origin.replace(/\/+$/, '') + '/install.mjs';
  const q = (s) => '"' + s + '"';
  const ps = (s) => "'" + String(s).replace(/['\u2018-\u201B]/g, '$&$&') + "'";
  return {
    cmd: 'curl.exe -fsSL -o "%TEMP%\\staffmor-install.mjs" ' + installer + ' && ' + q(node) + ' "%TEMP%\\staffmor-install.mjs" ' + q(dir) + ' --update',
    powershell: 'curl.exe -fsSL -o "$env:TEMP\\staffmor-install.mjs" ' + installer + '; if ($LASTEXITCODE -eq 0) { & ' + ps(node) + ' "$env:TEMP\\staffmor-install.mjs" ' + ps(dir) + ' --update }',
  };
}
export function recoverySaid(line) {
  const l = clean(line);
  if (/^Another version of Staffmor was put in this office’s app folder/.test(l)) return l + (/[.!?]$/.test(l) ? '' : '.');
  const t = 'When Staffmor tried to start your office again, ';
  if (/already running or changing this office|still updating this office|still putting this office back|busy with this office in another window/.test(l)) return t + 'another Staffmor was starting or changing this office at the same moment.';
  if (/another version of Staffmor .*(put over|put in) this office/.test(l)) return t + 'it found that another version of Staffmor had been put in this office, so it changed nothing. The Start Staffmor window shows the way on.';
  if (/^Not started:/.test(l)) return t + 'it found the update unfinished and left the choice to you, so it changed nothing. The Start Staffmor window shows the way on.';
  return t + 'it did not open. What it printed is kept in worker.log in this office’s update folder.';
}
export function outcome(run, { receipt, journal, reason = null, recovery = null }) {
  if (receipt && receipt === run.to && journal?.state === 'committed') {
    return { state: 'updated', line: 'Staffmor was updated. Your office and its data came along, and a copy from before the update is kept in this office folder.' };
  }
  const tried = recovery?.line ? ' ' + recoverySaid(recovery.line) : '';
  if (receipt && receipt === run.from && (!journal || ['abandoned', 'restored', 'rolled-back'].includes(journal.state))) {
    if (journal?.state === 'restored') return { state: 'failed', line: 'Staffmor was not updated: the new version could not open (' + clean(journal.restoring?.why || 'it stopped') + '), so your office was put back as it was before the update.' + tried };
    if (reason) return { state: 'failed', line: 'Staffmor was not updated: ' + clean(reason) + '.' + tried };
    return { state: 'failed', line: 'Staffmor was not updated: the update stopped before it changed anything. Your office is as it was before the update.' + tried };
  }
  return { state: 'unknown', line: 'Staffmor could not confirm how the update ended' + (journal ? ' (its update record says ' + journal.state + ')' : '') + '.' + tried };
}

export function createUpdateChannel({ appRoot, workspaceDir, env = process.env, check = checkRelease, agentsWorking = () => 0, worker = path.join(appRoot, 'src', 'update-worker.mjs'), port = () => null }) {
  const files = workspaceDir ? pressFiles(workspaceDir) : null;
  let release = { state: 'unchecked' };
  let timer = null, tick = null, closed = true, inFlight = null, installed = null, pressing = false, ownLocks = null, ended = null;
  const runs = () => (installed ??= installedReleaseAsync(appRoot));
  const history = () => (workspaceDir ? updates(workspaceDir) : []);
  const schedule = (ms) => {
    clearTimeout(timer);
    if (closed) return;
    timer = setTimeout(() => { void checkNow(); }, ms);
    timer.unref?.();
  };
  async function checkNow() {
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const r = await check({ appRoot, env, installed: await runs() });
        const older = r.state === 'available' ? downgradeOf(r.latest, { installed: r.installed, history: history() }) : null;
        release = { ...r, ...(older ? { state: 'current', notOffered: r.latest, why: older } : {}), at: new Date().toISOString() };
      } catch { release = { state: 'failed', message: 'Couldn’t check the Staffmor release service. Try again.', at: new Date().toISOString() }; }
      finally { inFlight = null; }
      schedule(release.state === 'failed' ? RETRY_MS : DAY_MS);
      return release;
    })();
    return inFlight;
  }

  const current = () => {
    const run = files && readJson(files.run);
    if (!run || run.format !== 'staffmor.update-press' || run.version !== 1) return null;
    const st = readJson(files.status);
    return { run, st: st?.run === run.id ? st : null };
  };
  let workingSeen = { key: null, at: 0, value: false };
  const working = ({ run, st }) => {
    const key = run.id + ' ' + st?.state + ' ' + st?.worker?.pid;
    if (workingSeen.key === key && Date.now() - workingSeen.at < 1000) return workingSeen.value;
    const value = Boolean(st && BUSY.includes(st.state) && (sameProcess(st.worker) || sameProcess(readJson(files.keeper)?.run === run.id ? readJson(files.keeper).keeper : null)));
    workingSeen = { key, at: Date.now(), value };
    return value;
  };
  async function pressNow() {
    const c = current();
    if (!c) return null;
    const { run, st } = c;
    const seen = readJson(files.seen)?.run === run.id;
    const base = { id: run.id, from: run.from, to: run.to, pressedAt: run.pressedAt, seen };
    if (st && BUSY.includes(st.state) && working(c)) {
      if (st.state === 'ready') {
        const go = readJson(files.go)?.run === run.id;
        const n = go ? 0 : agentsWorking();
        if (!go && n === 0) say('go', run, 'no agent was working');
        return { ...base, state: go || n === 0 ? 'stopping' : 'waiting', agents: n, line: null };
      }
      return { ...base, state: st.state, url: st.state === 'approval' ? st.url || null : null, line: null };
    }
    if (ended?.id === run.id) return { ...base, ...ended.value };
    const journal = runJournal(workspaceDir, run);
    if (journal && OPEN.includes(journal.state)) return { ...base, state: 'updating', line: null };
    const kept = readJson(files.keeper);
    const recovery = st?.recovery?.line ? st.recovery : kept?.run === run.id && kept.end?.line ? kept.end : null;
    ended = { id: run.id, value: outcome(run, { receipt: await runs(), journal, reason: st?.reason || null, recovery }) };
    return { ...base, ...ended.value };
  }
  function say(what, run, why) {
    if (what === 'go') writeJson(files.go, { run: run.id, at: new Date().toISOString(), why });
  }
  const watch = () => {
    clearInterval(tick);
    tick = setInterval(async () => {
      const p = await pressNow().catch(() => null);
      if (!p || !['waiting', 'stopping', 'downloading', 'approval', 'starting'].includes(p.state)) { clearInterval(tick); tick = null; }
    }, 1000);
    tick.unref?.();
  };

  const WINDOWS = process.platform === 'win32';
  const canUpdate = async (p) => Boolean(files && !WINDOWS && release.state === 'available' && fs.existsSync(worker) && !['waiting', ...BUSY].includes(p?.state));
  const manual = () => (WINDOWS && workspaceDir && release.state === 'available' ? windowsCommands({ dir: workspaceDir, node: process.execPath, origin: releaseSource(env).origin }) : null);
  return {
    start() {
      closed = false;
      schedule(FIRST_MS);
      if (files && current()) watch();
    },
    close() { closed = true; clearTimeout(timer); clearInterval(tick); ownLocks?.release(); ownLocks = null; },
    checkNow,
    async status() {
      const p = await pressNow();
      const can = await canUpdate(p);
      return { release, press: p, canUpdate: can, manual: manual(), notice: release.state === 'available' || ['waiting', ...BUSY].includes(p?.state) || Boolean(p && FINAL.includes(p.state) && !p.seen) };
    },
    async apply({ expect }) {
      if (pressing) return { ok: false, code: 409, message: 'An update is already running.' };
      pressing = true;
      try { return await this.applyOnce({ expect }); } finally { pressing = false; }
    },
    async applyOnce({ expect }) {
      const p = await pressNow();
      if (['waiting', ...BUSY].includes(p?.state)) return { ok: false, code: 409, message: 'An update is already running.' };
      if (!files) return { ok: false, code: 409, message: 'This office cannot update itself from here.' };
      if (WINDOWS) return { ok: false, code: 409, message: 'On Windows, Staffmor updates with the command shown on Home.' };
      if (release.state !== 'available') return { ok: false, code: 409, message: 'There is no newer Staffmor release to install.' };
      if (expect && expect !== release.latest) return { ok: false, code: 409, message: 'Staffmor now offers a different release than the one shown here. Check for updates again.' };
      const older = downgradeOf(release.latest, { installed: await runs(), history: history() });
      if (older) return { ok: false, code: 409, message: 'Not updated: ' + older + '.' };
      if (!fs.existsSync(worker)) return { ok: false, code: 409, message: 'This office cannot update itself from here.' };
      let holder = officeHolder(workspaceDir);
      if (!holder && !ownLocks) {
        const l = lockOffice(workspaceDir, 'Staffmor running this office');
        if (!l.busy) { ownLocks = l; holder = officeHolder(workspaceDir); }
      }
      if (!holder || ![process.pid, process.ppid].includes(holder.pid)) return { ok: false, code: 409, message: 'Staffmor can’t update this office right now: another Staffmor is starting or changing it. Try again in a minute.' };
      const id = new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;
      const run = { format: 'staffmor.update-press', version: 1, id, pressedAt: new Date().toISOString(), from: await runs(), to: release.latest, port: port(), office: { pid: holder.pid, birth: holder.birth, what: holder.what }, server: identity(process.pid) };
      writeJson(files.run, run);
      const childEnv = { ...env };
      delete childEnv.STAFFMOR_UPDATE_TRIAL;
      const child = spawn(process.execPath, [worker, '--dir', workspaceDir, '--run', id], { cwd: workspaceDir, env: childEnv, detached: true, stdio: 'ignore' });
      child.on('error', () => {});
      writeJson(files.status, child.pid
        ? { run: id, state: 'starting', at: new Date().toISOString(), worker: identity(child.pid) }
        : { run: id, state: 'failed', reason: 'Staffmor could not start its updater', at: new Date().toISOString() });
      child.unref();
      watch();
      return { ok: Boolean(child.pid), status: await this.status() };
    },
    async now() {
      const c = current();
      const p = await pressNow();
      if (!c || p?.state !== 'waiting') return { ok: false, code: 409, message: 'Nothing is waiting to update.' };
      say('go', c.run, 'the owner pressed Update now');
      return { ok: true, status: await this.status() };
    },
    async seen() {
      const p = await pressNow();
      if (p && FINAL.includes(p.state)) writeJson(files.seen, { run: p.id, at: new Date().toISOString() });
      return this.status();
    },
  };
}
