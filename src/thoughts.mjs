import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import { streamText } from './agent-streams.mjs';
import { decideThoughtsRoute } from './thoughts-route.mjs';
import { findCodexLog, findMuseLog, projectCodexRecord, projectMuseRecord, readLogBindings, turnStartCodexRecord, turnStartMuseRecord } from './thoughts-logs.mjs';
import { loopLag } from './staffmor-loop-lag.mjs';
import { decideThoughtsKeep } from './thoughts-keep.mjs';
import { stepTarget } from './step-target.mjs';

export const THOUGHTS_TAIL_BYTES = 256 * 1024;
export const THOUGHTS_KEEP_LINES = 400;
export const THOUGHTS_VIEWERS = 4;
export const THOUGHTS_IDLE_MS = 2 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOOL = /^[A-Za-z0-9_.:-]{1,80}$/;
const READ_STEP = 64 * 1024;

export const validSessionId = id => typeof id === 'string' && UUID.test(id);

export function findSessionLog(sessionId, root) {
  if (!validSessionId(sessionId)) return { state: 'refused' };
  let realRoot;
  try { realRoot = fs.realpathSync(root); } catch { return { state: 'not-here' }; }
  let dirs;
  try { dirs = fs.readdirSync(realRoot, { withFileTypes: true }); } catch { return { state: 'not-here' }; }
  const name = sessionId.toLowerCase() + '.jsonl';
  let best = null;
  for (const d of dirs) {
    if (d.name.startsWith('.') || d.name.includes('/')) continue;
    const dirPath = path.join(realRoot, d.name);
    let realDir; try { realDir = fs.realpathSync(dirPath); } catch { continue; }
    if (!realDir.startsWith(realRoot + path.sep) && realDir !== realRoot) continue;
    let dst; try { dst = fs.statSync(dirPath); } catch { continue; } if (!dst.isDirectory()) continue;
    const file = path.join(dirPath, name);
    let st;
    try { st = fs.lstatSync(file); } catch { continue; }
    if (!st.isFile() || st.isSymbolicLink()) continue;
    let real;
    try { real = fs.realpathSync(file); } catch { continue; }
    if (path.dirname(real) !== realDir || path.basename(real) !== name) continue;
    if (!best || st.mtimeMs > best.mtimeMs) best = { file: real, mtimeMs: st.mtimeMs };
  }
  return best ? { state: 'found', file: best.file } : { state: 'not-here' };
}

export async function findSessionLogAsync(sessionId, root) {
  if (!validSessionId(sessionId)) return { state: 'refused' };
  let realRoot;
  try { realRoot = await fsp.realpath(root); } catch { return { state: 'not-here' }; }
  let dirs;
  try { dirs = await fsp.readdir(realRoot, { withFileTypes: true }); } catch { return { state: 'not-here' }; }
  const name = sessionId.toLowerCase() + '.jsonl';
  let best = null;
  for (const d of dirs) {
    if (d.name.startsWith('.') || d.name.includes('/')) continue;
    const dirPath = path.join(realRoot, d.name);
    let realDir; try { realDir = await fsp.realpath(dirPath); } catch { continue; }
    if (!realDir.startsWith(realRoot + path.sep) && realDir !== realRoot) continue;
    let dst; try { dst = await fsp.stat(dirPath); } catch { continue; }
    if (!dst.isDirectory()) continue;
    const file = path.join(dirPath, name);
    let st;
    try { st = await fsp.lstat(file); } catch { continue; }
    if (!st.isFile() || st.isSymbolicLink()) continue;
    let real;
    try { real = await fsp.realpath(file); } catch { continue; }
    if (path.dirname(real) !== realDir || path.basename(real) !== name) continue;
    if (!best || st.mtimeMs > best.mtimeMs) best = { file: real, mtimeMs: st.mtimeMs };
  }
  return best ? { state: 'found', file: best.file } : { state: 'not-here' };
}

const when = v => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : null);

export function projectRecord(raw) {
  let r;
  try { r = JSON.parse(raw); } catch { return null; }
  if (!r || typeof r !== 'object' || (r.type !== 'assistant' && r.type !== 'user')) return null;
  const content = r.message && Array.isArray(r.message.content) ? r.message.content : null;
  if (!content) return null;
  const at = when(r.timestamp);
  const out = [];
  for (const b of content) {
    if (!b || typeof b !== 'object') continue;
    if (b.type === 'text' && typeof b.text === 'string') {
      const text = streamText(b.text);
      if (text.trim()) out.push({ kind: 'text', at, text });
    } else if (b.type === 'tool_use') {
      const tool = typeof b.name === 'string' && TOOL.test(b.name) ? b.name : 'tool', st = stepTarget(tool, b.input);
      out.push({ kind: 'tool', at, tool, ...(st.target ? { target: st.target } : {}), ...(st.detail ? { detail: st.detail } : {}) });
    } else if (b.type === 'tool_result') {
      out.push({ kind: 'result', at, ok: b.is_error !== true });
    } else if (b.type === 'thinking') {
      const text = typeof b.thinking === 'string' ? streamText(b.thinking) : '';
      out.push(text.trim() ? { kind: 'thinking', at, text } : { kind: 'thinking', at, text: null });
    } else if (b.type === 'redacted_thinking') {
      out.push({ kind: 'thinking', at, text: null });
    }
  }
  return out.length ? out : null;
}

export function turnStartRecord(raw) {
  let r;
  try { r = JSON.parse(raw); } catch { return null; }
  if (!r || typeof r !== 'object' || r.isSidechain) return null;
  if (r.type === 'attachment' && r.attachment?.type === 'queued_command' && r.attachment?.commandMode === 'prompt') {
    const at = when(r.attachment.timestamp) || when(r.timestamp);
    return at ? { at, key: typeof r.attachment.source_uuid === 'string' && r.attachment.source_uuid ? r.attachment.source_uuid : null } : null;
  }
  if (r.type !== 'user') return null;
  const content = r.message?.content;
  if (Array.isArray(content) && content.some(b => b && b.type === 'tool_result')) return null;
  const at = when(r.timestamp);
  return at ? { at, key: typeof r.promptId === 'string' && r.promptId ? r.promptId : typeof r.uuid === 'string' && r.uuid ? r.uuid : null } : null;
}

export class ThoughtsViewers {
  constructor({ root = path.join(os.homedir(), '.claude', 'projects'), clock = () => Date.now(), onLines = null, fsImpl = fs, steps = null, codexRoot = undefined, customcliRoot = undefined, logBindings = null } = {}) {
    this.root = root; this.clock = clock; this.onLines = onLines; this.fs = fsImpl; this.steps = steps;
    this.codexRoot = codexRoot; this.customcliRoot = customcliRoot; this.logBindings = logBindings;
    this.viewers = new Map();
    this.sweep = null;
  }
  openCount() { let n = 0; for (const v of this.viewers.values()) if (v.watcher || v.timer || v.steps) n++; return n; }
  async open({ orgId, seatId, activity, platform = 'claude', taskId = null }) {
    const nextSessionId = activity?.sessionId || null;
    for (const v of this.viewers.values()) {
      if (v.orgId === orgId && v.seatId === seatId && (v.taskId || null) === (taskId || null)) {
        const sessionChanged = Boolean(nextSessionId && v.sessionId !== nextSessionId);
        const canUpgradeToLog = Boolean(platform === 'claude' && !taskId && !v.file && nextSessionId && (await findSessionLogAsync(nextSessionId, this.root)).state === 'found');
        if (sessionChanged || canUpgradeToLog) { this.close(v.id); break; }
        v.seen = this.clock(); if (activity) v.activity = activity; return this.view(v, 0, v.activity);
      }
    }
    const viewer = { id: 'th_' + randomBytes(12).toString('hex'), orgId, seatId, sessionId: nextSessionId, lines: [], n: 0, unknown: 0, known: 0, read: 0,
      offset: 0, rest: Buffer.alloc(0), file: null, watcher: null, timer: null, seen: this.clock(), state: 'none',
      platform, taskId, activity: activity || null, turnAt: null, turnKey: null, turnFrom: 0, turnOpen: false, turnEnded: false, firstAt: null };
    const found = activity?.sessionId ? await findSessionLogAsync(activity.sessionId, this.root) : { state: 'none' };
    let ownLog = null;
    if (platform === 'chatgpt' || platform === 'connector') {
      const bindings = this.logBindings || readLogBindings();
      const b = bindings.get ? bindings.get(seatId) : bindings[seatId];
      if (b?.kind === 'codex') { const f = findCodexLog(b.threadId, this.codexRoot); if (f.state === 'found') ownLog = { file: f.file, project: projectCodexRecord, turnStart: turnStartCodexRecord }; }
      if (b?.kind === 'customcli') { const f = findMuseLog(b.sessionId, this.customcliRoot); if (f.state === 'found') ownLog = { file: f.file, project: projectMuseRecord, turnStart: turnStartMuseRecord }; }
    }
    const route = ownLog ? 'log' : decideThoughtsRoute({ platform, provider: activity?.provider || null, hasSession: Boolean(activity?.sessionId), logFound: found.state === 'found', hasSteps: Boolean(this.steps), liveJob: Boolean(this.steps?.liveJob(orgId, seatId)), taskId });
    if (route === 'steps') {
      Object.assign(viewer, { steps: true, taskId, working: activity?.state === 'working' });
    } else if (route === 'log') { viewer.state = 'live'; viewer.file = ownLog ? ownLog.file : found.file; viewer.project = ownLog ? ownLog.project : null; viewer.turnStart = ownLog ? ownLog.turnStart : null; await this.tail(viewer); this.follow(viewer); }
    else viewer.state = route;
    { const d=decideThoughtsKeep({limit:THOUGHTS_VIEWERS-1,viewers:[...this.viewers.values()],keepSeatIds:[seatId]}); for(const id of d.evict) this.close(id); }
    this.viewers.set(viewer.id, viewer);
    if (!this.sweep) { this.sweep = setInterval(loopLag.named('timer:ThoughtsViewers.expire', () => this.expire()), 15e3); this.sweep.unref?.(); }
    return this.view(viewer, 0, viewer.activity);
  }
  view(v, after, act = v.activity) {
    const working = act?.state === 'working';
    const currentSteps=this.steps?.read(v.orgId,v.seatId,{taskId:v.taskId});
    const currentTurn=currentSteps?.lines.length && act?.turnId && currentSteps.turnId===act.turnId;
    if (v.steps || (v.platform!=='claude' && !v.project && currentTurn)) {
      const all = currentSteps || {lines:[],n:0,noSteps:false};
      const state = all.lines.length || ((working || v.working) && !all.noSteps) ? 'live' : all.noSteps ? 'no-steps' : 'none';
      const otherTurn = Boolean(working && act.turnId && all.turnId && all.turnId !== act.turnId);
      const turnAt = otherTurn ? (act.startedAt || act.observedAt || null) : (working && act.exactStart && act.startedAt) || all.turnAt || (working && (act.startedAt || act.observedAt)) || null;
      const turnFrom = otherTurn ? all.n + 1 : all.turnFrom || 0;
      return { viewer: v.id, seatId: v.seatId, state, steps: true, lines: all.lines.filter(l => l.n > after), unknown: 0, through: all.n, live: true, turnAt, turnFrom };
    }
    const state = v.state === 'live' && v.read > 0 && v.known === 0 ? 'unknown' : v.state;
    const lines = v.lines.filter(l => l.n > after);
    const staleLogTurn = Boolean(working && ((v.turnEnded && !v.turnOpen) || (act.turnId && v.turnKey && v.turnKey !== act.turnId) || (act.exactStart && act.startedAt && v.turnAt && Date.parse(act.startedAt) > Date.parse(v.turnAt) + 5000)));
    const turnAt = staleLogTurn ? (act.startedAt || act.observedAt || null) : v.turnAt || (working && (act.startedAt || act.observedAt)) || v.firstAt || null;
    const turnFrom = staleLogTurn ? v.n + 1 : v.turnFrom || 0;
    return { viewer: v.id, seatId: v.seatId, state, lines, unknown: v.unknown, through: v.n, live: Boolean(v.watcher || v.timer), turnAt, turnFrom };
  }
  checkShows(orgId, seatId, platform, text) {
    return Boolean(this.steps && (platform !== 'claude' || this.steps.liveJob(orgId, seatId)) && this.steps.hasCheck(orgId, seatId, text));
  }
  stepsMoved(orgId, seatId, n) {
    for (const v of this.viewers.values()) if ((v.steps || v.platform !== 'claude') && v.orgId === orgId && v.seatId === seatId) this.onLines?.(orgId, v.id, n);
  }
  get(orgId, id, after = 0, activityOf = null) {
    const v = this.viewers.get(id);
    if (!v || v.orgId !== orgId) return null;
    v.seen = this.clock();
    if (typeof activityOf === 'function') { v.activity = activityOf(v.seatId); if (v.steps) v.working = v.activity?.state === 'working'; }
    return this.view(v, Math.max(0, Number(after) || 0), v.activity);
  }
  close(id) {
    const v = this.viewers.get(id);
    if (!v) return false;
    try { v.watcher?.close(); } catch {   }
    if (v.timer) clearInterval(v.timer);
    v._closed = true;
    v.watcher = null; v.timer = null; v.lines = []; v.rest = Buffer.alloc(0);
    this.viewers.delete(id);
    if (!this.viewers.size && this.sweep) { clearInterval(this.sweep); this.sweep = null; }
    return true;
  }
  closeOrg(orgId, id) { const v = this.viewers.get(id); return v && v.orgId === orgId ? this.close(id) : false; }
  closeAll() { for (const id of [...this.viewers.keys()]) this.close(id); }
  expire() { const now = this.clock(); for (const v of [...this.viewers.values()]) if (now - v.seen > THOUGHTS_IDLE_MS) this.close(v.id); }
  async tail(v) {
    if (v._reading) return; v._reading = true;
    const work = (async () => {
      let handle;
      try {
        const pfs = this.fs.promises || this.fs;
        handle = await pfs.open(v.file, 'r');
        const size = (await handle.stat()).size;
        const start = Math.max(0, size - THOUGHTS_TAIL_BYTES);
        v.offset = start;
        const before = Buffer.alloc(1);
        let mid = false;
        if (start > 0) { const r = await handle.read(before, 0, 1, start - 1); mid = !(r.bytesRead === 1 && before[0] === 10); }
        await this.readFrom(v, handle, size, mid);
      } catch { if (this.viewers.has(v.id)) v.state = 'not-here'; }
      finally { v._reading = false; if (handle) try { await handle.close(); } catch {   } }
    })();
    await Promise.race([work, new Promise(r => { const tm = setTimeout(r, 5000); tm.unref?.(); })]);
  }
  async readFrom(v, handle, size, dropFirst) {
    const parts = [];
    while (v.offset < size) {
      const buf = Buffer.alloc(Math.min(READ_STEP, size - v.offset));
      const r = await handle.read(buf, 0, buf.length, v.offset);
      if (v._closed) return 0;
      const got = r.bytesRead ?? r;
      if (!got) break;
      parts.push(buf.subarray(0, got)); v.offset += got;
    }
    let bytes = Buffer.concat([v.rest, ...parts]);
    if (dropFirst) { const nl = bytes.indexOf(10); bytes = nl < 0 ? Buffer.alloc(0) : bytes.subarray(nl + 1); }
    const cut = bytes.lastIndexOf(10);
    // A subarray would pin the whole batch, even when the last line is complete.
    const remaining = bytes.length - (cut + 1);
    if (!remaining || remaining > THOUGHTS_TAIL_BYTES) v.rest = Buffer.alloc(0);
    else if (remaining === bytes.buffer.byteLength) v.rest = bytes;
    else {
      v.rest = Buffer.alloc(remaining);
      bytes.copy(v.rest, 0, cut + 1);
    }
    const before = v.n;
    for (const line of (cut < 0 ? '' : bytes.subarray(0, cut).toString('utf8')).split('\n')) {
      if (!line.trim()) continue;
      v.read++;
      const tb = (v.turnStart || turnStartRecord)(line);
      if (tb?.end) { v.turnOpen = false; v.turnEnded = true; }
      else if (tb?.at && (!tb.fallback || !v.turnOpen) && !(tb.key && tb.key === v.turnKey && v.turnOpen)) {
        v.turnAt = tb.at; v.turnKey = tb.key || null; v.turnFrom = v.n + 1; v.turnOpen = true; v.turnEnded = false;
      }
      const got = (v.project || projectRecord)(line);
      if (!got) { v.unknown++; continue; }
      v.known++;
      for (const l of got) { if (!v.firstAt && l.at) v.firstAt = l.at; v.lines.push({ n: ++v.n, ...l }); }
    }
    if (v.lines.length > THOUGHTS_KEEP_LINES) v.lines.splice(0, v.lines.length - THOUGHTS_KEEP_LINES);
    return v.n - before;
  }
  async more(v) {
    if (!this.viewers.has(v.id) || !v.file || v._reading) return;
    v._reading = true;
    const work = (async () => {
      let handle;
      try {
        const pfs = this.fs.promises || this.fs;
        handle = await pfs.open(v.file, 'r');
        const size = (await handle.stat()).size;
        let cut = false;
        if (size < v.offset) { v.offset = Math.max(0, size - THOUGHTS_TAIL_BYTES); v.rest = Buffer.alloc(0); cut = v.offset > 0; }
        if (size === v.offset) return;
        const added = await this.readFrom(v, handle, size, cut);
        if (added && !v._closed && this.onLines) this.onLines(v.orgId, v.id, v.n);
      } catch {   }
      finally { v._reading = false; if (handle) try { await handle.close(); } catch {   } }
    })();
    await Promise.race([work, new Promise(r => { const tm = setTimeout(r, 5000); tm.unref?.(); })]);
  }
  follow(v) {
    try { v.watcher = this.fs.watch(v.file, { persistent: false }, () => this.more(v)); v.watcher.on?.('error', () => {}); } catch { v.watcher = null; }
    v.timer = setInterval(loopLag.named('timer:ThoughtsViewers.more', () => this.more(v)), 1000); v.timer.unref?.();
  }
}
