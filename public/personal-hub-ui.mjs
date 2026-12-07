import { seatHueOf } from './office-feed.mjs';

export const DEFAULT_STORES = ['Whole Foods', 'Wild Fork', "Trader Joe's", 'Costco', 'Target', 'Local Grocery', 'Other'];
export const DEFAULT_CATEGORIES = ['Produce', 'Dairy & Eggs', 'Meat & Protein', 'Kids & Snacks', 'Pantry', 'Household', 'Pets'];
export const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const ROLE_MATCHERS = {
  cooking: /\b(cook|cooking|food|chef|meal|recipe|kitchen|culinary)\b/i,
  nutrition: /\b(nutrition|nutritionist|macro|macros|diet|dietitian)\b/i,
  fitness: /\b(fitness|workout|trainer|strength|exercise|running|lifting|coach|athletic|gym|training|health)\b/i,
};

const SEAT_TONES = ['hue-3', 'hue-5', 'hue-2', 'hue-1', 'hue-4', 'hue-6', 'hue-7'];
const VOWELS = new Set(['a', 'e', 'i', 'o', 'u', 'y']);

export function isDismissed(item) {
  return item?.status === 'dismissed' || item?.status === 'archived';
}

export function cleanNote(s) {
  return String(s || '').trim().replace(/\.$/, '');
}

export function formatDueLabel(dateStr, timeStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return '';
  const mon = SHORT_MONTHS[Number(m[2]) - 1] || m[2];
  const datePart = `${mon} ${Number(m[3])}`;
  const tm = /^(\d{2}):(\d{2})/.exec(String(timeStr || '').trim());
  if (!tm) return datePart;
  const hh = Number(tm[1]);
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${datePart} · ${h12}:${tm[2]} ${hh >= 12 ? 'PM' : 'AM'}`;
}

export function parseIsoDateTime(iso) {
  const s = String(iso || '').trim();
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(s);
  if (!m) return { dueDate: '', dueTime: '' };
  return { dueDate: m[1] || '', dueTime: m[2] || '' };
}

export function fmtShortTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return (
    d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
    ' at ' +
    d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  );
}

export function formatTodayStamp(now = new Date()) {
  return `${SHORT_DAYS[now.getDay()]}, ${SHORT_MONTHS[now.getMonth()]} ${now.getDate()}`;
}

export function localYmd(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function phIcon(name, cls = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls ? 'ph-ico ' + cls : 'ph-ico');
  svg.setAttribute('aria-hidden', 'true');
  const paths = {
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    check: '<path d="M5 13l4 4L19 7"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2.1Z"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    pin: '<path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
    external: '<path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
    camera: '<path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13.5" r="3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    more: '<circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.2 11.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L21 7H6"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
    upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 20h16"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    receipt: '<path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V3Z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2"/>',
  };
  svg.innerHTML = paths[name] || paths.check;
  return svg;
}

export function selectField(h, attrs, options) {
  return h('div', { class: 'ph-select-wrap' },
    h('select', { ...attrs, class: 'ph-select' }, options),
    phIcon('chev', 'ph-select-chev'),
  );
}

export function findSpecialist(agents, kind) {
  const re = ROLE_MATCHERS[kind];
  if (!re) return null;
  return (agents || []).find((a) => re.test(`${a.job || ''} ${a.name || ''}`)) || null;
}

export function orderedAgentsFor(agents, domain = 'general') {
  const list = agents || [];
  if (list.length <= 1) return list;
  const groups =
    domain === 'food' || domain === 'meals' || domain === 'groceries'
      ? [ROLE_MATCHERS.cooking, ROLE_MATCHERS.nutrition, ROLE_MATCHERS.fitness]
      : domain === 'nutrition'
        ? [ROLE_MATCHERS.nutrition, ROLE_MATCHERS.fitness, ROLE_MATCHERS.cooking]
        : domain === 'fitness'
          ? [ROLE_MATCHERS.fitness, ROLE_MATCHERS.nutrition, ROLE_MATCHERS.cooking]
          : null;
  if (!groups) return list;
  const ordered = [];
  const seen = new Set();
  for (const re of groups) {
    for (const a of list) {
      if (!seen.has(a.id) && re.test(`${a.job || ''} ${a.name || ''}`)) {
        ordered.push(a);
        seen.add(a.id);
      }
    }
  }
  for (const a of list) {
    if (!seen.has(a.id)) ordered.push(a);
  }
  return ordered;
}

export function agentMonogram(agentOrName, allAgents = []) {
  const obj = typeof agentOrName === 'string' ? { name: agentOrName, job: '' } : (agentOrName || {});
  const name = String(obj.name || '').trim();
  const tone = seatHueOf(name) || 'hue-3';

  if (!name) return { label: 'A', tone };
  const clean = name.replace(/[^A-Za-z0-9]/g, '');
  const first = (clean[0] || name[0] || 'A').toUpperCase();

  const peers = (allAgents || []).filter((a) => String(a?.name || '').trim().toUpperCase().startsWith(first));
  const idx = peers.findIndex((a) => (obj.id && a.id === obj.id) || a.name === name);
  if (peers.length > 1 && idx > 0 && clean.length >= 2) {
    let second = clean[1].toLowerCase();
    for (let i = 1; i < clean.length; i += 1) {
      const ch = clean[i].toLowerCase();
      if (!VOWELS.has(ch)) {
        second = ch;
        break;
      }
    }
    return { label: first + second, tone };
  }
  return { label: first, tone };
}

export function renderAgentDot(h, agentOrName, allAgents = [], extraCls = '') {
  const { label, tone } = agentMonogram(agentOrName, allAgents);
  const cls = `ph-ag-dot is-seat-${tone}${extraCls ? ' ' + extraCls : ''}`;
  return h('span', { class: cls, 'data-seat-hue': tone, 'aria-hidden': 'true' }, label);
}

export function renderAgentChip(h, { agent, allAgents = [], label, quiet = false, disabled = false, onClick, ariaLabel, extraCls = '' }) {
  const cls = `ph-ag-chip${quiet ? ' is-quiet' : ''}${extraCls ? ' ' + extraCls : ''}`;
  return h('button', {
    type: 'button',
    class: cls,
    disabled,
    'aria-label': ariaLabel || label,
    onclick: onClick,
  }, renderAgentDot(h, agent, allAgents), h('span', null, label));
}

export function renderSupplyGauge(h, s) {
  const need = s.bucket === 'need';
  const low = s.bucket === 'low' || s.predictedLow;
  const totalPips = 6;
  let filled = 5;
  let tone = 'is-ok';
  let label = 'Stocked';
  if (need) {
    filled = 1;
    tone = 'is-need';
    label = 'Out';
  } else if (low) {
    filled = 2;
    tone = 'is-low';
    label = s.daysUntilLow != null && s.daysUntilLow <= 0 ? 'Due' : s.daysUntilLow === 1 ? 'Due 1d' : 'Low';
  } else if (s.cadenceDays && s.daysUntilLow != null) {
    const ratio = Math.max(0.3, Math.min(1, s.daysUntilLow / Math.max(1, s.cadenceDays)));
    filled = Math.max(3, Math.min(totalPips, Math.round(ratio * totalPips)));
    tone = 'is-ok';
    label = `${s.daysUntilLow}d left`;
  }
  return h('div', { class: 'ph-gauge-block', title: label },
    h('div', { class: 'ph-gauge', 'aria-hidden': 'true' },
      Array.from({ length: totalPips }, (_, i) => h('span', { class: 'ph-pip' + (i < filled ? ' ' + tone : '') })),
    ),
    h('span', { class: 'ph-gauge-lbl ' + tone }, label),
  );
}

export function renderQuietBar(h, { title, detail, action = null }) {
  return h('div', { class: 'ph-quiet-bar' },
    h('span', { class: 'ph-quiet-bar-text' },
      h('b', null, title),
      detail ? ` · ${detail}` : '',
    ),
    action,
  );
}

function summarizeProposalCounts(p) {
  const c = p.counts || {};
  const parts = [];
  if (c.items) parts.push(`${c.items} item${c.items === 1 ? '' : 's'}`);
  if (c.staples) parts.push(`${c.staples} grocer${c.staples === 1 ? 'y' : 'ies'}`);
  if (c.workouts) parts.push(`${c.workouts} workout${c.workouts === 1 ? '' : 's'}`);
  if (c.metrics) parts.push(`${c.metrics} metric day${c.metrics === 1 ? '' : 's'}`);
  if (c.hasNutrition) parts.push('macro targets');
  const items = Array.isArray(p.payload?.items) ? p.payload.items : [];
  const hasShared = items.some((i) => i.visibility === 'household') || (c.staples > 0);
  const hasPrivate = items.some((i) => i.visibility === 'private') || c.workouts > 0 || c.metrics > 0 || c.hasNutrition;
  const visNote = hasShared && !hasPrivate ? 'Shared with partner' : hasPrivate && !hasShared ? 'Private to you' : '';
  return [cleanNote(p.summary) || parts.join(' · '), visNote].filter(Boolean).join(' · ');
}

export function renderProposalBar(h, { proposals = [], allAgents = [], busyIds, showAll = false, onToggleAll, onApply, onDismiss, heroMode = false }) {
  if (!proposals.length) return null;
  const visible = heroMode ? [proposals[0]] : (showAll ? proposals : proposals.slice(0, 1));
  const extraCount = proposals.length - visible.length;

  const renderCard = (p) => {
    const busy = busyIds?.has(`prop:${p.id}`);
    const matchedAgent = (allAgents || []).find((a) => (p.sourceSeatId && a.id === p.sourceSeatId) || (p.sourceSeatName && a.name === p.sourceSeatName)) || { name: p.sourceSeatName || 'Assistant' };
    const seatName = p.sourceSeatName || matchedAgent.name || 'Assistant';
    const subLine = summarizeProposalCounts(p);

    if (heroMode) {
      return h('div', { class: 'ph-hero-obj', 'data-proposal-id': p.id },
        h('div', { class: 'ph-hero-kicker-row' },
          h('span', { class: 'ph-hero-kicker' },
            renderAgentDot(h, matchedAgent, allAgents),
            `${seatName} proposed`,
          ),
          proposals.length > 1 ? h('span', { class: 'ph-sec-meta' }, `+${proposals.length - 1} more waiting`) : null,
        ),
        h('div', null,
          h('h2', { class: 'ph-hero-title' }, p.title),
          subLine ? h('p', { class: 'ph-hero-sub' }, subLine) : null,
        ),
        h('div', { class: 'ph-hero-acts' },
          h('button', {
            type: 'button',
            class: 'ph-btn-primary',
            disabled: busy,
            onclick: () => onApply(p),
          }, busy ? 'Applying…' : 'Apply to Hub'),
          h('div', { class: 'ph-hero-sec-acts' },
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              disabled: busy,
              onclick: () => onDismiss(p),
            }, 'No action'),
          ),
        ),
      );
    }

    return h('div', { class: 'ph-proposal-bar', 'data-proposal-id': p.id },
      h('div', { class: 'ph-proposal-body' },
        renderAgentDot(h, matchedAgent, allAgents),
        h('div', { class: 'ph-proposal-copy' },
          h('p', { class: 'ph-proposal-title' },
            h('strong', null, `${seatName} proposed: `),
            p.title,
          ),
          subLine ? h('p', { class: 'ph-proposal-sub' }, subLine) : null,
        ),
      ),
      h('div', { class: 'ph-proposal-acts' },
        h('button', {
          type: 'button',
          class: 'ph-btn-apply',
          disabled: busy,
          onclick: () => onApply(p),
        }, busy ? 'Applying…' : 'Apply to Hub'),
        h('button', {
          type: 'button',
          class: 'ph-text-act is-muted',
          disabled: busy,
          onclick: () => onDismiss(p),
        }, 'No action'),
      ),
    );
  };

  if (heroMode) return renderCard(visible[0]);

  return h('div', { class: 'ph-proposal-stack' },
    visible.map(renderCard),
    extraCount > 0 || (showAll && proposals.length > 1)
      ? h('button', {
          type: 'button',
          class: 'ph-text-act is-muted ph-proposal-more',
          'aria-expanded': String(showAll),
          onclick: onToggleAll,
        }, showAll ? 'Show fewer proposals' : `+${extraCount} more proposal${extraCount === 1 ? '' : 's'} waiting`)
      : null,
  );
}

export function renderMacroSplitViz(h, { nutrition, fitnessAgent, cookingAgent, onSetTargets }) {
  const nut = nutrition || null;
  const hasMacros = Boolean(
    nut && (nut.calories != null || nut.proteinG != null || nut.carbsG != null || nut.fatG != null),
  );

  if (!hasMacros) {
    return h('div', { class: 'ph-macro-empty' },
      h('p', { class: 'ph-nutrition-focus' },
        fitnessAgent && cookingAgent
          ? `Set daily calories and macros — ${fitnessAgent.name} and ${cookingAgent.name} stay aligned automatically`
          : 'Set daily calories and macros — your training and kitchen stay aligned automatically',
      ),
      onSetTargets
        ? h('button', { type: 'button', class: 'ph-btn-quiet', onclick: onSetTargets }, 'Set targets')
        : null,
    );
  }

  const pG = nut.proteinG != null ? Number(nut.proteinG) : 0;
  const cG = nut.carbsG != null ? Number(nut.carbsG) : 0;
  const fG = nut.fatG != null ? Number(nut.fatG) : 0;
  const pKcal = pG * 4;
  const cKcal = cG * 4;
  const fKcal = fG * 9;
  const macroKcal = pKcal + cKcal + fKcal;
  const displayKcal = nut.calories != null ? Number(nut.calories) : (macroKcal || null);

  let pPct = 34;
  let cPct = 33;
  let fPct = 33;
  if (macroKcal > 0) {
    pPct = Math.round((pKcal / macroKcal) * 100);
    cPct = Math.round((cKcal / macroKcal) * 100);
    fPct = Math.max(0, 100 - pPct - cPct);
  }

  const barW = 300;
  const gap = 4;
  const usable = barW - gap * 2;
  const wP = Math.max(pPct > 0 ? 6 : 0, Math.round((pPct / 100) * usable));
  const wC = Math.max(cPct > 0 ? 6 : 0, Math.round((cPct / 100) * usable));
  const wF = Math.max(0, usable - wP - wC);

  const ns = 'http://www.w3.org/2000/svg';
  const barSvg = document.createElementNS(ns, 'svg');
  barSvg.setAttribute('viewBox', `0 0 ${barW} 10`);
  barSvg.setAttribute('preserveAspectRatio', 'none');
  barSvg.setAttribute('class', 'ph-macro-bar-svg');
  barSvg.setAttribute('role', 'img');
  barSvg.setAttribute('aria-label', `Macro split: ${pPct}% protein, ${cPct}% carbs, ${fPct}% fat`);

  const addSeg = (x, w, cls) => {
    if (w <= 0) return;
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', String(x));
    rect.setAttribute('y', '0');
    rect.setAttribute('width', String(w));
    rect.setAttribute('height', '10');
    rect.setAttribute('rx', '3');
    rect.setAttribute('class', cls);
    barSvg.appendChild(rect);
  };
  addSeg(0, wP, 'ph-macro-svg-p');
  addSeg(wP + gap, wC, 'ph-macro-svg-c');
  addSeg(wP + gap + wC + gap, wF, 'ph-macro-svg-f');

  const privBadgeText =
    fitnessAgent && cookingAgent
      ? `Private · ${fitnessAgent.name} → ${cookingAgent.name}`
      : 'Private';

  return h('div', { class: 'ph-macro-viz' },
    h('div', { class: 'ph-macro-top' },
      displayKcal != null
        ? h('div', { class: 'ph-macro-kcal' },
            displayKcal.toLocaleString(),
            h('small', null, 'kcal / day'),
          )
        : h('div', { class: 'ph-macro-kcal' }, 'Daily split'),
      h('span', { class: 'ph-priv-tag' }, phIcon('lock', 'is-sm'), privBadgeText),
    ),
    barSvg,
    h('div', { class: 'ph-macro-legend' },
      h('div', { class: 'ph-macro-leg-item' },
        h('span', { class: 'ph-macro-leg-head' }, h('span', { class: 'ph-macro-swatch is-p', 'aria-hidden': 'true' }), 'Protein'),
        h('span', { class: 'ph-macro-leg-val' }, nut.proteinG != null ? `${nut.proteinG}g` : '–', macroKcal > 0 ? h('span', null, `${pPct}%`) : null),
      ),
      h('div', { class: 'ph-macro-leg-item' },
        h('span', { class: 'ph-macro-leg-head' }, h('span', { class: 'ph-macro-swatch is-c', 'aria-hidden': 'true' }), 'Carbs'),
        h('span', { class: 'ph-macro-leg-val' }, nut.carbsG != null ? `${nut.carbsG}g` : '–', macroKcal > 0 ? h('span', null, `${cPct}%`) : null),
      ),
      h('div', { class: 'ph-macro-leg-item' },
        h('span', { class: 'ph-macro-leg-head' }, h('span', { class: 'ph-macro-swatch is-f', 'aria-hidden': 'true' }), 'Fat'),
        h('span', { class: 'ph-macro-leg-val' }, nut.fatG != null ? `${nut.fatG}g` : '–', macroKcal > 0 ? h('span', null, `${fPct}%`) : null),
      ),
    ),
  );
}

export function createNativeDialogController() {
  let activeDialog = null;
  let activeOnClose = null;

  function attachSafariFallback(dialog) {
    if (typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) return;
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e) && dialog.open) dialog.close();
      pressedOutside = false;
    });
  }

  function close() {
    const dlg = activeDialog;
    if (!dlg) return;
    if (dlg.open) dlg.close();
    else cleanup(dlg);
  }

  function cleanup(dlg) {
    if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
    if (activeDialog === dlg) {
      const cb = activeOnClose;
      activeDialog = null;
      activeOnClose = null;
      if (typeof cb === 'function') cb();
    }
  }

  function open({ titleId, content }) {
    if (activeDialog) {
      const prev = activeDialog;
      activeOnClose = null;
      activeDialog = null;
      if (prev.open) prev.close();
      if (prev.parentNode) prev.parentNode.removeChild(prev);
    }
    const dialog = document.createElement('dialog');
    dialog.className = 'ph-dialog-sheet';
    dialog.setAttribute('closedby', 'any');
    if (titleId) dialog.setAttribute('aria-labelledby', titleId);
    attachSafariFallback(dialog);
    if (content instanceof Node) dialog.appendChild(content);

    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
      cleanup(dialog);
    });

    document.body.appendChild(dialog);
    activeDialog = dialog;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return dialog;
  }

  function openManaged({ titleId, content, onClose }) {
    activeOnClose = onClose || null;
    return open({ titleId, content });
  }

  function refresh(content) {
    if (!activeDialog || !activeDialog.open) return;
    activeDialog.replaceChildren(content);
  }

  function isOpen() {
    return Boolean(activeDialog && activeDialog.open);
  }

  return { open: openManaged, refresh, close, isOpen };
}

export function renderReceiptModalContent(h, { form, busy, stores = DEFAULT_STORES, onChange, onSubmit, onCancel }) {
  const titleId = 'ph-receipt-dialog-title';
  const storeId = 'ph-receipt-store';
  const textId = 'ph-receipt-text';
  const unknownId = 'ph-receipt-add-unknown';

  return h('form', { class: 'ph-dialog-form', onsubmit: onSubmit },
    h('div', { class: 'ph-grabber', 'aria-hidden': 'true' }),
    h('div', { class: 'ph-drawer-head' },
      h('h1', { id: titleId, class: 'ph-drawer-title' }, 'Paste grocery receipt'),
      h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: onCancel }, 'Close'),
    ),
    h('p', { class: 'ph-privacy-hint' }, 'Paste Whole Foods, Amazon Fresh, or grocery order text. Matched staples mark stocked today and recalibrate burn cadence.'),
    h('div', { class: 'ph-fields' },
      h('div', { class: 'ph-field-group is-wide' },
        h('label', { class: 'ph-field-label', for: storeId }, 'Store'),
        selectField(h, {
          id: storeId,
          name: 'store',
          value: form.store || 'Whole Foods',
          onchange: (e) => onChange('store', e.target.value),
        }, stores.map((s) => h('option', { value: s }, s))),
      ),
      h('div', { class: 'ph-field-group is-wide' },
        h('label', { class: 'ph-field-label', for: textId }, 'Receipt or order items'),
        h('textarea', {
          id: textId,
          name: 'text',
          class: 'ph-input ph-textarea is-wide',
          rows: 6,
          required: true,
          autofocus: true,
          placeholder: '2x Organic Plain Greek Yogurt 32 oz $11.98\nOrganic Whole Milk 1 gal $6.49\nHoneycrisp Apples 6 ct $8.94',
          value: form.text || '',
          oninput: (e) => onChange('text', e.target.value),
        }),
      ),
      h('label', { class: 'ph-check-row is-wide', for: unknownId },
        h('input', {
          id: unknownId,
          name: 'addUnknown',
          type: 'checkbox',
          checked: Boolean(form.addUnknown),
          onchange: (e) => onChange('addUnknown', Boolean(e.target.checked)),
        }),
        h('span', null, 'Add unmatched items as stocked staples'),
      ),
    ),
    h('div', { class: 'ph-drawer-foot' },
      h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: onCancel }, 'Cancel'),
      h('button', { type: 'submit', class: 'ph-btn-primary', disabled: busy }, busy ? 'Updating pantry…' : 'Apply receipt'),
    ),
  );
}
