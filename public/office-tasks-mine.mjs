import { suggests } from './office-suggests.mjs';

const DAY = 24 * 3600 * 1000;
const clip = (t, n = 110) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const at = (i) => Date.parse(i.lastActivityAt || i.updatedAt) || 0;
const who = (i) => (i.assignee && i.assignee.name) || 'Staffmor';

export function standing(i, now) {
  if (i.state === 'needs-owner') return { key: 'you', word: 'Waiting on you' };
  if (i.state === 'failed') return { key: 'stopped', word: 'Stopped' };
  if (i.state === 'done') return { key: 'done', word: 'Done' };
  if (i.state === 'waiting-for-assistant') return { key: 'idle', word: 'Not started' };
  if (!i.running && now - at(i) >= DAY) return { key: 'quiet', word: 'Gone quiet' };
  return { key: 'working', word: 'Working' };
}
const ORDER = { you: 0, stopped: 1, quiet: 2, working: 3, idle: 4, done: 5 };

export function myTasks(overview, now) {
  if (!overview) return [];
  const seen = new Set(), out = [];
  for (const i of [...(overview.needsOwner || []), ...(overview.inProgress || []), ...(overview.results || [])]) {
    if (!i.byOwner || i.archived || seen.has(i.id)) continue;
    if ((i.state === 'done' || i.state === 'failed') && now - at(i) > 2 * DAY) continue;
    seen.add(i.id);
    out.push({ ...i, standing: standing(i, now) });
  }
  return out.sort((a, b) => ORDER[a.standing.key] - ORDER[b.standing.key] || at(b) - at(a));
}

export function suggestions({ overview, seats, now, canAsk, dismissed }) {
  const byId = new Map([...(overview?.needsOwner || []), ...(overview?.inProgress || []), ...(overview?.results || [])].map((i) => [i.id, i]));
  return suggests({ overview, seats, now, canAsk, dismissed }).map((s) => ({ ...s, item: s.itemId ? byId.get(s.itemId) : null, seat: s.seatId ? (seats || []).find((x) => x.id === s.seatId) : null }));
}

export function renderMyTasks(h, { mine, suggested, onOpen, onAnswer, onDm, onAsk, onClear, confirming = null, clearing = new Set(), onPoke = null, poked = new Set(), when, ofCould }) {
  const clear = (i) => onClear ? h('button', { type: 'button', class: confirming === i.id ? 'otm-clear is-confirm' : 'otm-clear', id: 'my-task-clear-' + i.id, disabled: clearing.has(i.id) ? true : null, 'aria-label': confirming === i.id ? 'Tap again to clear ' + clip(i.task || i.text, 60) : 'Clear ' + clip(i.task || i.text, 60), title: 'Clear', onclick: () => onClear(i) }, confirming === i.id ? 'Clear?' : '×') : null;
  const poke = (i) => !onPoke ? null : i.standing.key === 'done' ? h('span', { class: 'otm-poke-gap' }) : h('button', { type: 'button', class: poked.has(i.id) ? 'otm-poke is-poked' : 'otm-poke', id: 'my-task-poke-' + i.id, disabled: poked.has(i.id) ? true : null, 'aria-label': (poked.has(i.id) ? 'Poked ' : 'Poke ') + who(i) + ' about ' + clip(i.task || i.text, 60), title: poked.has(i.id) ? 'Poked' : 'Ask ' + who(i) + ' where it stands', onclick: () => onPoke(i) }, poked.has(i.id) ? 'Poked' : 'Poke');
  const row = (i) => h('div', { class: 'otp-row otm-row' + (onClear ? ' has-clear' : '') + (onPoke ? ' has-poke' : ''), 'data-standing': i.standing.key },
    h('div', { class: 'otp-row-main' }, h('button', { type: 'button', class: 'otp-task', id: 'my-task-' + i.id, title: clip(i.task || i.text, 400), onclick: () => onOpen(i) }, clip(i.task || i.text))),
    h('span', { class: 'otp-owner', title: when(i.lastActivityAt || i.updatedAt) }, h('i', { class: i.standing.key === 'working' ? 'otp-dot' : 'otp-dot idle' }), who(i) + ' · ' + i.standing.word), poke(i), clear(i));
  const act = (s) => s.act === 'answer' ? onAnswer(s.item) : s.act === 'open' ? onOpen(s.item) : s.act === 'dm' ? onDm(s.seat) : onAsk();
  return [
    h('section', { class: 'office-task-projects office-tasks-mine', 'aria-label': 'You asked' },
      h('section', { class: 'otp-section' }, h('h2', { class: 'otp-cap' }, 'You asked'),
        mine.length ? mine.map(row) : h('p', { class: 'otp-empty' }, 'Nothing you asked for is open.'))),
    ofCould(h, { choices: suggested.map((s) => ({ id: s.id, label: s.line, sub: s.sub || undefined, disabled: s.disabled, onclick: () => act(s) })) }),
  ];
}
