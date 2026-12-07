import { stepTarget } from './step-target.mjs';
const streamText = (t) => String(t ?? '').replace(/\bBearer\s+\S+/gi, 'Bearer [omitted]').replace(/\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,})/g, '[redacted]').slice(0, 8000);

const when = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : null);
const clean = (t) => streamText(String(t ?? '')).trim();
const parseInput = (v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return v; } };
function tasksOf(input) {
  const v = parseInput(input); if (!v || typeof v !== 'object') return null;
  const list = Array.isArray(v.todos) ? v.todos : Array.isArray(v.plan) ? v.plan : Array.isArray(v.steps) ? v.steps : null;
  if (!list) return null;
  const out = list.map((t) => ({ text: clean(typeof t === 'string' ? t : t.content || t.activeForm || t.title || t.text || t.step || ''), status: typeof t === 'object' && t ? String(t.status || (t.completed ? 'completed' : 'pending')) : 'pending' })).filter((t) => t.text);
  return out.length ? out : null;
}
function step(name, input, at, ok = null) {
  const st = stepTarget(name, parseInput(input));
  return { name, ...(st.target ? { target: st.target } : {}), ...(st.detail ? { detail: st.detail } : {}), ok, at };
}
export function collapseLabel(steps) {
  if (!steps?.length) return null;
  const failed = steps.filter((s) => s.ok === false).length;
  return 'Ran ' + steps.length + (steps.length === 1 ? ' step' : ' steps') + (failed ? ' (' + failed + ' failed)' : '');
}
function frame(runtime, key, at, user = '') {
  return { runtime, key, at, user, narration: [], steps: [], tasks: null, done: false, stopped: null };
}
function finish(frames) {
  frames.forEach((f, i) => { if (i < frames.length - 1) f.done = true; });
  return frames;
}

export function projectClaudeLines(lines) {
  const frames = []; let cur = null;
  for (const raw of lines) {
    let r; try { r = JSON.parse(raw); } catch { continue; }
    if (!r || r.isSidechain) continue;
    const at = when(r.timestamp);
    if (r.type === 'user' && r.turnOrigin === 'human') {
      const c = r.message?.content;
      const text = typeof c === 'string' ? clean(c) : clean((Array.isArray(c) ? c.filter((b) => b?.type === 'text').map((b) => b.text).join('\n') : ''));
      cur = frame('claude', String(r.promptId || r.uuid || frames.length), at, text); frames.push(cur); continue;
    }
    if (r.type === 'user') {
      const c = Array.isArray(r.message?.content) ? r.message.content : [];
      for (const b of c) if (cur && b?.type === 'tool_result') { const s = [...cur.steps].reverse().find((x) => x.ok === null); if (s) s.ok = b.is_error !== true; }
      continue;
    }
    if (r.type !== 'assistant' || !cur) continue;
    for (const b of Array.isArray(r.message?.content) ? r.message.content : []) {
      if (!b || typeof b !== 'object') continue;
      if (b.type === 'text' && clean(b.text)) cur.narration.push({ kind: 'text', text: clean(b.text), at });
      else if (b.type === 'thinking') cur.narration.push({ kind: 'thinking', text: clean(b.thinking) || null, at });
      else if (b.type === 'tool_use') { const t = tasksOf(b.input); if (t) cur.tasks = t; cur.steps.push(step(String(b.name || 'tool').slice(0, 80), b.input, at)); }
    }
  }
  return finish(frames);
}

export function projectCodexLines(lines) {
  const frames = []; let cur = null;
  const ensure = (at, key) => { if (!cur) { cur = frame('codex', key || String(frames.length), at); frames.push(cur); } return cur; };
  for (const raw of lines) {
    let r; try { r = JSON.parse(raw); } catch { continue; }
    if (!r || typeof r !== 'object') continue;
    const at = when(r.timestamp); const p = r.payload; if (!p || typeof p !== 'object') continue;
    if (r.type === 'turn_context' || (r.type === 'event_msg' && p.type === 'task_started')) { cur = frame('codex', String(p.turn_id || frames.length), at); frames.push(cur); continue; }
    if (r.type === 'event_msg' && (p.type === 'task_complete' || p.type === 'turn_aborted')) { ensure(at); cur.done = true; if (p.type === 'turn_aborted') cur.stopped = '[Stopped by an interrupt: the run was stopped before it finished.]'; cur = null; continue; }
    ensure(at);
    if (r.type === 'response_item' && p.type === 'function_call') {
      const t = tasksOf(p.arguments); if (t) { cur.tasks = t; continue; }
      if (p.name !== 'exec') cur.steps.push(step(String(p.name || 'tool'), p.arguments, at));
    } else if (r.type === 'response_item' && p.type === 'custom_tool_call') {
      if (p.name !== 'exec') cur.steps.push(step(String(p.name || 'tool'), p.input, at, p.status === 'failed' ? false : p.status === 'completed' ? true : null));
    } else if (r.type === 'response_item' && p.type === 'function_call_output') {
      const s = [...cur.steps].reverse().find((x) => x.ok === null); if (s) s.ok = true;
    } else if (r.type === 'response_item' && p.type === 'message' && p.role === 'assistant') {
      const text = clean((p.content || []).filter((b) => b?.type === 'output_text').map((b) => b.text).join('\n')); if (text) cur.narration.push({ kind: 'text', text, at });
    } else if (r.type === 'response_item' && p.type === 'reasoning') {
      const text = clean((p.summary || []).filter((b) => b?.type === 'summary_text').map((b) => b.text).join('\n'));
      cur.narration.push({ kind: 'thinking', text: text || null, at });
    } else if (r.type === 'event_msg' && p.type === 'item_completed' && p.item) {
      const item = p.item;
      if (item.type === 'CommandExecution') cur.steps.push(step('command', item.command ?? item.cmd, at, item.status === 'failed' || (item.exit_code != null && item.exit_code !== 0) ? false : item.status === 'completed' ? true : null));
      else if (item.type === 'FileChange') cur.steps.push(step('file-change', (Array.isArray(item.changes) ? item.changes : []).map((c) => c?.path).filter(Boolean).join(' '), at, item.status === 'failed' ? false : item.status === 'completed' ? true : null));
      else if (item.type === 'McpToolCall') cur.steps.push(step(String(item.tool || 'tool'), item.arguments ?? item.input, at, item.status === 'failed' ? false : item.status === 'completed' ? true : null));
      else if (item.type === 'AgentMessage') { const text = clean((Array.isArray(item.content) ? item.content : []).filter((b) => b?.type === 'text').map((b) => b.text).join('\n')); if (text) cur.narration.push({ kind: 'text', text, at }); }
      else if (item.type === 'Reasoning') cur.narration.push({ kind: 'thinking', text: clean(item.summary_text) || null, at });
    }
  }
  return finish(frames);
}

export function projectMuseLines(lines) {
  const frames = []; let cur = null;
  const ensure = (at, key) => { if (!cur) { cur = frame('customcli', key || String(frames.length), at); frames.push(cur); } return cur; };
  for (const raw of lines) {
    let r; try { r = JSON.parse(raw); } catch { continue; }
    if (!r || r.record_type !== 'event') continue;
    const ev = r.payload?.event; if (!ev || typeof ev !== 'object') continue;
    const at = Number.isFinite(r.recorded_at) ? new Date(Math.floor(r.recorded_at / 1000)).toISOString() : null;
    if (ev.kind === 'started') { cur = frame('customcli', String(r.payload?.run_id || frames.length), at); frames.push(cur); continue; }
    if (ev.kind === 'terminal') { ensure(at); cur.done = true; cur = null; continue; }
    ensure(at, String(r.payload?.run_id || frames.length));
    if (ev.kind === 'assistant_message_committed' && clean(ev.text)) cur.narration.push({ kind: 'text', text: clean(ev.text), at });
    else if (ev.kind === 'reasoning_committed') cur.narration.push({ kind: 'thinking', text: clean(ev.text) || null, at });
    else if (ev.kind === 'assistant_tool_calls_committed' && Array.isArray(ev.tool_calls)) {
      for (const t of ev.tool_calls) {
        if (!t || typeof t !== 'object') continue;
        const input = t.arguments ?? t.input ?? t.args;
        const tasks = tasksOf(input); if (tasks) cur.tasks = tasks;
        cur.steps.push(step(String(t.name || 'tool').slice(0, 80), input, at));
      }
    }
  }
  return finish(frames);
}

export function projectAgyLines(lines) {
  const frames = []; let cur = frame('agy', '0', null); frames.push(cur);
  for (const raw of lines) {
    let r; try { r = JSON.parse(raw); } catch { continue; }
    if (!r || typeof r !== 'object') continue;
    const body = r[r.event] && typeof r[r.event] === 'object' ? r[r.event] : r;
    const kind = String(r.event || r.type || body.kind || '');
    const at = when(r.timestamp) || when(body.timestamp);
    if (r.event === 'result') { const text = clean(r.result?.response); if (text) cur.narration.push({ kind: 'text', text, at }); cur.done = true; continue; }
    if (body.step_type === 'tool' || /tool|function|command|edit/i.test(kind)) {
      const name = String(body.tool_name || body.name || body.tool || body.toolName || 'tool').slice(0, 80);
      const rawIn = body.tool_info?.parameters ?? body.input ?? body.arguments ?? body.args ?? body.command;
      const input = rawIn && typeof rawIn === 'object' ? Object.fromEntries(Object.entries(rawIn).map(([k, v]) => [k.toLowerCase() === 'path' ? 'path' : k, v])) : rawIn;
      const t = tasksOf(input); if (t) cur.tasks = t;
      cur.steps.push(step(name, input, at, body.state === 'DONE' || body.status === 'completed' ? true : body.status === 'failed' ? false : null));
    } else if (/reason|think/i.test(kind)) cur.narration.push({ kind: 'thinking', text: clean(body.text || body.summary) || null, at });
    else if (/text|message|response/i.test(kind)) { const text = clean(body.text || body.response || body.content); if (text) cur.narration.push({ kind: 'text', text, at }); }
  }
  return finish(frames);
}

export const PROJECTORS = { claude: projectClaudeLines, codex: projectCodexLines, customcli: projectMuseLines, agy: projectAgyLines };
export function cardParts(f) {
  return {
    narration: f.narration.filter((n) => n.text).length, thinking: f.narration.filter((n) => n.kind === 'thinking').length,
    steps: f.steps.length, stepsWithTarget: f.steps.filter((s) => s.target).length, stepsWithDetail: f.steps.filter((s) => s.detail).length,
    collapse: collapseLabel(f.steps), tasks: f.tasks ? f.tasks.length : 0, timerAt: f.at || null, done: f.done, stopped: f.stopped || null,
  };
}
