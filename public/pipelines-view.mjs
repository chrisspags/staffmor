const cx = (...a) => a.filter(Boolean).join(' ');

const STATE_LABELS = {
  none: ['No champion', 'is-muted'],
  candidate: ['Candidate', 'is-info'],
  verified: ['Verified', 'is-ok'],
  cleared: ['Cleared', 'is-warn'],
  staged: ['Staged', 'is-warn'],
  approve_open: ['Approve open', 'is-accent'],
  approved: ['Approved', 'is-ok'],
  revision_requested: ['Revise requested', 'is-danger'],
  denied: ['Denied', 'is-danger'],
  shipped: ['Shipped live', 'is-ok'],
  shipped_default_off: ['Shipped (off)', 'is-info'],
  rolled_back: ['Rolled back', 'is-danger'],
};

const DEPLOY_LABELS = {
  live: ['Verified live', 'is-ok'],
  default_off: ['Live (default-off)', 'is-info'],
  rolled_back: ['Rolled back', 'is-danger'],
  ambiguous: ['Ambiguous SHA', 'is-danger'],
  not_live: ['Not live', 'is-warn'],
  unverified: ['Unverified', 'is-muted'],
};

function fmtLock(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function fmtCountdownClass(hours) {
  if (typeof hours !== 'number' || !Number.isFinite(hours)) return '';
  if (hours <= 0) return 'is-past';
  if (hours <= 12) return 'is-urgent';
  if (hours <= 36) return 'is-soon';
  return '';
}

function stateBadge(h, state) {
  const [label, tone] = STATE_LABELS[state] || [String(state || 'unknown'), 'is-muted'];
  return h('span', { class: cx('of-del-badge', tone) }, label);
}

function deployBadge(h, status) {
  const [label, tone] = DEPLOY_LABELS[status] || [String(status || 'unknown'), 'is-muted'];
  return h('span', { class: cx('of-del-badge', tone) }, label);
}

function renderInspector(h, inspect, onCloseInspect) {
  if (!inspect) return null;
  const title = inspect.kind === 'ask'
    ? ('Approve card ' + inspect.id)
    : ('Harness receipt ' + inspect.id);
  const askCard = inspect.kind === 'ask' ? (inspect.data?.item || inspect.data?.ask || null) : null;
  const askNotes = askCard
    ? (Array.isArray(inspect.data?.notes)
      ? inspect.data.notes
      : (Array.isArray(askCard.reviewerNotes) ? askCard.reviewerNotes : []))
    : [];
  const askStatus = askCard
    ? (askCard.decision
      || (askCard.clearedBy ? String(askCard.clearedBy).replace(/^owner-/, '') : null)
      || (askCard.clearedAt ? 'Closed' : 'Open'))
    : '';
  const askAuthor = askCard ? (askCard.speakerName || askCard.speaker || null) : null;

  const body = inspect.loading
    ? h('p', { class: 'of-del-muted' }, 'Loading details…')
    : inspect.error
      ? h('p', { class: 'of-usage-error', role: 'alert' }, inspect.error)
      : inspect.kind === 'ask' && askCard
        ? h('div', { class: 'of-del-inspect-body' },
          h('div', { class: 'of-del-inspect-meta' },
            h('span', { class: 'of-del-badge is-accent' }, askStatus),
            askAuthor ? h('span', null, 'Filed by ' + askAuthor) : null),
          h('pre', { class: 'of-del-inspect-pre' }, askCard.text || ''),
          askNotes.length
            ? h('div', { class: 'of-del-inspect-notes' },
              h('strong', null, 'Reviewer receipts'),
              h('ul', null, askNotes.map((n) =>
                h('li', null, h('b', null, (n.seatName || n.seat || 'Reviewer') + ' (' + (n.verdict || 'info') + '): '), n.text))))
            : null)
        : inspect.kind === 'run' && inspect.data?.run
          ? (() => {
            const r = inspect.data.run;
            return h('div', { class: 'of-del-inspect-body' },
              h('div', { class: 'of-del-inspect-meta' },
                h('span', { class: cx('of-del-badge', r.ok ? 'is-ok' : 'is-danger') }, r.ok ? 'PASS' : 'FAIL'),
                r.commitSha ? h('code', null, 'commit ' + r.commitSha.slice(0, 12)) : null,
                r.corpusSha256 ? h('code', null, 'corpus ' + r.corpusSha256.slice(0, 12)) : null,
                h('span', null, (r.durationMs || 0) + ' ms')),
              Array.isArray(r.gates) && r.gates.length
                ? h('ul', { class: 'of-del-gates' }, r.gates.map((g) =>
                  h('li', { class: g.ok ? 'is-ok' : 'is-danger' }, (g.ok ? '✓ ' : '✗ ') + g.name + (g.detail ? ' — ' + g.detail : ''))))
                : null,
              r.metrics && Object.keys(r.metrics).length
                ? h('pre', { class: 'of-del-inspect-pre' }, JSON.stringify(r.metrics, null, 2))
                : null);
          })()
          : h('p', { class: 'of-del-muted' }, 'No details available.');

  return h('section', { class: 'of-del-inspector', 'aria-label': title },
    h('header', { class: 'of-del-inspector-head' },
      h('strong', null, title),
      h('button', { type: 'button', class: 'of-btn', onclick: onCloseInspect }, 'Close')),
    body);
}

function pipelineRow(h, p, { onInspectAsk, onInspectRun, onClearCarryover, busyId }) {
  const ch = p.champion || {};
  const base = p.baseline || {};
  const carry = p.carryover || null;
  const isShelfWarn = (ch.state === 'cleared' || ch.state === 'staged') && !ch.approveItemId && (ch.shelfMin || 0) >= 30;
  const isDanger = ch.state === 'rolled_back' || ch.state === 'revision_requested' || ch.state === 'denied' || isShelfWarn;

  return h('tr', { class: cx('of-del-row', isDanger && 'is-alert', carry && 'has-carryover'), 'data-pipeline': p.name },
    h('td', { 'data-label': 'batches & Lock' },
      h('div', { class: 'of-del-batches-title' },
        h('strong', null, p.title || p.name),
        p.product ? h('span', { class: 'of-del-prod' }, String(p.product).toUpperCase()) : null,
        h('span', { class: 'of-del-cadence' }, p.cadence)),
      h('div', { class: 'of-del-lock-line' },
        h('span', { class: cx('of-del-countdown', fmtCountdownClass(p.hoursToDeadline)) }, p.countdown || '—'),
        h('span', { class: 'of-del-lock-at' }, fmtLock(p.deadlineAt))),
      h('code', { class: 'of-del-slug' }, p.name)),
    h('td', { 'data-label': 'Verified Live' },
      h('div', { class: 'of-del-ref' }, base.ref ? h('code', null, base.ref) : h('span', { class: 'of-del-muted' }, 'Not recorded')),
      base.verifiedArtifact ? h('div', { class: 'of-del-sub' }, base.verifiedArtifact) : null,
      p.harnessName || p.harnessId
        ? h('div', { class: 'of-del-sub' }, 'Harness: ', h('code', null, p.harnessName || p.harnessId))
        : h('div', { class: 'of-del-sub is-warn-txt' }, 'No $0 harness bound')),
    h('td', { 'data-label': 'Candidate & Grade' },
      h('div', { class: 'of-del-cand-top' },
        stateBadge(h, ch.state),
        ch.ref ? h('code', { class: 'of-del-cand-ref' }, ch.ref) : null),
      ch.summary ? h('div', { class: 'of-del-sub' }, ch.summary) : null,
      (ch.approveItemId || ch.harnessRunId || ch.releaseId)
        ? h('div', { class: 'of-del-links' },
          ch.approveItemId
            ? h('button', { type: 'button', class: 'of-del-link-btn', onclick: () => onInspectAsk && onInspectAsk(ch.approveItemId) }, 'Card ' + ch.approveItemId.slice(0, 12))
            : null,
          ch.harnessRunId
            ? h('button', { type: 'button', class: 'of-del-link-btn', onclick: () => onInspectRun && onInspectRun(ch.harnessRunId) }, 'Receipt ' + ch.harnessRunId.slice(0, 12))
            : null,
          ch.releaseId ? h('span', { class: 'of-del-chip' }, ch.releaseId) : null)
        : null),
    h('td', { 'data-label': 'Blocker / Carryover' },
      p.blocker ? h('div', { class: cx('of-del-blocker', isDanger && 'is-danger-txt') }, p.blocker) : h('span', { class: 'of-del-ok-txt' }, 'On track'),
      carry
        ? h('div', { class: 'of-del-carryover' },
          h('strong', null, 'Carryover (' + carry.state + '): '),
          carry.ref ? h('code', null, carry.ref) : null,
          ' ',
          carry.approveItemId
            ? h('button', { type: 'button', class: 'of-del-link-btn', onclick: () => onInspectAsk && onInspectAsk(carry.approveItemId) }, 'Open ' + carry.approveItemId.slice(0, 12))
            : null,
          onClearCarryover
            ? h('button', {
              type: 'button',
              class: 'of-del-dismiss-btn',
              disabled: busyId === p.id || null,
              onclick: () => onClearCarryover(p.id),
            }, 'Dismiss')
            : null)
        : null),
    h('td', { 'data-label': 'Next Seat' },
      p.nextSeatName ? h('span', { class: 'of-del-seat' }, p.nextSeatName) : h('span', { class: 'of-del-muted' }, '—'),
      h('div', { class: 'of-del-owners' },
        [p.ownerName && ('Lead: ' + p.ownerName), p.releaseName && ('Ship: ' + p.releaseName)].filter(Boolean).join(' · '))));
}

export function ofDeliveryView(h, {
  data = null,
  error = '',
  filter = 'all',
  reconciling = false,
  busyId = null,
  inspect = null,
  onFilter = null,
  onRefresh = null,
  onReconcile = null,
  onInspectAsk = null,
  onInspectRun = null,
  onCloseInspect = null,
  onClearCarryover = null,
  onClose = null,
  idp = 'of-delivery',
} = {}) {
  const allPips = data && Array.isArray(data.pipelines) ? data.pipelines : [];
  const discovered = data && Array.isArray(data.discovered) ? data.discovered : [];
  const sum = data && data.summary ? data.summary : null;
  const products = [...new Set(allPips.map((p) => String(p.product || '').toLowerCase()).filter(Boolean))].sort();
  const visible = filter === 'all'
    ? allPips
    : allPips.filter((p) => String(p.product || '').toLowerCase() === filter);

  return h('div', { class: 'of-delivery', id: idp, 'aria-busy': !data && !error ? 'true' : null },
    h('header', { class: 'of-del-head' },
      h('div', { class: 'of-del-head-left' },
        onClose ? h('button', { type: 'button', class: 'of-rail-back', id: idp + '-back', 'aria-label': 'Back', title: 'Back', onclick: onClose }, h('span', { 'aria-hidden': 'true' }, '\u2039')) : null,
        h('div', { class: 'of-del-head-main' },
          h('h2', { id: idp + '-title' }, 'Delivery'),
          sum ? h('span', { class: 'of-del-head-sub', id: idp + '-summary' }, sum.total + (sum.total === 1 ? ' batches' : ' batches') + (sum.approveOpen ? ' · ' + sum.approveOpen + ' approve open' : '') + (sum.rolledBack ? ' · ' + sum.rolledBack + ' rolled back' : '')) : null)),
      (onReconcile || onRefresh)
        ? h('div', { class: 'of-del-head-actions' },
          onReconcile ? h('button', { type: 'button', class: 'of-btn', id: idp + '-reconcile', disabled: reconciling || null, onclick: onReconcile }, reconciling ? 'Checking…' : 'Reconcile') : null,
          onRefresh ? h('button', { type: 'button', class: 'of-btn is-primary', id: idp + '-refresh', onclick: onRefresh }, 'Refresh') : null)
        : null),
    error ? h('p', { class: 'of-usage-error', role: 'alert' }, error) : null,
    !data && !error ? h('p', { class: 'of-clis-none' }, 'Loading delivery pipelines…') : null,
    data && sum ? h('div', { class: 'of-del-kpis', 'aria-label': 'Delivery pipeline summary' },
      h('div', { class: 'of-del-kpi' }, h('b', null, String(sum.total)), h('span', null, 'batches')),
      h('div', { class: cx('of-del-kpi', sum.noChampion > 0 && 'is-warn') }, h('b', null, String(sum.noChampion)), h('span', null, 'No Champion')),
      h('div', { class: cx('of-del-kpi', sum.clearedOnShelf > 0 && 'is-warn') }, h('b', null, String(sum.clearedOnShelf)), h('span', null, 'On Shelf')),
      h('div', { class: cx('of-del-kpi', sum.approveOpen > 0 && 'is-accent') }, h('b', null, String(sum.approveOpen)), h('span', null, 'Approve Open')),
      h('div', { class: cx('of-del-kpi', sum.approvedUnshipped > 0 && 'is-ok') }, h('b', null, String(sum.approvedUnshipped)), h('span', null, 'Ready to Ship')),
      h('div', { class: cx('of-del-kpi', (sum.rolledBack || 0) > 0 && 'is-danger') }, h('b', null, String(sum.rolledBack || 0)), h('span', null, 'Rolled Back'))) : null,
    products.length > 1
      ? h('div', { class: 'of-del-filters', role: 'tablist', 'aria-label': 'Filter by product' },
        ['all', ...products].map((prod) => h('button', {
          type: 'button',
          role: 'tab',
          'aria-selected': String(filter === prod),
          class: cx('of-del-filter-btn', filter === prod && 'is-active'),
          onclick: () => onFilter && onFilter(prod),
        }, prod === 'all' ? 'All batches' : prod.toUpperCase())))
      : null,
    renderInspector(h, inspect, onCloseInspect),
    data && !visible.length
      ? h('p', { class: 'of-clis-none' }, 'No delivery pipelines match this filter.')
      : null,
    visible.length
      ? h('div', { class: 'of-del-table-wrap' },
        h('table', { class: 'of-del-table', 'aria-label': 'Active delivery pipelines' },
          h('thead', null,
            h('tr', null,
              h('th', { scope: 'col' }, 'batches & Lock'),
              h('th', { scope: 'col' }, 'Verified Live'),
              h('th', { scope: 'col' }, 'Candidate & Grade'),
              h('th', { scope: 'col' }, 'Blocker / Carryover'),
              h('th', { scope: 'col' }, 'Next Seat'))),
          h('tbody', null, visible.map((p) => pipelineRow(h, p, { onInspectAsk, onInspectRun, onClearCarryover, busyId })))))
      : null,
    discovered.length
      ? h('section', { class: 'of-del-disc', 'aria-label': 'Discovered handbacks and deploy proof' },
        h('h3', null, 'Reconciled handbacks (' + discovered.length + ')'),
        h('ul', { class: 'of-del-disc-list' }, discovered.slice(0, 25).map((d) =>
          h('li', { class: cx('of-del-disc-item', d.verdict === 'cleared' && d.deployStatus !== 'live' && 'is-unshipped') },
            h('div', { class: 'of-del-disc-top' },
              h('span', { class: 'of-del-badge is-muted' }, d.verdict),
              deployBadge(h, d.deployStatus),
              d.candidateRef ? h('code', null, d.candidateRef.slice(0, 12)) : null,
              d.ownerName ? h('span', { class: 'of-del-muted' }, d.ownerName) : null,
              h('code', { class: 'of-del-hash', title: 'Content SHA-256' }, '#' + String(d.contentSha256 || '').slice(0, 8))),
            h('div', { class: 'of-del-disc-sum' }, d.summary || d.sourceKey),
            d.deployProof ? h('div', { class: 'of-del-sub' }, 'Deploy proof: ' + d.deployProof) : null))))
      : null);
}
