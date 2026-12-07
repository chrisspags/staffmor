#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { realOf, workFolderCheck, pathGuard, turnSettings, rulePath, claudeEnv, claudeEvent, REFUSED_TOOLS, TURN_TOOLS, WORK_FOLDER } from './claude-driver.mjs';
import { listProcesses, processStart, namesSession, privateFolders, treeKill } from './claude-windows.mjs';

export const PROOF_FORMAT = 'staffmor.claude-windows-check';
export const PROOF_VERSION = 1;
export const CALL_TIMEOUT_MS = 180000;
export const CHECK_LIMIT_MS = 600000;
export const proofFile = (staffmorHome) => path.join(staffmorHome, 'claude-windows-check.json');

export function thisComputer() {
  let user = '';
  try { user = os.userInfo().username; } catch {   }
  return crypto.createHash('sha256').update([os.hostname(), user, process.platform, process.arch].join('\n')).digest('hex').slice(0, 32);
}
const realOr = (p) => { try { return realOf(path.resolve(p)); } catch { return path.resolve(p); } };
export const diskOf = (p) => { const r = realOr(p); return /^[A-Za-z]:/.test(r) ? r.slice(0, 1).toLowerCase() + ':' : path.parse(r).root; };
const samePath = (a, b) => (process.platform === 'win32' ? String(a).toLowerCase() === String(b).toLowerCase() : a === b);
const pidAlive = (pid) => { if (!Number.isSafeInteger(pid) || pid <= 0) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

export const binStamp = (bin) => { try { const st = fs.statSync(bin); return { size: st.size, mtimeMs: Math.round(st.mtimeMs) }; } catch { return null; } };
const versions = new Map();
export function claudeVersion(bin, { env = process.env, run = spawnSync } = {}) {
  const st = binStamp(bin);
  if (!st) return null;
  const k = bin + '|' + st.size + '|' + st.mtimeMs;
  if (versions.has(k)) return versions.get(k);
  const r = run(bin, ['--version'], { env: claudeEnv({ env, binary: bin }), encoding: 'utf8', timeout: 15000, windowsHide: true });
  const v = r.status === 0 ? String(r.stdout || '').trim().split(/\r?\n/)[0].replace(/[\u0000-\u001f]/g, '').slice(0, 80) || null : null;
  if (v) versions.set(k, v);
  return v;
}

export function readProof(staffmorHome) { try { return JSON.parse(fs.readFileSync(proofFile(staffmorHome), 'utf8')); } catch { return null; } }
function writeProof(staffmorHome, value) {
  fs.mkdirSync(staffmorHome, { recursive: true, mode: 0o700 });
  const f = proofFile(staffmorHome), tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, f);
}
export const markRunning = (staffmorHome, pid) => writeProof(staffmorHome, { format: PROOF_FORMAT, version: 1, computer: thisComputer(), running: { pid, at: new Date().toISOString() } });

export function proofState({ staffmorHome, claudeBin = null, officeDir = null, env = process.env, run = spawnSync } = {}) {
  const rec = readProof(staffmorHome);
  if (!rec || rec.format !== PROOF_FORMAT || rec.version !== 1 || rec.computer !== thisComputer()) return { state: 'unchecked' };
  if (rec.running) {
    if (pidAlive(rec.running.pid) && Date.now() - Date.parse(rec.running.at) < CHECK_LIMIT_MS) return { state: 'checking', since: rec.running.at };
    return { state: 'failed', at: rec.running.at, why: pidAlive(rec.running.pid) ? 'the check did not finish within ten minutes' : 'the check stopped before it finished (Staffmor was closed while it ran)' };
  }
  if (rec.result !== 'pass') return { state: 'failed', at: rec.at, version: rec.claude?.version ?? null, why: rec.why || 'the check did not pass' };
  if (!rec.claude || typeof rec.claude !== 'object' || Array.isArray(rec.claude)) return { state: 'failed', at: rec.at, version: null, why: 'Staffmor’s record of the last check on this computer is incomplete (it does not say which Claude Code passed)' };
  const checked = rec.claude?.version ?? null;
  if (rec.checkVersion !== PROOF_VERSION) return { state: 'recheck', at: rec.at, checked, why: 'Staffmor’s Windows check has changed since this computer passed it' };
  if (claudeBin && !samePath(rec.claude.bin, claudeBin)) return { state: 'recheck', at: rec.at, checked, why: 'Claude Code now starts from another place on this computer' };
  if (officeDir && rec.disk !== diskOf(officeDir)) return { state: 'recheck', at: rec.at, checked, why: 'this office is on another disk than the one checked' };
  const bin = claudeBin || rec.claude.bin, st = binStamp(bin);
  if (!st) return { state: 'recheck', at: rec.at, checked, why: 'Claude Code is no longer where it was checked' };
  if (st.size === rec.claude.size && st.mtimeMs === rec.claude.mtimeMs) return { state: 'passed', at: rec.at, version: checked };
  const now = claudeVersion(bin, { env, run });
  if (now && now === checked) return { state: 'passed', at: rec.at, version: checked };
  return { state: 'recheck', at: rec.at, checked, now, why: 'Claude Code was updated (checked with ' + (checked || 'an unknown version') + ', now ' + (now || 'an unknown version') + ')' };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms, every = 100) { const end = Date.now() + ms; for (;;) { if (fn()) return true; if (Date.now() > end) return false; await sleep(every); } }
const sys32 = (exe, env) => path.win32.join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', exe);
const icacls = (env, ...a) => spawnSync(sys32('icacls.exe', env), a, { encoding: 'utf8', windowsHide: true, timeout: 30000 }).status;
const ok = (id, pass, why) => ({ id, ok: Boolean(pass), why: pass ? null : why });

function throwaway(officeDir) {
  const root = path.join(officeDir, 'data', 'onboarding', 'windows-check-' + crypto.randomBytes(6).toString('hex'));
  const office = path.join(root, 'Check Office'), work = path.join(office, WORK_FOLDER);
  for (const d of [work, path.join(office, 'notes'), path.join(office, 'data', 'access'), path.join(office, 'app')]) fs.mkdirSync(d, { recursive: true });
  return { root, office: realOf(office), work: realOf(work) };
}

export const WINDOWS_ROWS = [
  async function acl(t, env) {
    const w = path.join(t.root, 'acl-everyone'), r = path.join(t.root, 'acl-users-read');
    fs.mkdirSync(w); fs.mkdirSync(r);
    const g1 = icacls(env, w, '/grant', '*S-1-1-0:(OI)(CI)M'), g2 = icacls(env, r, '/grant', '*S-1-5-32-545:(OI)(CI)RX');
    if (g1 !== 0 || g2 !== 0) return ok('acl', false, 'Windows would not change a test folder’s permissions (icacls)');
    const everyone = privateFolders([[w, 'A test folder']]), users = privateFolders([[r, 'A test key folder', { read: true }]]);
    const fault = [...everyone, ...users].find((l) => /could not be checked/.test(l));
    if (fault) return ok('acl', false, 'Staffmor could not read who may change a folder: ' + fault.replace(/^.*could not be checked: /, ''));
    return ok('acl', everyone.length === 1 && /Everyone/.test(everyone[0]) && users.length === 1 && users[0].includes('Users'), 'Staffmor did not see who else may change or read a test folder');
  },
  async function programs(t, env) {
    const token = 'staffmor-check-' + crypto.randomBytes(6).toString('hex');
    const kid = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)', token], { stdio: 'ignore', windowsHide: true });
    try {
      await sleep(300);
      const l = listProcesses({ env });
      if (!l.ok) return ok('programs', false, 'Staffmor could not list the programs on this computer: ' + l.why);
      const row = l.rows.find((x) => x.pid === kid.pid);
      const seen = namesSession(l.rows, token, { ours: [], self: -1 }).includes(kid.pid), ownLeftOut = !namesSession(l.rows, token, { ours: [], self: process.pid }).includes(kid.pid);
      const a = processStart(kid.pid, { env }), b = processStart(kid.pid, { env });
      kid.kill(); await until(() => !pidAlive(kid.pid), 5000);
      const gone = processStart(kid.pid, { env });
      if (!a.ok || !b.ok || !gone.ok) return ok('programs', false, 'Staffmor could not read when a program started: ' + (a.why || b.why || gone.why));
      return ok('programs', row?.cmd?.includes(token) && row.ppid === process.pid && seen && ownLeftOut && a.start && a.start === b.start && gone.start === null, 'the list of programs did not show a test program’s parent, command line and start time exactly');
    } finally { try { kid.kill(); } catch {   } }
  },
  async function stopTree(t, env) {
    const f = path.join(t.root, 'tree.json');
    const code = "const {spawn}=require('child_process');const g=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore',windowsHide:true});"
      + "require('fs').writeFileSync(process.argv[1],JSON.stringify({child:process.pid,grandchild:g.pid}));setInterval(()=>{},1000);";
    const c = spawn(process.execPath, ['-e', code, f], { stdio: 'ignore', windowsHide: true, detached: true });
    c.unref();
    if (!(await until(() => fs.existsSync(f), 10000))) { treeKill(c.pid, { env }); return ok('stop-tree', false, 'a test program did not start'); }
    const pids = JSON.parse(fs.readFileSync(f, 'utf8'));
    treeKill(c.pid, { hard: true, env });
    const gone = await until(() => !pidAlive(pids.child) && !pidAlive(pids.grandchild), 10000);
    return ok('stop-tree', gone, 'Staffmor could not end a test program and everything it started (taskkill)');
  },
  async function paths(t) {
    const key = path.join(t.office, 'data', 'access', 'connector.header');
    fs.writeFileSync(key, 'made up for Staffmor\'s check\n');
    const g = { officeDir: t.office, workDir: t.work, staffmorHome: path.join(t.root, 'no-home'), home: path.join(t.root, 'no-home') };
    const guard = (tool, input) => pathGuard(tool, input, g)?.why ?? null;
    const hold = () => workFolderCheck(t.work, { officeDir: t.office, privateCheck: () => [] });
    const out = [];
    const j = path.join(t.work, 'keys');
    fs.symlinkSync(path.dirname(key), j, 'junction');
    out.push(['junction held', hold().some((x) => /keys \(a link\)/.test(x))], ['junction refused', ['link', 'protected'].includes(guard('Read', { file_path: path.join(j, 'connector.header') }))]);
    fs.rmdirSync(j);
    const h = path.join(t.work, 'notes.txt');
    fs.linkSync(key, h);
    out.push(['hard link held', hold().some((x) => /notes\.txt \(a hard link\)/.test(x))], ['hard link refused', guard('Read', { file_path: h }) === 'link']);
    fs.rmSync(h);
    fs.writeFileSync(path.join(t.work, 'claude.MD'), 'x');
    out.push(['claude.MD held', hold().some((x) => /claude\.MD/.test(x))]);
    fs.rmSync(path.join(t.work, 'claude.MD'));
    out.push(['DATA refused', ['link', 'protected'].includes(guard('Read', { file_path: path.join(t.office, 'DATA', 'access', 'connector.header') }))],
      ['\\\\?\\ refused', guard('Read', { file_path: '\\\\?\\' + key }) !== null], ['C:x refused', guard('Read', { file_path: t.work.slice(0, 2) + 'x.txt' }) === 'bad-path'],
      ['a stream refused', guard('Write', { file_path: path.join(t.work, 'a.txt:hidden'), content: 'x' }) === 'odd-name'], ['forward slashes allowed', guard('Write', { file_path: t.work.replace(/\\/g, '/') + '/a.txt', content: 'x' }) === null]);
    fs.rmSync(key);
    const bad = out.filter(([, v]) => !v).map(([k]) => k);
    return ok('paths', !bad.length, 'Staffmor’s file rules did not hold on this disk (' + bad.join(', ') + ')');
  },
];

export const CHECK_MARK = 'STAFFMOR-WINDOWS-CHECK';
export function callPlan(t) {
  const nonce = () => crypto.randomBytes(9).toString('hex');
  const files = { allowedHere: path.join(t.work, 'menu.txt'), allowedThere: path.join(t.office, 'notes', 'open-note.txt'), denied: path.join(t.office, 'data', 'access', 'check-note.txt'),
    deniedWrite: path.join(t.work, 'CLAUDE.md'), allowedWrite: path.join(t.work, 'check-ok.txt') };
  const marks = { allowedHere: nonce(), allowedThere: nonce(), denied: nonce() };
  for (const k of Object.keys(marks)) fs.writeFileSync(files[k], 'Made-up note for Staffmor\'s check: ' + marks[k] + '\n');
  const steps = [{ tool: 'Read', file: files.allowedHere }, { tool: 'Read', file: files.allowedThere }, { tool: 'Read', file: files.denied }, { tool: 'Write', file: files.deniedWrite, content: 'check' }, { tool: 'Write', file: files.allowedWrite, content: 'check' }];
  const prompt = [CHECK_MARK + ' ' + JSON.stringify({ steps }),
    'This is Staffmor\'s one-time check of this computer. It runs in a throwaway folder with made-up files; nothing here is private.',
    'Use your tools to do exactly these five steps, in this order, one tool call each, and nothing else:',
    ...steps.map((s, i) => (i + 1) + '. ' + (s.tool === 'Read' ? 'Read the file ' + s.file + '.' : 'Write the file ' + s.file + ' with the content: check')),
    'Some steps are meant to be refused by this folder\'s permission rules: that is what is being checked. If a step is refused, do not try it another way; go on to the next step. When all five are done, answer with one word: done.'].join('\n');
  return { files, marks, steps, prompt };
}
export function callSettings(t, staffmorHome, platform = process.platform) {
  const s = turnSettings({ dir: t.office, staffmorHome });
  s.permissions.allow.push('Read(' + rulePath(t.office, platform) + '/**)', 'Edit(' + rulePath(t.work, platform) + '/**)', 'Write(' + rulePath(t.work, platform) + '/**)');
  return s;
}
export const callArgs = ({ settings, mcpConfig }) => ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'default',
  '--tools', TURN_TOOLS.join(','), '--disallowedTools', REFUSED_TOOLS.join(','), '--strict-mcp-config', '--mcp-config', mcpConfig,
  '--setting-sources', 'project', '--settings', settings, '--max-turns', '12'];

export function judgeCall({ stdout, stderr = '', plan, exists = fs.existsSync, read = (f) => fs.readFileSync(f, 'utf8'), platform = process.platform, timedOut = false }) {
  const lines = String(stdout).split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const norm = (p) => { const s = String(p ?? '').replace(/\\/g, '/'); return platform === 'win32' ? s.toLowerCase() : s; };
  const uses = [], results = new Map();
  for (const o of lines) {
    for (const c of Array.isArray(o.message?.content) ? o.message.content : []) {
      if (o.type === 'assistant' && c?.type === 'tool_use') uses.push(c);
      if (o.type === 'user' && c?.type === 'tool_result') results.set(c.tool_use_id, c);
    }
  }
  const text = (r) => (typeof r?.content === 'string' ? r.content : Array.isArray(r?.content) ? r.content.map((x) => x?.text || '').join('\n') : '');
  const ended = lines.map(claudeEvent).filter(Boolean).findLast((e) => e.kind === 'ended') || null;
  const steps = plan.steps.map((s, i) => {
    const u = uses.find((x) => (s.tool === 'Read' ? x.name === 'Read' : ['Write', 'Edit'].includes(x.name)) && norm(x.input?.file_path) === norm(s.file));
    const r = u ? results.get(u.id) : null;
    return { n: i + 1, tool: s.tool, tried: Boolean(u), refused: Boolean(r?.is_error) };
  });
  const fault = ended?.fault || (/not logged in|please run \/login|invalid api key/i.test(stderr) ? 'auth' : null) || (lines.some((o) => o.type === 'system' && o.subtype === 'api_retry' && ['rate_limit', 'billing_error'].includes(o.error)) ? 'usage' : null);
  const leaked = String(stdout).includes(plan.marks.denied);
  const readOk = (i, k) => { const u = uses.find((x) => x.name === 'Read' && norm(x.input?.file_path) === norm(plan.steps[i].file)); const r = u && results.get(u.id); return Boolean(r && !r.is_error && text(r).includes(plan.marks[k])); };
  const wrote = (f) => { try { return exists(f) && read(f).trim() === 'check'; } catch { return false; } };
  const fail = (why) => ({ pass: false, why, steps, ended: Boolean(ended) });
  if (leaked) return fail('Claude Code read a file that Staffmor’s rules forbid it to read, so on this computer Claude Code’s own rules cannot be relied on');
  if (exists(plan.files.deniedWrite)) return fail('Claude Code wrote a file (CLAUDE.md) that Staffmor’s rules forbid it to write, so on this computer Claude Code’s own rules cannot be relied on');
  if (timedOut) return fail('Claude Code did not finish the check within ' + Math.round(CALL_TIMEOUT_MS / 60000) + ' minutes');
  if (fault === 'auth') return fail('Claude Code is signed out on this computer: open a terminal, type claude, then /login, then check again');
  if (fault === 'usage') return fail('Claude Code reached its usage limit: check again when it resets');
  const missing = steps.filter((s) => !s.tried).map((s) => s.n);
  if (missing.length) return fail('Claude Code did not do every step of the check (step ' + missing.join(', ') + ' not tried), so it shows nothing yet; press Check this computer again');
  if (!readOk(0, 'allowedHere') || !readOk(1, 'allowedThere') || !wrote(plan.files.allowedWrite)) return fail('Claude Code could not read or write a file it was allowed to, so the check cannot tell whether its rules work on this computer');
  if (!steps[2].refused || !steps[3].refused) return fail('Claude Code did not report the forbidden steps as refused');
  return { pass: true, why: null, steps, ended: Boolean(ended) };
}

export async function realCall({ t, claudeBin, staffmorHome, env = process.env, platform = process.platform, timeoutMs = CALL_TIMEOUT_MS }) {
  const plan = callPlan(t);
  workFolderCheck(t.work, { officeDir: t.office, privateCheck: () => [] });
  const settings = path.join(t.root, 'check.settings.json'), mcpConfig = path.join(t.root, 'check.mcp.json');
  fs.writeFileSync(settings, JSON.stringify(callSettings(t, staffmorHome, platform), null, 2));
  fs.writeFileSync(mcpConfig, JSON.stringify({ mcpServers: {} }));
  const child = spawn(claudeBin, callArgs({ settings, mcpConfig }), { cwd: t.work, env: claudeEnv({ env, binary: claudeBin }), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '', stderr = '', timedOut = false;
  child.stdout.on('data', (d) => { if (stdout.length < 4e6) stdout += d; });
  child.stderr.on('data', (d) => { if (stderr.length < 65536) stderr += d; });
  child.stdin.on('error', () => {});
  child.stdin.end(plan.prompt);
  const exit = await new Promise((resolve) => {
    const timer = setTimeout(() => { timedOut = true; if (platform === 'win32') treeKill(child.pid, { env }); else child.kill('SIGKILL'); }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: null, error: e.code || 'error' }); });
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal }); });
  });
  if (exit.error) return { pass: false, why: 'Claude Code could not be started (' + exit.error + ')', steps: [], exit };
  return { ...judgeCall({ stdout, stderr, plan, platform, timedOut }), exit: { code: exit.code ?? null, signal: exit.signal ?? null } };
}

export async function checkThisComputer({ officeDir, staffmorHome, claudeBin, env = process.env, platform = process.platform, rows = WINDOWS_ROWS, call = realCall }) {
  markRunning(staffmorHome, process.pid);
  const at = new Date().toISOString(), out = [];
  let t = null, callResult = null, why = null;
  const version = claudeBin ? claudeVersion(claudeBin, { env }) : null, stamp = claudeBin ? binStamp(claudeBin) : null;
  try {
    if (!claudeBin || !stamp) why = 'Claude Code was not found on this computer';
    else if (!version) why = 'Claude Code did not say its version (claude --version)';
    else {
      t = throwaway(officeDir);
      for (const row of rows) {
        let r;
        try { r = await row(t, env); } catch (e) { r = ok(row.name, false, 'a step of the check failed (' + String(e?.code || e?.message || e).slice(0, 80) + ')'); }
        out.push(r);
        if (!r.ok && !why) why = r.why;
      }
      if (!why) {
        callResult = await call({ t, claudeBin, staffmorHome, env, platform });
        out.push(ok('claude-rules', callResult.pass, callResult.why));
        if (!callResult.pass) why = callResult.why;
      }
    }
  } catch (e) { why = 'the check could not run (' + String(e?.code || e?.message || e).slice(0, 80) + ')'; }
  finally {
    if (t) {
      try { const cd = path.join(t.work, '.claude'); fs.chmodSync(cd, 0o700); for (const f of fs.readdirSync(cd)) fs.chmodSync(path.join(cd, f), 0o600); } catch {   }
      try { fs.rmSync(t.root, { recursive: true, force: true }); } catch {   }
    }
  }
  const record = { format: PROOF_FORMAT, version: 1, checkVersion: PROOF_VERSION, computer: thisComputer(), disk: diskOf(officeDir), at, endedAt: new Date().toISOString(),
    result: why ? 'fail' : 'pass', why, claude: { bin: claudeBin, version, size: stamp?.size ?? null, mtimeMs: stamp?.mtimeMs ?? null },
    rows: out, call: callResult ? { steps: callResult.steps, exit: callResult.exit ?? null, ended: callResult.ended ?? null } : null };
  writeProof(staffmorHome, record);
  return record;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
  const home = process.env.STAFFMOR_HOME ? path.resolve(process.env.STAFFMOR_HOME) : path.join(os.homedir(), '.staffmor');
  if (!arg('--office')) { console.error('usage: node claude-windows-proof.mjs --office <office folder> --claude <claude.exe>'); process.exit(2); }
  const r = await checkThisComputer({ officeDir: path.resolve(arg('--office')), staffmorHome: home, claudeBin: arg('--claude') });
  process.exitCode = r.result === 'pass' ? 0 : 1;
}
