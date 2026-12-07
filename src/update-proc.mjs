import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { OFFICE_LOCK, officeLockHeld } from './app-switch.mjs';

export function birthOf(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0 || process.platform === 'win32') return null;
  try {
    const out = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim();
    return out || null;
  } catch { return null; }
}
export const identity = (pid) => ({ pid, birth: birthOf(pid) });
export function sameProcess(p) {
  return Boolean(p && p.birth && birthOf(p.pid) === p.birth);
}
export function officeHolder(dir) {
  if (!officeLockHeld(dir)) return null;
  try {
    const w = JSON.parse(fs.readFileSync(path.join(dir, OFFICE_LOCK + '.who'), 'utf8'));
    if (!Number.isSafeInteger(w.pid)) return null;
    const birth = birthOf(w.pid);
    return birth ? { pid: w.pid, birth, what: w.what || null } : null;
  } catch { return null; }
}
