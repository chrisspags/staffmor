import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { readCodexUsageAsync } from './codex-usage.mjs';
import { createCustomCliUsage, defaultCustomCliBin } from './custom-cli-usage.mjs';
import { loopLag } from './staffmor-loop-lag.mjs';
import { createGeminiUsage, defaultAgyBin } from './gemini-usage.mjs';
import { updateUsageHistory, buildUsagePacing } from './usage-pacing.mjs';

export const USAGE_ACCOUNTS = [
  { id: 'primary', seats: ['contributor', 'contributor'] },
  { id: 'code', seats: ['contributor'] },
  { id: 'growth', seats: ['contributor'] },
  { id: 'design', seats: ['contributor'] },
  { id: 'data', seats: ['contributor'] },
  { id: 'personal', seats: ['the owner'], own: true },
];
export const GPT_ACCOUNTS = [
  { id: 'chatgpt', label: 'ChatGPT', home: '.codex' },
];
export const CUSTOM_CLI_ACCOUNTS = [
  { id: 'customcli', label: 'contributor' },
];
export const GEMINI_ACCOUNTS = [{ id: 'gemini', label: 'Gemini' }];
const PROBE_LIMIT_MS = 120000;

const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
const readAsync = async (file) => { try { return await fsp.readFile(file, 'utf8'); } catch { return null; } };
const listAsync = async (dir) => { try { return await fsp.readdir(dir); } catch { return []; } };
const mtimeAsync = async (file) => { try { return (await fsp.stat(file)).mtimeMs; } catch { return 0; } };
const existsAsync = async (file) => { try { await fsp.access(file); return true; } catch { return false; } };
const when = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);

function parseOrderTitle(file, text) {
  const head = String(text || '').split('\n').slice(0, 40).map((l) => /^#{1,3}\s+(.+?)\s*$/.exec(l)).find(Boolean);
  let t = head ? head[1] : path.basename(file).replace(/\.(md|txt)(\.(running|direct))?$/, '').replace(/^\d+[-_]/, '').replace(/[-_]+/g, ' ');
  t = t.replace(/\s*\([^()]*\)\s*$/, '').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
  return t.length > 90 ? t.slice(0, 89) + '…' : t;
}

export function orderTitle(file) {
  return parseOrderTitle(file, read(file) || '');
}
async function orderTitleAsync(file) {
  return parseOrderTitle(file, (await readAsync(file)) || '');
}

async function runLogAsync(file) {
  const text = await readAsync(file);
  if (!text) return null;
  const start = /^START (\S+) .* order=(.+?) -> (\S+)$/m.exec(text), end = /^END \S+ exit=(\d+)/m.exec(text);
  if (!start) return null;
  const s = /\/(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-[^/]*$/.exec(start[3]);
  const mt = (!s || end) ? await mtimeAsync(file) : 0;
  const startedMs = s ? new Date(+s[1], +s[2] - 1, +s[3], +s[4], +s[5], +s[6]).getTime() : mt;
  return { account: start[1], order: start[2], startedMs, exit: end ? Number(end[1]) : null, endedMs: end ? mt : null };
}

async function loopAliveAsync(queueDir) {
  const pid = Number(String((await readAsync(path.join(queueDir, '.running'))) || '').trim());
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e && e.code === 'EPERM'; }
}

async function usageOfAsync(runner, id, nowMs) {
  let d = null;
  try { d = JSON.parse((await readAsync(path.join(runner, 'usage', id + '.json'))) || 'null'); } catch { d = null; }
  if (!d || typeof d !== 'object' || !d.windows || typeof d.windows !== 'object') return { windows: [], seenAt: null, by: null, limited: false };
  const order = (k) => (k === 'five_hour' ? 0 : k === 'seven_day' ? 1 : k.startsWith('seven_day') ? 2 : 3);
  const windows = Object.entries(d.windows)
    .filter(([k, w]) => /^[a-z0-9_]{1,40}$/.test(k) && w && typeof w === 'object')
    .map(([k, w]) => {
      const resets = Date.parse(w.resetsAt), used = Number(w.utilization);
      return { key: k, used: Number.isFinite(used) ? Math.max(0, used) : null, resetsAt: Number.isFinite(resets) ? new Date(resets).toISOString() : null,
        seenAt: Number.isFinite(Date.parse(w.seenAt)) ? new Date(Date.parse(w.seenAt)).toISOString() : null,
        past: Number.isFinite(resets) && resets <= nowMs };
    })
    .sort((a, b) => order(a.key) - order(b.key) || a.key.localeCompare(b.key));
  const limited = d.status === 'rejected' && windows.some((w) => w.key === d.statusWindow && !w.past);
  const rawCreds = d.credits && typeof d.credits === 'object' ? d.credits : (d.extraUsage && typeof d.extraUsage === 'object' ? d.extraUsage : null);
  const credits = rawCreds ? {
    hasCredits: Boolean(rawCreds.hasCredits ?? rawCreds.has_credits ?? rawCreds.enabled ?? rawCreds.unlimited),
    unlimited: rawCreds.unlimited === true,
    ...(Number.isFinite(Number(rawCreds.balance)) ? { balance: Number(rawCreds.balance) } : {}),
  } : null;
  return { windows, seenAt: Number.isFinite(Date.parse(d.seenAt)) ? new Date(Date.parse(d.seenAt)).toISOString() : null, by: d.by === 'probe' ? 'probe' : d.by === 'job' ? 'job' : null, limited, ...(credits ? { credits } : {}) };
}

async function accountOfAsync(runner, a, nowMs) {
  const q = path.join(runner, 'queue', a.id);
  const [top, alive, doneEntries, failedEntries, usage] = await Promise.all([
    listAsync(q),
    loopAliveAsync(q),
    listAsync(path.join(q, 'done')),
    listAsync(path.join(q, 'failed')),
    usageOfAsync(runner, a.id, nowMs),
  ]);
  const orders = (entries) => entries.filter((n) => /\.(md|txt)$/.test(n) && !n.startsWith('.'));
  const queue = { waiting: top.filter((n) => /\.md$/.test(n) && !n.startsWith('.')).length, running: 0, done: orders(doneEntries).length, failed: orders(failedEntries).length };
  let running = null; const finished = [];
  for (const n of top.filter((x) => x.endsWith('.log') && x !== 'queue.log')) {
    const log = await runLogAsync(path.join(q, n));
    if (!log || log.account !== a.id) continue;
    if (log.exit === null) {
      const queued = /\.running$/.test(log.order), stopped = queued && !alive;
      if (!stopped) queue.running++;
      const job = { title: await orderTitleAsync(log.order), startedAt: when(log.startedMs), stopped };
      if (!running || (running.stopped && !stopped) || (running.stopped === stopped && Date.parse(job.startedAt) > Date.parse(running.startedAt))) running = job;
    } else finished.push({ state: log.exit === 0 ? 'done' : 'failed', order: log.order, ms: log.endedMs });
  }
  // Only log mtimes determine the last three results. Bound metadata work per
  // account and preserve directory order on ties, even if stats finish out of order.
  const batchSize = 8;
  for (const [state, entries] of [['done', doneEntries], ['failed', failedEntries]]) {
    const dir = path.join(q, state);
    const logs = entries.filter((n) => n.endsWith('.log'));
    for (let i = 0; i < logs.length; i += batchSize) {
      const batch = logs.slice(i, i + batchSize);
      finished.push(...await Promise.all(batch.map(async name => {
        const logFile = path.join(dir, name);
        return { state, logFile, ms: await mtimeAsync(logFile) };
      })));
    }
  }
  const recent = finished.sort((x, y) => y.ms - x.ms).slice(0, 3);
  const last = await Promise.all(recent.map(async ({ state, order, logFile, ms }) => {
    if (logFile) {
      const sibling = logFile.slice(0, -4);
      order = await existsAsync(sibling) ? sibling : logFile;
    }
    return { state, title: await orderTitleAsync(order), at: when(ms) };
  }));
  return { id: a.id, provider: 'claude', seats: a.seats, own: Boolean(a.own), probe: !a.own, ...usage, running, queue, last };
}

const CODEX_WINDOW = { 300: 'five_hour', 10080: 'seven_day' };
async function gptAccountOfAsync(home, a, nowMs) {
  let u = null, unread = false, why = null;
  try { u = await readCodexUsageAsync(path.join(home, a.home)); } catch (e) { unread = true; why = String((e && e.message) || e).split('\n')[0].slice(0, 300); }
  const windows = [];
  for (const w of u ? [u.primary, u.secondary] : []) {
    if (!w || !w.windowMinutes) continue;
    const key = CODEX_WINDOW[w.windowMinutes] || 'window_' + w.windowMinutes + 'm';
    if (windows.some((x) => x.key === key)) continue;
    const resets = Date.parse(w.resetsAt);
    windows.push({ key, used: Math.max(0, w.usedPercent) / 100, resetsAt: w.resetsAt, seenAt: u.seenAt, past: Number.isFinite(resets) && resets <= nowMs });
  }
  windows.sort((x, y) => (x.key === 'five_hour' ? 0 : x.key === 'seven_day' ? 1 : 2) - (y.key === 'five_hour' ? 0 : y.key === 'seven_day' ? 1 : 2));
  return { id: a.id, provider: 'gpt', label: a.label, seats: [], plan: u ? u.planType : null, own: false, probe: false, windows,
    ...(u && u.credits ? { credits: u.credits } : {}),
    seenAt: u ? u.seenAt : null, by: u ? 'codex' : null, unread, error: unread ? { message: 'Codex\u2019s usage log could not be read: ' + (why || 'no answer') } : null, limited: Boolean(u && u.reached) && windows.some((w) => !w.past),
    running: null, queue: null, last: [] };
}


export const USAGE_FILES_EVERY_MS = 15000;
export const USAGE_OWN_EVERY_MS = 120000;
export const USAGE_FIRST_WAIT_MS = 5000;
const OWN_SOURCES = [
  { id: 'customcli', base: { id: 'customcli', provider: 'customcli', label: 'contributor' }, cmd: 'customcli usage --json', timeoutMs: 10000 },
  { id: 'gemini', base: { id: 'gemini', kind: 'gemini', provider: 'gemini', label: 'Gemini' }, cmd: 'agy -p "/usage"', timeoutMs: 70000 },
];
const minutesOld = (ms) => Math.max(0, Math.round(ms / 60000));

export function teamUsage({ runner = process.env.STAFFMOR_RUNNER_DIR || '', home = os.homedir(), now = () => Date.now(),
  customcliBin = defaultCustomCliBin(home), customCliSeats = () => [], customcliExecFile, customcliEnv, customCliStateFile = null,
  geminiBin = defaultAgyBin(home), geminiSeats = () => [], geminiExecFile, geminiEnv,
  storeFile = null, filesEveryMs = USAGE_FILES_EVERY_MS, ownEveryMs = USAGE_OWN_EVERY_MS,
  getPacingConfig = null } = {}) {
  let chain = Promise.resolve();
  const customcli = createCustomCliUsage({ bin: customcliBin, now, ...(customCliStateFile ? { stateFile: customCliStateFile } : {}), ...(customcliExecFile ? { execFileImpl: customcliExecFile } : {}), ...(customcliEnv ? { env: customcliEnv } : {}) });
  const gemini = createGeminiUsage({ bin: geminiBin, now, ...(geminiExecFile ? { execFileImpl: geminiExecFile } : {}), ...(geminiEnv ? { env: geminiEnv } : {}) });
  const seatsOf = (fn) => { try { const s = fn(); return Array.isArray(s) ? s.filter((x) => typeof x === 'string' && x) : []; } catch { return []; } };
  const store = { runner: false, filesAt: 0, accounts: {}, history: {} };
  if (storeFile) {
    try {
      const d = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
      if (d && d.v === 1 && d.accounts && typeof d.accounts === 'object') store.accounts = d.accounts;
      if (d && d.v === 1 && d.history && typeof d.history === 'object' && !Array.isArray(d.history)) store.history = d.history;
    } catch {}
  }
  const own = OWN_SOURCES.map((s) => ({ ...s, mod: s.id === 'customcli' ? customcli : gemini, seatsFn: s.id === 'customcli' ? customCliSeats : geminiSeats,
    bin: s.id === 'customcli' ? customcliBin : geminiBin, seats: [], installed: false, reading: null, doneAt: 0, promise: null }));
  const record = (id, card, at, missing = false) => {
    const r = store.accounts[id] || (store.accounts[id] = { latest: null, lastGood: null });
    const ok = Boolean(card) && !card.error;
    r.latest = { at, ok, card: card || null, missing };
    if (ok) r.lastGood = { at, card };
  };
  let filesPromise = null;
  let persistPromise = Promise.resolve();
  const collectFilesAsync = () => {
    if (filesPromise) return filesPromise;
    filesPromise = (async () => {
      const nowMs = now();
      const [hasRunner, claudeCards, gptCards] = await Promise.all([
        runner ? existsAsync(runner) : Promise.resolve(false),
        runner ? Promise.all(USAGE_ACCOUNTS.map((a) => accountOfAsync(runner, a, nowMs).catch(() => null))) : Promise.resolve([]),
        Promise.all(GPT_ACCOUNTS.map((a) => gptAccountOfAsync(home, a, nowMs).catch(() => null))),
      ]);
      store.runner = hasRunner;
      store.filesAt = nowMs;
      USAGE_ACCOUNTS.forEach((a, i) => { if (claudeCards[i]) record(a.id, claudeCards[i], nowMs); });
      GPT_ACCOUNTS.forEach((a, i) => { if (gptCards[i]) record(a.id, gptCards[i], nowMs); });
      store.history = updateUsageHistory(store.history, [...claudeCards, ...gptCards].filter(Boolean), nowMs);
    })().finally(() => { filesPromise = null; });
    return filesPromise;
  };
  const readOwn = (s) => {
    if (s.promise) return s.promise;
    s.seats = seatsOf(s.seatsFn); s.installed = s.mod.installed(); s.reading = now();
    s.promise = (async () => {
      let c; try { c = await s.mod.card(s.seats); } catch (e) { c = { ...s.base, windows: [], error: { message: s.cmd + ': ' + String((e && e.message) || e) } }; }
      const at = now();
      if (c === null) record(s.id, null, at, true);
      else {
        record(s.id, c, at);
        store.history = updateUsageHistory(store.history, [c], at);
      }
      s.reading = null; s.doneAt = at; s.promise = null;
      await persistAsync();
    })();
    return s.promise;
  };
  const dueOwn = (nowMs) => own.filter((s) => !s.promise && (!s.doneAt || nowMs - s.doneAt >= ownEveryMs));
  const view = (id, nowMs, src = null) => {
    const r = store.accounts[id];
    const shell = src ? { ...src.base, seats: src.seats, own: false, probe: false, running: null, queue: null, last: [], ownNumbers: true, plan: null, tier: null, windows: [], seenAt: null, by: null, unread: false, limited: false, error: null } : null;
    if (src && !(r && (r.lastGood || (r.latest && !r.latest.missing))) && !src.installed && !src.seats.length && !src.reading) return null;
    let card, error = null, stale = false;
    const latest = r && r.latest, good = r && r.lastGood;
    if (src && latest && latest.missing) error = { message: src.cmd + ': ' + src.bin + ' not found (ENOENT)' };
    else if (latest && !latest.ok) error = (latest.card && latest.card.error) || { message: 'no answer' };
    if (latest && latest.ok) card = latest.card;
    else if (good) { card = good.card; stale = true; }
    else if (latest && latest.card) card = latest.card;
    else card = shell;
    if (!card) return null;
    card = { ...card, ...(src ? { seats: src.seats.length ? src.seats : card.seats || [] } : {}) };
    if (src && src.reading && nowMs - src.reading > src.timeoutMs + 30000) { error = error || { message: 'no answer from ' + src.cmd + ' for ' + minutesOld(nowMs - src.reading) + ' min' }; stale = true; }
    if (src && latest && !src.reading && nowMs - latest.at > 2 * ownEveryMs + src.timeoutMs + 60000) { error = error || { message: 'last read ' + minutesOld(nowMs - latest.at) + ' min ago; the next read is late' }; stale = true; }
    if (!src && latest && nowMs - latest.at > 4 * filesEveryMs + 60000) { stale = true; error = error || { message: 'last read ' + minutesOld(nowMs - latest.at) + ' min ago; the next read is late' }; }
    const windows = (card.windows || []).map((w) => ({ ...w, past: Boolean(w.resetsAt) && Date.parse(w.resetsAt) <= nowMs }));
    const out = { ...card, windows, error: error || card.error || null, limited: Boolean(card.limited) && windows.some((w) => !w.past),
      readAt: latest ? new Date(latest.at).toISOString() : null, stale: stale || Boolean(error && good),
      goodAt: good ? new Date(good.at).toISOString() : null, reading: Boolean(src && src.reading && !latest) };
    if (out.stale && good) out.staleMinutes = minutesOld(nowMs - good.at);
    return out;
  };
  const snapshot = () => {
    const nowMs = now();
    const rawAccounts = [...USAGE_ACCOUNTS.map((a) => view(a.id, nowMs)), ...GPT_ACCOUNTS.map((a) => view(a.id, nowMs)), ...own.map((s) => view(s.id, nowMs, s))].filter(Boolean);
    const pacingConfig = typeof getPacingConfig === 'function' ? getPacingConfig() : null;
    const pacing = buildUsagePacing({ now: new Date(nowMs).toISOString(), accounts: rawAccounts }, { history: store.history, nowMs, config: pacingConfig });
    const accounts = rawAccounts.map((a) => ({ ...a, pacing: pacing.accountsById[a.id] || null }));
    return { now: new Date(nowMs).toISOString(), runner: store.runner, filesAt: store.filesAt ? new Date(store.filesAt).toISOString() : null,
      stale: accounts.filter((a) => a.stale || a.error).map((a) => a.id), accounts, pacing };
  };
  let saved = '';
  const persistAsync = () => {
    if (!storeFile) return Promise.resolve();
    const key = JSON.stringify({ accounts: store.accounts, history: store.history });
    if (key === saved) return persistPromise;
    const text = JSON.stringify({ v: 1, savedAt: new Date(now()).toISOString(), summary: snapshot(), accounts: store.accounts, history: store.history });
    persistPromise = persistPromise.then(async () => {
      try {
        await fsp.mkdir(path.dirname(storeFile), { recursive: true });
        const t = storeFile + '.' + process.pid + '.' + Date.now() + '.tmp';
        await fsp.writeFile(t, text + '\n');
        await fsp.rename(t, storeFile);
        saved = key;
      } catch {}
    });
    return persistPromise;
  };
  const tick = () => {
    const nowMs = now();
    for (const s of own) { s.seats = seatsOf(s.seatsFn); s.installed = s.mod.installed(); }
    for (const s of dueOwn(nowMs)) readOwn(s);
    return collectFilesAsync().then(() => persistAsync(), () => {});
  };
  let timer = null;
  const start = () => { if (timer) return; void tick(); timer = setInterval(loopLag.named('timer:teamUsage.tick', () => { void tick(); }), filesEveryMs); if (timer.unref) timer.unref(); };
  const stop = () => { clearInterval(timer); timer = null; };
  for (const s of own) { s.seats = seatsOf(s.seatsFn); s.installed = s.mod.installed(); }
  const summary = async () => {
    const fileRun = tick();
    const running = [fileRun, ...own.filter((s) => s.promise).map((s) => s.promise)];
    if (running.length) { let t; await Promise.race([Promise.all(running), new Promise((r) => { t = setTimeout(r, USAGE_FIRST_WAIT_MS); })]); clearTimeout(t); }
    return snapshot();
  };
  const account = (id) => (USAGE_ACCOUNTS.some((x) => x.id === id) ? view(id, now()) : null);
  const probe = (id) => {
    const a = USAGE_ACCOUNTS.find((x) => x.id === id);
    if (!a || a.own) return Promise.resolve(null);
    const run = () => new Promise((done) => {
      execFile('/bin/zsh', [path.join(runner, 'usage-probe.sh'), id], { cwd: runner, timeout: PROBE_LIMIT_MS, maxBuffer: 64 * 1024 }, (err, stdout) => {
        const line = String(stdout || '').trim().split('\n').pop() || (err ? String(err.message || '').split('\n')[0] : '');
        void collectFilesAsync().then(() => persistAsync()).catch(() => {}).finally(() => {
          done({ ok: !err, line: line.slice(0, 200), now: new Date(now()).toISOString(), account: account(id) });
        });
      });
    });
    const p = chain.then(run, run);
    chain = p.then(() => {}, () => {});
    return p;
  };
  return { summary, snapshot, start, stop, probe, storeFile };
}
