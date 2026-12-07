import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

export const GEMINI_USAGE_TIMEOUT_MS = 70000;
export const GEMINI_USAGE_CACHE_MS = 120000;
export const GEMINI_GROUP = 'Gemini Models';
export const defaultAgyBin = (home = os.homedir(), env = process.env) =>
  (env && typeof env.STAFFMOR_AGY_BIN === 'string' && env.STAFFMOR_AGY_BIN) || path.join(home, '.local', 'bin', 'agy');

const word = (x, n = 300) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, n) : null);
const frac = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : null);

export function parseAgyUsage(text) {
  let d; try { d = JSON.parse(String(text || '')); } catch { return null; }
  const groups = d && d.command && d.command.data && Array.isArray(d.command.data.groups) ? d.command.data.groups : null;
  if (!groups) return null;
  const g = groups.find((x) => x && x.name === GEMINI_GROUP);
  if (!g) return { groupFound: false, groups: groups.map((x) => word(x && x.name, 80)).filter(Boolean) };
  const windows = [];
  for (const b of Array.isArray(g.buckets) ? g.buckets : []) {
    const r = frac(b && b.remaining_fraction); if (r === null) continue;
    const key = b.window === '5h' ? 'five_hour' : b.window === 'weekly' ? 'seven_day' : null; if (!key) continue;
    windows.push({ key, used: 1 - r, resetsAt: b.reset_time && Number.isFinite(Date.parse(b.reset_time)) ? new Date(Date.parse(b.reset_time)).toISOString() : null });
  }
  return { groupFound: true, windows };
}

export function geminiFailure({ code = null, signal = null, timedOut = false, stderr = '', detail = null } = {}) {
  const exit = timedOut ? 'timeout after ' + GEMINI_USAGE_TIMEOUT_MS / 1000 + ' s' : signal ? 'signal ' + signal : code !== null && code !== undefined ? 'exit ' + code : 'no answer';
  const own = detail || word(String(stderr || '').trim().split('\n').filter(Boolean).pop() || '', 300);
  return { exit, code: typeof code === 'number' ? code : null, signal: signal || null, timedOut: Boolean(timedOut), reason: null, hint: null, stderr: word(String(stderr || ''), 500), message: 'agy -p "/usage" ' + exit + (own ? ': ' + own : '') };
}

function cardOf(seats, nowMs, read, readAt = null) {
  const base = { id: 'gemini', kind: 'gemini', provider: 'gemini', label: 'Gemini', seats, own: false, probe: false, running: null, queue: null, last: [], ownNumbers: true };
  if (!read || read.error) return { ...base, plan: null, tier: null, windows: [], seenAt: null, by: null, unread: false, limited: false, error: read ? read.error : geminiFailure({}) };
  const seenAt = new Date(readAt == null ? nowMs : readAt).toISOString();
  const windows = read.usage.windows.map((w) => ({ ...w, seenAt, past: Boolean(w.resetsAt) && Date.parse(w.resetsAt) <= nowMs }));
  return { ...base, plan: null, tier: null, windows, seenAt, by: 'gemini', unread: false, limited: windows.some((w) => !w.past && w.used >= 1), error: null };
}

export function createGeminiUsage({ bin = defaultAgyBin(), execFileImpl = execFile, now = () => Date.now(), cacheMs = GEMINI_USAGE_CACHE_MS, timeoutMs = GEMINI_USAGE_TIMEOUT_MS, env = process.env, cwd = os.tmpdir(), exists = (p) => { try { return fs.existsSync(p); } catch { return false; } } } = {}) {
  let cached = null, inflight = null;
  const installed = () => Boolean(bin) && exists(bin);
  const run = () => new Promise((done) => {
    let settled = false; const finish = (r) => { if (!settled) { settled = true; done(r); } };
    try {
      const child = execFileImpl(bin, ['-p', '/usage', '--output-format', 'json', '--print-timeout', '60s'], { timeout: timeoutMs, maxBuffer: 256 * 1024, env, windowsHide: true, cwd }, (err, stdout, stderr) => {
        const out = String(stdout || ''), errText = String(stderr || '');
        if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) { finish({ missing: true }); return; }
        const parsed = !err ? parseAgyUsage(out) : null;
        if (!err && parsed && parsed.groupFound) { finish({ usage: parsed }); return; }
        if (!err && parsed && !parsed.groupFound) { finish({ error: geminiFailure({ code: 0, detail: 'group "' + GEMINI_GROUP + '" not found in agy usage (groups: ' + (parsed.groups.join(', ') || 'none') + ')' }) }); return; }
        finish({ error: geminiFailure({ code: err && typeof err.code === 'number' ? err.code : null, signal: err ? err.signal || null : null, timedOut: Boolean(err && err.killed), stderr: errText || (!err ? out : ''), detail: err && typeof err.code === 'string' ? err.code + ': ' + (err.message || '') : null }) });
      });
      if (child && child.stdin) child.stdin.end();
    } catch (e) { finish({ error: geminiFailure({ stderr: String(e && e.message || e) }) }); }
  });
  const card = async (seats = []) => {
    if (!installed()) return null;
    const nowMs = now();
    if (cached && nowMs - cached.at < cacheMs) return cardOf(seats, nowMs, cached.read, cached.at);
    if (!inflight) inflight = run().then((r) => { inflight = null; return r; }, (e) => { inflight = null; return { error: geminiFailure({ stderr: String(e && e.message || e) }) }; });
    const read = await inflight;
    if (read && read.missing) { cached = null; return null; }
    if (read && (read.usage || read.error)) cached = { at: now(), read }; else cached = null;
    return cardOf(seats, now(), read);
  };
  return { card, installed, bin };
}
