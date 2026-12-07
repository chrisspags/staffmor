import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { releaseSource, signedRelease, signedJson, metadataProblem } from './release-check.mjs';

const MAX_ARCHIVE = 100 * 1024 * 1024;
const CODE = /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export class Refused extends Error {}
const refuse = (why) => new Refused(why);

export function releaseRoot(env = process.env) {
  if (env.STAFFMOR_HOME) return path.join(env.STAFFMOR_HOME, 'releases');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Staffmor', 'releases');
  return path.join(env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'staffmor', 'releases');
}
function setAside(file) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let aside = file + '.set-aside-' + stamp;
  for (let n = 2; fs.existsSync(aside); n++) aside = file + '.set-aside-' + stamp + '-' + n;
  fs.renameSync(file, aside);
  return aside;
}
function tarTool(env) {
  if (process.platform !== 'win32') return 'tar';
  const exe = path.join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'tar.exe');
  if (!fs.existsSync(exe)) throw refuse("Windows' own tar (" + exe + ') is missing, so Staffmor cannot unpack the release');
  return exe;
}

export function releaseProblem(dir, meta) {
  let inner;
  try { inner = JSON.parse(fs.readFileSync(path.join(dir, 'release.json'), 'utf8')); } catch { return 'its manifest is missing'; }
  if (!Array.isArray(inner.files)) return 'its manifest is unreadable';
  const manifest = inner.files.map((e) => e.sha256 + '  ' + e.path).join('\n') + '\n';
  if (sha256(Buffer.from(manifest)) !== meta.manifestSha256) return 'its manifest does not match the signed release';
  const found = [];
  const walk = (d, rel = '') => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else if (e.isFile()) found.push(r);
      else found.push(r + ' (not a regular file)');
    }
  };
  walk(dir);
  const listed = ['release.json', ...inner.files.map((e) => e.path)].sort();
  if (JSON.stringify(found.sort()) !== JSON.stringify(listed)) return 'it holds files its manifest does not list, or misses some';
  for (const e of inner.files) if (sha256(fs.readFileSync(path.join(dir, e.path))) !== e.sha256) return e.path + ' was changed';
  return null;
}
function safeEntries(tar, file, name) {
  const list = (flags) => execFileSync(tar, [flags, file], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\n').filter(Boolean);
  const names = list('-tzf');
  const kinds = list('-tvzf').map((line) => line[0]);
  if (!names.length || names.length !== kinds.length) throw refuse('the release archive could not be read');
  names.forEach((entry, i) => {
    if (kinds[i] !== '-' && kinds[i] !== 'd') throw refuse('the release holds something that is not a file or folder');
    const inside = entry === name || entry === name + '/' || entry.startsWith(name + '/');
    if (!inside || entry.startsWith('/') || entry.split('/').includes('..')) throw refuse('the release holds a file outside its folder');
  });
}

async function request(origin, pathname, { method = 'GET', body, token, max = 1024 * 1024 } = {}) {
  let res;
  try {
    res = await fetch(origin + pathname, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'follow',
      signal: AbortSignal.timeout(120000),
    });
  } catch (e) {
    throw refuse('Staffmor could not reach ' + origin + ' (' + (e.name === 'TimeoutError' ? 'timed out' : 'no connection') + ')');
  }
  if (new URL(res.url).origin !== origin) throw refuse('the download was sent somewhere else');
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > max) throw refuse('the download is larger than a Staffmor release can be');
  return { status: res.status, bytes, headers: res.headers };
}
const json = (b) => { try { return JSON.parse(b.toString('utf8')); } catch { return null; } };

async function approvedArchive(origin, name, onApproval) {
  const asked = await request(origin, '/api/desktop/v1/downloads', { method: 'POST', body: { release: name } });
  const a = asked.status === 201 ? json(asked.bytes) : null;
  if (!a || typeof a.downloadId !== 'string' || typeof a.pollSecret !== 'string' || !CODE.test(a.userCode || '') || typeof a.verifyUrl !== 'string' || !a.verifyUrl.startsWith(origin + '/')) {
    throw refuse(asked.status >= 500 ? "Staffmor's download service isn't available right now" : 'Staffmor did not accept the download request (' + asked.status + ')');
  }
  onApproval(a.verifyUrl);
  let interval = Math.min(Math.max(Number(a.interval) || 3, 1), 60);
  const until = Number(a.expiresAt) || Date.now() + 15 * 60 * 1000;
  for (;;) {
    if (Date.now() > until) throw refuse('the approval link expired before the download was approved');
    await sleep(interval * 1000 + 250);
    const r = await request(origin, '/api/desktop/v1/downloads/' + encodeURIComponent(a.downloadId) + '/poll', { method: 'POST', body: { pollSecret: a.pollSecret } });
    const b = json(r.bytes) || {};
    if (r.status === 200 && b.state === 'pending') continue;
    if (r.status === 429) { interval = Math.min(Math.max(Number(r.headers.get('retry-after')) || interval + 5, interval + 5), 60); continue; }
    if (r.status >= 500) continue;
    if (r.status === 200 && b.state === 'approved' && typeof b.archiveToken === 'string') {
      const got = await request(origin, '/api/desktop/v1/downloads/' + encodeURIComponent(a.downloadId) + '/archive', { token: b.archiveToken, max: MAX_ARCHIVE });
      if (got.status !== 200) throw refuse('the approved download could not be fetched (' + got.status + ')');
      return got.bytes;
    }
    if (r.status === 403) throw refuse('the download was declined in your Staffmor account');
    throw refuse('the approval link expired before the download was approved');
  }
}

export async function offeredNow(env = process.env) {
  try { return await signedRelease({ env, keep: true, signal: AbortSignal.timeout(30000) }); }
  catch (e) { throw refuse('Staffmor could not check the release service (' + String(e.message).replace(/[.\s]+$/, '') + ')'); }
}

export async function fetchPinned({ name, env = process.env, onApproval = () => {}, say = () => {} }) {
  const now = await offeredNow(env);
  if (now.name !== name) throw refuse('Staffmor now offers a different release than the one you were shown');
  const meta = now.meta;
  const need = String(meta.node || '').match(/^>=(\d+)\.(\d+)$/);
  const [maj, min] = process.versions.node.split('.').map(Number);
  if (need && (maj < Number(need[1]) || (maj === Number(need[1]) && min < Number(need[2])))) throw refuse('this release needs Node.js ' + need[1] + '.' + need[2] + ' or newer');
  const root = releaseRoot(env);
  const target = path.join(root, name);
  const pin = { name, folder: target, metaBytes: now.metaBytes.toString('base64'), metaEnvelope: now.metaEnvelope.toString('base64') };
  const problem = fs.existsSync(target) ? releaseProblem(target, meta) : 'not on this computer';
  if (!problem) { say('already on this computer: ' + target + ' (checked against the signed release)'); return pin; }
  const { origin } = releaseSource(env);
  const a = meta.archive;
  const tar = tarTool(env);
  const kept = path.join(path.dirname(root), 'downloads', a.name);
  let archive = null;
  if (fs.existsSync(kept)) {
    archive = fs.statSync(kept).size === a.size ? fs.readFileSync(kept) : null;
    if (!archive || sha256(archive) !== a.sha256) { say('set aside a kept download that does not match: ' + setAside(kept)); archive = null; }
    else say('using the download already approved (checked against the signed release)');
  }
  if (!archive) {
    archive = await approvedArchive(origin, name, onApproval);
    if (archive.length !== a.size || sha256(archive) !== a.sha256) throw refuse('the download does not match the signed release');
  }
  fs.mkdirSync(root, { recursive: true });
  const work = fs.mkdtempSync(path.join(root, '.installing-'));
  try {
    const file = path.join(work, a.name);
    fs.writeFileSync(file, archive);
    safeEntries(tar, file, name);
    execFileSync(tar, ['-xzf', file, '-C', work]);
    const dir = path.join(work, name);
    const bad = releaseProblem(dir, meta);
    if (bad) throw refuse('the downloaded release does not match the signed release (' + bad + ')');
    if (fs.existsSync(target)) say('set aside the copy that was in the way: ' + setAside(target));
    fs.renameSync(dir, target);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  try { if (fs.existsSync(kept) && sha256(fs.readFileSync(kept)) === a.sha256) fs.rmSync(kept, { force: true }); } catch {}
  say('downloaded and checked: ' + target);
  return pin;
}

export function recheck(pin, env = process.env) {
  const { keys } = releaseSource(env);
  let meta;
  try { meta = signedJson(Buffer.from(pin.metaBytes, 'base64'), Buffer.from(pin.metaEnvelope, 'base64'), keys); }
  catch { throw refuse('the release kept for this update is no longer signed by Staffmor'); }
  if (metadataProblem(meta, pin.name)) throw refuse('the release kept for this update is not the one you were shown');
  if (pin.folder !== path.join(releaseRoot(env), pin.name)) throw refuse('the release kept for this update is not in Staffmor\'s release folder');
  const bad = fs.existsSync(pin.folder) ? releaseProblem(pin.folder, meta) : 'it is missing';
  if (bad) throw refuse('the release kept for this update changed on disk (' + bad + ')');
  return meta;
}
