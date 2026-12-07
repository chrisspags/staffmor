import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const PS_TIMEOUT_MS = 8000;
export const powershellPath = (env = process.env) => path.win32.join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
export const psModulePath = (env = process.env) => path.win32.join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'Modules');
export function psEnv(env = process.env, data = {}) {
  const out = {};
  for (const [k, v] of Object.entries(env)) if (!/^psmodulepath$/i.test(k)) out[k] = v;
  return { ...out, PSModulePath: psModulePath(env), ...data };
}
export const PS_ARGS = ['-NoProfile', '-NonInteractive', '-Command'];
const PS_HEAD = "$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;";
const PS_ROW = '[pscustomobject]@{pid=[long]$_.ProcessId;ppid=[long]$_.ParentProcessId;start=$(if($_.CreationDate){$_.CreationDate.ToUniversalTime().ToString(\'o\')}else{$null});cmd=$_.CommandLine}';
const PS_TRY = (body) => PS_HEAD + 'try{' + body + '}catch{[Console]::Error.WriteLine(\'STAFFMOR-PS \'+$_.Exception.Message);exit 3}';
export const PS_LIST = PS_TRY('$x=@(Get-CimInstance -ClassName Win32_Process | ForEach-Object {' + PS_ROW + '});ConvertTo-Json -InputObject $x -Compress -Depth 3');
export const PS_ONE = PS_TRY('$n=[long]$env:STAFFMOR_PID;$x=@(Get-CimInstance -ClassName Win32_Process -Filter (\'ProcessId=\'+$n) | ForEach-Object {' + PS_ROW + '});ConvertTo-Json -InputObject $x -Compress -Depth 3');
export const PS_ACL = PS_TRY("$t=[Security.Principal.SecurityIdentifier];$me=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;"
  + "$f=@(foreach($p in ($env:STAFFMOR_ACL_PATHS -split '\\|')){$a=Get-Acl -LiteralPath $p;$o=$null;try{$o=$a.GetOwner($t).Value}catch{};"
  + '$r=@(foreach($e in $a.GetAccessRules($true,$true,$t)){$s=$e.IdentityReference.Value;$nm=$null;try{$nm=$e.IdentityReference.Translate([Security.Principal.NTAccount]).Value}catch{};'
  + '[pscustomobject]@{sid=$s;name=$nm;rights=[long]$e.FileSystemRights;type=[string]$e.AccessControlType;inherited=[bool]$e.IsInherited}});'
  + '[pscustomobject]@{path=$p;owner=$o;rules=$r}});ConvertTo-Json -InputObject ([pscustomobject]@{me=$me;folders=$f}) -Compress -Depth 5');

export function psErrorLine(stderr) {
  let s = String(stderr ?? '');
  if (/^#< CLIXML/.test(s)) s = [...s.matchAll(/<S S="Error">([^<]*)<\/S>/g)].map((m) => m[1]).join('').replace(/_x000D_|_x000A_/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const marked = /STAFFMOR-PS ([^\r\n]*)/.exec(s);
  const line = marked ? marked[1] : s.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
  return line.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
}
export function powershell(script, { env = process.env, data = {}, run = spawnSync, timeoutMs = PS_TIMEOUT_MS } = {}) {
  const r = run(powershellPath(env), [...PS_ARGS, script], { env: psEnv(env, data), encoding: 'utf8', windowsHide: true, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });
  const detail = { status: r.status ?? null, signal: r.signal ?? null, error: r.error?.code ?? null, stderr: String(r.stderr ?? '').slice(0, 2000) };
  if (r.error?.code === 'ENOENT') return { ok: false, why: 'PowerShell is not on this computer', detail };
  if (r.error?.code === 'ETIMEDOUT' || r.signal) return { ok: false, why: 'PowerShell did not answer within ' + Math.round(timeoutMs / 1000) + ' seconds', detail };
  if (r.error) return { ok: false, why: 'PowerShell could not be started', detail };
  if (r.status !== 0) { const said = psErrorLine(r.stderr); return { ok: false, why: 'PowerShell refused the check (exit ' + r.status + ')' + (said ? ': ' + said : ''), detail }; }
  try { return { ok: true, json: JSON.parse(String(r.stdout).replace(/^\uFEFF/, '').trim() || 'null') }; } catch { return { ok: false, why: 'PowerShell gave an answer Staffmor could not read', detail: { ...detail, stdout: String(r.stdout ?? '').slice(0, 2000) } }; }
}

export function startKey(v) {
  if (v == null || v === '') return null;
  const s = String(v);
  let m = /^\/?Date\((-?\d+)(?:[+-]\d{4})?\)\/?$/.exec(s.replace(/\\/g, ''));
  if (m) return new Date(Number(m[1])).toISOString();
  m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\.(\d{6})([+-])(\d{3})$/.exec(s);
  if (m) { const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - (m[8] === '-' ? -1 : 1) * Number(m[9]) * 60000; return new Date(t).toISOString().slice(0, 19) + '.' + m[7] + 'Z'; }
  m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.exec(s);
  if (m) { if (m[3] === 'Z') return m[1] + (m[2] || '.0').padEnd(8, '0').slice(0, 8) + 'Z'; const d = new Date(m[1] + (m[2] || '').slice(0, 4) + m[3]); return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 19) + (m[2] || '.0').padEnd(8, '0').slice(0, 8) + 'Z'; }
  return null;
}
export function parseProcessList(json) {
  const list = Array.isArray(json) ? json : json && typeof json === 'object' ? [json] : null;
  if (!list) return null;
  const out = [];
  for (const x of list) {
    const pid = Number(x?.pid ?? x?.ProcessId), ppid = Number(x?.ppid ?? x?.ParentProcessId ?? 0);
    if (!Number.isSafeInteger(pid) || pid < 0) return null;
    out.push({ pid, ppid: Number.isSafeInteger(ppid) ? ppid : 0, start: startKey(x?.start ?? x?.CreationDate), cmd: typeof (x?.cmd ?? x?.CommandLine) === 'string' ? (x.cmd ?? x.CommandLine) : null });
  }
  return out;
}
export function listProcesses(opts = {}) {
  const r = powershell(PS_LIST, opts);
  if (!r.ok) return r;
  const rows = parseProcessList(r.json);
  return rows && rows.length ? { ok: true, rows } : { ok: false, why: 'PowerShell gave an empty or unreadable list of programs' };
}
export function processStart(pid, opts = {}) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return { ok: true, start: null };
  const r = powershell(PS_ONE, { ...opts, data: { STAFFMOR_PID: String(pid) } });
  if (!r.ok) return r;
  const rows = parseProcessList(r.json === null ? [] : r.json);
  if (!rows) return { ok: false, why: 'PowerShell gave an unreadable answer about a program' };
  const row = rows.find((x) => x.pid === pid);
  if (row && !row.start) return { ok: false, why: 'Windows did not say when a program started' };
  return { ok: true, start: row ? row.start : null };
}
export function descendants(rows, roots) {
  const by = new Map(rows.map((r) => [r.pid, r])), out = new Set(roots.filter((p) => by.has(p)));
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of rows) if (!out.has(r.pid) && out.has(r.ppid) && r.pid !== r.ppid && (!r.start || !by.get(r.ppid)?.start || r.start >= by.get(r.ppid).start)) { out.add(r.pid); grew = true; }
  }
  return out;
}
export function namesSession(rows, sessionId, { ours = [], self = process.pid } = {}) {
  const skip = descendants(rows, [...ours, self]);
  return rows.filter((r) => !skip.has(r.pid) && typeof r.cmd === 'string' && r.cmd.includes(sessionId)).map((r) => r.pid);
}

export const WRITE_RIGHTS = 0x2 | 0x4 | 0x10 | 0x40 | 0x100 | 0x10000 | 0x40000 | 0x80000 | 0x10000000 | 0x40000000;
export const READ_RIGHTS = 0x1 | 0x80000000;
export const SID = Object.freeze({ SYSTEM: 'S-1-5-18', ADMINISTRATORS: 'S-1-5-32-544', CREATOR_OWNER: 'S-1-3-0', OWNER_RIGHTS: 'S-1-3-4' });
export const WELL_KNOWN = Object.freeze({
  'S-1-1-0': 'Everyone', 'S-1-5-32-545': 'Users', 'S-1-5-11': 'Authenticated Users', 'S-1-5-32-546': 'Guests', 'S-1-5-7': 'Anonymous Logon',
  'S-1-5-4': 'Interactive', 'S-1-5-2': 'Network', 'S-1-5-32-547': 'Power Users', 'S-1-5-32-555': 'Remote Desktop Users', 'S-1-5-6': 'Service',
  'S-1-5-19': 'Local Service', 'S-1-5-20': 'Network Service', 'S-1-15-2-1': 'All Application Packages', 'S-1-5-32-551': 'Backup Operators',
  'S-1-3-1': 'Creator Group', 'S-1-5-1': 'Dialup', 'S-1-5-3': 'Batch', 'S-1-5-13': 'Terminal Server Users', 'S-1-5-14': 'Remote Interactive Logon',
  'S-1-3-4': 'Owner Rights',
});
const SID_RE = /^S-1-\d+(-\d+)+$/;
const nameOf = (sid, sys) => {
  const en = WELL_KNOWN[sid], local = typeof sys === 'string' && sys.trim() ? sys.trim().slice(0, 40) : null;
  if (en) return local && local.replace(/^.*\\/, '') !== en ? en + ' (' + local.replace(/^.*\\/, '') + ')' : en;
  return local ? 'another account (' + local + ')' : 'another account (' + sid + ')';
};
export function aclHolds(folder, { me, label, read = false }) {
  if (!SID_RE.test(me || '')) return [label + ' could not be checked: Windows did not say who you are'];
  if (!folder || !Array.isArray(folder.rules)) return [label + ' could not be checked: Windows gave no permissions for it'];
  const owner = folder.owner;
  if (!SID_RE.test(owner || '')) return [label + ' could not be checked: Windows did not say who owns it'];
  const out = [];
  if (![me, SID.SYSTEM, SID.ADMINISTRATORS].includes(owner)) out.push(label + ' belongs to ' + nameOf(owner, null) + ', not to you: move this office into your own user folder');
  const ok = new Set([me, SID.SYSTEM, SID.ADMINISTRATORS, SID.CREATOR_OWNER, ...(owner === me ? [SID.OWNER_RIGHTS] : [])]);
  const who = new Map();
  for (const r of folder.rules) {
    if (!r || String(r.type) !== 'Allow') continue;
    const sid = String(r.sid || '');
    if (!SID_RE.test(sid)) return [label + ' could not be checked: Windows named a permission holder Staffmor could not read'];
    if ((Number(r.rights) >>> 0) & (read ? WRITE_RIGHTS | READ_RIGHTS : WRITE_RIGHTS) && !ok.has(sid) && !who.has(sid)) who.set(sid, nameOf(sid, r.name));
  }
  if (who.size) {
    const names = [...who.values()];
    const shown = names.length > 2 ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more' : names.join(' and ');
    out.push(label + (read ? ' can be read or changed by ' : ' can be changed by ') + shown + ': in its Properties > Security, remove their ' + (read ? 'access' : 'write access') + ', or move this office into your own user folder');
  }
  return out;
}
export function aclAnswer(json, labelled) {
  const me = json?.me, folders = Array.isArray(json?.folders) ? json.folders : json?.folders ? [json.folders] : null;
  if (!folders || folders.length !== labelled.length) return { lines: labelled.map(([, label]) => label + ' could not be checked: PowerShell gave an unreadable answer') };
  return { lines: labelled.flatMap(([, label, o], i) => aclHolds({ ...folders[i], rules: Array.isArray(folders[i]?.rules) ? folders[i].rules : folders[i]?.rules ? [folders[i].rules] : [] }, { me, label, read: Boolean(o?.read) })) };
}
export function privateFolders(labelled, opts = {}) {
  if (labelled.some(([p]) => /[|\r\n]/.test(p))) return labelled.map(([, label]) => label + ' could not be checked: its path holds a character Windows paths cannot');
  const r = powershell(PS_ACL, { ...opts, data: { STAFFMOR_ACL_PATHS: labelled.map(([p]) => p).join('|') } });
  if (!r.ok) return labelled.map(([, label]) => label + ' could not be checked: ' + r.why);
  return aclAnswer(r.json, labelled).lines;
}

export function treeKill(pid, { hard = true, env = process.env, run = spawnSync } = {}) {
  const r = run(path.win32.join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(pid), '/T', ...(hard ? ['/F'] : [])], { stdio: 'ignore', windowsHide: true, timeout: 10000 });
  return { status: r.status ?? null, error: r.error?.code || null };
}
