import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { streamText } from './agent-streams.mjs';
import { stepTarget } from './step-target.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOOL = /^[A-Za-z0-9_.:-]{1,80}$/;
const when = v => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : null);
const toolName = v => (typeof v === 'string' && TOOL.test(v) ? v : 'tool');
const toolLine = (at, name, input) => { const tool = toolName(name), st = stepTarget(tool, input); return { kind: 'tool', at, tool, ...(st.target ? { target: st.target } : {}), ...(st.detail ? { detail: st.detail } : {}) }; };

function exactFile(dirPath, realRoot, name) {
  let realDir;
  try { realDir = fs.realpathSync(dirPath); } catch { return null; }
  if (!realDir.startsWith(realRoot + path.sep) && realDir !== realRoot) return null;
  let dst;
  try { dst = fs.statSync(dirPath); } catch { return null; }
  if (!dst.isDirectory()) return null;
  const file = path.join(dirPath, name);
  let st;
  try { st = fs.lstatSync(file); } catch { return null; }
  if (!st.isFile() || st.isSymbolicLink()) return null;
  let real;
  try { real = fs.realpathSync(file); } catch { return null; }
  if (path.dirname(real) !== realDir || path.basename(real) !== name) return null;
  return { file: real, mtimeMs: st.mtimeMs };
}

export function findCodexLog(threadId, root = path.join(os.homedir(), '.codex', 'sessions')) {
  if (typeof threadId !== 'string' || !UUID.test(threadId)) return { state: 'refused' };
  let realRoot;
  try { realRoot = fs.realpathSync(root); } catch { return { state: 'not-here' }; }
  const suffix = '-' + threadId.toLowerCase() + '.jsonl';
  let best = null;
  const walk = (dir, depth) => {
    let dirs;
    try { dirs = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of dirs) {
      if (d.name.startsWith('.') || d.name.includes('/')) continue;
      const p = path.join(dir, d.name);
      if (depth < 3) { let st; try { st = fs.statSync(p); } catch { continue; } if (st.isDirectory()) walk(p, depth + 1); continue; }
      if (!d.name.startsWith('rollout-') || !d.name.toLowerCase().endsWith(suffix)) continue;
      const got = exactFile(dir, realRoot, d.name);
      if (got && (!best || got.mtimeMs > best.mtimeMs)) best = got;
    }
  };
  walk(realRoot, 0);
  return best ? { state: 'found', file: best.file } : { state: 'not-here' };
}

export function findMuseLog(sessionId, root = path.join(os.homedir(), '.local', 'share', 'customcli', 'sessions')) {
  if (typeof sessionId !== 'string' || !UUID.test(sessionId)) return { state: 'refused' };
  let realRoot;
  try { realRoot = fs.realpathSync(root); } catch { return { state: 'not-here' }; }
  let best = null;
  const walk = (dir, depth) => {
    let dirs;
    try { dirs = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of dirs) {
      if (d.name.startsWith('.') || d.name.includes('/')) continue;
      const p = path.join(dir, d.name);
      if (depth < 3) { let st; try { st = fs.statSync(p); } catch { continue; } if (st.isDirectory()) walk(p, depth + 1); continue; }
      if (d.name !== sessionId) continue;
      const got = exactFile(p, realRoot, 'session.jsonl');
      if (got && (!best || got.mtimeMs > best.mtimeMs)) best = got;
    }
  };
  walk(realRoot, 0);
  return best ? { state: 'found', file: best.file } : { state: 'not-here' };
}

export function projectCodexRecord(raw) {
  let r;
  try { r = JSON.parse(raw); } catch { return null; }
  if (!r || typeof r !== 'object') return null;
  const at = when(r.timestamp);
  const p = r.payload;
  if (!p || typeof p !== 'object') return null;
  if (r.type === 'response_item' && p.type === 'function_call') {
    return [toolLine(at, p.name, p.arguments)];
  }
  if(r.type==='response_item' && p.type==='custom_tool_call')return p.name==='exec'?null:[toolLine(at, p.name, p.input)];
  if(r.type==='response_item' && p.type==='function_call_output')return [{kind:'result',at,ok:true}];
  if(r.type==='response_item' && p.type==='message' && p.role==='assistant') {
    const text=streamText((p.content||[]).filter(b=>b?.type==='output_text'&&typeof b.text==='string').map(b=>b.text).join('\n'));
    return text.trim()?[{kind:'text',at,text}]:null;
  }
  if(r.type==='response_item' && p.type==='reasoning') {
    const text=streamText((p.summary||[]).filter(b=>b?.type==='summary_text'&&typeof b.text==='string').map(b=>b.text).join('\n'));
    return [{kind:'thinking',at,text:text.trim()?text:null}];
  }
  if (r.type !== 'event_msg' || p.type !== 'item_completed') return null;
  const item = p.item;
  if (!item || typeof item !== 'object') return null;
  if (item.type === 'AgentMessage') {
    const parts = Array.isArray(item.content) ? item.content.filter(b => b && b.type === 'text' && typeof b.text === 'string').map(b => b.text) : [];
    const text = streamText(parts.join('\n'));
    return text.trim() ? [{ kind: 'text', at, text }] : null;
  }
  if (item.type === 'Reasoning') {
    const text = typeof item.summary_text === 'string' ? streamText(item.summary_text) : '';
    return [text.trim() ? { kind: 'thinking', at, text } : { kind: 'thinking', at, text: null }];
  }
  const TOOLS = { CommandExecution: 'command', FileChange: 'file-change', McpToolCall: null, CollabAgentToolCall: 'collab', CustomToolCall: null };
  if (Object.prototype.hasOwnProperty.call(TOOLS, item.type)) {
    const name = TOOLS[item.type] || toolName(item.tool);
    const out = [{ ...toolLine(at, name, item.command ?? item.arguments ?? item.input ?? (Array.isArray(item.changes) ? item.changes.map(c => c && c.path).filter(Boolean).join(' ') : undefined)), tool: name }];
    if (item.status === 'completed' || item.status === 'failed') {
      out.push({ kind: 'result', at, ok: item.status === 'completed' && (item.exit_code == null || item.exit_code === 0) });
    }
    return out;
  }
  return null;
}

export function projectMuseRecord(raw) {
  let r;
  try { r = JSON.parse(raw); } catch { return null; }
  if (!r || typeof r !== 'object' || r.record_type !== 'event') return null;
  const ev = r.payload && typeof r.payload === 'object' ? r.payload.event : null;
  if (!ev || typeof ev !== 'object') return null;
  const at = Number.isFinite(r.recorded_at) ? new Date(Math.floor(r.recorded_at / 1000)).toISOString() : null;
  if (ev.kind === 'assistant_message_committed' && typeof ev.text === 'string') {
    const text = streamText(ev.text);
    return text.trim() ? [{ kind: 'text', at, text }] : null;
  }
  if (ev.kind === 'reasoning_committed') {
    const text = typeof ev.text === 'string' ? streamText(ev.text) : '';
    return [text.trim() ? { kind: 'thinking', at, text } : { kind: 'thinking', at, text: null }];
  }
  if (ev.kind === 'assistant_tool_calls_committed' && Array.isArray(ev.tool_calls)) {
    const out = ev.tool_calls.filter(t => t && typeof t === 'object').map(t => toolLine(at, t.name, t.arguments ?? t.input ?? t.args));
    return out.length ? out : null;
  }
  return null;
}

export function turnStartCodexRecord(raw) {
  let r;
  try { r = JSON.parse(raw); } catch { return null; }
  if (!r || typeof r !== 'object') return null;
  const p = r.payload && typeof r.payload === 'object' ? r.payload : null;
  if (r.type === 'turn_context') {
    const at = when(r.timestamp);
    return at ? { at, key: typeof p?.turn_id === 'string' && p.turn_id ? p.turn_id : null } : null;
  }
  if (r.type === 'event_msg' && (p?.type === 'task_complete' || p?.type === 'turn_aborted')) return { end: true };
  return null;
}

export function turnStartMuseRecord(raw) {
  let r;
  try { r = JSON.parse(raw); } catch { return null; }
  if (!r || typeof r !== 'object' || r.record_type !== 'event') return null;
  const ev = r.payload && typeof r.payload === 'object' ? r.payload.event : null;
  if (!ev || typeof ev !== 'object') return null;
  if (ev.kind === 'terminal') return { end: true };
  const at = Number.isFinite(r.recorded_at) ? new Date(Math.floor(r.recorded_at / 1000)).toISOString() : null;
  if (!at) return null;
  if (ev.kind === 'started') return { at, key: typeof r.payload.run_id === 'string' && r.payload.run_id ? r.payload.run_id : 'run:' + at };
  if (ev.kind === 'model_request_configured') return { at, fallback: true };
  return null;
}

export function readLogBindings(bridgeDir = path.join(os.homedir(), '.local', 'share', 'staffmor', 'office', 'bridge')) {
  const out = new Map();
  try {
    const owned = JSON.parse(fs.readFileSync(path.join(bridgeDir, 'owned.json'), 'utf8'));
    for (const [seatId, s] of Object.entries(owned.sessions || {})) {
      if (s && typeof s.threadId === 'string') out.set(seatId, { kind: 'codex', threadId: s.threadId });
    }
  } catch {   }
  try {
    const conn = JSON.parse(fs.readFileSync(path.join(bridgeDir, 'connector-seats.json'), 'utf8'));
    for (const [seatId, s] of Object.entries(conn.seats || {})) {
      if (s && typeof s.sessionId === 'string') out.set(seatId, { kind: 'customcli', sessionId: s.sessionId });
    }
  } catch {   }
  return out;
}
