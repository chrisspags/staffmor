
const SVG_NS = 'http://www.w3.org/2000/svg';
const cx = (...a) => a.filter(Boolean).join(' ');

const GOOGLE_APP_RE = /^(google|gemini|antigravity|google\s*\/\s*antigravity|google\s+antigravity)$/i;
const CUSTOM_CLI_APP_RE = /^customcli$/i;

export function isGoogleConnector(c) {
  return Boolean(c && typeof c === 'object' && GOOGLE_APP_RE.test(String(c.label || '').trim()));
}

export function isCustomCliConnector(c) {
  return Boolean(c && typeof c === 'object' && CUSTOM_CLI_APP_RE.test(String(c.label || '').trim()));
}

export function usageTier(remainingPct) {
  if (remainingPct === null || remainingPct === undefined || !Number.isFinite(Number(remainingPct))) return 'none';
  const n = Number(remainingPct);
  if (n <= 15) return 'low';
  if (n <= 35) return 'warn';
  return 'ok';
}

export function avatarRingGeometry(remainingPct, { size = 36, strokeWidth = 2.6 } = {}) {
  const num = Number(remainingPct);
  const clamped = Math.max(0, Math.min(100, Number.isFinite(num) ? num : 0));
  const cxPos = size / 2;
  const cyPos = size / 2;
  const r = Math.max(1, (size - strokeWidth) / 2);
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);
  const roundedPct = Math.round(clamped);
  return {
    size,
    strokeWidth,
    cx: cxPos,
    cy: cyPos,
    r: Number(r.toFixed(3)),
    circumference: Number(circumference.toFixed(3)),
    dashArray: Number(circumference.toFixed(3)),
    dashOffset: Number(dashOffset.toFixed(3)),
    transform: 'rotate(-90 ' + cxPos + ' ' + cyPos + ')',
    remainingPct: roundedPct,
    tier: usageTier(roundedPct),
  };
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function seatMatchesToken(seatName, entry) {
  const name = String(seatName || '').trim().toLowerCase();
  const tok = String(entry || '').trim().toLowerCase();
  if (!name || !tok) return false;
  if (name === tok) return true;
  const re = new RegExp('(?:^|[^a-z0-9])' + escapeRegExp(tok) + '(?:$|[^a-z0-9])', 'i');
  return re.test(name);
}

export function accountPlatformKey(account) {
  if (!account || typeof account !== 'object') return 'claude';
  const p = String(account.provider || '').toLowerCase();
  const id = String(account.id || '').toLowerCase();
  if (p === 'gpt' || id === 'chatgpt') return 'gpt';
  if (p === 'gemini' || id === 'gemini') return 'gemini';
  if (p === 'customcli' || id === 'customcli') return 'customcli';
  return 'claude';
}

export function accountWeeklyRemaining(account) {
  if (!account || typeof account !== 'object') return null;
  const ws = Array.isArray(account.windows) ? account.windows : [];
  const w = ws.find((x) => x && x.key === 'seven_day');
  if (!w || w.past || w.used === null || w.used === undefined || w.used === '') return null;
  const used = Number(w.used);
  if (!Number.isFinite(used)) return null;
  const remainingPct = account.limited ? 0 : Math.max(0, Math.min(100, Math.round((1 - used) * 100)));
  const usedPct = account.limited ? 100 : Math.max(0, Math.min(100, Math.round(used * 100)));
  return {
    remainingPct,
    usedPct,
    resetsAt: w.resetsAt || null,
    seenAt: w.seenAt || account.seenAt || null,
    limited: Boolean(account.limited),
    tier: usageTier(remainingPct),
    accountId: account.id || null,
  };
}

function seatPlatformInfo(seat) {
  if (!seat || typeof seat !== 'object') return null;
  const plat = String(seat.platform || '').trim().toLowerCase();
  if (plat === 'chatgpt' || plat === 'codex' || plat === 'gpt') {
    return { key: 'gpt', label: 'ChatGPT' };
  }
  if (isGoogleConnector(seat.connector) || GOOGLE_APP_RE.test(plat)) {
    return { key: 'gemini', label: 'Google' };
  }
  if (isCustomCliConnector(seat.connector) || CUSTOM_CLI_APP_RE.test(plat)) {
    return { key: 'customcli', label: 'contributor' };
  }
  if (plat === 'claude') {
    return { key: 'claude', label: 'Claude' };
  }
  return null;
}

export function seatWeeklyUsage(seat, usageData) {
  if (!seat || typeof seat !== 'object') return null;
  const seatId = String(seat.id || '').trim().toLowerCase();
  const seatName = String(seat.name || '').trim();
  if (seat.staffmor || seatId === 'staffmor' || seatName.toLowerCase() === 'staffmor') return null;
  const accounts = usageData && Array.isArray(usageData.accounts) ? usageData.accounts : [];
  if (!accounts.length) return null;

  const info = seatPlatformInfo(seat);
  const makeResult = (rec, platformKey, platformLabel, accountName = null) => {
    if (!rec) return null;
    const who = seatName || seat.id || 'Agent';
    const acct = accountName && accountName.toLowerCase() !== platformLabel.toLowerCase() ? accountName : null;
    const platTag = acct ? platformLabel + ' \u00b7 ' + acct : platformLabel;
    return {
      ...rec,
      platform: platformKey,
      platformLabel,
      accountLabel: acct || platformLabel,
      label: platTag + ' \u00b7 ' + rec.remainingPct + '% left (' + who + ')',
    };
  };

  if (info && info.key === 'gpt') {
    const acc = accounts.find((a) => accountPlatformKey(a) === 'gpt');
    return makeResult(accountWeeklyRemaining(acc), 'gpt', 'ChatGPT', acc ? accountDisplayName(acc) : null);
  }
  if (info && info.key === 'gemini') {
    const acc = accounts.find((a) => accountPlatformKey(a) === 'gemini');
    return makeResult(accountWeeklyRemaining(acc), 'gemini', 'Google', acc ? accountDisplayName(acc) : null);
  }
  if (info && info.key === 'customcli') {
    const acc = accounts.find((a) => accountPlatformKey(a) === 'customcli');
    return makeResult(accountWeeklyRemaining(acc), 'customcli', 'contributor', acc ? accountDisplayName(acc) : null);
  }
  if (info && info.key === 'claude') {
    const claudeAccounts = accounts.filter((a) => accountPlatformKey(a) === 'claude');
    if (!claudeAccounts.length) return null;
    const who = seatName || seat.id || 'Agent';
    const personal = claudeAccounts.find((a) => a.id === 'personal' || a.own);
    const personalRec = accountWeeklyRemaining(personal);
    if (personalRec) {
      return {
        ...personalRec,
        platform: 'claude',
        platformLabel: 'Claude Desktop',
        accountLabel: 'Claude Desktop',
        label: 'Claude Desktop \u00b7 ' + personalRec.remainingPct + '% weekly left (' + who + ')',
      };
    }
    const teamRecs = claudeAccounts
      .filter((a) => a.id !== 'personal' && !a.own)
      .map((a) => accountWeeklyRemaining(a))
      .filter(Boolean);
    if (!teamRecs.length) return null;
    const avgRemaining = Math.round(teamRecs.reduce((sum, r) => sum + r.remainingPct, 0) / teamRecs.length);
    const avgUsed = Math.round(teamRecs.reduce((sum, r) => sum + r.usedPct, 0) / teamRecs.length);
    const resets = teamRecs.map((r) => r.resetsAt).filter(Boolean).sort();
    return {
      remainingPct: avgRemaining,
      usedPct: avgUsed,
      resetsAt: resets[0] || null,
      seenAt: teamRecs[0].seenAt || null,
      limited: teamRecs.every((r) => r.limited),
      tier: usageTier(avgRemaining),
      accountId: 'claude-team-avg',
      platform: 'claude',
      platformLabel: 'Claude',
      accountLabel: 'CLI avg',
      label: 'Claude (avg across CLI accounts \u2014 Desktop quota not live yet) \u00b7 ' + avgRemaining + '% left (' + who + ')',
    };
  }

  if (seatName) {
    const direct = accounts.find((a) => Array.isArray(a.seats) && a.seats.some((s) => seatMatchesToken(seatName, s)));
    if (direct) {
      const key = accountPlatformKey(direct);
      const label = key === 'gpt' ? 'ChatGPT' : key === 'gemini' ? 'Google' : key === 'customcli' ? 'contributor' : 'Claude';
      return makeResult(accountWeeklyRemaining(direct), key, label, accountDisplayName(direct));
    }
  }
  return null;
}

export function usageRingFingerprint(usageData) {
  const accounts = usageData && Array.isArray(usageData.accounts) ? usageData.accounts : [];
  return accounts
    .map((a) => {
      const r = accountWeeklyRemaining(a);
      return (a.id || '') + ':' + (r ? r.remainingPct + (r.limited ? '!' : '') : 'x');
    })
    .sort()
    .join('|');
}

function svgEl(h, tag, attrs, ...kids) {
  const canNs = typeof document !== 'undefined' && typeof document.createElementNS === 'function' && (!h || !h.__fake);
  if (canNs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false || kid === '') continue;
      el.append(kid);
    }
    return el;
  }
  return h(tag, attrs, ...kids);
}

export function buildRingSvg(h, remainingPct, { size = 36, strokeWidth = 2.6, cls = 'of-av-ring', showEmpty = false } = {}) {
  const hasVal = remainingPct !== null && remainingPct !== undefined && Number.isFinite(Number(remainingPct));
  const g = avatarRingGeometry(hasVal ? remainingPct : 0, { size, strokeWidth });
  const tier = hasVal ? g.tier : 'none';
  const showArc = hasVal && g.remainingPct > 0;
  return svgEl(
    h,
    'svg',
    {
      class: cx(cls, 'is-' + tier, !hasVal && showEmpty && 'is-empty'),
      viewBox: '0 0 ' + g.size + ' ' + g.size,
      width: String(g.size),
      height: String(g.size),
      'aria-hidden': 'true',
      focusable: 'false',
    },
    svgEl(h, 'circle', {
      class: 'of-ring-track',
      cx: String(g.cx),
      cy: String(g.cy),
      r: String(g.r),
      fill: 'none',
      'stroke-width': String(g.strokeWidth),
    }),
    showArc
      ? svgEl(h, 'circle', {
          class: cx('of-ring-fill', 'is-' + tier),
          cx: String(g.cx),
          cy: String(g.cy),
          r: String(g.r),
          fill: 'none',
          'stroke-width': String(g.strokeWidth),
          'stroke-linecap': g.remainingPct >= 100 ? 'butt' : 'round',
          'stroke-dasharray': String(g.dashArray),
          'stroke-dashoffset': String(g.dashOffset),
          transform: g.transform,
        })
      : null,
  );
}

export function renderAvatarRing(h, innerNode, usage, { size = 36, strokeWidth = 2.6, small = false, extraClass = '' } = {}) {
  if (!usage || !Number.isFinite(Number(usage.remainingPct))) return innerNode;
  const pct = Math.max(0, Math.min(100, Math.round(Number(usage.remainingPct))));
  const tier = usage.tier || usageTier(pct);
  const label = usage.label || (pct + '% weekly usage left');
  return h(
    'span',
    {
      class: cx('of-av-ring-wrap', small && 'is-small', 'is-' + tier, extraClass),
      title: label,
      'aria-label': label,
      role: 'img',
      'data-usage-pct': String(pct),
      'data-usage-tier': tier,
    },
    buildRingSvg(h, pct, { size, strokeWidth, cls: 'of-av-ring' }),
    innerNode,
  );
}


const WINDOW_LABEL = {
  seven_day: 'Weekly',
  five_hour: '5-hour',
  seven_day_opus: 'Weekly Opus',
  seven_day_sonnet: 'Weekly Sonnet',
  seven_day_overage_included: 'Weekly extra',
};

const PLAN_LABEL = {
  free: 'Free',
  go: 'Go',
  plus: 'Plus',
  pro: 'Pro',
  prolite: 'Pro Lite',
  promax: 'Pro Max',
  team: 'Team',
  business: 'Business',
  enterprise: 'Enterprise',
  edu: 'Edu',
};

const PLATFORM_META = [
  { key: 'claude', label: 'Claude', short: 'Claude' },
  { key: 'gpt', label: 'ChatGPT', short: 'ChatGPT' },
  { key: 'gemini', label: 'Google', short: 'Google' },
  { key: 'customcli', label: 'contributor', short: 'contributor' },
];

const PLATFORM_ORDER = { claude: 0, gpt: 1, gemini: 2, customcli: 3 };

function windowLabel(k) {
  if (WINDOW_LABEL[k]) return WINDOW_LABEL[k];
  if (/^seven_day_[a-z0-9_]+$/.test(k)) {
    const rest = k.slice(10).replace(/_/g, ' ');
    return 'Weekly ' + rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return String(k || '').replace(/_/g, ' ');
}

function fmtClock(iso, nowIso) {
  const t = Date.parse(iso);
  const now = Date.parse(nowIso) || Date.now();
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return Math.abs(t - now) < 20 * 3600e3 ? time : d.toLocaleDateString([], { weekday: 'short' }) + ' ' + time;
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

function fmtCountdown(iso, nowIso) {
  const t = Date.parse(iso);
  const now = Date.parse(nowIso) || Date.now();
  if (!Number.isFinite(t)) return '';
  const diffMs = t - now;
  if (diffMs <= 0) return '';
  const m = Math.ceil(diffMs / 60000);
  if (m < 60) return 'in ' + m + 'm';
  if (m < 1440) {
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem ? 'in ' + h + 'h ' + rem + 'm' : 'in ' + h + 'h';
  }
  const d = Math.floor(m / 1440);
  const remH = Math.floor((m % 1440) / 60);
  return remH ? 'in ' + d + 'd ' + remH + 'h' : 'in ' + d + 'd';
}

function fmtDurMs(ms) {
  if (ms == null || !Number.isFinite(ms)) return '\u2014';
  if (ms < 1000) return ms + 'ms';
  const s = ms / 1000;
  return s < 60 ? (s < 10 ? s.toFixed(1) : Math.round(s)) + 's' : Math.floor(s / 60) + 'm ' + Math.round(s % 60) + 's';
}

function fmtUsd(v) {
  if (v == null || !Number.isFinite(v)) return '\u2014';
  if (v >= 1) return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return '$' + Number(v).toFixed(3);
}

function fmtInt(n) {
  const num = Number(n);
  return Number.isFinite(num) ? Math.round(num).toLocaleString('en-US') : '0';
}

export function platformSummaryTiles(data) {
  const accounts = data && Array.isArray(data.accounts) ? data.accounts : [];
  const nowIso = data && data.now ? data.now : new Date().toISOString();
  return PLATFORM_META.map((meta) => {
    const matching = accounts.filter((a) => accountPlatformKey(a) === meta.key);
    if (!matching.length) {
      return {
        key: meta.key,
        label: meta.label,
        accountCount: 0,
        remainingPct: null,
        tier: 'none',
        resetsAt: null,
        resetText: 'Not connected',
        limited: false,
      };
    }
    const pool = meta.key === 'claude' && matching.some((a) => !a.own && a.id !== 'personal')
      ? matching.filter((a) => !a.own && a.id !== 'personal')
      : matching;
    const valid = pool.map((a) => accountWeeklyRemaining(a)).filter(Boolean);
    const fallbackValid = !valid.length && pool !== matching
      ? matching.map((a) => accountWeeklyRemaining(a)).filter(Boolean)
      : valid;
    if (!fallbackValid.length) {
      const hasErr = matching.some((a) => a.error);
      const reading = matching.some((a) => a.reading);
      return {
        key: meta.key,
        label: meta.label,
        accountCount: matching.length,
        remainingPct: null,
        tier: 'none',
        resetsAt: null,
        resetText: reading ? 'Reading\u2026' : hasErr ? 'Read failed' : 'Not reported',
        limited: false,
      };
    }
    const avg = Math.round(fallbackValid.reduce((sum, r) => sum + r.remainingPct, 0) / fallbackValid.length);
    const resets = fallbackValid.map((r) => r.resetsAt).filter(Boolean).sort();
    const nextReset = resets[0] || null;
    const countdown = nextReset ? fmtCountdown(nextReset, nowIso) : '';
    const clock = nextReset ? fmtClock(nextReset, nowIso) : '';
    return {
      key: meta.key,
      label: meta.label,
      accountCount: matching.length,
      remainingPct: avg,
      tier: usageTier(avg),
      resetsAt: nextReset,
      resetText: countdown ? 'Resets ' + countdown : clock ? 'Resets ' + clock : 'Active',
      limited: fallbackValid.every((r) => r.limited),
    };
  });
}

function accountDisplayName(a) {
  const plat = accountPlatformKey(a);
  if (plat === 'gemini') return a.label === 'Gemini' ? 'Google \u00b7 Antigravity' : (a.label || 'Google');
  if (plat === 'gpt') return a.label || 'ChatGPT';
  if (plat === 'customcli') return a.label || 'contributor';
  if (a.own || a.id === 'personal') return 'Claude Desktop';
  return a.label || a.id || 'Account';
}

function accountPlatformBadge(a) {
  const plat = accountPlatformKey(a);
  if (plat === 'gpt') return 'ChatGPT';
  if (plat === 'gemini') return 'Google';
  if (plat === 'customcli') return 'contributor';
  return a.own || a.id === 'personal' ? 'Claude Desktop' : 'Claude CLI seat';
}

function orderedCardWindows(a) {
  const ws = Array.isArray(a.windows) ? a.windows : [];
  const main = ['seven_day', 'five_hour'].map((k) => ws.find((w) => w && w.key === k) || { key: k, unseen: true });
  const extra = ws.filter((w) => w && w.key !== 'seven_day' && w.key !== 'five_hour');
  return [...main, ...extra];
}

function renderWindowMeter(h, w, accountLimited, nowIso, winPace = null) {
  const name = windowLabel(w.key);
  const isWeekly = w.key === 'seven_day';
  if (w.unseen) {
    return h(
      'div',
      {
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
      h('div', { class: 'of-umeter-track', 'aria-hidden': 'true' }, h('i', { class: 'of-umeter-fill' })),
    );
  }

  const rawUsed = w.used === null || w.used === undefined || w.used === '' ? NaN : Number(w.used);
  const valid = !w.past && Number.isFinite(rawUsed);
  const remainingPct = !valid
    ? null
    : (accountLimited && isWeekly ? 0 : Math.max(0, Math.min(100, Math.round((1 - rawUsed) * 100))));
  const usedPct = !valid ? null : Math.max(0, Math.min(100, Math.round(rawUsed * 100)));
  const tier = remainingPct === null ? 'none' : usageTier(remainingPct);

  const fill = h('i', { class: cx('of-umeter-fill', 'is-' + tier) });
  if (remainingPct !== null && fill.style && typeof fill.style.setProperty === 'function') {
    fill.style.setProperty('--of-left', remainingPct + '%');
  }

  const expectedRem = valid && winPace && Number.isFinite(Number(winPace.expectedRemainingPct))
    ? Math.max(2, Math.min(98, Math.round(Number(winPace.expectedRemainingPct))))
    : null;
  const paceTick = expectedRem !== null
    ? h('i', { class: 'of-umeter-pace', title: 'Steady 1.0\u00d7 pace target (' + expectedRem + '% remaining)' })
    : null;
  if (paceTick && paceTick.style && typeof paceTick.style.setProperty === 'function') {
    paceTick.style.setProperty('--of-pace-mark', expectedRem + '%');
  }

  const countdown = !w.past && w.resetsAt ? fmtCountdown(w.resetsAt, nowIso) : '';
  const resetClock = w.resetsAt ? fmtClock(w.resetsAt, nowIso) : '';
  const seenClock = w.seenAt ? fmtClock(w.seenAt, nowIso) : '';
  const resetStr = w.past
    ? (resetClock ? 'Reset ' + resetClock : 'Window reset')
    : countdown && resetClock
      ? 'Resets ' + countdown + ' \u00b7 ' + resetClock
      : resetClock
        ? 'Resets ' + resetClock
        : '';

  let paceHint = '';
  if (valid && winPace && winPace.status && winPace.status !== 'unknown' && winPace.status !== 'reset') {
    if (winPace.status === 'throttle' && winPace.runsOutEarlyText) {
      paceHint = (winPace.paceRatio ? winPace.paceRatio.toFixed(1) + '\u00d7 pace \u00b7 ' : '') + 'dry ~' + winPace.runsOutEarlyText + ' early';
    } else if (winPace.status === 'keep-rolling') {
      paceHint = (winPace.paceRatio ? winPace.paceRatio.toFixed(1) + '\u00d7 pace \u00b7 ' : (winPace.elapsedPct != null ? Math.round(winPace.elapsedPct) + '% elapsed \u00b7 ' : '')) + (winPace.badge || 'Keep rolling');
    } else if (winPace.status === 'use-it') {
      paceHint = 'Use before reset' + (winPace.targetBudgetPerHourPct != null ? ' \u00b7 ' + winPace.targetBudgetPerHourPct + '%/hr' : '');
    } else if (winPace.status === 'watch' && winPace.paceRatio) {
      paceHint = winPace.paceRatio.toFixed(1) + '\u00d7 pace';
    } else if (winPace.elapsedPct != null) {
      paceHint = Math.round(winPace.elapsedPct) + '% elapsed';
    }
  }

  const valueDisplay = remainingPct === null
    ? (w.past ? 'Reset' : '\u2013')
    : remainingPct === 0
      ? '0% left'
      : remainingPct + '% left';

  const ariaValueText = remainingPct === null
    ? (w.past ? 'Window reset' + (resetClock ? ' at ' + resetClock : '') : 'Not reported')
    : remainingPct + '% left (' + usedPct + '% used)' + (paceHint ? ', ' + paceHint : '') + (resetStr ? ', ' + resetStr : '');

  return h(
    'div',
    {
      class: cx('of-umeter', isWeekly && 'is-weekly', 'is-' + tier, w.past && 'is-past'),
      role: 'meter',
      'aria-label': name,
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-valuenow': remainingPct === null ? null : String(remainingPct),
      'aria-valuetext': ariaValueText,
    },
    h('div', { class: 'of-umeter-top' },
      h('span', { class: 'of-umeter-label' }, name),
      h('b', { class: cx('of-umeter-val', 'is-' + tier) }, valueDisplay)),
    h('div', { class: 'of-umeter-track', 'aria-hidden': 'true' }, fill, paceTick),
    resetStr || paceHint || seenClock
      ? h('div', { class: 'of-umeter-meta' },
          resetStr ? h('span', { class: 'of-umeter-reset' }, resetStr) : null,
          paceHint
            ? h('span', { class: cx('of-umeter-pace-note', winPace && 'is-' + winPace.status) }, paceHint)
            : (seenClock ? h('span', { class: 'of-umeter-seen' }, 'Seen ' + seenClock) : null))
      : null,
  );
}

function renderUsageCard(h, a, { nowIso, busy, note, expanded = false, onToggleExpand = null, showDevDetails = false }) {
  const plat = accountPlatformKey(a);
  const checking = Boolean(busy && busy.id === a.id);
  const simple = plat === 'gpt' || Boolean(a.ownNumbers);
  const weekly = accountWeeklyRemaining(a);
  const q = a.queue || null;
  const last = Array.isArray(a.last) ? a.last.slice(0, 3) : [];
  const hasRunnerDetails = !simple && (q || last.length > 0);
  const ownLabel = a.label || a.id;

  const chips = [];
  if (Array.isArray(a.seats)) {
    for (const s of a.seats) {
      if (typeof s === 'string' && s.trim()) chips.push({ text: s.trim(), kind: 'seat' });
    }
  }
  const planText = a.tier || (a.plan ? (PLAN_LABEL[a.plan] || a.plan) + ' plan' : '');
  if (planText) chips.push({ text: planText, kind: 'plan' });
  if (a.credits && (a.credits.hasCredits || a.credits.unlimited)) {
    const credLabel = a.credits.unlimited
      ? 'Unlimited credits'
      : (Number.isFinite(Number(a.credits.balance)) ? 'Credits \u00b7 ' + fmtInt(Math.round(Number(a.credits.balance))) : 'Paid credits');
    chips.push({ text: credLabel, kind: 'plan' });
  }

  const kept = a.stale && a.goodAt
    ? ' \u00b7 cached from ' + fmtClock(a.goodAt, nowIso) + ' (' + fmtElapsed(a.goodAt, nowIso) + ' old)'
    : '';
  const why = a.error ? a.error.message || a.error.exit || 'no answer' : '';
  const footText = (checking
    ? 'Checking live allowance\u2026'
    : note && !note.ok
      ? 'Probe failed: ' + (note.line || 'no answer')
      : a.own
        ? 'Personal plan \u00b7 not probed'
        : a.ownNumbers
          ? (a.error ? 'Couldn\u2019t read ' + ownLabel + ': ' + why : a.reading ? 'Reading ' + ownLabel + '\u2026' : a.seenAt ? ownLabel + ' reported ' + fmtClock(a.seenAt, nowIso) : ownLabel + ' has not reported usage yet')
          : plat === 'gpt'
            ? (a.unread ? 'Codex log unreadable' + (why ? ': ' + why.replace(/^Codex\u2019s usage log could not be read: /, '') : '') : a.seenAt ? 'Codex turn ' + fmtClock(a.seenAt, nowIso) : 'No Codex usage recorded yet')
            : a.error
              ? 'Read error: ' + why
              : a.seenAt
                ? 'Last read ' + fmtClock(a.seenAt, nowIso)
                : 'Not read yet') + kept;

  const queueSummary = q
    ? [
        (q.waiting || 0) + ' waiting',
        (q.running || 0) + ' running',
        (q.done || 0) + ' done',
        q.failed > 0 ? q.failed + ' failed' : null,
      ].filter(Boolean).join(' \u00b7 ')
    : (last.length ? 'Last ' + last.length + ' results' : '');

  const accPace = a && a.pacing && typeof a.pacing === 'object' ? a.pacing : null;
  const paceBadge = !a.limited && !a.stale && accPace && accPace.badge && ['throttle', 'cooldown-5h', 'use-it', 'use-it-5h', 'watch', 'keep-rolling'].includes(accPace.status)
    ? accPace.badge
    : (!a.limited && !a.stale && accPace && accPace.keepRolling ? 'Keep rolling' : null);
  const paceTagClass = accPace
    ? (accPace.status === 'throttle' || accPace.status === 'at-limit'
        ? 'is-low'
        : accPace.status === 'cooldown-5h' || accPace.status === 'watch'
          ? 'is-warn'
          : (accPace.status === 'keep-rolling' || accPace.keepRolling)
            ? 'is-keep-rolling'
            : 'is-squeeze')
    : '';
  const showAdvice = !a.stale && accPace && accPace.recommendation && ['at-limit', 'throttle', 'cooldown-5h', 'use-it', 'use-it-5h'].includes(accPace.status);

  return h(
    'li',
    {
      class: cx('of-usage-card', 'is-plat-' + plat, checking && 'is-busy', a.limited && 'is-limited', a.stale && 'is-stale', accPace && 'is-pace-' + accPace.status),
      id: 'usage-' + a.id,
      'data-platform': plat,
      'aria-busy': checking ? 'true' : null,
    },
    h('header', { class: 'of-usage-card-head' },
      h('div', { class: 'of-usage-card-title' },
        h('div', { class: 'of-usage-card-name-row' },
          h('h3', { class: 'of-usage-card-name' }, accountDisplayName(a)),
          h('span', { class: cx('of-usage-plat-tag', 'is-plat-' + plat) }, accountPlatformBadge(a)),
          a.limited ? h('span', { class: 'of-usage-status-tag is-low' }, 'At limit') : null,
          !a.limited && a.stale ? h('span', { class: 'of-usage-status-tag is-warn' }, 'Stale') : null,
          paceBadge ? h('span', { class: cx('of-usage-status-tag', paceTagClass) }, paceBadge) : null),
        chips.length
          ? h('div', { class: 'of-usage-chips', 'aria-label': 'Seats and plan' },
              chips.map((c) => h('span', { class: cx('of-usage-chip', 'is-' + c.kind) }, c.text)))
          : null),
      weekly
        ? h('div', { class: cx('of-usage-card-ring', 'is-' + weekly.tier), title: weekly.remainingPct + '% weekly usage left' },
            buildRingSvg(h, weekly.remainingPct, { size: 44, strokeWidth: 3.6, cls: 'of-card-ring-svg' }),
            h('span', { class: 'of-usage-card-ring-num', 'aria-hidden': 'true' }, weekly.remainingPct + '%'))
        : null),
    h('div', { class: 'of-usage-meters' }, orderedCardWindows(a).map((w) => renderWindowMeter(h, w, Boolean(a.limited), nowIso, accPace?.windows?.[w.key] || null))),
    showAdvice ? h('p', { class: cx('of-usage-advice', 'is-' + accPace.status) }, accPace.recommendation) : null,
    !simple
      ? h('p', { class: cx('of-usage-now', !a.running && 'is-idle', a.running && a.running.stopped && 'is-stopped') },
          h('i', { 'aria-hidden': 'true' }),
          a.running
            ? [
                h('span', { class: 'of-usage-title' }, a.running.title),
                h('span', { class: 'of-usage-for' }, a.running.stopped ? 'Stopped' : fmtElapsed(a.running.startedAt, nowIso)),
              ]
            : h('span', { class: 'of-usage-title' }, 'Idle \u00b7 nothing running'))
      : null,
    showDevDetails && hasRunnerDetails
      ? h('details', {
          class: 'of-usage-details',
          open: expanded ? true : null,
          ontoggle: (e) => {
            if (onToggleExpand) onToggleExpand(a.id, Boolean(e.currentTarget && e.currentTarget.open));
          },
        },
        h('summary', { class: 'of-usage-details-sum' },
          h('span', { class: 'of-usage-details-summary-text' }, 'Queue & recent \u00b7 ' + queueSummary),
          h('span', { class: 'of-usage-details-chev', 'aria-hidden': 'true' }, '\u25be')),
        h('div', { class: 'of-usage-details-body' },
          q
            ? h('ul', { class: 'of-usage-queue', 'aria-label': 'Queue counts' },
                [['waiting', 'Waiting'], ['running', 'Running'], ['done', 'Done'], ['failed', 'Failed']].map(([k, word]) =>
                  h('li', { class: cx('is-' + k, k === 'failed' && q[k] > 0 && 'is-some') },
                    h('b', null, String(q[k] || 0)),
                    h('span', null, word))))
            : null,
          last.length
            ? h('ol', { class: 'of-usage-last', 'aria-label': 'Last 3 results' }, last.map((r) =>
                h('li', { class: 'is-' + (r.state === 'done' ? 'done' : 'failed'), title: r.at ? fmtClock(r.at, nowIso) : null },
                  h('b', null, r.state === 'done' ? 'Done' : 'Failed'),
                  h('span', null, r.title))))
            : h('p', { class: 'of-usage-last-empty' }, 'No completed runs recorded yet.')))
      : null,
    h('p', { class: cx('of-usage-seen', ((note && !note.ok) || a.error) && !checking && 'is-bad') }, footText),
  );
}

function renderPacingStrip(h, pacing, idp) {
  if (!pacing || typeof pacing !== 'object') return null;
  const throttle = Array.isArray(pacing.throttle) ? pacing.throttle : [];
  const squeeze = Array.isArray(pacing.squeeze) ? pacing.squeeze : [];
  if (!throttle.length && !squeeze.length) return null;
  const jumpTo = (accountId) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('usage-' + accountId);
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  return h(
    'section',
    { class: 'of-usage-pacing', id: idp + '-pacing', 'aria-label': 'Window pacing guidance' },
    throttle.length
      ? h('div', { class: 'of-usage-pacing-row is-throttle' },
          h('span', { class: 'of-usage-pacing-k' }, 'Throttle'),
          h('div', { class: 'of-usage-pacing-pills' }, throttle.slice(0, 4).map((x) => {
            const pw = x.windows && x.primaryWindow ? x.windows[x.primaryWindow] : null;
            const detail = x.status === 'at-limit'
              ? 'at limit'
              : pw && pw.runsOutEarlyText
                ? (pw.paceRatio ? pw.paceRatio.toFixed(1) + '\u00d7 \u00b7 ' : '') + 'dry ~' + pw.runsOutEarlyText + ' early'
                : (pw && pw.remainingPct != null ? Math.round(pw.remainingPct) + '% left' : 'slow down');
            return h('button', { type: 'button', class: 'of-usage-pacing-pill is-throttle', title: x.recommendation || x.headline, onclick: () => jumpTo(x.accountId) },
              h('b', null, x.label),
              h('span', null, detail));
          })))
      : null,
    squeeze.length
      ? h('div', { class: 'of-usage-pacing-row is-squeeze' },
          h('span', { class: 'of-usage-pacing-k' }, 'Use before reset'),
          h('div', { class: 'of-usage-pacing-pills' }, squeeze.slice(0, 5).map((x) => {
            const pw = x.windows && x.primaryWindow ? x.windows[x.primaryWindow] : null;
            const detail = pw && pw.remainingPct != null
              ? Math.round(pw.remainingPct) + '% left' + (pw.remainingText ? ' \u00b7 ' + pw.remainingText : '')
              : 'expiring soon';
            return h('button', { type: 'button', class: 'of-usage-pacing-pill is-squeeze', title: x.recommendation || x.headline, onclick: () => jumpTo(x.accountId) },
              h('b', null, x.label),
              h('span', null, detail));
          })))
      : null,
  );
}

function renderSkillTelemetry(h, skillUsage, idp) {
  if (!skillUsage || !skillUsage.summary) return null;
  const s = skillUsage.summary;
  const rows = Array.isArray(skillUsage.skills) ? skillUsage.skills : [];
  if (!rows.length && !s.totalRuns) return null;
  const lint = s.lint || { total: 0, pass: 0, warn: 0, fail: 0 };
  return h(
    'section',
    { class: 'of-skill-tel', id: idp + '-skills', 'aria-label': 'Skill usage and cost telemetry' },
    h('header', { class: 'of-skill-tel-head' },
      h('h3', null, 'Skill telemetry'),
      lint.total
        ? h('span', { class: cx('of-skill-lint-summary', lint.fail > 0 ? 'is-fail' : lint.warn > 0 ? 'is-warn' : 'is-pass') },
            lint.pass + '/' + lint.total + ' lint pass' + (lint.warn ? ' \u00b7 ' + lint.warn + ' warn' : '') + (lint.fail ? ' \u00b7 ' + lint.fail + ' fail' : ''))
        : null),
    h('div', { class: 'of-skill-tel-kpis' },
      h('div', { class: 'of-skill-kpi' }, h('b', null, fmtInt(s.totalRuns || 0)), h('span', null, 'Runs')),
      h('div', { class: 'of-skill-kpi' }, h('b', null, s.avgSuccessRate != null ? s.avgSuccessRate + '%' : '\u2014'), h('span', null, 'Pass rate')),
      h('div', { class: 'of-skill-kpi' }, h('b', null, fmtDurMs(s.medianDurationMs)), h('span', null, 'Median time')),
      h('div', { class: 'of-skill-kpi' }, h('b', null, s.totalCostUsd ? fmtUsd(s.totalCostUsd) : '$0.00'), h('span', null, 'Est. cost'))),
    rows.length
      ? h('ul', { class: 'of-skill-tel-list' }, rows.slice(0, 12).map((r) =>
          h('li', { class: 'of-skill-tel-row', 'data-skill': r.skill },
            h('div', { class: 'of-skill-tel-main' },
              h('b', null, r.skill),
              h('span', { class: cx('of-skill-tier', 'is-' + (r.tier || 'domain')) }, r.tier || 'domain'),
              r.lintStatus
                ? h('span', { class: cx('of-skill-lint', 'is-' + r.lintStatus) },
                    r.lintStatus === 'pass' ? 'Lint pass' : r.lintStatus === 'warn' ? 'Lint warn' : 'Lint fail')
                : null),
            h('div', { class: 'of-skill-tel-stats' },
              h('span', null, fmtInt(r.runs) + (r.runs === 1 ? ' run' : ' runs')),
              r.successRate != null ? h('span', null, r.successRate + '% ok') : null,
              r.medianDurationMs != null ? h('span', null, fmtDurMs(r.medianDurationMs)) : null,
              r.avgCostUsd != null ? h('span', null, fmtUsd(r.avgCostUsd) + '/run') : null))))
      : null,
  );
}

export function ofUsageView(h, {
  data = null,
  busy = null,
  notes = {},
  error = '',
  filter = 'all',
  expandedCards = null,
  onFilter = null,
  onToggleExpand = null,
  onRefresh = null,
  onClose = null,
  onOpenSwarms = null,
  onOpenPapercuts = null,
  onBodyScroll = null,
  onUserScrollIntent = null,
  showDevDetails = false,
  idp = 'of-usage',
} = {}) {
  const nowIso = data && data.now ? data.now : new Date().toISOString();
  const asOf = data && data.now ? fmtClock(data.now, nowIso) : '';
  const allAccounts = (data && Array.isArray(data.accounts) ? data.accounts : []).toSorted((a, b) => {
    const pa = PLATFORM_ORDER[accountPlatformKey(a)] ?? 9;
    const pb = PLATFORM_ORDER[accountPlatformKey(b)] ?? 9;
    if (pa !== pb) return pa - pb;
    if (Boolean(a.own) !== Boolean(b.own)) return a.own ? 1 : -1;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  const activeFilter = ['all', 'claude', 'gpt', 'gemini', 'customcli'].includes(filter) ? filter : 'all';
  const filteredAccounts = activeFilter === 'all'
    ? allAccounts
    : allAccounts.filter((a) => accountPlatformKey(a) === activeFilter);
  const tiles = platformSummaryTiles(data);
  const expanded = expandedCards instanceof Set ? expandedCards : new Set();

  const slot = () => h('li', { class: 'of-usage-card is-loading', 'aria-hidden': 'true' },
    h('span', { class: 'of-usage-slot of-usage-slot-name' }),
    h('span', { class: 'of-usage-slot' }),
    h('span', { class: 'of-usage-slot' }),
    h('span', { class: 'of-usage-slot of-usage-slot-foot' }));

  const filterPills = [
    { key: 'all', label: 'All' },
    ...PLATFORM_META.map((m) => ({ key: m.key, label: m.label })),
  ];

  const staleNames = data && Array.isArray(data.stale) && data.stale.length
    ? data.stale.map((id) => {
        const found = allAccounts.find((x) => x.id === id);
        return found ? accountDisplayName(found) : id;
      }).join(', ')
    : '';

  return h(
    'div',
    { class: 'of-usage', id: idp, 'aria-busy': !data && !error ? 'true' : null },
    h('header', { class: 'of-usage-head' },
      onClose
        ? h('button', {
            type: 'button',
            class: 'of-rail-back of-usage-back',
            id: idp + '-back',
            'aria-label': 'Close Usage',
            title: 'Close Usage',
            onclick: onClose,
          }, h('span', { 'aria-hidden': 'true' }, '\u2039'))
        : null,
      h('div', { class: 'of-usage-head-main' },
        h('h2', { id: idp + '-title' }, 'Usage'),
        asOf ? h('span', { class: 'of-usage-asof', id: idp + '-asof' }, 'As of ' + asOf) : null),
      h('div', { class: 'of-usage-head-actions' },
        onOpenSwarms
          ? h('button', {
              type: 'button',
              class: 'of-btn of-usage-swarm-btn',
              id: idp + '-swarms',
              onclick: onOpenSwarms,
            }, data && data.pacing && Array.isArray(data.pacing.squeeze) && data.pacing.squeeze.length ? 'Swarm excess' : 'Run Swarm')
          : null,
        onOpenPapercuts
          ? h('button', {
              type: 'button',
              class: 'of-btn of-usage-pc-btn',
              id: idp + '-papercuts',
              onclick: onOpenPapercuts,
            }, 'Papercuts')
          : null,
        onRefresh
          ? h('button', {
              type: 'button',
              class: 'of-btn is-primary of-usage-refresh',
              id: idp + '-refresh',
              'aria-disabled': busy || (!data && !error) ? 'true' : null,
              onclick: onRefresh,
            }, busy ? 'Checking ' + busy.at + '/' + busy.of : (!data && error ? 'Retry' : 'Refresh'))
          : null)),
    h(
      'div',
      {
        class: 'of-usage-body',
        id: idp + '-body',
        onscroll: onBodyScroll || null,
        onwheel: onUserScrollIntent || null,
        ontouchmove: onUserScrollIntent || null,
      },
      error ? h('p', { class: 'of-usage-banner is-error', role: 'alert' }, error) : null,
      data && data.filesAt && !data.runner
        ? h('p', { class: 'of-usage-banner is-warn', role: 'status' }, 'The seat runner folder isn\u2019t connected on this machine.')
        : null,
      staleNames
        ? h('p', { class: 'of-usage-banner is-muted', id: idp + '-stale', role: 'status' }, 'Not current: ' + staleNames)
        : null,
      data && data.pacing ? renderPacingStrip(h, data.pacing, idp) : null,
      h('section', { class: 'of-usage-strip', 'aria-label': 'Weekly allowance by platform' },
        h('div', { class: 'of-usage-platforms' }, tiles.map((t) => {
          const pressed = activeFilter === t.key;
          const pctLabel = t.remainingPct === null ? '\u2013' : t.remainingPct + '%';
          const statusLine = t.remainingPct === null
            ? t.resetText
            : t.limited
              ? 'At limit'
              : t.remainingPct + '% left';
          return h(
            'button',
            {
              type: 'button',
              class: cx('of-usage-plat', 'is-plat-' + t.key, 'is-' + t.tier, pressed && 'is-active', t.accountCount === 0 && 'is-empty'),
              id: idp + '-plat-' + t.key,
              'aria-pressed': String(pressed),
              'aria-label': t.label + (t.remainingPct !== null ? ', ' + t.remainingPct + '% weekly left, ' + t.resetText : ', ' + t.resetText),
              onclick: () => {
                if (onFilter) onFilter(pressed ? 'all' : t.key);
              },
            },
            h('span', { class: 'of-usage-plat-ring', 'aria-hidden': 'true' },
              buildRingSvg(h, t.remainingPct, { size: 46, strokeWidth: 3.8, cls: 'of-plat-ring-svg', showEmpty: true }),
              h('span', { class: cx('of-usage-plat-pct', 'is-' + t.tier) }, pctLabel)),
            h('span', { class: 'of-usage-plat-copy' },
              h('b', { class: 'of-usage-plat-name' }, t.label),
              h('span', { class: cx('of-usage-plat-left', 'is-' + t.tier) }, statusLine),
              t.remainingPct !== null ? h('span', { class: 'of-usage-plat-reset' }, t.resetText) : null),
          );
        })),
        h('div', { class: 'of-usage-filters', role: 'group', 'aria-label': 'Filter accounts by platform' },
          filterPills.map((p) => {
            const count = p.key === 'all' ? allAccounts.length : allAccounts.filter((a) => accountPlatformKey(a) === p.key).length;
            const active = activeFilter === p.key;
            return h(
              'button',
              {
                type: 'button',
                class: cx('of-usage-filter', active && 'is-active'),
                id: idp + '-filter-' + p.key,
                'aria-pressed': String(active),
                onclick: () => { if (onFilter) onFilter(p.key); },
              },
              p.label,
              data ? h('span', { class: 'of-usage-filter-count' }, String(count)) : null,
            );
          }))),
      !data && !error
        ? h('ul', { class: 'of-usage-cards' }, [slot(), slot(), slot(), slot()])
        : null,
      data && filteredAccounts.length
        ? h('ul', { class: 'of-usage-cards', 'aria-label': 'Account allowances' },
            filteredAccounts.map((a) =>
              renderUsageCard(h, a, {
                nowIso,
                busy,
                note: notes[a.id],
                expanded: expanded.has(a.id),
                onToggleExpand,
                showDevDetails,
              })))
        : null,
      data && !filteredAccounts.length
        ? h('div', { class: 'of-usage-empty' },
            h('p', null, activeFilter === 'all' ? 'No accounts reported yet.' : 'No accounts reported for this platform yet.'),
            activeFilter !== 'all' && onFilter
              ? h('button', { type: 'button', class: 'of-btn', onclick: () => onFilter('all') }, 'Show all platforms')
              : null)
        : null,
      showDevDetails && data && data.skillUsage ? renderSkillTelemetry(h, data.skillUsage, idp) : null,
    ),
  );
}
