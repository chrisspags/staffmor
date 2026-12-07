const cx = (...a) => a.filter(Boolean).join(' ');

function shortWhen(ts) {
  if (!ts) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(ts));
  if (!m) return String(ts).slice(0, 16);
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  if (Number.isNaN(d.getTime())) return String(ts).slice(0, 16);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const clock = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return sameDay ? clock : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + clock;
}

function landForm(h, item, { landingState, onLandCancel, onLandSubmit, idp }) {
  const busy = Boolean(landingState && landingState.busy);
  const err = landingState && landingState.error ? landingState.error : '';
  return h('form', {
    class: 'of-pc-land-form',
    id: idp + '-land-form',
    onsubmit: (e) => {
      e.preventDefault();
      if (busy || !onLandSubmit) return;
      const fd = new FormData(e.currentTarget);
      onLandSubmit({
        key: item.key,
        into: String(fd.get('into') || 'skill').trim(),
        ref: String(fd.get('ref') || '').trim(),
      });
    },
  },
  h('div', { class: 'of-pc-land-row' },
    h('label', { class: 'of-pc-field' },
      h('span', null, 'Landed into'),
      h('select', { name: 'into', value: 'skill', disabled: busy || null },
        h('option', { value: 'skill' }, 'Skill'),
        h('option', { value: 'tool' }, 'Tool fix'),
        h('option', { value: 'rule' }, 'Rule'),
        h('option', { value: 'test' }, 'Test'),
        h('option', { value: 'fix' }, 'Code fix'))),
    h('label', { class: 'of-pc-field is-grow' },
      h('span', null, 'Commit, skill, or test ref'),
      h('input', { type: 'text', name: 'ref', required: true, maxLength: 400, placeholder: 'e.g. ag_route.py commit 9f2a1c or team-release-handoff step 4', disabled: busy || null }))),
  err ? h('p', { class: 'of-usage-error', role: 'alert' }, err) : null,
  h('div', { class: 'of-pc-form-actions' },
    h('button', { type: 'button', class: 'of-btn', disabled: busy || null, onclick: onLandCancel }, 'Cancel'),
    h('button', { type: 'submit', class: 'of-btn is-primary', disabled: busy || null }, busy ? 'Saving…' : 'Mark landed')));
}

function papercutCard(h, item, { landingKey, landingState, onOpenLand, onLandCancel, onLandSubmit, idp }) {
  const isLanding = landingKey === item.key;
  const slugPart = item.key.includes('/') ? item.key.split('/').slice(1).join('/') : item.key;
  return h('li', { class: cx('of-pc-item', item.dueToLand && 'is-due', item.reopened && 'is-reopened'), 'data-papercut-key': item.key },
    h('div', { class: 'of-pc-item-head' },
      h('div', { class: 'of-pc-item-title' },
        h('code', { class: 'of-pc-key' }, slugPart),
        item.reopened ? h('span', { class: 'of-pc-badge is-reopened' }, 'Reopened') : null,
        item.dueToLand && !item.reopened ? h('span', { class: 'of-pc-badge is-due' }, 'Due to land · ' + item.hits + '×') : h('span', { class: 'of-pc-badge' }, item.hits + '×')),
      h('div', { class: 'of-pc-item-meta' },
        item.seats && item.seats.length ? h('span', { class: 'of-pc-seats' }, item.seats.join(', ')) : null,
        item.lastTs ? h('span', { class: 'of-pc-when' }, shortWhen(item.lastTs)) : null)),
    h('dl', { class: 'of-pc-dl' },
      h('dt', null, 'Tried'), h('dd', null, item.tried),
      h('dt', null, 'Expected'), h('dd', null, item.expected),
      h('dt', null, 'Got'), h('dd', { class: 'is-got' }, item.got),
      item.fixes && item.fixes.length ? [h('dt', null, 'Fix idea'), h('dd', null, item.fixes.join(' | '))] : null,
      item.lastLanding ? [h('dt', null, 'Prior landing'), h('dd', null, item.lastLanding.into + ': ' + item.lastLanding.ref + ' (' + item.lastLanding.by + ')')] : null),
    isLanding
      ? landForm(h, item, { landingState, onLandCancel, onLandSubmit, idp })
      : h('div', { class: 'of-pc-item-actions' },
        h('button', { type: 'button', class: 'of-pc-land-btn', onclick: () => onOpenLand && onOpenLand(item.key) }, 'Mark landed')));
}

function logForm(h, { submitting, formError, onCancel, onSubmit, idp }) {
  return h('form', {
    class: 'of-pc-log-form',
    id: idp + '-log-form',
    onsubmit: (e) => {
      e.preventDefault();
      if (submitting || !onSubmit) return;
      const fd = new FormData(e.currentTarget);
      onSubmit({
        tool: String(fd.get('tool') || '').trim(),
        tried: String(fd.get('tried') || '').trim(),
        expected: String(fd.get('expected') || '').trim(),
        got: String(fd.get('got') || '').trim(),
        fix: String(fd.get('fix') || '').trim(),
      });
    },
  },
  h('div', { class: 'of-pc-form-grid' },
    h('label', { class: 'of-pc-field' },
      h('span', null, 'Tool or skill'),
      h('input', { type: 'text', name: 'tool', required: true, maxLength: 120, placeholder: 'e.g. ag-route-py, bouncer, staffmor-mcp', disabled: submitting || null })),
    h('label', { class: 'of-pc-field' },
      h('span', null, 'What you tried'),
      h('input', { type: 'text', name: 'tried', required: true, maxLength: 400, placeholder: 'Short action attempted (max 400 chars, no secrets)', disabled: submitting || null })),
    h('label', { class: 'of-pc-field' },
      h('span', null, 'What you expected'),
      h('input', { type: 'text', name: 'expected', required: true, maxLength: 400, placeholder: 'Expected behavior', disabled: submitting || null })),
    h('label', { class: 'of-pc-field' },
      h('span', null, 'What actually happened'),
      h('input', { type: 'text', name: 'got', required: true, maxLength: 400, placeholder: 'Actual failure or friction', disabled: submitting || null })),
    h('label', { class: 'of-pc-field' },
      h('span', null, 'Suggested fix (optional)'),
      h('input', { type: 'text', name: 'fix', maxLength: 400, placeholder: 'How to fix it once and for all', disabled: submitting || null }))),
  formError ? h('p', { class: 'of-usage-error', role: 'alert' }, formError) : null,
  h('div', { class: 'of-pc-form-actions' },
    h('button', { type: 'button', class: 'of-btn', disabled: submitting || null, onclick: onCancel }, 'Cancel'),
    h('button', { type: 'submit', class: 'of-btn is-primary', disabled: submitting || null }, submitting ? 'Logging…' : 'Log papercut')));
}

export function ofPapercuts(h, {
  data = null,
  error = '',
  showLog = false,
  submitting = false,
  formError = '',
  landingKey = null,
  landingState = null,
  onToggleLog = null,
  onSubmitLog = null,
  onOpenLand = null,
  onLandCancel = null,
  onLandSubmit = null,
  onRefresh = null,
  onClose = null,
  idp = 'of-papercuts',
} = {}) {
  const sum = data && data.summary ? data.summary : null;
  const tools = data && Array.isArray(data.tools) ? data.tools : [];
  const landings = data && Array.isArray(data.recentLandings) ? data.recentLandings : [];

  return h('div', { class: 'of-papercuts', id: idp, 'aria-busy': !data && !error ? 'true' : null },
    h('header', { class: 'of-usage-head of-pc-head' },
      onClose ? h('button', { type: 'button', class: 'of-rail-back', id: idp + '-back', 'aria-label': 'Back', title: 'Back', onclick: onClose }, h('span', { 'aria-hidden': 'true' }, '\u2039')) : null,
      h('h2', { id: idp + '-title' }, 'Papercuts'),
      sum ? h('span', { class: 'of-usage-asof', id: idp + '-summary' }, sum.openCount + ' open' + (sum.dueToLandCount ? ' · ' + sum.dueToLandCount + ' due' : '')) : null,
      onToggleLog ? h('button', { type: 'button', class: 'of-btn is-primary of-pc-add-btn', id: idp + '-add-btn', onclick: onToggleLog }, showLog ? 'Close' : '+ Log') : null,
      onRefresh ? h('button', { type: 'button', class: 'of-btn', id: idp + '-refresh', onclick: onRefresh }, 'Refresh') : null),
    error ? h('p', { class: 'of-usage-error', role: 'alert' }, error) : null,
    showLog ? logForm(h, { submitting, formError, onCancel: onToggleLog, onSubmit: onSubmitLog, idp }) : null,
    !data && !error ? h('p', { class: 'of-clis-none' }, 'Loading shared papercuts…') : null,
    data && sum ? h('div', { class: 'of-pc-kpis', 'aria-label': 'Papercut counts' },
      h('div', { class: 'of-pc-kpi' }, h('b', null, String(sum.openCount)), h('span', null, 'Open')),
      h('div', { class: cx('of-pc-kpi', sum.dueToLandCount > 0 && 'is-warn') }, h('b', null, String(sum.dueToLandCount)), h('span', null, 'Due to land')),
      h('div', { class: 'of-pc-kpi' }, h('b', null, String(sum.landedCount)), h('span', null, 'Landed')),
      h('div', { class: 'of-pc-kpi' }, h('b', null, String(sum.toolsCount)), h('span', null, 'Tools'))) : null,
    data && !tools.length ? h('p', { class: 'of-clis-none' }, 'No open papercuts right now — every reported tool friction has landed.') : null,
    tools.length ? h('div', { class: 'of-pc-groups' }, tools.map((tg) =>
      h('section', { class: 'of-pc-group', 'data-tool': tg.tool },
        h('header', { class: 'of-pc-group-head' },
          h('h3', null, tg.tool),
          h('span', { class: 'of-pc-group-meta' }, tg.totalReports + (tg.totalReports === 1 ? ' report' : ' reports') + ' · ' + tg.openCount + ' open')),
        h('ul', { class: 'of-pc-list' }, tg.items.map((item) => papercutCard(h, item, { landingKey, landingState, onOpenLand, onLandCancel, onLandSubmit, idp })))))) : null,
    landings.length ? h('details', { class: 'of-pc-landed-drawer' },
      h('summary', null, 'Recently landed (' + landings.length + ')'),
      h('ul', { class: 'of-pc-landed-list' }, landings.map((l) =>
        h('li', null,
          h('code', null, l.key),
          h('span', { class: 'of-pc-badge' }, l.into),
          h('span', { class: 'of-pc-landed-ref' }, l.ref),
          h('em', null, l.by + (l.ts ? ' · ' + shortWhen(l.ts) : '')))))) : null);
}
