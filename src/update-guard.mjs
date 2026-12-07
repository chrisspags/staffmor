import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { DatabaseSync, backup } from 'node:sqlite';
import { lockOffice, lockData, switchApp, tryLock, SERVE_LOCK, officeLockHeld, isBridgeFor } from './app-switch.mjs';
import { installedRelease } from './release-check.mjs';
import { installLocalTools } from './seat-auto-files.mjs';

export const UPDATES = '.staffmor-updates';
export const TRIAL_ENV = 'STAFFMOR_UPDATE_TRIAL';
const FORMAT = 'staffmor.update-backup';
const OFFICE_FILES = ['staffmor.json', 'STAFFMOR.md', 'AGENTS.md', 'CLAUDE.md', 'README.txt', 'start.sh', 'Start Staffmor.command', 'Start Staffmor.cmd', 'STAFFMOR-RESOURCE-PRACTICES-v1.md'];
const REGENERATED = new Set(['STAFFMOR.md']);
const AREAS = ['data', 'app'];
const TRIAL_LIMIT_MS = 15 * 60 * 1000;
const SQLITE_HEAD = Buffer.from('SQLite format 3\0');
const OPEN = ['backing-up', 'ready', 'applying', 'applied', 'migrated', 'restoring'];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const START = process.platform === 'win32' ? '"Start Staffmor.cmd"' : './start.sh';

function writeAtomic(file, text) {
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.' + process.pid + '.tmp');
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeFileSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}
const journalFile = (dir, id) => path.join(dir, UPDATES, id, 'update.json');
function save(dir, journal) {
  writeAtomic(journalFile(dir, journal.id), JSON.stringify(journal, null, 2) + '\n');
}
export function readJournal(dir, id) {
  try {
    const j = JSON.parse(fs.readFileSync(journalFile(dir, id), 'utf8'));
    return j.format === FORMAT && j.version === 1 && j.id === id ? j : null;
  } catch {
    return null;
  }
}

export function updates(dir) {
  const root = path.join(dir, UPDATES);
  let names = [];
  try { names = fs.readdirSync(root).sort(); } catch { return []; }
  return names.map((id) => readJournal(dir, id)).filter(Boolean);
}

const plain = (k, v) => (typeof v === 'bigint' ? v.toString() + 'n' : v instanceof Uint8Array ? 'x:' + Buffer.from(v).toString('hex') : v);
function contentOf(db) {
  const userVersion = db.prepare('PRAGMA user_version').get().user_version;
  const schema = db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all();
  const tables = {};
  for (const { name } of schema.filter((s) => s.type === 'table')) {
    const rows = db.prepare('SELECT * FROM "' + name.replace(/"/g, '""') + '"').all().map((r) => JSON.stringify(r, plain)).sort();
    tables[name] = { rows: rows.length, hash: sha(rows.join('\n')) };
  }
  return { userVersion, schema: sha(JSON.stringify(schema)), tables };
}
const isSqlite = (file) => {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(16);
    return fs.readSync(fd, head, 0, 16, 0) === 16 && head.equals(SQLITE_HEAD);
  } finally {
    fs.closeSync(fd);
  }
};
const SIDE = /-(wal|shm|journal)$/;
const sideOfSqlite = (file) => SIDE.test(file) && fs.existsSync(file.replace(SIDE, '')) && isSqlite(file.replace(SIDE, ''));
function openRead(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function walk(root, rel = '', out = []) {
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) walk(root, r, out);
    else out.push(r);
  }
  return out;
}
function sizeOf(root) {
  let n = 0;
  try { for (const r of walk(root)) n += fs.lstatSync(path.join(root, r)).size; } catch {}
  return n;
}
const copyFile = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (fs.lstatSync(from).isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(from), to);
  else fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE);
};
const digestOf = (file) => (fs.lstatSync(file).isSymbolicLink() ? 'link:' + fs.readlinkSync(file) : sha(fs.readFileSync(file)));
function freeBytes(dir) {
  const { bavail, bsize } = fs.statfsSync(dir);
  return bavail * bsize;
}
const mb = (n) => Math.ceil(n / 1048576);
function sqliteFiles(dataDir) {
  if (!fs.existsSync(dataDir)) return [];
  return walk(dataDir).filter((rel) => { const f = path.join(dataDir, rel); return !fs.lstatSync(f).isSymbolicLink() && fs.statSync(f).isFile() && isSqlite(f); });
}

async function copySqlite(db, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const before = contentOf(db);
  await backup(db, dest);
  const copy = new DatabaseSync(dest);
  let check, after;
  try {
    copy.exec('PRAGMA journal_mode = DELETE');
    check = copy.prepare('PRAGMA integrity_check').get().integrity_check;
    after = contentOf(copy);
  } finally {
    copy.close();
  }
  if (check !== 'ok' || !same(before, after)) throw new Error('the copy of ' + path.basename(dest) + ' did not match it');
  return before;
}
export async function backupOffice(dir, { dbs, from = null, to = null, onStep = () => {} }) {
  const id = stamp() + '-' + randomBytes(3).toString('hex');
  const root = path.join(dir, UPDATES, id);
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  fs.chmodSync(path.join(dir, UPDATES), 0o700);
  fs.chmodSync(root, 0o700);
  const journal = { format: FORMAT, version: 1, id, from, to, createdAt: new Date().toISOString(), by: { pid: process.pid }, state: 'backing-up', entries: [] };
  save(dir, journal);
  try {
    const need = AREAS.reduce((n, a) => n + sizeOf(path.join(dir, a)), 0);
    if (freeBytes(dir) < need * 2.2 + 128 * 1048576) throw new Error('there is not enough free disk space for a copy of the office and the new version (about ' + mb(need * 2.2 + 128 * 1048576) + ' MB needed)');
    for (const area of AREAS) {
      const src = path.join(dir, area);
      if (!fs.existsSync(src)) continue;
      fs.cpSync(src, path.join(root, area), { recursive: true, filter: (f) => fs.lstatSync(f).isDirectory() });
      for (const rel of walk(src)) {
        const file = path.join(src, rel), dest = path.join(root, area, rel);
        const db = area === 'data' ? dbs.get(rel) : null;
        if (db) {
          const content = await copySqlite(db, dest);
          journal.entries.push({ area, path: rel, kind: 'sqlite', userVersion: content.userVersion, content, sha256: sha(fs.readFileSync(dest)) });
        } else if (area === 'data' && SIDE.test(rel) && dbs.has(rel.replace(SIDE, ''))) continue;
        else {
          copyFile(file, dest);
          const digest = digestOf(dest);
          if (digest !== digestOf(file)) throw new Error(path.join(area, rel) + ' changed while it was being copied');
          journal.entries.push({ area, path: rel, kind: digest.startsWith('link:') ? 'link' : 'file', sha256: digest });
        }
      }
      onStep('copied:' + area);
    }
    for (const name of OFFICE_FILES) {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) continue;
      copyFile(file, path.join(root, 'office', name));
      journal.entries.push({ area: 'office', path: name, kind: 'file', sha256: digestOf(path.join(root, 'office', name)) });
    }
    const changed = officeMoved(dir, journal, dbs);
    if (changed) throw new Error(changed + ' changed while the copy was being made, so something else is using the office. Stop it, then update again');
  } catch (e) {
    journal.state = 'abandoned';
    journal.abandoned = { why: e.message, at: new Date().toISOString() };
    save(dir, journal);
    throw new Error(e.message + '; nothing in your office was changed (the unfinished copy is in ' + root + ')');
  }
  journal.bytes = sizeOf(root);
  journal.fingerprintBefore = fingerprintOfEntries(journal);
  journal.wayBack = wayBackOf(root, journal);
  journal.state = 'ready';
  journal.readyAt = new Date().toISOString();
  save(dir, journal);
  return journal;
}
function officeMoved(dir, journal, dbs, { areas = AREAS, skip = new Set() } = {}) {
  const listed = new Set();
  for (const e of journal.entries) {
    if (e.area !== 'office' && !areas.includes(e.area)) continue;
    const live = e.area === 'office' ? path.join(dir, e.path) : path.join(dir, e.area, e.path);
    listed.add(e.area + '/' + e.path);
    if (e.area === 'office' && skip.has(e.path)) continue;
    try {
      if (e.kind === 'sqlite') { if (!same(contentOf(dbs.get(e.path)), e.content)) return e.area + '/' + e.path; }
      else if (digestOf(live) !== e.sha256) return e.area + '/' + e.path;
    } catch {
      return e.area + '/' + e.path + ' (gone)';
    }
  }
  for (const area of areas) {
    if (!fs.existsSync(path.join(dir, area))) continue;
    for (const rel of walk(path.join(dir, area))) {
      if (listed.has(area + '/' + rel)) continue;
      if (area === 'data' && SIDE.test(rel) && dbs.has(rel.replace(SIDE, ''))) continue;
      return area + '/' + rel + ' (new)';
    }
  }
  for (const name of OFFICE_FILES) if (!listed.has('office/' + name) && !skip.has(name) && fs.existsSync(path.join(dir, name))) return name + ' (new)';
  return null;
}

function wayBackOf(root, journal) {
  let appSchema = null;
  try { appSchema = Number((/^const SCHEMA_VERSION = (\d+);/m.exec(fs.readFileSync(path.join(root, 'app', 'src', 'store.mjs'), 'utf8')) || [])[1]) || null; } catch {}
  const orgs = journal.entries.filter((e) => e.area === 'data' && e.kind === 'sqlite' && /^orgs\/org_[^/]+\.sqlite$/.test(e.path));
  const dataSchema = orgs.length ? Math.max(...orgs.map((e) => e.userVersion)) : null;
  return { appSchema, dataSchema, opens: appSchema == null || dataSchema == null ? null : dataSchema <= appSchema };
}
const noWayBack = (j) => 'the copy kept before the update cannot be used as a way back: its organization data was already saved by a newer Staffmor (version ' + j.wayBack.dataSchema + ') than the app copied with it can open (up to ' + j.wayBack.appSchema + '), because an older Staffmor had been put over this office before that update, so putting it back would leave an office that cannot start';

export function backupProblem(dir, journal) {
  const root = path.join(dir, UPDATES, journal.id);
  for (const e of journal.entries) {
    const file = path.join(root, e.area, e.path);
    try {
      if (digestOf(file) !== e.sha256) return e.area + '/' + e.path + ' was changed';
    } catch {
      return e.area + '/' + e.path + ' is missing';
    }
  }
  return null;
}

export function fingerprint(dir) {
  const data = path.join(dir, 'data');
  const out = {};
  if (!fs.existsSync(data)) return out;
  for (const rel of walk(data)) {
    const file = path.join(data, rel);
    if (fs.lstatSync(file).isSymbolicLink()) out[rel] = 'link:' + fs.readlinkSync(file);
    else if (isSqlite(file)) {
      const db = openRead(file);
      try { db.exec('BEGIN'); out[rel] = contentOf(db); db.exec('COMMIT'); } finally { db.close(); }
    } else if (!sideOfSqlite(file)) out[rel] = sha(fs.readFileSync(file));
  }
  return out;
}
function fingerprintOfEntries(journal) {
  const out = {};
  for (const e of journal.entries) if (e.area === 'data') out[e.path] = e.kind === 'sqlite' ? e.content : e.sha256;
  return out;
}
export function officePrint(dir) {
  const out = {};
  for (const name of OFFICE_FILES) {
    try { out[name] = digestOf(path.join(dir, name)); } catch {}
  }
  return out;
}
const officeOfEntries = (journal) => Object.fromEntries(journal.entries.filter((e) => e.area === 'office').map((e) => [e.path, e.sha256]));
function officeChanges(then, now) {
  const out = [];
  for (const name of new Set([...Object.keys(then), ...Object.keys(now)])) {
    if (REGENERATED.has(name) || then[name] === now[name]) continue;
    out.push(name + ' (' + (then[name] === undefined ? 'new' : now[name] === undefined ? 'gone' : 'edited') + ', in the office folder)');
  }
  return out.sort();
}
const printNow = (dir) => ({ data: fingerprint(dir), office: officePrint(dir) });
const changesBetween = (then, now) => [...officeChanges(then.office, now.office), ...changesSince(then.data, now.data)];
const thenOf = (j) => (j.state === 'migrated'
  ? { data: j.fingerprint || {}, office: j.officeFingerprint ?? officeOfEntries(j) }
  : { data: j.fingerprintBefore || {}, office: officeOfEntries(j) });
function trialsOwn(j, now) {
  const own = new Set();
  if (j.state !== 'applied' || j.trialChecked?.same !== true) return own;
  for (const [rel, before] of Object.entries(j.fingerprintBefore || {})) {
    const after = now.data[rel];
    if (before && after && typeof before === 'object' && typeof after === 'object' && /^orgs\/org_[^/]+\.sqlite$/.test(rel) && after.userVersion > before.userVersion) own.add(rel);
  }
  return own;
}
const without = (print, own) => ({ ...print, data: Object.fromEntries(Object.entries(print.data).filter(([rel]) => !own.has(rel))) });
function sinceUnfinished(dir, j) {
  const now = printNow(dir), own = trialsOwn(j, now);
  return { now, changes: changesBetween(without(thenOf(j), own), without(now, own)), foreign: foreignApp(dir, j) };
}
function foreignApp(dir, j) {
  const setup = path.join(dir, 'app', 'setup.mjs');
  if ((j.place?.plan && isBridgeFor(setup, j.place.plan.id)) || (j.restoring?.plan && isBridgeFor(setup, j.restoring.plan.id))) return null;
  let now = null;
  try { now = installedRelease(path.join(dir, 'app')); } catch {}
  if (now && (now === j.to || (j.state === 'restoring' && now === j.from))) return null;
  return now || 'a version that is not this update’s';
}
export function changesSince(then, now) {
  const out = [];
  for (const rel of new Set([...Object.keys(then), ...Object.keys(now)])) {
    const a = then[rel], b = now[rel];
    if (a === undefined) out.push(rel + ' (new)');
    else if (b === undefined) out.push(rel + ' (gone)');
    else if (typeof a === 'object' && typeof b === 'object') {
      for (const t of new Set([...Object.keys(a.tables), ...Object.keys(b.tables)])) {
        if (!same(a.tables[t], b.tables[t])) out.push(rel + ': ' + t + ' (' + (a.tables[t]?.rows ?? 0) + ' -> ' + (b.tables[t]?.rows ?? 0) + ' rows)');
      }
      if (a.schema !== b.schema && !out.some((x) => x.startsWith(rel + ':'))) out.push(rel + ' (its tables were changed)');
    } else if (!same(a, b)) out.push(rel);
  }
  return out.sort();
}
const listChanges = (changes) => changes.length + ': ' + changes.slice(0, 4).join('; ') + (changes.length > 4 ? '; …' : '');

const HELD_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
export function notPutBack(placeError, backError) {
  const plain = (err) => String(err?.message ?? err ?? '').replace(/\. Close those, then try again( \[\w+\])$/, '$1');
  const a = plain(placeError), b = plain(backError);
  const held = HELD_CODES.has(backError?.code) || (a === b && HELD_CODES.has(placeError?.code));
  return 'the new app could not be put in place, and your office is not back as it was yet: ' + (a === b ? a : a + '; putting it back: ' + b) + '. Nothing is lost. ' +
    (held ? 'Close the program holding it, then start Staffmor as usual; it finishes putting your office back' : 'Start Staffmor as usual; it finishes putting your office back');
}

const rel = (dir, p) => path.relative(dir, p);
const topLevel = (appDir) => fs.readdirSync(appDir).filter((n) => n !== 'setup.mjs').sort();
export function restore(dir, journal, { why, final = 'restored', before = null, onStep = () => {} }) {
  const root = path.join(dir, UPDATES, journal.id);
  if (journal.state !== 'restoring' || !journal.restoring) {
    const problem = backupProblem(dir, journal);
    const why = (kind, text) => Object.assign(new Error(text), { kind });
    if (journal.wayBack?.opens === false) throw why('noway', noWayBack(journal) + '; nothing was changed');
    if (problem) throw why('copy', 'the copy kept before the update cannot be used (' + problem + '), so nothing was changed');
    const need = AREAS.reduce((n, a) => n + sizeOf(path.join(root, a)), 0);
    if (freeBytes(dir) < need * 1.1 + 64 * 1048576) throw why('space', 'there is not enough free disk space to put the copy back (about ' + mb(need * 1.1 + 64 * 1048576) + ' MB needed), so nothing was changed');
    const held = lockData(path.join(dir, 'data'), sqliteFiles(path.join(dir, 'data')));
    if (held.busy) throw why('busy', 'data/' + held.busy + ' is open in another program (an older Staffmor still running?), so nothing was changed');
    held.release();
    const at = stamp();
    const work = path.join(root, 'restore-' + at);
    try {
      for (const area of AREAS) {
        if (!fs.existsSync(path.join(root, area))) continue;
        fs.cpSync(path.join(root, area), path.join(work, area), { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });
      }
      for (const e of journal.entries.filter((x) => x.area !== 'office')) {
        if (digestOf(path.join(work, e.area, e.path)) !== e.sha256) throw new Error('the fresh copy of ' + e.area + '/' + e.path + ' did not match');
      }
    } catch (e) {
      throw Object.assign(new Error('the copy could not be made ready (' + e.message + '), so nothing was changed; the partial copy is in ' + work), { kind: e.code === 'ENOSPC' ? 'space' : 'copy' });
    }
    onStep('restore:copied');
    const aside = path.join(root, 'replaced-' + at);
    journal.restoring = {
      why, final, at: new Date().toISOString(), by: { pid: process.pid }, aside, work, done: {}, before: before || printNow(dir),
      plan: fs.existsSync(path.join(work, 'app')) ? {
        id: journal.id + '-restore-' + at, next: rel(dir, path.join(work, 'app')), replaced: rel(dir, path.join(aside, 'app')), entries: topLevel(path.join(work, 'app')),
        finish: { journal: rel(dir, journalFile(dir, journal.id)), final, line: 'Staffmor finished putting your office back as it was before the update (it had been cut off part way); what was in the way is kept in ' + aside + '.' },
      } : null,
    };
    journal.state = 'restoring';
    save(dir, journal);
  } else {
    journal.restoring.resumedBy = [...(journal.restoring.resumedBy || []), { pid: process.pid, at: new Date().toISOString() }];
    save(dir, journal);
  }
  const { aside, work, done, plan } = journal.restoring;
  if (!done.data) {
    const live = path.join(dir, 'data'), fresh = path.join(work, 'data');
    if (fs.existsSync(fresh)) {
      if (fs.existsSync(live)) {
        fs.mkdirSync(aside, { recursive: true });
        let to = path.join(aside, 'data');
        for (let n = 2; fs.existsSync(to); n++) to = path.join(aside, 'data.' + n);
        fs.renameSync(live, to);
        onStep('restore:data-aside');
      }
      fs.renameSync(fresh, live);
      onStep('restore:data-in');
    }
    done.data = true;
    save(dir, journal);
  }
  if (!done.office) {
    for (const e of journal.entries.filter((x) => x.area === 'office')) {
      const live = path.join(dir, e.path), kept = path.join(root, 'office', e.path);
      let now = null;
      try { now = digestOf(live); } catch {}
      if (now === e.sha256) continue;
      if (now !== null) {
        fs.mkdirSync(path.join(aside, 'office'), { recursive: true });
        fs.copyFileSync(live, path.join(aside, 'office', e.path));
      }
      const tmp = live + '.restoring-' + journal.id;
      fs.copyFileSync(kept, tmp);
      fs.renameSync(tmp, live);
    }
    try { journal.restoring.officeReplaced = fs.readdirSync(path.join(aside, 'office')).sort(); } catch { journal.restoring.officeReplaced = []; }
    done.office = true;
    save(dir, journal);
    onStep('restore:office');
  }
  if (!done.app) {
    if (plan) switchApp(dir, plan, { onStep });
    done.app = true;
    save(dir, journal);
  }
  journal.state = final;
  journal.restoring.finishedAt = new Date().toISOString();
  save(dir, journal);
  return fs.existsSync(aside) ? aside : null;
}

function startArgs(args, { start = true } = {}) {
  const out = [];
  if (args['--port'] != null) out.push('--port', String(args['--port']));
  if (args['--no-open']) out.push('--no-open');
  if (args['--connect']) out.push('--connect', args['--connect']);
  if (args['--network']) out.push('--network');
  if (!start) out.push('--no-start');
  return out;
}
function relay(child) {
  const handlers = {};
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    handlers[signal] = () => { try { child.kill(signal); } catch {} };
    process.on(signal, handlers[signal]);
  }
  return () => { for (const [s, fn] of Object.entries(handlers)) process.off(s, fn); };
}
const exitOf = (child) => new Promise((resolve) => {
  if (child.exitCode !== null || child.signalCode !== null) return resolve({ code: child.exitCode, signal: child.signalCode });
  child.once('exit', (code, signal) => resolve({ code, signal }));
});

export async function startOffice(dir, args, env = process.env) {
  const childEnv = { ...env };
  delete childEnv[TRIAL_ENV];
  const child = spawn(process.execPath, [path.join(dir, 'app', 'setup.mjs'), dir, ...startArgs(args)], { stdio: 'inherit', env: childEnv });
  const done = relay(child);
  const { code, signal } = await exitOf(child);
  done();
  return code ?? (signal ? 1 : 0);
}

async function stopChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  try { child.kill('SIGTERM'); } catch {}
  const exited = exitOf(child);
  if (await Promise.race([exited.then(() => true), sleep(15000).then(() => false)])) return;
  try { child.kill('SIGKILL'); } catch {}
  await exited;
}

function keptIn(j, aside) {
  const parts = [];
  if (fs.existsSync(path.join(aside, 'data'))) parts.push('the data in data/');
  const office = j?.restoring?.officeReplaced || [];
  if (office.length) parts.push('the office’s own files in office/: ' + office.join(', '));
  if (fs.existsSync(path.join(aside, 'app'))) parts.push('the app in app/');
  return aside + (parts.length ? ' (' + parts.join('; ') + ')' : '');
}
const madeSince = (changes) => changes.length === 1
  ? 'The 1 change made since (' + changes[0] + ') is not in the office; it is kept in '
  : 'The ' + changes.length + ' changes made since (' + changes.slice(0, 4).join('; ') + (changes.length > 4 ? '; …' : '') + ') are not in the office; they are kept in ';
const lineFailed = (reason, aside, changes = [], j = null) => changes.length && aside
  ? 'Staffmor could not start the new version (' + reason + '), so your office was put back as it was before the update. ' + madeSince(changes) + keptIn(j, aside) + '.'
  : 'Staffmor could not start the new version (' + reason + '), so your office was put back exactly as it was before the update' + (aside ? '; what the new version left is kept in ' + aside : '') + '.';
export const lineInterrupted = (aside) => 'Staffmor’s last update was interrupted before it finished, so your office was put back exactly as it was before the update' + (aside ? '; what the update left is kept in ' + aside : '') + '.';

export function trialBegin(dir, env = process.env) {
  const [id, token] = String(env[TRIAL_ENV] || '').split(':');
  const no = (why) => { console.error('Staffmor did not start this trial of the new version: ' + why + '.'); process.exit(1); };
  const serve = tryLock(path.join(dir, SERVE_LOCK), 'the new version on trial');
  if (!serve) no('another copy of this office is already being served');
  if (!officeLockHeld(dir)) no('the update that started it is no longer running');
  const journal = readJournal(dir, id);
  if (!journal || journal.state !== 'applied' || !token || journal.trialToken !== token) no('it is not the trial this office\'s update is waiting for');
  return { journal, serve };
}
export function trialCheck(dir, id) {
  const no = (why) => { console.error('Staffmor did not start this trial of the new version: ' + why + '.'); process.exit(1); };
  const journal = readJournal(dir, id);
  if (!journal || journal.state !== 'applied') no('it is not the trial this office\'s update is waiting for');
  const dataDir = path.join(dir, 'data');
  const held = lockData(dataDir, sqliteFiles(dataDir));
  if (held.busy) no('data/' + held.busy + ' is open in another program');
  let moved;
  try { moved = officeMoved(dir, journal, held.dbs, { areas: ['data'], skip: REGENERATED }); } catch (e) { moved = 'the office could not be read (' + e.message + ')'; }
  journal.trialChecked = { at: new Date().toISOString(), by: { pid: process.pid }, same: !moved, ...(moved ? { first: moved } : {}) };
  save(dir, journal);
  if (moved) {
    held.release();
    no('the office changed after the update made its copy (' + moved + '), so the new version did not open it');
  }
  return held;
}
export function letGo(held, rel) {
  const db = held.dbs.get(rel);
  if (!db) return;
  try { db.close(); } catch {}
  held.dbs.delete(rel);
}
export function trialMigrated(dir, id) {
  const journal = readJournal(dir, id);
  journal.officeFingerprint = officePrint(dir);
  journal.fingerprint = fingerprint(dir);
  journal.state = 'migrated';
  journal.migratedAt = new Date().toISOString();
  save(dir, journal);
}
export function trialWatch(dir, id, onGone) {
  const t = setInterval(() => {
    if (readJournal(dir, id)?.state === 'committed') return clearInterval(t);
    if (!officeLockHeld(dir)) { clearInterval(t); onGone(); }
  }, 1000);
  t.unref();
}
export async function trialKept(dir, id, limitMs = TRIAL_LIMIT_MS) {
  const until = Date.now() + limitMs;
  while (Date.now() < until) {
    const s = readJournal(dir, id)?.state;
    if (s === 'committed') return true;
    if (s !== 'migrated') return false;
    await sleep(250);
  }
  return false;
}

async function tryNewApp({ dir, journal, args, locks, manifest, env = process.env, onStep = () => {} }) {
  const start = !args['--no-start'];
  journal.trialToken = randomBytes(12).toString('hex');
  journal.state = 'applied';
  journal.appliedAt = new Date().toISOString();
  save(dir, journal);
  locks.releaseServe();
  const child = spawn(process.execPath, [path.join(dir, 'app', 'setup.mjs'), dir, ...startArgs({ ...args, '--no-open': args['--no-open'] || !start })], {
    stdio: ['inherit', 'pipe', 'pipe'],
    env: { ...env, [TRIAL_ENV]: journal.id + ':' + journal.trialToken, ...(start ? {} : { STAFFMOR_UPDATE_TRIAL_NO_START: '1' }) },
  });
  onStep('trial-started');
  let stopAsked = null;
  const onStop = (signal) => { stopAsked = signal; try { child.kill(signal); } catch {} };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, onStop);
  let tail = '', ready = null;
  const readyLine = new Promise((resolve) => {
    let buffer = '';
    child.stdout.on('data', (d) => {
      buffer += d;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        const m = /^STAFFMOR_READY (\{.*\})$/.exec(line);
        if (m && !ready) { ready = { line, info: JSON.parse(m[1]) }; resolve(ready); }
        else process.stdout.write(line + '\n');
      }
    });
    child.stderr.on('data', (d) => { process.stderr.write(d); tail = (tail + d).slice(-2000); });
    child.once('exit', () => resolve(null));
  });
  const timer = new Promise((resolve) => setTimeout(() => resolve('timeout'), TRIAL_LIMIT_MS).unref());
  const got = await Promise.race([readyLine, timer]);
  let reason = null;
  if (got === 'timeout') reason = 'it did not open within ' + TRIAL_LIMIT_MS / 60000 + ' minutes';
  else if (!got) {
    const { code, signal } = await exitOf(child);
    const last = tail.trim().split('\n').pop() || '';
    reason = signal ? 'it stopped unexpectedly (' + signal + ')' : (last ? last.replace(/[.\s]+$/, '') : 'it stopped with code ' + code);
  } else {
    const now = readJournal(dir, journal.id);
    if (got.info.pid !== child.pid || got.info.trial !== journal.id || got.info.alreadyRunning) reason = 'the office that answered is not the one this update started';
    else if (now?.state !== 'migrated' || !now.fingerprint) reason = 'it did not record the office as it opened it';
    else {
      try {
        const r = await fetch(new URL('/api/health', got.info.url), { signal: AbortSignal.timeout(10000) });
        const h = await r.json().catch(() => null);
        if (r.status !== 200) reason = 'it answered ' + r.status + ' on its address';
        else if (h?.workspaceId != null && h.workspaceId !== manifest.workspaceId) reason = 'another office answered on its address';
      } catch { reason = 'it did not answer on its address'; }
    }
  }
  if (!reason) onStep('trial-ready');
  if (stopAsked && !reason) reason = 'the update was stopped (' + stopAsked + ')';
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.off(s, onStop);
  if (reason) {
    await stopChild(child);
    const back = readJournal(dir, journal.id) || journal;
    let aside, changes = [];
    try {
      const serve = await takeServeAgain(dir);
      try {
        const found = sinceUnfinished(dir, back);
        changes = [...(found.foreign ? ['the app folder (now ' + found.foreign + ')'] : []), ...found.changes];
        aside = restore(dir, back, { why: changes.length ? reason + '; changes since kept aside' : reason, before: found.now });
      } finally { serve.release(); }
    } catch (e) {
      locks.release();
      console.error('Staffmor could not start the new version (' + reason + '), and ' + e.message + '. The copy of your office from before the update is in ' + path.join(dir, UPDATES, journal.id) + '. Start the office again to retry putting it back.');
      return 1;
    }
    locks.release();
    console.error(lineFailed(reason, aside, changes, back));
    if (!start || stopAsked) return 1;
    return startOffice(dir, args, env);
  }
  const kept = readJournal(dir, journal.id);
  kept.state = 'committed';
  kept.committedAt = new Date().toISOString();
  kept.fingerprintAtCommit = fingerprint(dir);
  kept.officeFingerprintAtCommit = officePrint(dir);
  save(dir, kept);
  const targetHome = (env && typeof env.HOME === 'string' && env.HOME.startsWith('/')) ? env.HOME : os.homedir();
  const isolatedStaffmorHome = Boolean(env && typeof env.STAFFMOR_HOME === 'string' && env.STAFFMOR_HOME && targetHome === os.homedir() && !env?.STAFFMOR_INSTALL_LOCAL_TOOLS);
  const skipForHostTest = Boolean((process.env.NODE_TEST_CONTEXT || isolatedStaffmorHome) && targetHome === os.homedir() && !env?.STAFFMOR_INSTALL_LOCAL_TOOLS);
  if (!skipForHostTest) {
    try { installLocalTools(path.join(dir, 'app'), targetHome); } catch (e) { console.error('[staffmor] local-tools install: ' + e.message); }
  }
  console.log('Update kept: the office opened every organization on the new version. A copy of the office from before the update is in ' + path.join(dir, UPDATES, journal.id) + '; to go back to it, stop the office and run ' + START + ' --rollback.');
  process.stdout.write(got.line + '\n');
  if (!start) {
    await stopChild(child);
    locks.release();
    return 0;
  }
  const done = relay(child);
  const { code } = await exitOf(child);
  done();
  locks.release();
  return code ?? 0;
}
async function takeServeAgain(dir) {
  for (let i = 0; i < 60; i++) {
    const l = tryLock(path.join(dir, SERVE_LOCK), 'Staffmor putting the office back');
    if (l) return l;
    await sleep(250);
  }
  throw new Error('the new version is still holding the office');
}

export async function update({ dir, packageRoot, args, locks, manifest, onStep = () => {}, say = console.log }) {
  const unsettled = updates(dir).filter((u) => OPEN.includes(u.state));
  if (unsettled.length) throw new Error('an earlier update of this office is unfinished (' + unsettled.map((u) => u.id + ' ' + u.state).join(', ') + '); start the office once to settle it, then update again. Nothing was changed');
  const { appFiles } = await import('./folder.mjs');
  const { releaseReceipt, installedRelease, RELEASE_RECEIPT } = await import('./release-check.mjs');
  const files = appFiles(packageRoot);
  const current = files.every((r) => {
    try { return fs.readFileSync(path.join(dir, 'app', r)).equals(fs.readFileSync(path.join(packageRoot, r))); } catch { return false; }
  });
  if (current) return null;
  let listed = null;
  try { listed = new Map(JSON.parse(fs.readFileSync(path.join(packageRoot, 'release.json'), 'utf8')).files.map((f) => [f.path, f.sha256])); } catch {}
  const receipt = releaseReceipt(packageRoot, files);
  const dataDir = path.join(dir, 'data');
  const data = lockData(dataDir, sqliteFiles(dataDir));
  if (data.busy) throw new Error('data/' + data.busy + ' is open in another program (most likely an older Staffmor that is still running). Stop it, then update again; nothing was changed');
  let journal;
  try {
    journal = await backupOffice(dir, { dbs: data.dbs, from: installedRelease(path.join(dir, 'app')), to: receipt?.name ?? null, onStep });
    onStep('backed-up');
    const root = path.join(dir, UPDATES, journal.id);
    const next = path.join(root, 'app-next');
    journal.state = 'applying';
    journal.place = { phase: 'staging', plan: { id: journal.id, next: rel(dir, next), replaced: rel(dir, path.join(root, 'app-replaced')), entries: [] } };
    save(dir, journal);
    try {
      for (const r of files) {
        const bytes = fs.readFileSync(path.join(packageRoot, r));
        if (listed && listed.get(r) !== sha(bytes)) throw new Error(r + ' does not match the release');
        const to = path.join(next, r);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(to, bytes, { mode: fs.statSync(path.join(packageRoot, r)).mode & 0o111 ? 0o755 : 0o644 });
      }
      if (receipt) writeAtomic(path.join(next, RELEASE_RECEIPT), JSON.stringify(receipt) + '\n');
      for (const r of files) if (!fs.existsSync(path.join(next, r))) throw new Error(r + ' was not staged');
    } catch (e) {
      journal.state = 'abandoned';
      journal.abandoned = { why: 'the new app could not be staged: ' + e.message, at: new Date().toISOString() };
      save(dir, journal);
      throw new Error('the new app could not be staged (' + e.message + '); nothing in your office was changed');
    }
    journal.place.plan.entries = topLevel(next);
    journal.written = files.length;
    journal.place.phase = 'switching';
    save(dir, journal);
    onStep('staged');
    try {
      switchApp(dir, journal.place.plan, { onStep });
    } catch (e) {
      data.release();
      let aside = null;
      try {
        aside = restore(dir, journal, { why: 'the new app could not be put in place: ' + e.message });
      } catch (r) {
        throw new Error(notPutBack(e, r));
      }
      throw new Error('the new app could not be put in place (' + e.message + '), so the copy kept before the update was put back and your office is as it was' + (aside ? ' (what was in the way is kept in ' + aside + ')' : ''));
    }
    journal.place.phase = 'placed';
    save(dir, journal);
    onStep('placed');
  } finally {
    data.release();
  }
  say('Updated this office\'s Staffmor app (' + journal.written + ' files), after keeping a copy of the office as it was in ' + path.join(dir, UPDATES, journal.id) + '. Each organization is brought up to date when the new version opens; if it cannot open, that copy is put back.');
  return tryNewApp({ dir, journal, args, locks, manifest, onStep });
}

export function settleUnfinished(dir, { keepAside = false, keepUpdate = false, via = START, onStep = () => {} } = {}) {
  const open = updates(dir).filter((u) => OPEN.includes(u.state));
  if (!open.length) return null;
  for (const j of open.slice(0, -1)) {
    if (!['backing-up', 'ready'].includes(j.state) && !(j.state === 'applying' && !switchBegun(dir, j))) {
      return { code: 3, line: 'Not started: this office has more than one unfinished update (' + open.map((u) => u.id + ' ' + u.state).join(', ') + '), and Staffmor will not choose between them. Nothing was changed. Contact Staffmor support with this line.' };
    }
    abandon(dir, j, 'cut off before it changed anything');
  }
  const j = open[open.length - 1];
  const root = path.join(dir, UPDATES, j.id);
  const placed = j.state !== 'applying' || switchBegun(dir, j);
  if (['backing-up', 'ready'].includes(j.state) || (j.state === 'applying' && !placed)) {
    abandon(dir, j, 'cut off before it changed anything');
    return { code: null, line: 'An earlier update of this office was cut off before it changed anything, so the office is as it was. Its unfinished copy is kept in ' + root + '.' };
  }
  const foreign = foreignApp(dir, j);
  const cmd = foreign ? via : START;
  const over = foreign ? 'another version of Staffmor (' + foreign + ') has been put over this office since' : null;
  if (j.state === 'restoring') {
    const changes = restoringChanges(dir, j);
    if ((foreign || changes.length) && !keepAside) {
      return {
        code: 2, changes,
        line: 'Not started: Staffmor was part way through putting this office back as it was before an update, and ' + [over, changes.length ? 'the office has changes made since (' + listChanges(changes) + ')' : null].filter(Boolean).join(', and ') + ', so it was not finished over them. Nothing was changed. To finish putting it back and keep those changes in a folder of their own, run ' + cmd + ' --rollback --keep-changes-aside.',
      };
    }
    return putBack(dir, j, { why: j.restoring?.why || 'the update was interrupted', final: j.restoring?.final || 'restored', changes: [...(foreign ? ['the app folder (now ' + foreign + ')'] : []), ...changes], onStep });
  }
  const found = sinceUnfinished(dir, j);
  const changes = found.changes;
  if (keepUpdate) {
    if (foreign) {
      j.state = 'abandoned';
      j.abandoned = { why: 'closed by the owner (--keep-update): ' + over, at: new Date().toISOString(), by: { pid: process.pid } };
      j.keptByOwner = { at: j.abandoned.at, changes, app: foreign };
      save(dir, j);
      return { code: 0, stop: true, line: 'Closed Staffmor’s unfinished update to ' + (j.to || 'a new version') + ' and kept this office exactly as it is (it runs ' + foreign + '). The copy from before that update stays in ' + root + '. Nothing else was changed; update again to move this office to the new version.' };
    }
    if (j.place?.plan) switchApp(dir, j.place.plan, { onStep });
    j.state = 'committed';
    j.keptByOwner = { at: new Date().toISOString(), changes };
    j.officeFingerprint = officePrint(dir);
    j.fingerprint = fingerprint(dir);
    j.committedAt = j.keptByOwner.at;
    save(dir, j);
    return { code: null, line: 'Kept the new version with the office exactly as it is (the update that was cut off is now kept). A copy of the office from before the update is in ' + root + '.' };
  }
  if (foreign && !keepAside) {
    return {
      code: 2, changes,
      line: 'Not started: Staffmor’s last update (to ' + (j.to || 'a new version') + ') was cut off before it finished, and ' + over + (changes.length ? ', with changes made since (' + listChanges(changes) + ')' : '') + ', so the copy from before that update was not put back. Nothing was changed. To keep the office exactly as it is and close that unfinished update, run ' + cmd + ' --keep-update, then update again. To go back to the copy from before the update and keep everything since in a folder of its own, run ' + cmd + ' --rollback --keep-changes-aside.',
    };
  }
  if (changes.length && !keepAside) {
    return {
      code: 2, changes,
      line: 'Not started: Staffmor’s last update was cut off before it finished, and this office has changes made since (' + listChanges(changes) + '), so it was not put back over them. Nothing was changed. To keep the new version with everything as it is, run ' + cmd + ' --keep-update. To go back to the copy from before the update and keep those changes in a folder of their own, run ' + cmd + ' --rollback --keep-changes-aside.',
    };
  }
  const named = [...(foreign ? ['the app folder (now ' + foreign + ')'] : []), ...changes];
  return putBack(dir, j, { why: named.length ? 'the update was interrupted; changes since kept aside' : 'the update was interrupted', changes: named, before: found.now, onStep });
}
function restoringChanges(dir, j) {
  const r = j.restoring, before = r.before;
  if (!before) return ['(this restore was begun by a build that recorded nothing to compare with)'];
  const out = [];
  if (!r.done?.data && fs.existsSync(path.join(dir, 'data')) && fs.existsSync(path.join(r.work, 'data'))) out.push(...changesSince(before.data, fingerprint(dir)));
  if (!r.done?.office) {
    const kept = officeOfEntries(j), now = officePrint(dir);
    const was = {};
    for (const name of new Set([...Object.keys(before.office), ...Object.keys(now)])) was[name] = now[name] !== undefined && now[name] === kept[name] ? now[name] : before.office[name];
    out.unshift(...officeChanges(was, now));
  }
  return out;
}
function switchBegun(dir, j) {
  const plan = j.place?.plan;
  if (!plan || j.place.phase === 'staging') return false;
  return isBridgeFor(path.join(dir, 'app', 'setup.mjs'), plan.id) || !fs.existsSync(path.join(dir, plan.next, 'setup.mjs'));
}
function abandon(dir, j, why) {
  j.state = 'abandoned';
  j.abandoned = { why, at: new Date().toISOString(), by: { pid: process.pid } };
  save(dir, j);
}
function putBack(dir, j, { why, final = 'restored', changes = [], before = null, onStep }) {
  let aside;
  try {
    aside = restore(dir, j, { why, final, before, onStep });
  } catch (e) {
    const midway = j.state === 'restoring' && j.restoring?.done && Object.values(j.restoring.done).some(Boolean);
    return {
      code: 3,
      line: 'Not started: Staffmor’s last update was interrupted, and the office could not be put back (' + e.message + '). ' + (midway
        ? 'It was part way back; start it again to finish once the problem is fixed.'
        : (e.kind === 'space' ? 'Free some disk space and start it again, or run ' : e.kind === 'busy' ? 'Stop the program that holds it and start again, or run ' : 'Run ') + START + ' --keep-update to keep the new version with the office as it is.'),
    };
  }
  return {
    code: null, restored: true, aside,
    line: changes.length && aside
      ? 'Staffmor’s last update was interrupted before it finished, so your office was put back as it was before the update. ' + madeSince(changes) + keptIn(j, aside) + '.'
      : lineInterrupted(aside),
  };
}

export function rollback(dir, { installed, keepAside = false, onStep = () => {} }) {
  const j = updates(dir).filter((u) => u.state === 'committed' && u.to === installed).pop();
  if (!j) return { code: 1, line: 'Not rolled back: there is no kept update for the version this office runs (' + (installed || 'unknown') + '), so there is nothing to go back to. Nothing was changed.' };
  if (j.wayBack?.opens === false) return { code: 1, line: 'Not rolled back: ' + noWayBack(j) + '. Nothing was changed.' };
  const problem = backupProblem(dir, j);
  if (problem) return { code: 1, line: 'Not rolled back: the copy kept before the update cannot be used (' + problem + '). Nothing was changed.' };
  const now = printNow(dir);
  const changes = changesBetween({ data: j.fingerprint || {}, office: j.officeFingerprint ?? officeOfEntries(j) }, now);
  if (changes.length && !keepAside) {
    return {
      code: 2,
      changes,
      line: 'Not rolled back: this office has changes made since the update (' + listChanges(changes) + '), and going back would take them out of the office. Nothing was changed. To go back anyway and keep those changes in a folder of their own, run ' + START + ' --rollback --keep-changes-aside.',
    };
  }
  let aside;
  try {
    aside = restore(dir, j, { why: changes.length ? 'rollback; changes since the update kept aside' : 'rollback', final: 'rolled-back', before: now, onStep });
  } catch (e) {
    return { code: 1, line: 'Not rolled back: ' + e.message + '.' };
  }
  return {
    code: 0,
    changes,
    aside,
    line: changes.length && aside
      ? 'Rolled back to ' + (j.from || 'the version before the update') + '. ' + madeSince(changes).replace(' made since (', ' made since the update (') + keptIn(j, aside) + '.'
      : 'Rolled back to ' + (j.from || 'the version before the update') + '; nothing had changed since the update' + (aside ? '. What the update itself had changed is kept in ' + aside : '') + '.',
  };
}

export { lockOffice };
