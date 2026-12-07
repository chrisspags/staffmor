import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export const OFFICE_LOCK = '.staffmor-office.lock';
export const SERVE_LOCK = '.staffmor-serve.lock';
export const BRIDGE_MARK = '// STAFFMOR-APP-SWITCH-BRIDGE';
const BUSY = /locked|busy/i;

const HELD = new Set(['EPERM', 'EBUSY', 'EACCES']);
export const RENAME_WAITS = [100, 200, 400, 800, 1500, 2500];
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function rename(from, to) {
  for (let i = 0; ; i++) {
    try {
      return fs.renameSync(from, to);
    } catch (e) {
      if (process.platform !== 'win32' || !HELD.has(e.code)) throw e;
      if (i === RENAME_WAITS.length) {
        throw Object.assign(new Error('Windows would not let Staffmor move ' + from + ' for ' + Math.round(RENAME_WAITS.reduce((a, b) => a + b) / 1000) + ' seconds, because another program has a file in it open: often antivirus, an editor, or a Command Prompt or PowerShell window whose folder is inside it. Close those, then try again [' + e.code + ']'), { code: e.code });
      }
      pause(RENAME_WAITS[i]);
    }
  }
}

function writeAtomic(file, text, mode = 0o644) {
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.' + process.pid + '.tmp');
  const fd = fs.openSync(tmp, 'w', mode);
  try {
    fs.writeFileSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  rename(tmp, file);
}

const whoFile = (file) => file + '.who';
export function holderOf(dir, name = OFFICE_LOCK) {
  try {
    const w = JSON.parse(fs.readFileSync(whoFile(path.join(dir, name)), 'utf8'));
    return (w.what || 'Staffmor') + ' (process ' + w.pid + ', since ' + w.since + ')';
  } catch {
    return 'another Staffmor process';
  }
}
export function tryLock(file, what) {
  let db = null;
  try {
    db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout = 0');
    db.exec('PRAGMA journal_mode = MEMORY');
    db.exec('BEGIN EXCLUSIVE');
  } catch (e) {
    try { db?.close(); } catch {}
    if (BUSY.test(e.message)) return null;
    throw e;
  }
  try { writeAtomic(whoFile(file), JSON.stringify({ what, pid: process.pid, since: new Date().toISOString() }) + '\n', 0o600); } catch {}
  let held = true;
  return { file, get held() { return held; }, release() { if (held) { held = false; try { db.close(); } catch {} } } };
}
export function lockOffice(dir, what) {
  const office = tryLock(path.join(dir, OFFICE_LOCK), what);
  if (!office) return { busy: holderOf(dir, OFFICE_LOCK) };
  const serve = tryLock(path.join(dir, SERVE_LOCK), what);
  if (!serve) {
    office.release();
    return { busy: holderOf(dir, SERVE_LOCK) };
  }
  return { office, serve, releaseServe: () => serve.release(), release: () => { serve.release(); office.release(); } };
}
export function officeLockHeld(dir) {
  const l = tryLock(path.join(dir, OFFICE_LOCK), 'a check');
  if (!l) return true;
  l.release();
  return false;
}

export function lockData(dataDir, files) {
  const dbs = new Map();
  const release = () => {
    for (const db of dbs.values()) {
      try { db.close(); } catch {}
    }
    dbs.clear();
  };
  for (const rel of files) {
    let db = null;
    try {
      db = new DatabaseSync(path.join(dataDir, rel));
      db.exec('PRAGMA busy_timeout = 0');
      db.exec('PRAGMA locking_mode = EXCLUSIVE');
      db.exec('BEGIN EXCLUSIVE');
      db.prepare('SELECT count(*) FROM sqlite_master').get();
      db.exec('COMMIT');
    } catch (e) {
      try { db?.close(); } catch {}
      release();
      if (BUSY.test(e.message)) return { busy: rel };
      throw e;
    }
    dbs.set(rel, db);
  }
  return { dbs, release };
}

const exists = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
function moveAside(from, toDir, name) {
  fs.mkdirSync(toDir, { recursive: true });
  let to = path.join(toDir, name);
  for (let n = 2; exists(to); n++) to = path.join(toDir, name + '.' + n);
  rename(from, to);
}
const isTemp = (name) => /^\.setup\.mjs\.\d+\.tmp$/.test(name);
export function switchApp(dir, plan, { onStep = () => {} } = {}) {
  const app = path.join(dir, 'app'), next = path.join(dir, plan.next), replaced = path.join(dir, plan.replaced);
  const appSetup = path.join(app, 'setup.mjs'), nextSetup = path.join(next, 'setup.mjs');
  if (!exists(nextSetup)) {
    if (isBridgeFor(appSetup, plan.id)) throw new Error('the app being switched to is missing (' + nextSetup + ')');
    return 'done';
  }
  for (const name of plan.entries) if (!exists(path.join(next, name)) && !exists(path.join(app, name))) throw new Error('the app being switched to is incomplete (' + name + ')');
  fs.mkdirSync(app, { recursive: true });
  if (!isBridgeFor(appSetup, plan.id)) {
    if (exists(appSetup) && !exists(path.join(replaced, 'setup.mjs'))) {
      fs.mkdirSync(replaced, { recursive: true });
      fs.copyFileSync(appSetup, path.join(replaced, 'setup.mjs'));
    }
    writeAtomic(appSetup, bridgeSource(plan));
    onStep('bridge');
  }
  const want = new Set(plan.entries);
  for (const name of fs.readdirSync(app).sort()) {
    if (name === 'setup.mjs' || want.has(name) || isTemp(name)) continue;
    moveAside(path.join(app, name), replaced, name);
    onStep('aside:' + name);
  }
  for (const name of plan.entries) {
    const from = path.join(next, name), to = path.join(app, name);
    if (!exists(from)) continue;
    if (exists(to)) {
      moveAside(to, replaced, name);
      onStep('aside:' + name);
    }
    rename(from, to);
    onStep('in:' + name);
  }
  rename(nextSetup, appSetup);
  onStep('setup');
  return 'done';
}
export function isBridgeFor(file, id) {
  try { return fs.readFileSync(file, 'utf8').includes(BRIDGE_MARK + ' ' + id + '\n'); } catch { return false; }
}
export function isBridge(file) {
  try { return fs.readFileSync(file, 'utf8').includes(BRIDGE_MARK + ' '); } catch { return false; }
}
export function bridgeSource(plan) {
  const self = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
  return '#!/usr/bin/env node\n' + BRIDGE_MARK + ' ' + plan.id + '\n' +
    '// Staffmor is part way through switching this office\'s app (an update or a restore). Starting the office finishes the\n' +
    '// switch, then starts the app it switched to. Nothing here needs editing.\n' +
    self + '\nawait runBridge(' + JSON.stringify(plan) + ');\n';
}
export async function runBridge(plan) {
  const appDir = path.dirname(fileURLToPath(import.meta.url));
  const dir = path.dirname(appDir);
  const locks = lockOffice(dir, 'Staffmor finishing a switch of the app');
  if (locks.busy) {
    console.error('Staffmor is busy with this office in another window (' + locks.busy + '). Nothing was changed. Try again once it has finished.');
    process.exit(1);
  }
  try {
    switchApp(dir, plan);
  } catch (e) {
    locks.release();
    console.error('Staffmor could not finish switching this office\'s app (' + e.message + '). Nothing was deleted; the office is as it was left. Start it again to retry.');
    process.exit(1);
  }
  if (plan.finish) {
    try {
      const file = path.join(dir, plan.finish.journal);
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (j.state === 'restoring' && j.restoring?.done?.data && j.restoring?.done?.office) {
        j.restoring.done.app = true;
        j.state = plan.finish.final;
        j.restoring.finishedAt = new Date().toISOString();
        j.restoring.finishedBy = { pid: process.pid, bridge: true };
        writeAtomic(file, JSON.stringify(j, null, 2) + '\n', 0o600);
        console.error(plan.finish.line);
      }
    } catch (e) {
      console.error('Staffmor finished switching this office\'s app, but could not note it (' + e.message + '); the next update will.');
    }
  }
  locks.release();
  const child = spawn(process.execPath, [path.join(appDir, 'setup.mjs'), ...process.argv.slice(2)], { stdio: 'inherit' });
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { try { child.kill(s); } catch {} });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}
