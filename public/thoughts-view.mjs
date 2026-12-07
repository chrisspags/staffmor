
function rows(lines) {
  const out = [];
  for (const l of lines) {
    if (l.kind === 'result') {
      const t = out.findLast(r => r.kind === 'tool' && r.ok === undefined);
      if (t) { t.ok = l.ok; continue; }
    }
    if (l.kind === 'thinking' && !l.text && out.at(-1)?.kind === 'thinking' && !out.at(-1).text) continue;
    if (['text', 'thinking', 'tool', 'result'].includes(l.kind)) out.push({ ...l });
  }
  return out;
}
const said = l => (l.kind === 'text' || l.kind === 'thinking') && Boolean(l.text);
function stepRow(h, l, key, shown, onToggle) {
  if (l.kind !== 'tool') return h('p', { class: 'th-tool' + (l.ok === false ? ' is-failed' : ''), 'data-n': l.n }, 'A tool');
  const how = l.ok === undefined ? null : h('span', { class: 'th-how' }, l.ok ? 'done' : 'failed');
  const head = [h('b', null, l.tool), l.target ? h('span', { class: 'th-target' }, ' · ' + l.target) : null, how];
  if (!l.detail) return h('p', { class: 'th-tool' + (l.ok === false ? ' is-failed' : ''), 'data-n': l.n }, head);
  const k = key + ':d' + l.n;
  return h('details', { class: 'th-tool th-tool-more' + (l.ok === false ? ' is-failed' : ''), 'data-n': l.n, ...toggle(k, shown(k), onToggle) },
    h('summary', null, head), h('pre', { class: 'th-detail' }, l.detail));
}
function stepGroup(h, run, key, shown, onToggle) {
  const failed = run.filter(l => l.ok === false).length;
  return h('details', { class: 'th-steps' + (failed ? ' has-failed' : ''), ...toggle(key, shown(key), onToggle) },
    h('summary', null, 'Ran ' + run.length + (run.length === 1 ? ' step' : ' steps') + (failed ? ' (' + failed + ' failed)' : '')),
    run.map(l => stepRow(h, l, key, shown, onToggle)));
}
function body(h, list, key, shown, onToggle, say, bodyClass) {
  const out = []; let run = [];
  const flush = () => { if (run.length) out.push(stepGroup(h, run, key + ':s' + out.length, shown, onToggle)); run = []; };
  for (const l of list) {
    if (said(l)) { flush(); out.push(say ? say(l) : h('p', { class: 'th-said', 'data-n': l.n }, l.text)); }
    else if (l.kind === 'tool' || l.kind === 'result') run.push(l);
  }
  flush();
  return h('div', { class: 'th-body' + (bodyClass ? ' ' + bodyClass : '') }, out);
}
function words(l) {
  if (!l) return '';
  if (l.kind === 'tool') return l.tool + (l.target ? ' · ' + l.target : '');
  if (l.kind === 'result') return 'A tool';
  if (!l.text) return 'Thinking…';
  const w = l.text.replace(/\s+/g, ' ').trim().split(' ');
  return w.length > 7 ? w.slice(0, 7).join(' ') + '…' : w.join(' ');
}
export function elapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return s + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm ' + (s % 60) + 's';
  return Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm';
}
const toggle = (key, open, onToggle) => ({ 'data-th-key': key, open: open ? true : null, ontoggle: e => onToggle(key, e.currentTarget.open) });

const closedByDefault = () => false;
export function ofThoughtProcess(h, { key, lines, shown = closedByDefault, onToggle, say, bodyClass, tasks = null, stopped = null }) {
  const list = rows(lines).filter(l => said(l) || l.kind === 'tool' || l.kind === 'result');
  if (!list.length && !tasks && !stopped) return null;
  const kids = [body(h, list, key, shown, onToggle, say, bodyClass)];
  if (tasks && tasks.length) kids.push(h('ul', { class: 'th-tasks' }, tasks.map(t => h('li', { class: 'th-task is-' + (t.status || 'pending') }, t.text))));
  if (stopped) kids.push(h('p', { class: 'th-stopped', role: 'status' }, stopped));
  return h('div', { class: 'th-turn' }, kids);
}

export function ofThoughtStep(h, { key, lines, since, now = Date.now(), shown = closedByDefault, onToggle, say, bodyClass }) {
  const list = rows(lines), newest = list.at(-1);
  const t = Date.parse(since || '');
  const time = Number.isFinite(t) ? h('time', { class: 'th-since', datetime: new Date(t).toISOString(), 'data-th-since': new Date(t).toISOString() }, elapsed(now - t)) : null;
  const dots = h('span', { class: 'th-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
  if (!newest) return h('div', { class: 'th-step', role: 'status' }, h('div', { class: 'th-now' }, dots, time));
  return h('div', { class: 'th-step' }, body(h, list, key, shown, onToggle, say, bodyClass),
    h('div', { class: 'th-now', role: 'status' }, dots, h('span', { class: 'th-word' }, words(newest)), time));
}
