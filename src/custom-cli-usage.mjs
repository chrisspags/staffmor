import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

export const CUSTOM_CLI_USAGE_TIMEOUT_MS = 10000;
export const CUSTOM_CLI_USAGE_CACHE_MS = 120000;

export const defaultCustomCliBin = (home = os.homedir(), env = process.env) =>
  (env && typeof env.STAFFMOR_MUSE_BIN === 'string' && env.STAFFMOR_MUSE_BIN) || path.join(home, '.local', 'bin', 'customcli');

const iso = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);
const pct = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, x) / 100 : null);
const word = (x, n = 200) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, n) : null);

export function parseMuseUsage(text) {
  let d; try { d = JSON.parse(String(text || '')); } catch { return null; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const a = d.allowance;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const win = (w) => (w && typeof w === 'object' && pct(w.usedPercent) !== null
    ? { used: pct(w.usedPercent), resetsAt: iso(Number(w.resetsAtMs)) } : null);
  const window = win(a.window), weekly = win(a.weekly);
  if (!window && !weekly) return null;
  return { tier: word(a.tier, 120), window, weekly, seenAt: iso(Number(a.asOfMs)), source: word(a.source, 40),
    reason: word(d.reason), hint: word(d.hint) };
}

export function customcliFailure({ code = null, signal = null, timedOut = false, reason = null, hint = null, stderr = '' } = {}) {
  const exit = timedOut ? 'timeout after ' + CUSTOM_CLI_USAGE_TIMEOUT_MS / 1000 + ' s'
    : signal ? 'signal ' + signal : code !== null && code !== undefined ? 'exit ' + code : 'no answer';
  const own = [reason, hint].filter(Boolean).join(' — ') || word(String(stderr || '').trim().split('\n').filter(Boolean).pop() || '', 300);
  return { exit, code: typeof code === 'number' ? code : null, signal: signal || null, timedOut: Boolean(timedOut),
    reason: reason || null, hint: hint || null, stderr: word(String(stderr || ''), 500),
    message: 'customcli usage ' + exit + (own ? ': ' + own : '') };
}

function cardOf(seats, nowMs, read, lastGood = null) {
  const base = { id: 'customcli', provider: 'customcli', label: 'contributor', seats, own: false, probe: false, running: null, queue: null, last: [], ownNumbers: true };
  if (read && read.noWindow) {
    const lg = lastGood && Date.parse(lastGood.weekly.resetsAt) > nowMs ? lastGood : null;
    if (lg) return { ...base, plan: lg.tier, tier: lg.tier, windows: [{ key: 'seven_day', used: lg.weekly.used, resetsAt: lg.weekly.resetsAt, seenAt: lg.seenAt, past: false, kept: true }], seenAt: lg.seenAt, by: 'customcli', unread: false, limited: false, error: null, noWindow: true };
    return { ...base, plan: null, tier: null, windows: [], seenAt: null, by: null, unread: false, limited: false, error: null, noWindow: true };
  }
  if (!read || read.error) return { ...base, plan: null, tier: null, windows: [], seenAt: null, by: null, unread: false,
    limited: false, error: read ? read.error : customcliFailure({}) };
  const u = read.usage;
  const windows = [];
  if (u.window) windows.push({ key: 'five_hour', used: u.window.used, resetsAt: u.window.resetsAt, seenAt: u.seenAt, past: Boolean(u.window.resetsAt) && Date.parse(u.window.resetsAt) <= nowMs });
  if (u.weekly) windows.push({ key: 'seven_day', used: u.weekly.used, resetsAt: u.weekly.resetsAt, seenAt: u.seenAt, past: Boolean(u.weekly.resetsAt) && Date.parse(u.weekly.resetsAt) <= nowMs });
  return { ...base, plan: u.tier, tier: u.tier, windows, seenAt: u.seenAt, by: 'customcli', unread: false,
    limited: windows.some((w) => !w.past && w.used !== null && w.used >= 1), error: null };
}

export const CUSTOM_CLI_NO_WINDOW_REASON = 'server_sent_no_usage';
const validLastGood = (v) => (v && typeof v === 'object' && v.weekly && typeof v.weekly.used === 'number' && Number.isFinite(v.weekly.used)
  && v.weekly.resetsAt && Number.isFinite(Date.parse(v.weekly.resetsAt))
  ? { tier: word(v.tier, 120), weekly: { used: Math.max(0, v.weekly.used), resetsAt: new Date(Date.parse(v.weekly.resetsAt)).toISOString() }, seenAt: v.seenAt && Number.isFinite(Date.parse(v.seenAt)) ? new Date(Date.parse(v.seenAt)).toISOString() : null } : null);
const fileStore = (file) => ({ load: () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } },
  save: (v) => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(v)); } catch {} } });

export function createCustomCliUsage({ bin = defaultCustomCliBin(), execFileImpl = execFile, now = () => Date.now(),
  cacheMs = CUSTOM_CLI_USAGE_CACHE_MS, timeoutMs = CUSTOM_CLI_USAGE_TIMEOUT_MS, env = process.env, stateFile = null, store = null, exists = (p) => { try { return fs.existsSync(p); } catch { return false; } } } = {}) {
  let cached = null;
  let inflight = null;
  const persist = store || (stateFile ? fileStore(stateFile) : null);
  let lastGood = null; try { lastGood = persist ? validLastGood(persist.load()) : null; } catch { lastGood = null; }
  const installed = () => Boolean(bin) && exists(bin);
  const run = () => new Promise((done) => {
    let settled = false;
    const finish = (read) => { if (!settled) { settled = true; done(read); } };
    try {
      execFileImpl(bin, ['usage', '--json'], { timeout: timeoutMs, maxBuffer: 64 * 1024, env, windowsHide: true }, (err, stdout, stderr) => {
        const out = String(stdout || ''), errText = String(stderr || '');
        const parsed = parseMuseUsage(out);
        if (!err && parsed && !parsed.reason && !parsed.hint) { finish({ usage: parsed }); return; }
        let reason = parsed ? parsed.reason : null, hint = parsed ? parsed.hint : null;
        if (!reason && !hint && out) { try { const d = JSON.parse(out); reason = word(d && d.reason); hint = word(d && d.hint); } catch {} }
        if (!err && reason === CUSTOM_CLI_NO_WINDOW_REASON) { finish({ noWindow: true, reason, hint }); return; }
        const timedOut = Boolean(err && err.killed);
        if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) { finish({ missing: true }); return; }
        finish({ error: customcliFailure({ code: err && typeof err.code === 'number' ? err.code : null,
          signal: err ? err.signal || null : null, timedOut: Boolean(timedOut && err), reason, hint, stderr: errText || (!err ? out : '') }) });
      });
    } catch (e) { finish({ error: customcliFailure({ code: null, stderr: String(e && e.message || e) }) }); }
  });
  const card = async (seats = []) => {
    if (!installed()) return null;
    const nowMs = now();
    if (cached && nowMs - cached.at < cacheMs) return cardOf(seats, nowMs, cached.read);
    if (!inflight) inflight = run().then((read) => { inflight = null; return read; }, (e) => { inflight = null; return { error: customcliFailure({ stderr: String(e && e.message || e) }) }; });
    const read = await inflight;
    if (read && read.missing) { cached = null; return null; }
    if (read && read.usage) { cached = { at: now(), read };
      if (read.usage.weekly) { lastGood = validLastGood({ tier: read.usage.tier, weekly: read.usage.weekly, seenAt: read.usage.seenAt }); if (lastGood && persist) { try { persist.save(lastGood); } catch {} } } }
    else cached = null;
    return cardOf(seats, now(), read, lastGood);
  };
  return { card, installed, bin };
}
