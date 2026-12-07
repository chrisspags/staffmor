const SECRET = /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|(?:api[_-]?key|access[_-]?token|password|passwd|secret)\s*[:=]\s*\S+)/gi;
export function redactDesktopText(text) {
  return String(text ?? '').replace(SECRET, '[redacted]');
}
const clean = (t) => redactDesktopText(String(t ?? '').replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim());
const when = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : null);
function textOf(content) {
  if (typeof content === 'string') return clean(content);
  if (!Array.isArray(content)) return '';
  return clean(content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n'));
}
function todosOf(name, input) {
  if (!input || typeof input !== 'object') return null;
  const list = Array.isArray(input.todos) ? input.todos : Array.isArray(input.plan) ? input.plan : Array.isArray(input.steps) ? input.steps : null;
  if (!list) return null;
  return list.map((t) => ({ text: clean(typeof t === 'string' ? t : t.content || t.activeForm || t.title || t.text || ''), status: typeof t === 'object' && t ? String(t.status || (t.completed ? 'completed' : 'pending')) : 'pending' })).filter((t) => t.text);
}
export function projectDesktop(lines, { seatId = null, sessionId = null, now = Date.now() } = {}) {
  const turns = [];
  let cur = null;
  const allTasks = [];
  for (const raw of lines) {
    let r; try { r = JSON.parse(raw); } catch { continue; }
    if (!r || r.isSidechain) continue;
    const at = when(r.timestamp);
    if (r.type === 'user' && r.turnOrigin === 'human') {
      const text = textOf(r.message && r.message.content);
      cur = { key: String(r.promptId || r.uuid || turns.length), at, user: text, replies: [], narration: [], steps: [], tasks: null, done: false };
      turns.push(cur);
      continue;
    }
    if (r.type === 'user') {
      const content = r.message && Array.isArray(r.message.content) ? r.message.content : [];
      for (const b of content) if (cur && b && b.type === 'tool_result') { const s = [...cur.steps].reverse().find((x) => x.open); if (s) { s.open = false; s.ok = b.is_error !== true; } }
      continue;
    }
    if (r.type !== 'assistant' || !cur) continue;
    const content = r.message && Array.isArray(r.message.content) ? r.message.content : [];
    for (const b of content) {
      if (!b || typeof b !== 'object') continue;
      if (b.type === 'text' && typeof b.text === 'string') { const t = clean(b.text); if (t) { cur.narration.push(t); cur.replies.push(t); } }
      else if (b.type === 'tool_use') {
        const name = typeof b.name === 'string' ? b.name.slice(0, 80) : 'tool';
        const todos = todosOf(name, b.input);
        if (todos) { cur.tasks = todos; allTasks.splice(0, allTasks.length, ...todos); }
        cur.steps.push({ name, label: stepLabel(name, b.input), open: true, ok: null, at });
      }
    }
  }
  for (const t of turns) {
    t.done = turns.indexOf(t) < turns.length - 1;
  }
  const last = turns[turns.length - 1] || null;
  const liveStep = last && !last.done ? [...last.steps].reverse().find((s) => s.open) || null : null;
  const view = { seatId, sessionId, at: new Date(now).toISOString(), turns: turns.slice(-60).map((t) => ({ key: t.key, at: t.at, user: t.user, replies: t.replies, narration: t.narration, steps: t.steps.map((s) => ({ name: s.name, label: s.label, ok: s.ok, at: s.at })), tasks: t.tasks, done: t.done })), tasks: allTasks, live: liveStep && last ? { label: liveStep.label, name: liveStep.name, since: liveStep.at || last.at, turnAt: last.at } : null };
  const mirror = [];
  for (const t of turns) {
    if (t.user) mirror.push({ turnKey: t.key, role: 'owner', text: t.user, at: t.at });
    const reply = t.replies[t.replies.length - 1];
    if (t.done && reply) mirror.push({ turnKey: t.key, role: 'seat', text: reply, at: t.at });
  }
  return { view, mirror };
}
function stepLabel(name, input) {
  const file = input && typeof input === 'object' ? String(input.file_path || input.path || input.command || '').replace(/\s+/g, ' ').slice(0, 60) : '';
  return file ? name + ' ' + file : name;
}
export function collapseSteps(steps) {
  if (!steps || !steps.length) return null;
  const failed = steps.filter((s) => s.ok === false).length;
  return { count: steps.length, failed, label: 'Ran ' + steps.length + (steps.length === 1 ? ' step' : ' steps') + (failed ? ' (' + failed + ' failed)' : '') };
}
