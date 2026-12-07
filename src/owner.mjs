import fs from 'node:fs';
import path from 'node:path';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { staffmorHome } from './offices.mjs';

const LINK_MS = 10 * 60 * 1000;
const SESSION_SECONDS = 400 * 86400;

const tag = (scope) => createHash('sha256').update(String(scope)).digest('hex').slice(0, 24);
const mac = (key, text) => createHmac('sha256', key).update(text).digest('hex');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function ownerKeyFile(scope, env = process.env) {
  return path.join(staffmorHome(env), 'owner', tag(scope) + '.key');
}

function readKey(file) {
  const hex = fs.readFileSync(file, 'utf8').trim();
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('The owner key ' + file + ' is damaged. Delete it and start Staffmor again.');
  return Buffer.from(hex, 'hex');
}

export function ownerKey(scope, env = process.env) {
  const file = ownerKeyFile(scope, env);
  try {
    return readKey(file);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  try {
    fs.writeFileSync(file, randomBytes(32).toString('hex') + '\n', { flag: 'wx', mode: 0o600 });
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  return readKey(file);
}

export function ownerLinkCode(key, now = Date.now()) {
  const t = Math.floor(now).toString(36);
  return t + '.' + mac(key, 'owner-link:' + t).slice(0, 40);
}

export function ownerLink(url, scope, env = process.env) {
  return url.replace(/#.*$/, '') + '#owner=' + ownerLinkCode(ownerKey(scope, env));
}

export const ownerUsedFile = (scope, env = process.env) => ownerKeyFile(scope, env).replace(/\.key$/, '.used');

function readUsed(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw e;
  }
  const used = JSON.parse(text);
  if (!used || typeof used !== 'object' || Array.isArray(used)) throw new Error('The owner sign-in record ' + file + ' is damaged. Delete it and start Staffmor again.');
  return used;
}

export function ownerAccess(scope, { env = process.env, now = () => Date.now() } = {}) {
  const key = ownerKey(scope, env);
  const usedFile = ownerUsedFile(scope, env);
  const cookieName = 'staffmor_owner_' + tag(scope).slice(0, 12);
  return {
    linkCode: () => ownerLinkCode(key, now()),
    signIn(code) {
      const m = typeof code === 'string' ? /^([0-9a-z]{1,12})\.([0-9a-f]{40})$/.exec(code) : null;
      if (!m) return null;
      const made = parseInt(m[1], 36);
      const age = now() - made;
      if (!(age >= -60000 && age <= LINK_MS) || !same(m[2], mac(key, 'owner-link:' + m[1]).slice(0, 40))) return null;
      const used = readUsed(usedFile);
      for (const [h, t] of Object.entries(used)) if (!(typeof t === 'number' && now() - t <= LINK_MS + 60000)) delete used[h];
      const h = createHash('sha256').update(code).digest('hex');
      if (Object.hasOwn(used, h)) return null;
      used[h] = made;
      const tmp = usedFile + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(used) + '\n', { mode: 0o600 });
      fs.renameSync(tmp, usedFile);
      const id = randomBytes(16).toString('hex');
      return cookieName + '=v1.' + id + '.' + mac(key, 'owner-session:' + id) + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + SESSION_SECONDS;
    },
    isOwner(req) {
      for (const part of String(req.headers.cookie || '').split(';')) {
        const i = part.indexOf('=');
        if (i < 0 || part.slice(0, i).trim() !== cookieName) continue;
        const s = /^v1\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(part.slice(i + 1).trim());
        if (s && same(s[2], mac(key, 'owner-session:' + s[1]))) return true;
      }
      return false;
    },
  };
}
