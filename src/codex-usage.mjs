import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const SPANS = [256 * 1024, 2 * 1024 * 1024, 16 * 1024 * 1024];
const LONGEST = 64 * 1024;
const MOST_FILES = 12;
const WORD = /^[a-z0-9_]{1,40}$/;

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const word = (x) => (typeof x === 'string' && WORD.test(x) ? x : null);
const iso = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);
function windowOf(w) {
  if (!w || typeof w !== 'object') return null;
  const used = num(w.used_percent), mins = num(w.window_minutes), resets = num(w.resets_at);
  if (used === null) return null;
  return { usedPercent: used, windowMinutes: mins !== null && mins > 0 ? Math.round(mins) : null, resetsAt: resets !== null && resets > 0 ? iso(resets * 1000) : null };
}

function creditsOf(c, spendControlReached) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  const unlimited = c.unlimited === true;
  const rawBal = typeof c.balance === 'number'
    ? c.balance
    : (typeof c.balance === 'string' && /^-?\d+(?:\.\d+)?$/.test(c.balance.trim()) ? Number(c.balance.trim()) : null);
  const balance = rawBal !== null && Number.isFinite(rawBal) ? Math.round(rawBal * 100) / 100 : null;
  const spendControl = spendControlReached === true;
  const hasCredits = !spendControl && (unlimited || (c.has_credits === true && (balance === null || balance > 0)));
  if (!hasCredits && !unlimited && balance === null && c.has_credits !== false) return null;
  return {
    hasCredits,
    unlimited,
    ...(balance !== null ? { balance } : {}),
    ...(spendControl ? { spendControlReached: true } : {}),
  };
}

function usageOf(line) {
  if (line.length === 0 || line.length > LONGEST || !line.includes('"token_count"')) return null;
  let d; try { d = JSON.parse(line.toString('utf8')); } catch { return null; }
  if (!d || typeof d !== 'object' || d.type !== 'event_msg') return null;
  const p = d.payload;
  if (!p || typeof p !== 'object' || p.type !== 'token_count') return null;
  const rl = p.rate_limits;
  if (!rl || typeof rl !== 'object' || Array.isArray(rl)) return null;
  if (rl.limit_id !== undefined && rl.limit_id !== null && rl.limit_id !== 'codex') return null;
  const reached = typeof rl.rate_limit_reached_type === 'string' && /^[a-z_]{1,60}$/.test(rl.rate_limit_reached_type) ? rl.rate_limit_reached_type : null;
  const credits = creditsOf(rl.credits, rl.spend_control_reached);
  return { seenAt: iso(Date.parse(typeof d.timestamp === 'string' ? d.timestamp : '')), limitId: rl.limit_id === 'codex' ? 'codex' : null,
    planType: word(rl.plan_type), reached, primary: windowOf(rl.primary), secondary: windowOf(rl.secondary),
    ...(credits ? { credits } : {}) };
}

function newestIn(file, size) {
  let fd; try { fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    for (const span of SPANS) {
      const len = Math.min(size, span), buf = Buffer.alloc(len);
      if (fs.readSync(fd, buf, 0, len, size - len) !== len) return null;
      let end = len;
      for (let i = len - 1; i >= 0; i--) {
        if (buf[i] !== 0x0a) continue;
        const hit = usageOf(buf.subarray(i + 1, end)); if (hit) return hit;
        end = i;
      }
      if (len === size) return usageOf(buf.subarray(0, end));
    }
    return null;
  } finally { try { fs.closeSync(fd); } catch {} }
}

function logs(home) {
  const out = [];
  const add = (file) => { try { const s = fs.statSync(file); if (s.isFile()) out.push({ file, mtimeMs: s.mtimeMs, size: s.size }); } catch {} };
  const names = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
  const S = path.join(home, 'sessions');
  for (const y of names(S).filter((n) => /^\d{4}$/.test(n)))
    for (const m of names(path.join(S, y)).filter((n) => /^\d{2}$/.test(n)))
      for (const d of names(path.join(S, y, m)).filter((n) => /^\d{2}$/.test(n)))
        for (const f of names(path.join(S, y, m, d)).filter((n) => /^rollout-.*\.jsonl$/.test(n))) add(path.join(S, y, m, d, f));
  const A = path.join(home, 'archived_sessions');
  for (const f of names(A).filter((n) => /^rollout-.*\.jsonl$/.test(n))) add(path.join(A, f));
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

export function readCodexUsage(home) {
  let best = null, bestMs = -Infinity, looked = 0;
  for (const f of logs(home)) {
    if (best && f.mtimeMs < bestMs - 1000) break;
    if (++looked > MOST_FILES) break;
    const hit = newestIn(f.file, f.size);
    if (!hit) continue;
    const ms = hit.seenAt ? Date.parse(hit.seenAt) : f.mtimeMs;
    if (!best || ms > bestMs) { best = hit; bestMs = ms; }
  }
  return best;
}

async function newestInAsync(file, size) {
  let fh;
  try { fh = await fsp.open(file, 'r'); } catch { return null; }
  try {
    for (const span of SPANS) {
      const len = Math.min(size, span);
      const buf = Buffer.alloc(len);
      const { bytesRead } = await fh.read(buf, 0, len, size - len);
      if (bytesRead !== len) return null;
      let end = len;
      for (let i = len - 1; i >= 0; i--) {
        if (buf[i] !== 0x0a) continue;
        const hit = usageOf(buf.subarray(i + 1, end)); if (hit) return hit;
        end = i;
      }
      if (len === size) return usageOf(buf.subarray(0, end));
    }
    return null;
  } finally { try { await fh.close(); } catch {} }
}

async function logsAsync(home) {
  const out = [];
  const names = async (dir) => { try { return await fsp.readdir(dir); } catch { return []; } };
  const add = async (file) => { try { const s = await fsp.stat(file); if (s.isFile()) out.push({ file, mtimeMs: s.mtimeMs, size: s.size }); } catch {} };
  const S = path.join(home, 'sessions');
  for (const y of (await names(S)).filter((n) => /^\d{4}$/.test(n)))
    for (const m of (await names(path.join(S, y))).filter((n) => /^\d{2}$/.test(n)))
      for (const d of (await names(path.join(S, y, m))).filter((n) => /^\d{2}$/.test(n)))
        for (const f of (await names(path.join(S, y, m, d))).filter((n) => /^rollout-.*\.jsonl$/.test(n))) await add(path.join(S, y, m, d, f));
  const A = path.join(home, 'archived_sessions');
  for (const f of (await names(A)).filter((n) => /^rollout-.*\.jsonl$/.test(n))) await add(path.join(A, f));
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

export async function readCodexUsageAsync(home) {
  let best = null, bestMs = -Infinity, looked = 0;
  for (const f of await logsAsync(home)) {
    if (best && f.mtimeMs < bestMs - 1000) break;
    if (++looked > MOST_FILES) break;
    const hit = await newestInAsync(f.file, f.size);
    if (!hit) continue;
    const ms = hit.seenAt ? Date.parse(hit.seenAt) : f.mtimeMs;
    if (!best || ms > bestMs) { best = hit; bestMs = ms; }
  }
  return best;
}
