import { accountPlatformKey, accountWeeklyRemaining, usageTier, buildRingSvg } from './usage-view.mjs';

const cx = (...a) => a.filter(Boolean).join(' ');
const mins = (m) => (m == null ? '' : m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm');
const clock = (iso) => { if (!iso) return ''; const d = new Date(iso); return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
const WORD = { running: 'Running', 'in line': 'In line', done: 'Done', failed: 'Failed', ended: 'Ended' };

const CLI_PLATFORMS = [
  { key: 'claude', label: 'Claude CLIs', badge: 'Claude CLI seat' },
  { key: 'customcli', label: 'contributor', badge: 'contributor CLI' },
  { key: 'gpt', label: 'Codex', badge: 'Codex CLI' },
  { key: 'gemini', label: 'Google', badge: 'Google / AGY CLI' },
];
const CLI_PLATFORM_ORDER = { claude: 0, customcli: 1, gpt: 2, gemini: 3 };

let cliUsageFilter = 'all';

function fmtClockShort(iso, nowIso) {
  const t = Date.parse(iso);
  const now = Date.parse(nowIso) || Date.now();
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return Math.abs(t - now) < 20 * 3600e3 ? time : d.toLocaleDateString([], { weekday: 'short' }) + ' ' + time;
}

function fmtCountdown(iso, nowIso) {
  const t = Date.parse(iso);
  const now = Date.parse(nowIso) || Date.now();
  if (!Number.isFinite(t)) return '';
  const diffMs = t - now;
  if (diffMs <= 0) return '';
  const m = Math.ceil(diffMs / 60000);
  if (m < 60) return 'in ' + m + 'm';
  if (m < 1440) {
    const hr = Math.floor(m / 60);
    const rem = m % 60;
    return rem ? 'in ' + hr + 'h ' + rem + 'm' : 'in ' + hr + 'h';
  }
  const d = Math.floor(m / 1440);
  const remH = Math.floor((m % 1440) / 60);
  return remH ? 'in ' + d + 'd ' + remH + 'h' : 'in ' + d + 'd';
}

function fmtElapsed(iso, nowIso) {
  const t = Date.parse(iso);
  const now = Date.parse(nowIso) || Date.now();
  if (!Number.isFinite(t)) return '';
  const m = Math.max(0, Math.floor((now - t) / 60000));
  if (m < 1) return '<1m';
  if (m < 60) return m + 'm';
  if (m < 1440) return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
  return Math.floor(m / 1440) + 'd ' + Math.floor((m % 1440) / 60) + 'h';
}

function cliAccountsFromUsage(usage) {
  const raw = usage && Array.isArray(usage.accounts) ? usage.accounts : [];
  return raw
    .filter((a) => {
      if (!a || typeof a !== 'object') return false;
      const plat = accountPlatformKey(a);
      if (plat === 'claude' && (a.own || String(a.id || '').toLowerCase() === 'personal')) return false;
      return true;
    })
    .sort((a, b) => {
      const pa = CLI_PLATFORM_ORDER[accountPlatformKey(a)] ?? 9;
      const pb = CLI_PLATFORM_ORDER[accountPlatformKey(b)] ?? 9;
      if (pa !== pb) return pa - pb;
      const ida = String(a.id || '').toLowerCase();
      const idb = String(b.id || '').toLowerCase();
      return ida.localeCompare(idb);
    });
}

function cliDisplayName(a) {
  const plat = accountPlatformKey(a);
  if (plat === 'gemini') return a.label === 'Gemini' ? 'Google · AGY' : (a.label || 'Google');
  if (plat === 'gpt') return a.label && a.label.toLowerCase() !== 'chatgpt' ? a.label : 'Codex · ChatGPT';
  if (plat === 'customcli') return a.label || 'contributor';
  return a.label || a.id || 'CLI seat';
}

function cliPlatformBadge(a) {
  const plat = accountPlatformKey(a);
  const meta = CLI_PLATFORMS.find((p) => p.key === plat);
  return meta ? meta.badge : 'CLI';
}

function cliLiveJobForAccount(a, liveJobs) {
  if (a.running) return a.running;
  if (!Array.isArray(liveJobs) || !liveJobs.length) return null;
  const plat = accountPlatformKey(a);
  const idLow = String(a.id || '').toLowerCase();
  const hit = liveJobs.find((j) => {
    if (!j || j.state !== 'running') return false;
    const seatLow = String(j.seat || '').toLowerCase();
    const labelLow = String(j.label || '').toLowerCase();
    const modelLow = String(j.model || '').toLowerCase();
    if (plat === 'claude') return seatLow === idLow || labelLow.includes(idLow);
    if (plat === 'customcli') return seatLow.includes('customcli') || modelLow.includes('customcli') || labelLow.includes('customcli');
    if (plat === 'gpt') return seatLow.includes('codex') || seatLow.includes('gpt') || modelLow.includes('codex') || modelLow.includes('gpt');
    if (plat === 'gemini') return seatLow.includes('worker') || seatLow.includes('gemini') || seatLow.includes('agy') || modelLow.includes('gemini');
    return false;
  });
  return hit ? { title: hit.title || hit.label || 'Running CLI job', startedAt: hit.startedAt || null, stopped: false } : null;
}

function renderCliMeter(h, w, accountLimited, nowIso) {
  const isWeekly = w.key === 'seven_day';
  const name = isWeekly ? 'Weekly' : w.key === 'five_hour' ? '5-hour' : String(w.key || '').replace(/_/g, ' ');
  if (w.unseen) {
    return h('div', {
      class: cx('of-umeter', isWeekly && 'is-weekly', 'is-unseen'),
      role: 'meter',
      'aria-label': name,
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-valuetext': 'Not reported yet',
    },
      h('div', { class: 'of-umeter-top' },
        h('span', { class: 'of-umeter-label' }, name),
        h('span', { class: 'of-umeter-val is-muted' }, 'Not reported')),
      h('div', { class: 'of-umeter-track', 'aria-hidden': 'true' }, h('i', { class: 'of-umeter-fill' })));
  }
  const rawUsed = w.used === null || w.used === undefined || w.used === '' ? NaN : Number(w.used);
  const valid = !w.past && Number.isFinite(rawUsed);
  const remainingPct = !valid
    ? null
    : (accountLimited && isWeekly ? 0 : Math.max(0, Math.min(100, Math.round((1 - rawUsed) * 100))));
  const tier = remainingPct === null ? 'none' : usageTier(remainingPct);
  const fill = h('i', { class: cx('of-umeter-fill', 'is-' + tier) });
  if (remainingPct !== null && fill.style && typeof fill.style.setProperty === 'function') {
    fill.style.setProperty('--of-left', remainingPct + '%');
  }
  const countdown = !w.past && w.resetsAt ? fmtCountdown(w.resetsAt, nowIso) : '';
  const resetClock = w.resetsAt ? fmtClockShort(w.resetsAt, nowIso) : '';
  const resetStr = w.past
    ? (resetClock ? 'Reset ' + resetClock : 'Window reset')
    : countdown && resetClock
      ? 'Resets ' + countdown + ' · ' + resetClock
      : resetClock ? 'Resets ' + resetClock : '';
  const valueDisplay = remainingPct === null ? (w.past ? 'Reset' : '–') : remainingPct + '% left';
  return h('div', {
    class: cx('of-umeter', isWeekly && 'is-weekly', 'is-' + tier, w.past && 'is-past'),
    role: 'meter',
    'aria-label': name,
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': remainingPct === null ? null : String(remainingPct),
    'aria-valuetext': valueDisplay + (resetStr ? ', ' + resetStr : ''),
  },
    h('div', { class: 'of-umeter-top' },
      h('span', { class: 'of-umeter-label' }, name),
      h('b', { class: cx('of-umeter-val', 'is-' + tier) }, valueDisplay)),
    h('div', { class: 'of-umeter-track', 'aria-hidden': 'true' }, fill),
    resetStr ? h('div', { class: 'of-umeter-meta' }, h('span', { class: 'of-umeter-reset' }, resetStr)) : null);
}

function renderCliUsageCard(h, a, { nowIso, liveJobs }) {
  const plat = accountPlatformKey(a);
  const weekly = accountWeeklyRemaining(a);
  const ws = Array.isArray(a.windows) ? a.windows : [];
  const mainWindows = ['seven_day', 'five_hour'].map((k) => ws.find((w) => w && w.key === k) || { key: k, unseen: true });
  const seatChips = Array.isArray(a.seats) && a.seats.length
    ? a.seats.filter((s) => typeof s === 'string' && s.trim())
    : [];
  const running = cliLiveJobForAccount(a, liveJobs);

  return h('li', {
    class: cx('of-usage-card', 'is-plat-' + plat, a.limited && 'is-limited', a.stale && 'is-stale'),
    'data-cli-account': a.id || plat,
    'data-platform': plat,
  },
    h('header', { class: 'of-usage-card-head' },
      h('div', { class: 'of-usage-card-title' },
        h('div', { class: 'of-usage-card-name-row' },
          h('h4', { class: 'of-usage-card-name' }, cliDisplayName(a)),
          h('span', { class: cx('of-usage-plat-tag', 'is-plat-' + plat) }, cliPlatformBadge(a)),
          a.limited ? h('span', { class: 'of-usage-status-tag is-low' }, 'At limit') : null,
          !a.limited && a.stale ? h('span', { class: 'of-usage-status-tag is-warn' }, 'Stale') : null),
        seatChips.length
          ? h('div', { class: 'of-usage-chips', 'aria-label': 'Assigned seats' },
              seatChips.map((s) => h('span', { class: 'of-usage-chip is-seat' }, s)))
          : null),
      weekly
        ? h('div', { class: cx('of-usage-card-ring', 'is-' + weekly.tier), title: weekly.remainingPct + '% weekly usage left' },
            buildRingSvg(h, weekly.remainingPct, { size: 44, strokeWidth: 3.6, cls: 'of-card-ring-svg' }),
            h('span', { class: 'of-usage-card-ring-num', 'aria-hidden': 'true' }, weekly.remainingPct + '%'))
        : null),
    h('div', { class: 'of-usage-meters' }, mainWindows.map((w) => renderCliMeter(h, w, Boolean(a.limited), nowIso))),
    h('p', { class: cx('of-usage-now', !running && 'is-idle', running && running.stopped && 'is-stopped') },
      h('i', { 'aria-hidden': 'true' }),
      running
        ? [
            h('span', { class: 'of-usage-title' }, running.title || 'Running CLI order'),
            running.stopped
              ? h('span', { class: 'of-usage-for' }, 'Stopped')
              : running.startedAt
                ? h('span', { class: 'of-usage-for' }, fmtElapsed(running.startedAt, nowIso))
                : null,
          ]
        : h('span', { class: 'of-usage-title' }, 'Idle · ready for CLI jobs')));
}

function renderCliUsageSection(h, { usage, liveJobs, onUsageRefresh, idp }) {
  const container = h('section', {
    class: 'of-usage-body',
    id: idp + '-usage',
    'data-cli-usage': '1',
    'aria-label': 'CLI account usage',
  });

  const paint = () => {
    const accounts = cliAccountsFromUsage(usage);
    const nowIso = usage && usage.now ? usage.now : new Date().toISOString();
    const asOf = usage && usage.now ? fmtClockShort(usage.now, nowIso) : '';
    const activeFilter = ['all', 'claude', 'customcli', 'gpt', 'gemini'].includes(cliUsageFilter) ? cliUsageFilter : 'all';
    const filtered = activeFilter === 'all' ? accounts : accounts.filter((a) => accountPlatformKey(a) === activeFilter);

    const setFilter = (next) => {
      cliUsageFilter = next;
      paint();
    };

    const tiles = CLI_PLATFORMS.map((meta) => {
      const matching = accounts.filter((a) => accountPlatformKey(a) === meta.key);
      if (!matching.length) {
        return { ...meta, accountCount: 0, remainingPct: null, tier: 'none', resetText: usage ? 'Not connected' : 'Loading…', limited: false };
      }
      const valid = matching.map((a) => accountWeeklyRemaining(a)).filter(Boolean);
      if (!valid.length) {
        const hasErr = matching.some((a) => a.error);
        const reading = matching.some((a) => a.reading);
        return { ...meta, accountCount: matching.length, remainingPct: null, tier: 'none', resetText: reading ? 'Reading…' : hasErr ? 'Read failed' : 'Not reported', limited: false };
      }
      const avg = Math.round(valid.reduce((sum, r) => sum + r.remainingPct, 0) / valid.length);
      const resets = valid.map((r) => r.resetsAt).filter(Boolean).sort();
      const nextReset = resets[0] || null;
      const cd = nextReset ? fmtCountdown(nextReset, nowIso) : '';
      const clk = nextReset ? fmtClockShort(nextReset, nowIso) : '';
      return {
        ...meta,
        accountCount: matching.length,
        remainingPct: avg,
        tier: usageTier(avg),
        resetText: cd ? 'Resets ' + cd : clk ? 'Resets ' + clk : 'Active',
        limited: valid.every((r) => r.limited),
      };
    });

    const filterPills = [
      { key: 'all', label: 'All' },
      ...CLI_PLATFORMS.map((m) => ({ key: m.key, label: m.label })),
    ];

    const kids = [
      h('div', { class: 'of-usage-card-head' },
        h('div', { class: 'of-usage-head-main' },
          h('h3', { class: 'of-usage-card-name' }, 'CLI usage'),
          asOf ? h('span', { class: 'of-usage-asof' }, 'As of ' + asOf) : null),
        onUsageRefresh
          ? h('button', {
              type: 'button',
              class: 'of-btn',
              id: idp + '-usage-refresh',
              onclick: onUsageRefresh,
            }, 'Refresh')
          : null),
    ];

    if (!usage) {
      kids.push(h('p', { class: 'of-usage-banner is-muted', role: 'status' }, 'Loading CLI usage allowances…'));
    } else {
      kids.push(
        h('div', { class: 'of-usage-strip' },
          h('div', { class: 'of-usage-platforms' }, tiles.map((t) => {
            const pressed = activeFilter === t.key;
            const pctLabel = t.remainingPct === null ? '–' : t.remainingPct + '%';
            const statusLine = t.remainingPct === null ? t.resetText : t.limited ? 'At limit' : t.remainingPct + '% left';
            return h('button', {
              type: 'button',
              class: cx('of-usage-plat', 'is-plat-' + t.key, 'is-' + t.tier, pressed && 'is-active', t.accountCount === 0 && 'is-empty'),
              id: idp + '-uplat-' + t.key,
              'aria-pressed': String(pressed),
              'aria-label': t.label + (t.remainingPct !== null ? ', ' + t.remainingPct + '% weekly left, ' + t.resetText : ', ' + t.resetText),
              onclick: () => setFilter(pressed ? 'all' : t.key),
            },
              h('span', { class: 'of-usage-plat-ring', 'aria-hidden': 'true' },
                buildRingSvg(h, t.remainingPct, { size: 46, strokeWidth: 3.8, cls: 'of-plat-ring-svg', showEmpty: true }),
                h('span', { class: cx('of-usage-plat-pct', 'is-' + t.tier) }, pctLabel)),
              h('span', { class: 'of-usage-plat-copy' },
                h('b', { class: 'of-usage-plat-name' }, t.label),
                h('span', { class: cx('of-usage-plat-left', 'is-' + t.tier) }, statusLine),
                t.remainingPct !== null ? h('span', { class: 'of-usage-plat-reset' }, t.resetText) : null));
          })),
          h('div', { class: 'of-usage-filters', role: 'group', 'aria-label': 'Filter CLI accounts by platform' },
            filterPills.map((p) => {
              const count = p.key === 'all' ? accounts.length : accounts.filter((a) => accountPlatformKey(a) === p.key).length;
              const active = activeFilter === p.key;
              return h('button', {
                type: 'button',
                class: cx('of-usage-filter', active && 'is-active'),
                id: idp + '-ufilter-' + p.key,
                'aria-pressed': String(active),
                onclick: () => setFilter(p.key),
              }, p.label, h('span', { class: 'of-usage-filter-count' }, String(count)));
            }))),
        filtered.length
          ? h('ul', { class: 'of-usage-cards', 'aria-label': 'CLI account allowances' },
              filtered.map((a) => renderCliUsageCard(h, a, { nowIso, liveJobs })))
          : h('p', { class: 'of-usage-banner is-muted' }, activeFilter === 'all' ? 'No CLI accounts reported yet.' : 'No accounts reported for this CLI platform yet.'),
      );
    }

    if (typeof container.replaceChildren === 'function') {
      container.replaceChildren(...kids.filter(Boolean));
    } else {
      container.children = kids.filter(Boolean);
    }
  };

  paint();
  return container;
}

function jobLine(h, j, { open, detail, onOpen, idp }) {
  const live = j.state === 'running' || j.state === 'in line';
  const last = live ? j.result : j.final;
  const isOpen = open === j.id;
  return h('li', { class: cx('of-clis-job', 'is-' + j.state.replace(' ', '-'), j.stalled && 'is-stalled', isOpen && 'is-open'), 'data-job': j.id },
    h('button', { type: 'button', class: 'of-clis-line', id: idp + '-job-' + j.id, 'aria-expanded': String(isOpen), onclick: () => onOpen && onOpen(j.id) },
      h('i', { class: 'of-clis-dot', 'aria-hidden': 'true' }),
      h('b', { class: 'of-clis-label' }, j.label),
      h('span', { class: 'of-clis-model' }, j.model || ''),
      h('span', { class: 'of-clis-what' }, j.title || (j.steps ? j.steps.length + ' steps' : '')),
      h('span', { class: 'of-clis-last' }, last || (live ? '' : WORD[j.state])),
      h('span', { class: 'of-clis-time' },
        j.stalled ? h('em', { class: 'of-clis-stall' }, 'Quiet ' + mins(j.quietMin)) : live && j.quietMin != null ? h('span', { class: 'of-clis-quiet' }, mins(j.quietMin) + ' ago') : null,
        h('span', null, live ? (j.state === 'in line' ? 'In line ' : '') + mins(j.minutes) : (j.state === 'failed' ? 'Failed · ' : '') + clock(j.endedAt)))),
    isOpen ? jobDetail(h, j, detail, idp) : null);
}

function jobDetail(h, j, d, idp) {
  if (!d) return h('div', { class: 'of-clis-detail' }, h('p', { class: 'of-clis-none' }, 'Reading…'));
  if (d.error) return h('div', { class: 'of-clis-detail' }, h('p', { class: 'of-clis-error', role: 'alert' }, d.error));
  const b = j.bouncer;
  return h('div', { class: 'of-clis-detail', id: idp + '-detail' },
    h('dl', { class: 'of-clis-facts' },
      fact(h, 'Seat', j.seat), fact(h, 'Model', j.model), fact(h, 'Started', clock(j.startedAt)), j.endedAt ? fact(h, 'Ended', clock(j.endedAt)) : null,
      j.limit ? fact(h, 'Limit', j.limit + 'm') : null, b ? fact(h, 'Bouncer', b.state + (b.cores ? ' · ' + b.cores + 'c ' + b.mem + 'G' : '') + (b.why ? ' · ' + b.why : '')) : null),
    d.card ? section(h, 'Turn', h('p', { class: 'of-clis-card-head' }, h('b', null, d.card.runtime), h('span', null, ' · ' + clock(d.card.at) + (d.card.done ? ' · done' : ' · running')), d.card.collapse ? h('span', null, ' · ' + d.card.collapse) : null),
      d.card.steps && d.card.steps.length ? h('ul', { class: 'of-clis-rows' }, d.card.steps.map((s) => h('li', null, h('b', null, s.label), s.detail ? h('span', null, s.detail) : null, s.at ? h('em', null, clock(s.at)) : null))) : h('p', { class: 'of-clis-none' }, 'No tool steps yet'),
      d.card.links && (d.card.links.order || (d.card.links.handbacks || []).length) ? h('p', { class: 'of-clis-card-links' }, [d.card.links.order, ...(d.card.links.handbacks || [])].filter(Boolean).join(' · ')) : null) : null,
    d.steps && d.steps.length ? section(h, 'Steps', h('ul', { class: 'of-clis-rows' }, d.steps.map((s) => h('li', null, h('b', null, s.label), h('span', null, s.state + (s.cores ? ' · ' + s.cores + 'c ' + s.mem + 'G' : '') + (s.why ? ' · ' + s.why : '')))))) : null,
    d.handbacks && d.handbacks.length ? section(h, 'Hand-backs', d.handbacks.map((x) => h('div', { class: 'of-clis-hb' }, h('p', { class: 'of-clis-hb-name' }, h('b', null, x.name), h('span', null, clock(x.at))), h('pre', { class: 'of-clis-pre' }, x.lines.join('\n'))))) : null,
    section(h, 'Log', d.tail && d.tail.length ? h('pre', { class: 'of-clis-pre is-log' }, d.tail.join('\n')) : h('p', { class: 'of-clis-none' }, 'Empty')),
    d.order ? section(h, d.orderName || 'Order', h('pre', { class: 'of-clis-pre is-order' }, d.order)) : null);
}
const fact = (h, k, v) => (v ? [h('dt', null, k), h('dd', null, v)] : null);
const section = (h, title, ...body) => h('section', { class: 'of-clis-sec' }, h('h3', null, title), ...body);

function howView(h, how) {
  if (!how) return null;
  const q = how.queue || {}, b = how.bouncer || {};
  return h('div', { class: 'of-clis-how' },
    section(h, 'Seats', (how.seats || []).length
      ? h('ul', { class: 'of-clis-rows' }, how.seats.map((s) => h('li', { class: cx(s.job || s.running ? 'is-busy' : 'is-free') },
        h('b', null, s.id), h('span', null, s.kind + ' · ' + s.model + (s.cap ? ' · up to ' + s.cap : '')),
        h('em', null, s.job ? s.job : s.running ? s.running + ' running' : 'Free'))))
      : h('p', { class: 'of-clis-none' }, 'None')),
    section(h, 'Queue',
      h('dl', { class: 'of-clis-facts' },
        fact(h, 'Dispatcher', q.dispatcher ? 'On' : 'Off'), q.paused ? fact(h, 'Paused', q.paused) : null,
        q.priority ? fact(h, 'Priority', q.priority.tiers) : null, q.priority && q.priority.why ? fact(h, 'Why', q.priority.why) : null,
        fact(h, 'Waiting', String((q.waiting || []).length))),
      q.waiting && q.waiting.length ? h('ul', { class: 'of-clis-rows' }, q.waiting.map((w) => h('li', null, h('b', null, w.order), h('span', null, w.title), h('em', null, w.accounts)))) : null,
      h('ul', { class: 'of-clis-rules' }, (q.rules || []).map((r) => h('li', null, r))),
      q.launches && q.launches.length ? h('pre', { class: 'of-clis-pre is-log' }, q.launches.join('\n')) : null),
    section(h, 'Bouncer',
      h('dl', { class: 'of-clis-facts' }, fact(h, 'Budget', b.budget), fact(h, 'Floor', b.floor), fact(h, 'Inside', String(b.inside ?? '')), b.nbaFirst ? fact(h, 'domain first', 'until ' + clock(b.nbaFirst.until)) : null),
      (b.room || []).length ? h('pre', { class: 'of-clis-pre' }, b.room.join('\n')) : null,
      (b.line || []).length ? h('ul', { class: 'of-clis-rows' }, b.line.map((g) => h('li', { class: 'is-line' }, h('b', null, g.label), h('span', null, g.why), h('em', null, mins(g.waitMin))))) : h('p', { class: 'of-clis-none' }, 'Nobody in line')),
    section(h, 'Launch rules', (how.launch || []).length
      ? h('dl', { class: 'of-clis-facts' }, how.launch.map((r) => fact(h, r.k, r.v)))
      : h('p', { class: 'of-clis-none' }, 'None')),
    section(h, 'Rulings today', how.rulings && how.rulings.length ? h('ul', { class: 'of-clis-rows' }, how.rulings.map((r) => h('li', null, h('b', null, r.at + ' ' + r.seat), h('span', null, r.text), h('em', null, r.lane)))) : h('p', { class: 'of-clis-none' }, 'None')));
}

export function ofClis(h, { data = null, usage = null, onUsageRefresh = null, tab = 'jobs', open = null, detail = null, error = '', onTab = null, onOpen = null, onClose = null, onRetry = null, idp = 'of-clis' } = {}) {
  const jobs = data && data.jobs ? data.jobs : [];
  const live = jobs.filter((j) => j.state === 'running' || j.state === 'in line'), past = jobs.filter((j) => !(j.state === 'running' || j.state === 'in line'));
  const opts = { open, detail, onOpen, idp };
  const tabBtn = (id, label) => h('button', { type: 'button', role: 'tab', class: 'of-clis-tab', id: idp + '-tab-' + id, 'aria-selected': String(tab === id), onclick: () => onTab && onTab(id) }, label);
  return h('div', { class: 'of-clis', id: idp },
    h('header', { class: 'of-usage-head of-clis-head' },
      onClose ? h('button', { type: 'button', class: 'of-rail-back', id: idp + '-back', 'aria-label': 'Back', title: 'Back', onclick: onClose }, h('span', { 'aria-hidden': 'true' }, '‹')) : null,
      h('h2', { id: idp + '-title' }, 'CLIs'),
      h('div', { class: 'of-clis-tabs', role: 'tablist' }, tabBtn('jobs', 'Jobs'), tabBtn('how', 'How they run'))),
    (usage || onUsageRefresh) ? renderCliUsageSection(h, { usage, liveJobs: live, onUsageRefresh, idp }) : null,
    error ? h('div', { class: 'of-clis-err-row' },
      h('p', { class: 'of-usage-error', role: 'alert' }, error),
      !data && onRetry ? h('button', { type: 'button', class: 'of-btn', id: idp + '-retry', onclick: onRetry }, 'Try again') : null) : null,
    !data && !error ? h('p', { class: 'of-clis-none' }, 'Reading…') : null,
    data && data.problems && data.problems.length ? h('p', { class: 'of-usage-error' }, data.problems.join(' · ')) : null,
    data && tab === 'jobs' ? [
      h('h3', { class: 'of-clis-group' }, 'Now', h('span', null, String(live.length))),
      live.length ? h('ul', { class: 'of-clis-jobs', id: idp + '-live' }, live.map((j) => jobLine(h, j, opts))) : h('p', { class: 'of-clis-none' }, 'Nothing running'),
      h('h3', { class: 'of-clis-group' }, 'Last 24 h', h('span', null, String(past.length))),
      past.length ? h('ul', { class: 'of-clis-jobs', id: idp + '-past' }, past.map((j) => jobLine(h, j, opts))) : h('p', { class: 'of-clis-none' }, 'None')] : null,
    data && tab === 'how' ? howView(h, data.how) : null);
}
