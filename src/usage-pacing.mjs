import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { officeTeamLine } from './intake.mjs';

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MIN_MS = 60 * 1000;

export const DEFAULT_PACING_POLICY = Object.freeze({
  minElapsedPctForRatio: 4,
  weeklyThrottleDeltaPct: 15,
  weeklyThrottleRatio: 1.35,
  weeklyThrottleMinEarlyMs: 6 * HOUR_MS,
  weeklyLowRemainingPct: 15,
  weeklyLowMinTimeLeftPct: 20,
  weeklyWatchDeltaPct: 8,
  weeklySqueezeMinRemainingPct: 30,
  weeklySqueezeMaxTimeLeftPct: 35,
  weeklyFinalSqueezeMinRemainingPct: 20,
  weeklyFinalSqueezeMaxTimeLeftPct: 18,
  shortThrottleDeltaPct: 20,
  shortThrottleRatio: 1.45,
  shortThrottleMinEarlyMs: 30 * MIN_MS,
  shortLowRemainingPct: 15,
  shortLowMinTimeLeftPct: 25,
  shortSqueezeMinRemainingPct: 45,
  shortSqueezeMaxTimeLeftPct: 30,
  weeklySafeBufferPct: 12,
  weeklySafeCapMaxPct: 88,
  shortSafeBufferPct: 15,
  shortSafeCapMaxPct: 90,
  maxHistorySamples: 48,
  historyMaxAgeMs: 24 * HOUR_MS,
  minVelocitySpanMs: 10 * MIN_MS,
  minSampleIntervalMs: 15 * MIN_MS,
  minSampleDeltaFrac: 0.005,
});

export const DEFAULT_MONITOR_CONFIG = Object.freeze({
  enabled: true,
  notifyCoordinator: true,
  throttleCooldownHours: 4,
  atLimitCooldownHours: 2,
  squeezeCooldownHours: 8,
  coordinatorSeatIds: null,
  mutedAccounts: {},
  keepRollingAccounts: {},
});

export function normalizeAccountCredits(account) {
  const c = account && typeof account === 'object' ? account.credits : null;
  if (!c || typeof c !== 'object' || Array.isArray(c)) {
    return { active: false, unlimited: false, balance: null, spendControlReached: false };
  }
  const spendControlReached = c.spendControlReached === true || c.spend_control_reached === true;
  const unlimited = c.unlimited === true;
  const rawBal = typeof c.balance === 'number'
    ? c.balance
    : (typeof c.balance === 'string' && /^-?\d+(?:\.\d+)?$/.test(c.balance.trim()) ? Number(c.balance.trim()) : null);
  const balance = rawBal !== null && Number.isFinite(rawBal) ? round2(rawBal) : null;
  const explicitHas = c.hasCredits === true || c.has_credits === true;
  const active = !spendControlReached && (unlimited || (explicitHas && (balance === null || balance > 0)) || (c.hasCredits !== false && c.has_credits !== false && balance !== null && balance > 0));
  return { active, unlimited, balance, spendControlReached };
}

export function resolveKeepRolling(account, config = null) {
  const id = account?.id ? String(account.id) : '';
  const direct = account?.keepRolling;
  if (direct === true) {
    return { active: true, note: typeof account.keepRollingNote === 'string' ? account.keepRollingNote.trim().slice(0, 200) || null : null, source: 'account' };
  }
  if (direct && typeof direct === 'object' && direct.enabled !== false) {
    return { active: true, note: typeof direct.note === 'string' ? direct.note.trim().slice(0, 200) || null : null, source: 'account' };
  }
  const entry = id && config && typeof config === 'object' && config.keepRollingAccounts && typeof config.keepRollingAccounts === 'object'
    ? config.keepRollingAccounts[id]
    : null;
  if (entry === true) return { active: true, note: null, source: 'config' };
  if (entry && typeof entry === 'object' && entry.enabled !== false) {
    return { active: true, note: typeof entry.note === 'string' ? entry.note.trim().slice(0, 200) || null : null, source: 'config' };
  }
  return { active: false, note: null, source: null };
}

export function windowDurationMs(key) {
  const k = String(key || '').toLowerCase();
  if (!k) return null;
  if (k === 'five_hour' || k === '5h') return 5 * HOUR_MS;
  if (k === 'seven_day' || k === 'weekly' || k.startsWith('seven_day_')) return 7 * DAY_MS;
  if (k === 'one_day' || k === 'daily' || k === '24h') return DAY_MS;
  const wm = /^window_(\d+)m$/.exec(k);
  if (wm) {
    const mins = Number(wm[1]);
    return Number.isFinite(mins) && mins > 0 ? mins * MIN_MS : null;
  }
  const wh = /^(\d+)h$/.exec(k);
  if (wh) {
    const hrs = Number(wh[1]);
    return Number.isFinite(hrs) && hrs > 0 ? hrs * HOUR_MS : null;
  }
  return null;
}

export function fmtDurationShort(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '0m';
  const totalMin = Math.round(ms / MIN_MS);
  if (totalMin < 60) return totalMin + 'm';
  const totalHours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHours < 24) return remMin ? `${totalHours}h ${remMin}m` : `${totalHours}h`;
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours ? `${days}d ${remHours}h` : `${days}d`;
}

function round1(n) {
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
}

function round2(n) {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function isPrimaryWindow(key) {
  return key === 'seven_day' || key === 'five_hour' || /^window_\d+m$/.test(String(key || ''));
}

function isWeeklyWindow(key, durationMs) {
  const k = String(key || '').toLowerCase();
  return k === 'seven_day' || k.startsWith('seven_day_') || (Number.isFinite(durationMs) && durationMs >= 3 * DAY_MS);
}

export function updateUsageHistory(history, accounts, nowMs = Date.now(), policy = DEFAULT_PACING_POLICY) {
  const out = history && typeof history === 'object' && !Array.isArray(history) ? { ...history } : {};
  const maxAge = policy.historyMaxAgeMs || DEFAULT_PACING_POLICY.historyMaxAgeMs;
  const maxSamples = policy.maxHistorySamples || DEFAULT_PACING_POLICY.maxHistorySamples;
  const minInterval = policy.minSampleIntervalMs || DEFAULT_PACING_POLICY.minSampleIntervalMs;
  const minDelta = policy.minSampleDeltaFrac || DEFAULT_PACING_POLICY.minSampleDeltaFrac;

  for (const a of Array.isArray(accounts) ? accounts : []) {
    if (!a || !a.id || a.error || a.stale) continue;
    for (const w of Array.isArray(a.windows) ? a.windows : []) {
      if (!w || !w.key || w.past) continue;
      const used = Number(w.used);
      if (!Number.isFinite(used)) continue;
      const resetsAt = w.resetsAt && Number.isFinite(Date.parse(w.resetsAt)) ? new Date(Date.parse(w.resetsAt)).toISOString() : null;
      const sampleAt = w.seenAt && Number.isFinite(Date.parse(w.seenAt)) ? Date.parse(w.seenAt) : nowMs;
      if (sampleAt > nowMs + 5 * MIN_MS) continue;
      const hKey = `${a.id}:${w.key}`;
      const prev = out[hKey] && typeof out[hKey] === 'object' ? out[hKey] : null;
      let samples = Array.isArray(prev?.samples) ? prev.samples.filter((s) => s && Number.isFinite(s.at) && Number.isFinite(s.used) && nowMs - s.at <= maxAge) : [];

      const prevResetsMs = prev?.resetsAt ? Date.parse(prev.resetsAt) : NaN;
      const curResetsMs = resetsAt ? Date.parse(resetsAt) : NaN;
      const resetChanged = Number.isFinite(prevResetsMs) && Number.isFinite(curResetsMs) && Math.abs(curResetsMs - prevResetsMs) > 10 * MIN_MS;
      const last = samples[samples.length - 1] || null;
      const usageDropped = last && used < last.used - 0.05;
      if (resetChanged || usageDropped) samples = [];

      const latest = samples[samples.length - 1] || null;
      const shouldAppend = !latest
        || (sampleAt > latest.at && (Math.abs(used - latest.used) >= minDelta || sampleAt - latest.at >= minInterval));
      if (shouldAppend) {
        samples = [...samples, { at: sampleAt, used: round2(clamp(used, 0, 1)) }].slice(-maxSamples);
      }
      out[hKey] = { resetsAt, samples };
    }
  }
  return out;
}

export function computeRecentBurnPerHourPct(samples, nowMs = Date.now(), policy = DEFAULT_PACING_POLICY) {
  if (!Array.isArray(samples) || samples.length < 2) return null;
  const clean = samples
    .filter((s) => s && Number.isFinite(s.at) && Number.isFinite(s.used))
    .toSorted((a, b) => a.at - b.at);
  if (clean.length < 2) return null;
  const newest = clean[clean.length - 1];
  if (nowMs - newest.at > 6 * HOUR_MS) return null;
  const minSpan = policy.minVelocitySpanMs || DEFAULT_PACING_POLICY.minVelocitySpanMs;
  const lookbackStart = newest.at - 3 * HOUR_MS;
  let base = clean[0];
  for (const s of clean) {
    if (s.at <= lookbackStart) base = s;
    else break;
  }
  const spanMs = newest.at - base.at;
  if (spanMs < minSpan) return null;
  const deltaPct = (newest.used - base.used) * 100;
  if (deltaPct < 0) return 0;
  return {
    burnPerHourPct: round2(deltaPct / (spanMs / HOUR_MS)),
    spanMinutes: Math.round(spanMs / MIN_MS),
    deltaPct: round1(deltaPct),
    sampleCount: clean.length,
  };
}

export function analyzeWindowPacing(w, { nowMs = Date.now(), limited = false, samples = null, policy = DEFAULT_PACING_POLICY, noThrottleReason = null } = {}) {
  const p = { ...DEFAULT_PACING_POLICY, ...(policy || {}) };
  const key = String(w?.key || '');
  const durationMs = windowDurationMs(key);
  const weekly = isWeeklyWindow(key, durationMs);
  const resetsMs = w?.resetsAt ? Date.parse(w.resetsAt) : NaN;
  const past = Boolean(w?.past) || (Number.isFinite(resetsMs) && resetsMs <= nowMs);
  const rawUsed = w?.used === null || w?.used === undefined || w?.used === '' ? NaN : Number(w.used);

  if (past) {
    return {
      key,
      weekly,
      status: 'reset',
      badge: 'Reset',
      usedPct: 0,
      remainingPct: 100,
      elapsedPct: 0,
      remainingTimePct: 100,
      expectedRemainingPct: 100,
      paceDeltaPct: 0,
      paceRatio: null,
      remainingMs: 0,
      remainingText: 'Reset',
      targetBudgetPerHourPct: null,
      safeCapPct: null,
      recentBurnPerHourPct: null,
      projectedExhaustAt: null,
      runsOutEarlyMs: 0,
      runsOutEarlyText: null,
      projectedUnusedAtResetPct: null,
      summary: 'Window has already reset.',
    };
  }

  if (!Number.isFinite(rawUsed) || !Number.isFinite(resetsMs) || !Number.isFinite(durationMs) || durationMs <= 0) {
    return {
      key,
      weekly,
      status: 'unknown',
      badge: null,
      usedPct: Number.isFinite(rawUsed) ? round1(clamp(rawUsed * 100, 0, 100)) : null,
      remainingPct: Number.isFinite(rawUsed) ? round1(clamp((1 - rawUsed) * 100, 0, 100)) : null,
      elapsedPct: null,
      remainingTimePct: null,
      expectedRemainingPct: null,
      paceDeltaPct: null,
      paceRatio: null,
      remainingMs: Number.isFinite(resetsMs) ? Math.max(0, resetsMs - nowMs) : null,
      remainingText: Number.isFinite(resetsMs) ? fmtDurationShort(Math.max(0, resetsMs - nowMs)) : null,
      targetBudgetPerHourPct: null,
      safeCapPct: null,
      recentBurnPerHourPct: null,
      projectedExhaustAt: null,
      runsOutEarlyMs: 0,
      runsOutEarlyText: null,
      projectedUnusedAtResetPct: null,
      summary: 'Insufficient reset-window data for pacing.',
    };
  }

  const usedPct = round1(limited && weekly ? 100 : clamp(rawUsed * 100, 0, 100));
  const remainingPct = round1(clamp(100 - usedPct, 0, 100));
  const remainingMs = Math.max(0, resetsMs - nowMs);
  const clampedRemMs = Math.min(durationMs, remainingMs);
  const elapsedMs = Math.max(0, durationMs - clampedRemMs);
  const elapsedPct = round1(clamp((elapsedMs / durationMs) * 100, 0, 100));
  const remainingTimePct = round1(clamp(100 - elapsedPct, 0, 100));
  const expectedRemainingPct = remainingTimePct;
  const paceDeltaPct = round1(usedPct - elapsedPct);
  const paceRatio = elapsedPct >= p.minElapsedPctForRatio ? round2(usedPct / elapsedPct) : null;

  const remainingHours = remainingMs / HOUR_MS;
  const elapsedHours = elapsedMs / HOUR_MS;
  const targetBudgetPerHourPct = remainingHours > 0.05 ? round2(remainingPct / remainingHours) : null;
  const cumulativeBurnPerHourPct = elapsedHours >= (weekly ? 2 : 0.25) ? round2(usedPct / elapsedHours) : null;
  const recentVel = computeRecentBurnPerHourPct(samples, nowMs, p);
  const recentBurnPerHourPct = recentVel ? recentVel.burnPerHourPct : null;

  const projectionBurnPctHr = Math.max(cumulativeBurnPerHourPct || 0, recentBurnPerHourPct || 0);
  let projectedExhaustAt = null;
  let runsOutEarlyMs = 0;
  if (remainingPct > 0 && projectionBurnPctHr > 0.01) {
    const hoursToEmpty = remainingPct / projectionBurnPctHr;
    const msToEmpty = hoursToEmpty * HOUR_MS;
    if (msToEmpty < remainingMs) {
      projectedExhaustAt = new Date(nowMs + msToEmpty).toISOString();
      runsOutEarlyMs = Math.max(0, remainingMs - msToEmpty);
    }
  }
  const projectedUnusedAtResetPct = cumulativeBurnPerHourPct != null
    ? round1(clamp(remainingPct - cumulativeBurnPerHourPct * remainingHours, 0, 100))
    : remainingPct;

  const safeCapPct = weekly
    ? Math.min(p.weeklySafeCapMaxPct, Math.round(elapsedPct + p.weeklySafeBufferPct))
    : Math.min(p.shortSafeCapMaxPct, Math.round(elapsedPct + p.shortSafeBufferPct));

  const minEarlyMs = weekly ? p.weeklyThrottleMinEarlyMs : p.shortThrottleMinEarlyMs;
  const throttleDelta = weekly ? p.weeklyThrottleDeltaPct : p.shortThrottleDeltaPct;
  const throttleRatio = weekly ? p.weeklyThrottleRatio : p.shortThrottleRatio;
  const lowRem = weekly ? p.weeklyLowRemainingPct : p.shortLowRemainingPct;
  const lowMinTime = weekly ? p.weeklyLowMinTimeLeftPct : p.shortLowMinTimeLeftPct;

  let status = 'on-pace';
  let badge = 'On pace';
  let summary = '';
  const remText = fmtDurationShort(remainingMs);
  const earlyText = runsOutEarlyMs > 0 ? fmtDurationShort(runsOutEarlyMs) : null;
  const allowRolling = Boolean(noThrottleReason);
  const rollingTag = noThrottleReason === 'credits' ? 'credits' : 'keep rolling';
  const rollingDesc = noThrottleReason === 'credits' ? 'paid credits active' : 'owner marked keep-rolling';

  const isThrottlePace = (remainingPct <= lowRem && remainingTimePct >= lowMinTime)
    || (usedPct >= 20 && paceDeltaPct >= throttleDelta && (paceRatio == null || paceRatio >= throttleRatio) && runsOutEarlyMs >= minEarlyMs)
    || (recentBurnPerHourPct != null && targetBudgetPerHourPct != null && recentBurnPerHourPct > targetBudgetPerHourPct * 1.8 && remainingPct <= 55 && runsOutEarlyMs >= minEarlyMs);
  const isWatchPace = (usedPct >= 18 && paceDeltaPct >= p.weeklyWatchDeltaPct) || (remainingPct <= 25 && remainingTimePct >= 30);

  if (limited || (!allowRolling && remainingPct <= 0)) {
    status = 'at-limit';
    badge = 'At limit';
    summary = `0% left — resets in ${remText}.`;
  } else if (allowRolling && (remainingPct <= 0 || isThrottlePace || isWatchPace)) {
    status = 'keep-rolling';
    badge = paceRatio && paceRatio >= 1.1 ? `${paceRatio.toFixed(1)}× · ${rollingTag}` : (noThrottleReason === 'credits' ? 'Credits' : 'Keep rolling');
    summary = `${Math.round(usedPct)}% used (${Math.round(elapsedPct)}% elapsed${paceRatio ? `, ${paceRatio.toFixed(1)}×` : ''}), resets in ${remText} — ${rollingDesc}.`;
  } else if (isThrottlePace) {
    status = 'throttle';
    badge = paceRatio && paceRatio >= 1.2 ? `Hot ${paceRatio.toFixed(1)}×` : 'Burning hot';
    summary = earlyText
      ? `${Math.round(usedPct)}% used (${Math.round(elapsedPct)}% elapsed${paceRatio ? `, ${paceRatio.toFixed(1)}×` : ''}) — projected dry ~${earlyText} before reset.`
      : `${Math.round(remainingPct)}% left with ${remText} until reset — slow down.`;
  } else if (isWatchPace) {
    status = 'watch';
    badge = paceRatio && paceRatio >= 1.1 ? `Ahead ${paceRatio.toFixed(1)}×` : 'Ahead of pace';
    summary = `${Math.round(usedPct)}% used vs ${Math.round(elapsedPct)}% elapsed (${remText} left).`;
  } else if (
    weekly
      ? ((remainingPct >= p.weeklySqueezeMinRemainingPct && remainingTimePct <= p.weeklySqueezeMaxTimeLeftPct)
          || (remainingPct >= p.weeklyFinalSqueezeMinRemainingPct && remainingTimePct <= p.weeklyFinalSqueezeMaxTimeLeftPct))
      : (remainingPct >= p.shortSqueezeMinRemainingPct && remainingTimePct <= p.shortSqueezeMaxTimeLeftPct)
  ) {
    status = 'use-it';
    badge = 'Use before reset';
    summary = `${Math.round(remainingPct)}% left, resets in ${remText} — expiring surplus.`;
  } else if (paceDeltaPct <= -15 && remainingPct >= 45) {
    status = 'spare';
    badge = 'Headroom';
    summary = `${Math.round(remainingPct)}% left (${Math.round(elapsedPct)}% elapsed) — plenty of room.`;
  } else {
    status = 'on-pace';
    badge = 'On pace';
    summary = `${Math.round(remainingPct)}% left, resets in ${remText}.`;
  }

  return {
    key,
    weekly,
    status,
    badge,
    usedPct,
    remainingPct,
    elapsedPct,
    remainingTimePct,
    expectedRemainingPct,
    paceDeltaPct,
    paceRatio,
    remainingMs,
    remainingText: remText,
    targetBudgetPerHourPct,
    safeCapPct,
    cumulativeBurnPerHourPct,
    recentBurnPerHourPct,
    velocityMeta: recentVel,
    projectedExhaustAt,
    runsOutEarlyMs,
    runsOutEarlyText: earlyText,
    projectedUnusedAtResetPct,
    summary,
  };
}

function accountDisplayLabel(a) {
  if (!a) return 'Account';
  const prov = String(a.provider || '').toLowerCase();
  if (prov === 'gemini') return a.label === 'Gemini' ? 'Google · Antigravity' : (a.label || 'Gemini');
  if (prov === 'gpt') return a.label || 'ChatGPT';
  if (prov === 'customcli') return a.label || 'contributor';
  if (a.own || a.id === 'personal') return 'Claude Desktop';
  return a.label || a.id || 'Account';
}

export function analyzeAccountPacing(account, { nowMs = Date.now(), history = null, policy = DEFAULT_PACING_POLICY, config = null } = {}) {
  const label = accountDisplayLabel(account);
  const provider = String(account?.provider || 'claude').toLowerCase();
  const creditsInfo = normalizeAccountCredits(account);
  const keepRollingInfo = resolveKeepRolling(account, config);
  const noThrottleReason = keepRollingInfo.active ? 'keep-rolling' : (creditsInfo.active ? 'credits' : null);
  const windowsRaw = Array.isArray(account?.windows) ? account.windows : [];
  const windows = {};
  for (const w of windowsRaw) {
    if (!w || !w.key) continue;
    const hKey = `${account.id}:${w.key}`;
    const samples = history && history[hKey] && Array.isArray(history[hKey].samples) ? history[hKey].samples : null;
    windows[w.key] = analyzeWindowPacing(w, { nowMs, limited: Boolean(account?.limited), samples, policy, noThrottleReason });
  }

  const w7 = windows.seven_day || null;
  const w5 = windows.five_hour || null;
  const activePrimary = Object.values(windows).filter((x) => isPrimaryWindow(x.key) && x.status !== 'reset' && x.status !== 'unknown');
  const stale = Boolean(account?.stale || account?.error);
  const extraMeta = {
    credits: creditsInfo.active ? creditsInfo : null,
    keepRolling: keepRollingInfo.active,
    keepRollingNote: keepRollingInfo.note || null,
    noThrottleReason,
  };

  if (stale) {
    return {
      accountId: account.id,
      label,
      provider,
      own: Boolean(account.own),
      seats: Array.isArray(account.seats) ? account.seats : [],
      status: 'stale',
      action: 'check',
      badge: 'Stale',
      allowNewWork: true,
      dispatchScore: -10,
      primaryWindow: w7?.key || w5?.key || null,
      windows,
      ...extraMeta,
      headline: `${label}: usage reading is stale — verify before routing heavy work.`,
      recommendation: 'Refresh usage telemetry before shifting heavy load here.',
    };
  }

  if (!activePrimary.length) {
    return {
      accountId: account.id,
      label,
      provider,
      own: Boolean(account.own),
      seats: Array.isArray(account.seats) ? account.seats : [],
      status: 'no-data',
      action: 'steady',
      badge: null,
      allowNewWork: true,
      dispatchScore: 0,
      primaryWindow: null,
      windows,
      ...extraMeta,
      headline: `${label}: no active usage window reported.`,
      recommendation: null,
    };
  }

  let status = 'on-pace';
  let action = 'steady';
  let badge = 'On pace';
  let allowNewWork = true;
  let dispatchScore = 10;
  let primaryWindow = w7 && w7.status !== 'reset' && w7.status !== 'unknown' ? 'seven_day' : activePrimary[0].key;
  let headline = '';
  let recommendation = '';

  const w7Active = w7 && w7.status !== 'reset' && w7.status !== 'unknown';
  const w5Active = w5 && w5.status !== 'reset' && w5.status !== 'unknown';
  const subLimited = Object.values(windows).find((x) => x.key !== 'seven_day' && x.key !== 'five_hour' && (x.status === 'at-limit' || x.status === 'throttle'));
  const balText = creditsInfo.unlimited
    ? ' (unlimited)'
    : (creditsInfo.balance != null ? ` (${Math.round(creditsInfo.balance).toLocaleString('en-US')} balance)` : '');
  const rollingReasonText = keepRollingInfo.active && creditsInfo.active
    ? `paid credits active${balText} & owner marked keep-rolling`
    : keepRollingInfo.active
      ? `owner marked keep-rolling${keepRollingInfo.note ? ` (${keepRollingInfo.note})` : ''}`
      : `paid credits active${balText}; keep rolling`;

  if ((w7Active && w7.status === 'at-limit') || account.limited) {
    status = 'at-limit';
    action = 'pause';
    badge = 'At limit';
    allowNewWork = false;
    dispatchScore = -100;
    primaryWindow = w7Active ? 'seven_day' : (w5Active ? 'five_hour' : primaryWindow);
    const pw = windows[primaryWindow];
    headline = `${label}: at limit — resets in ${pw?.remainingText || 'next window'}.`;
    recommendation = `Pause new work on ${label} until ${pw?.remainingText || 'reset'} and route to surplus accounts.`;
  } else if (w7Active && w7.status === 'throttle') {
    status = 'throttle';
    action = 'throttle';
    badge = w7.badge || 'Burning hot';
    allowNewWork = false;
    dispatchScore = -75 - Math.min(20, Math.max(0, Math.round((w7.paceDeltaPct || 0) / 2)));
    primaryWindow = 'seven_day';
    const budgetStr = w7.targetBudgetPerHourPct != null ? ` Safe pace: ≤${w7.targetBudgetPerHourPct}%/hr.` : '';
    headline = `${label}: ${w7.summary}`;
    recommendation = `Throttle ${label} (shift batch/non-urgent work elsewhere).${budgetStr}`;
  } else if (w5Active && (w5.status === 'at-limit' || w5.status === 'throttle')) {
    status = w5.status === 'at-limit' ? 'at-limit' : 'cooldown-5h';
    action = 'defer-5h';
    badge = w5.status === 'at-limit' ? '5h limit' : '5h hot';
    allowNewWork = false;
    dispatchScore = w5.status === 'at-limit' ? -90 : -55;
    primaryWindow = 'five_hour';
    headline = `${label} (5-hour block): ${w5.summary}`;
    recommendation = `Hold bursts on ${label} until the 5-hour block resets in ${w5.remainingText}.`;
  } else if (w7Active && w7.status === 'use-it') {
    status = 'use-it';
    action = 'squeeze';
    badge = 'Use before reset';
    allowNewWork = true;
    const urgencyBonus = Math.round((36 - Math.min(35, w7.remainingTimePct || 35)) * 0.9);
    const surplusBonus = Math.round((w7.remainingPct || 0) * 0.4);
    dispatchScore = Math.min(100, 60 + Math.round((urgencyBonus + surplusBonus) * 0.6));
    primaryWindow = 'seven_day';
    const budgetStr = w7.targetBudgetPerHourPct != null ? ` (~${w7.targetBudgetPerHourPct}%/hr available)` : '';
    headline = `${label}: ${Math.round(w7.remainingPct)}% weekly left, resets in ${w7.remainingText}${budgetStr}.`;
    recommendation = `Route queued or heavy work to ${label} first before its weekly allowance expires in ${w7.remainingText}.`;
  } else if ((w7Active && w7.status === 'keep-rolling') || (w5Active && w5.status === 'keep-rolling')) {
    const pw = (w7Active && w7.status === 'keep-rolling') ? w7 : w5;
    status = 'keep-rolling';
    action = 'keep-rolling';
    badge = keepRollingInfo.active && creditsInfo.active ? 'Credits · keep rolling' : (keepRollingInfo.active ? 'Keep rolling' : 'Credits');
    allowNewWork = true;
    dispatchScore = 18;
    primaryWindow = pw.key;
    headline = `${label}: ${Math.round(pw.usedPct)}% ${pw.weekly ? 'weekly' : '5h'} used (${Math.round(pw.elapsedPct)}% elapsed${pw.paceRatio ? `, ${pw.paceRatio.toFixed(1)}×` : ''}), resets in ${pw.remainingText} — ${rollingReasonText}.`;
    recommendation = `${keepRollingInfo.active ? 'Owner marked keep-rolling' : 'Paid credits active'} — keep ${label} in normal rotation; no throttle needed.`;
  } else if (w7Active && w7.status === 'watch') {
    status = 'watch';
    action = 'watch';
    badge = w7.badge || 'Ahead of pace';
    allowNewWork = true;
    dispatchScore = -20 - Math.min(15, Math.max(0, Math.round(w7.paceDeltaPct || 0)));
    primaryWindow = 'seven_day';
    headline = `${label}: ${w7.summary}`;
    recommendation = `Reserve ${label} for priority tasks; route routine jobs to accounts with spare headroom.`;
  } else if (w5Active && w5.status === 'use-it' && (!w7Active || w7.status === 'spare' || w7.status === 'on-pace')) {
    status = 'use-it-5h';
    action = 'squeeze-5h';
    badge = '5h room';
    allowNewWork = true;
    dispatchScore = 52 + Math.min(15, Math.round((w5.remainingPct || 0) / 8));
    primaryWindow = 'five_hour';
    headline = `${label}: ${Math.round(w5.remainingPct)}% of 5-hour block expires in ${w5.remainingText} (weekly ${w7Active ? Math.round(w7.remainingPct) + '% left' : 'healthy'}).`;
    recommendation = `Good burst window on ${label} for the next ${w5.remainingText} before its 5-hour block resets.`;
  } else if (w7Active && w7.status === 'spare') {
    status = 'spare';
    action = 'prefer';
    badge = 'Headroom';
    allowNewWork = true;
    dispatchScore = 25 + Math.min(30, Math.round(Math.abs(w7.paceDeltaPct || 0) * 0.6));
    primaryWindow = 'seven_day';
    headline = `${label}: ${w7.summary}`;
    recommendation = `Healthy spare weekly headroom on ${label} — good target for additional work.`;
  } else if (subLimited) {
    status = 'watch';
    action = 'watch';
    badge = 'Sub-limit';
    allowNewWork = true;
    dispatchScore = -15;
    primaryWindow = subLimited.key;
    headline = `${label} (${subLimited.key}): ${subLimited.summary}`;
    recommendation = `Watch ${subLimited.key} quota on ${label}.`;
  } else {
    const pw = windows[primaryWindow] || activePrimary[0];
    status = 'on-pace';
    action = 'steady';
    badge = 'On pace';
    allowNewWork = true;
    dispatchScore = 10 + Math.round(((pw?.remainingPct || 50) - 50) * 0.2);
    headline = `${label}: ${pw?.summary || 'On pace.'}`;
    recommendation = `On pace — continue normal routing on ${label}.`;
  }

  return {
    accountId: account.id,
    label,
    provider,
    own: Boolean(account.own),
    seats: Array.isArray(account.seats) ? account.seats : [],
    status,
    action,
    badge,
    allowNewWork,
    dispatchScore,
    primaryWindow,
    windows,
    ...extraMeta,
    headline,
    recommendation,
  };
}

export function buildUsagePacing(snapshot, { history = null, nowMs = null, policy = DEFAULT_PACING_POLICY, config = null } = {}) {
  const effectiveNow = Number.isFinite(nowMs) ? nowMs : (snapshot?.now ? Date.parse(snapshot.now) : Date.now());
  const rawAccounts = Array.isArray(snapshot?.accounts) ? snapshot.accounts : [];
  const analyzed = rawAccounts.map((a) => analyzeAccountPacing(a, { nowMs: effectiveNow, history, policy, config }));
  const accountsById = Object.fromEntries(analyzed.map((x) => [x.accountId, x]));

  const actionable = analyzed.filter((x) => x.status !== 'no-data' && x.status !== 'stale');

  const throttle = actionable
    .filter((x) => x.status === 'at-limit' || x.status === 'throttle' || x.status === 'cooldown-5h')
    .toSorted((a, b) => a.dispatchScore - b.dispatchScore);

  const watch = actionable
    .filter((x) => x.status === 'watch')
    .toSorted((a, b) => a.dispatchScore - b.dispatchScore);

  const keepRolling = actionable
    .filter((x) => x.status === 'keep-rolling')
    .toSorted((a, b) => b.dispatchScore - a.dispatchScore);

  const squeeze = actionable
    .filter((x) => x.status === 'use-it' || x.status === 'use-it-5h')
    .toSorted((a, b) => {
      const aW = a.status === 'use-it' ? 0 : 1;
      const bW = b.status === 'use-it' ? 0 : 1;
      if (aW !== bW) return aW - bW;
      const aRem = a.windows[a.primaryWindow]?.remainingMs ?? Infinity;
      const bRem = b.windows[b.primaryWindow]?.remainingMs ?? Infinity;
      if (aRem !== bRem) return aRem - bRem;
      return b.dispatchScore - a.dispatchScore;
    });

  const recommendedOrder = actionable
    .toSorted((a, b) => b.dispatchScore - a.dispatchScore)
    .map((x) => ({
      accountId: x.accountId,
      label: x.label,
      provider: x.provider,
      seats: x.seats,
      status: x.status,
      action: x.action,
      allowNewWork: x.allowNewWork,
      dispatchScore: x.dispatchScore,
      weeklyRemainingPct: x.windows.seven_day?.remainingPct ?? null,
      weeklyRemainingText: x.windows.seven_day?.remainingText ?? null,
      fiveHourRemainingPct: x.windows.five_hour?.remainingPct ?? null,
      headline: x.headline,
    }));

  const byProvider = {};
  for (const x of analyzed) {
    const prov = x.provider || 'other';
    if (!byProvider[prov]) byProvider[prov] = { provider: prov, accounts: [], bestAccountId: null, throttleCount: 0, squeezeCount: 0, avgWeeklyRemainingPct: null };
    byProvider[prov].accounts.push(x.accountId);
    if (x.status === 'at-limit' || x.status === 'throttle' || x.status === 'cooldown-5h') byProvider[prov].throttleCount++;
    if (x.status === 'use-it' || x.status === 'use-it-5h') byProvider[prov].squeezeCount++;
  }
  for (const prov of Object.keys(byProvider)) {
    const group = actionable.filter((x) => x.provider === prov);
    const weeklyVals = group.map((x) => x.windows.seven_day?.remainingPct).filter((v) => Number.isFinite(v));
    byProvider[prov].avgWeeklyRemainingPct = weeklyVals.length
      ? Math.round(weeklyVals.reduce((s, v) => s + v, 0) / weeklyVals.length)
      : null;
    const best = group.filter((x) => x.allowNewWork).toSorted((a, b) => b.dispatchScore - a.dispatchScore)[0];
    byProvider[prov].bestAccountId = best ? best.accountId : null;
  }

  const alerts = [];
  for (const x of throttle) {
    const pw = x.windows[x.primaryWindow];
    alerts.push({
      key: `${x.accountId}:${x.primaryWindow}:${x.status}:${pw?.resetsAt || 'open'}`,
      severity: x.status === 'at-limit' ? 'high' : 'warn',
      kind: x.status,
      accountId: x.accountId,
      label: x.label,
      provider: x.provider,
      windowKey: x.primaryWindow,
      resetsAt: pw?.resetsAt || null,
      remainingPct: pw?.remainingPct ?? null,
      usedPct: pw?.usedPct ?? null,
      paceRatio: pw?.paceRatio ?? null,
      runsOutEarlyText: pw?.runsOutEarlyText ?? null,
      message: x.headline,
      recommendation: x.recommendation,
    });
  }
  for (const x of squeeze.filter((item) => item.status === 'use-it')) {
    const pw = x.windows[x.primaryWindow];
    alerts.push({
      key: `${x.accountId}:${x.primaryWindow}:use-it:${pw?.resetsAt || 'open'}`,
      severity: 'info',
      kind: 'use-it',
      accountId: x.accountId,
      label: x.label,
      provider: x.provider,
      windowKey: x.primaryWindow,
      resetsAt: pw?.resetsAt || null,
      remainingPct: pw?.remainingPct ?? null,
      usedPct: pw?.usedPct ?? null,
      remainingText: pw?.remainingText ?? null,
      message: x.headline,
      recommendation: x.recommendation,
    });
  }

  const mode = !actionable.length
    ? 'no-data'
    : (throttle.length && squeeze.length)
      ? 'action-needed'
      : throttle.length
        ? 'throttle'
        : squeeze.length
          ? 'squeeze'
          : 'healthy';

  const summaryParts = [];
  if (throttle.length) {
    summaryParts.push(
      'Throttle: ' + throttle.slice(0, 3).map((x) => {
        const pw = x.windows[x.primaryWindow];
        return x.status === 'at-limit'
          ? `${x.label} (at limit, resets in ${pw?.remainingText || '?'})`
          : `${x.label} (${pw?.paceRatio ? pw.paceRatio.toFixed(1) + '×' : Math.round(pw?.usedPct || 0) + '% used'}${pw?.runsOutEarlyText ? ', dry ~' + pw.runsOutEarlyText + ' early' : ''})`;
      }).join(', '),
    );
  }
  if (squeeze.length) {
    summaryParts.push(
      'Use before reset: ' + squeeze.slice(0, 4).map((x) => {
        const pw = x.windows[x.primaryWindow];
        return `${x.label} (${Math.round(pw?.remainingPct || 0)}% left, resets in ${pw?.remainingText || '?'})`;
      }).join(', '),
    );
  }
  const summaryLine = !actionable.length
    ? 'No active usage windows reported yet.'
    : summaryParts.length
      ? summaryParts.join(' · ')
      : 'All connected usage windows are well-paced.';

  const briefLines = [
    `Usage Pacing (${new Date(effectiveNow).toISOString()}) — ${mode.toUpperCase()}`,
    summaryLine,
  ];
  if (throttle.length) {
    briefLines.push('', 'THROTTLE / HOLD BACK:');
    for (const x of throttle) briefLines.push(`- ${x.headline} -> ${x.recommendation}`);
  }
  if (squeeze.length) {
    briefLines.push('', 'USE BEFORE RESET (ROUTE HERE FIRST):');
    for (const x of squeeze) briefLines.push(`- ${x.headline} -> ${x.recommendation}`);
  }
  if (watch.length) {
    briefLines.push('', 'WATCH:');
    for (const x of watch) briefLines.push(`- ${x.headline}`);
  }
  if (keepRolling.length) {
    briefLines.push('', 'KEEP ROLLING (CREDITS / OWNER OVERRIDE — NO THROTTLE):');
    for (const x of keepRolling) briefLines.push(`- ${x.headline}`);
  }
  if (recommendedOrder.length) {
    briefLines.push('', 'DISPATCH ORDER (BEST HEADROOM FIRST):');
    briefLines.push(
      recommendedOrder
        .map((r, i) => `${i + 1}. ${r.label} [${r.status}, score ${r.dispatchScore >= 0 ? '+' : ''}${r.dispatchScore}, weekly ${r.weeklyRemainingPct != null ? Math.round(r.weeklyRemainingPct) + '% left' : 'n/a'}]`)
        .join('\n'),
    );
  }

  return {
    generatedAt: new Date(effectiveNow).toISOString(),
    configApplied: Boolean(config),
    mode,
    summaryLine,
    counts: {
      total: analyzed.length,
      active: actionable.length,
      atLimit: actionable.filter((x) => x.status === 'at-limit').length,
      throttle: throttle.length,
      watch: watch.length,
      keepRolling: keepRolling.length,
      squeeze: squeeze.length,
      stale: analyzed.filter((x) => x.status === 'stale').length,
    },
    throttle,
    watch,
    keepRolling,
    squeeze,
    recommendedOrder,
    byProvider,
    accountsById,
    alerts,
    briefText: briefLines.join('\n'),
  };
}

export function resolvePacingCoordinatorTargets(store, config = DEFAULT_MONITOR_CONFIG) {
  if (!store) return { seatIds: [], staffmor: false };
  const seats = store.snapshot().seats.filter((s) => s && s.enabled);
  if (Array.isArray(config?.coordinatorSeatIds) && config.coordinatorSeatIds.length) {
    const valid = config.coordinatorSeatIds.filter((id) => seats.some((s) => s.id === id));
    if (valid.length) return { seatIds: valid, staffmor: false };
  }
  try {
    const g = store.coordination?.assignments?.delegation?.();
    if (g && g.seat_id && seats.some((s) => s.id === g.seat_id)) {
      return { seatIds: [g.seat_id], staffmor: false };
    }
  } catch {}
  const opsLead = seats.find((s) => /\b(coo|chief of staff|operations|orchestrator|coordinator)\b/i.test(String(s.job || '')));
  if (opsLead) return { seatIds: [opsLead.id], staffmor: false };
  return { seatIds: [], staffmor: true };
}

export function createUsagePacingMonitor({
  stateFile = null,
  workspace = null,
  usage = null,
  now = () => Date.now(),
  checkEveryMs = 10 * MIN_MS,
  initialDelayMs = 60 * 1000,
} = {}) {
  let state = {
    v: 1,
    config: { ...DEFAULT_MONITOR_CONFIG, mutedAccounts: {}, keepRollingAccounts: {} },
    notified: {},
    lastCheckAt: null,
  };

  if (stateFile) {
    try {
      const disk = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (disk && disk.v === 1) {
        state = {
          v: 1,
          config: {
            ...DEFAULT_MONITOR_CONFIG,
            ...(disk.config || {}),
            mutedAccounts: { ...(disk.config?.mutedAccounts || {}) },
            keepRollingAccounts: { ...(disk.config?.keepRollingAccounts || {}) },
          },
          notified: disk.notified && typeof disk.notified === 'object' ? disk.notified : {},
          lastCheckAt: disk.lastCheckAt || null,
        };
      }
    } catch {}
  }

  let persistChain = Promise.resolve();
  const persist = () => {
    if (!stateFile) return Promise.resolve();
    const payload = JSON.stringify(state, null, 2) + '\n';
    persistChain = persistChain.then(async () => {
      try {
        await fsp.mkdir(path.dirname(stateFile), { recursive: true });
        const tmp = `${stateFile}.${process.pid}.${Date.now()}.tmp`;
        await fsp.writeFile(tmp, payload, 'utf8');
        await fsp.rename(tmp, stateFile);
      } catch {}
    });
    return persistChain;
  };

  function getConfig() {
    return {
      ...state.config,
      mutedAccounts: { ...(state.config.mutedAccounts || {}) },
      keepRollingAccounts: { ...(state.config.keepRollingAccounts || {}) },
    };
  }

  async function updateConfig(patch = {}) {
    const next = {
      ...state.config,
      mutedAccounts: { ...(state.config.mutedAccounts || {}) },
      keepRollingAccounts: { ...(state.config.keepRollingAccounts || {}) },
    };
    if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
    if (typeof patch.notifyCoordinator === 'boolean') next.notifyCoordinator = patch.notifyCoordinator;
    if (Number.isFinite(Number(patch.throttleCooldownHours)) && Number(patch.throttleCooldownHours) >= 0.5 && Number(patch.throttleCooldownHours) <= 48) {
      next.throttleCooldownHours = Number(patch.throttleCooldownHours);
    }
    if (Number.isFinite(Number(patch.atLimitCooldownHours)) && Number(patch.atLimitCooldownHours) >= 0.5 && Number(patch.atLimitCooldownHours) <= 48) {
      next.atLimitCooldownHours = Number(patch.atLimitCooldownHours);
    }
    if (Number.isFinite(Number(patch.squeezeCooldownHours)) && Number(patch.squeezeCooldownHours) >= 1 && Number(patch.squeezeCooldownHours) <= 72) {
      next.squeezeCooldownHours = Number(patch.squeezeCooldownHours);
    }
    if (patch.coordinatorSeatIds === null) {
      next.coordinatorSeatIds = null;
    } else if (Array.isArray(patch.coordinatorSeatIds)) {
      next.coordinatorSeatIds = patch.coordinatorSeatIds.filter((x) => typeof x === 'string' && x.trim()).slice(0, 5);
    }
    if (patch.muteAccount && typeof patch.muteAccount === 'object' && typeof patch.muteAccount.accountId === 'string') {
      const hours = Number(patch.muteAccount.hours);
      if (hours === 0 || patch.muteAccount.clear) {
        delete next.mutedAccounts[patch.muteAccount.accountId];
      } else {
        const durH = Number.isFinite(hours) && hours > 0 ? Math.min(168, hours) : 24;
        next.mutedAccounts[patch.muteAccount.accountId] = new Date(now() + durH * HOUR_MS).toISOString();
      }
    }
    const applyKeepRollingEntry = (aid, val) => {
      const id = String(aid || '').trim().slice(0, 64);
      if (!id) return;
      if (val === false || val === null || (val && typeof val === 'object' && (val.clear === true || val.enabled === false))) {
        delete next.keepRollingAccounts[id];
      } else {
        const note = val && typeof val === 'object' && typeof val.note === 'string' ? val.note.trim().slice(0, 200) || null : null;
        next.keepRollingAccounts[id] = { enabled: true, ...(note ? { note } : {}), setAt: new Date(now()).toISOString() };
      }
    };
    if (patch.keepRollingAccount && typeof patch.keepRollingAccount === 'object' && typeof patch.keepRollingAccount.accountId === 'string') {
      applyKeepRollingEntry(patch.keepRollingAccount.accountId, patch.keepRollingAccount);
    }
    if (patch.keepRollingAccounts && typeof patch.keepRollingAccounts === 'object' && !Array.isArray(patch.keepRollingAccounts)) {
      for (const [aid, val] of Object.entries(patch.keepRollingAccounts)) {
        applyKeepRollingEntry(aid, val);
      }
    }
    state.config = next;
    await persist();
    return getConfig();
  }

  function isAccountMuted(accountId, nowMs) {
    const until = state.config.mutedAccounts?.[accountId];
    if (!until) return false;
    const ms = Date.parse(until);
    return Number.isFinite(ms) && ms > nowMs;
  }

  function dueAlertsFor(pacing, nowMs) {
    const cfg = state.config;
    const due = [];
    for (const alert of pacing.alerts || []) {
      if (isAccountMuted(alert.accountId, nowMs)) continue;
      const cooldownHours = alert.kind === 'at-limit'
        ? cfg.atLimitCooldownHours
        : alert.kind === 'use-it'
          ? cfg.squeezeCooldownHours
          : cfg.throttleCooldownHours;
      const prev = state.notified[alert.key];
      const cooldownMs = Math.max(0.5, Number(cooldownHours) || 4) * HOUR_MS;
      const expired = !prev || !Number.isFinite(prev.at) || (nowMs - prev.at >= cooldownMs);
      const escalated = prev && (
        (alert.kind === 'throttle' && Number.isFinite(alert.usedPct) && Number.isFinite(prev.usedPct) && alert.usedPct - prev.usedPct >= 15)
        || (alert.kind === 'use-it' && alert.resetsAt && (Date.parse(alert.resetsAt) - nowMs <= 12 * HOUR_MS) && (!prev.final12h))
      );
      if (expired || escalated) due.push(alert);
    }
    return due;
  }

  function pruneOldNotified(nowMs) {
    for (const [k, v] of Object.entries(state.notified)) {
      if (!v || !Number.isFinite(v.at) || nowMs - v.at > 10 * DAY_MS) delete state.notified[k];
    }
  }

  async function evaluate({ orgId = null, dryRun = false, force = false } = {}) {
    const nowMs = now();
    const snap = usage ? usage.snapshot() : null;
    const pacing = snap?.pacing?.configApplied
      ? snap.pacing
      : buildUsagePacing(snap || { accounts: [] }, { nowMs, config: state.config });
    if (!state.config.enabled && !force) {
      return { enabled: false, pacing, dueAlerts: [], dispatched: [] };
    }
    const due = force ? (pacing.alerts || []) : dueAlertsFor(pacing, nowMs);
    const dispatched = [];

    if (!dryRun && due.length && state.config.notifyCoordinator && workspace) {
      const orgIds = orgId ? [orgId] : workspace.list().map((o) => o.id);
      const compactLines = due.slice(0, 4).map((a) => {
        if (a.kind === 'at-limit') return `At limit: ${a.label} (resets in ${fmtDurationShort(Math.max(0, Date.parse(a.resetsAt || '') - nowMs))})`;
        if (a.kind === 'throttle') return `Throttle ${a.label} (${a.paceRatio ? a.paceRatio.toFixed(1) + '×' : Math.round(a.usedPct || 0) + '% used'}${a.runsOutEarlyText ? ', dry ~' + a.runsOutEarlyText + ' early' : ''})`;
        return `Use before reset: ${a.label} (${Math.round(a.remainingPct || 0)}% left, resets in ${a.remainingText || '?'})`;
      });
      for (const oid of orgIds) {
        try {
          const store = workspace.get(oid);
          const targets = resolvePacingCoordinatorTargets(store, state.config);
          const prefix = targets.seatIds.length
            ? targets.seatIds.map((id) => '@' + (store.seat(id)?.name || 'Coordinator')).join(' ') + ' '
            : '@Staffmor ';
          const text = (prefix + '[Usage Pacing] ' + compactLines.join(' · ') + '. Open Usage or run usage_pacing for full routing order.').slice(0, 495);
          const bucket = Math.floor(nowMs / (30 * MIN_MS));
          const clientId = `usage-pacing-${oid}-${bucket}`;
          let res;
          if (targets.seatIds.length) {
            res = officeTeamLine(store, { clientId, text, hearerIds: targets.seatIds });
          } else {
            res = officeTeamLine(store, { clientId, text, hearerIds: [] });
            if (res && res.messageId && !res.duplicate) {
              store.addNotice({ messageId: res.messageId, seatId: null, staffmor: true, stepId: res.messageId, t: store.clock().toISOString() });
              store.touch();
              res.told = 1;
            }
          }
          dispatched.push({ orgId: oid, targets, ...res });
        } catch (e) {
          dispatched.push({ orgId: oid, error: e?.message || String(e) });
        }
      }
      for (const a of due) {
        const final12h = Boolean(a.resetsAt && Date.parse(a.resetsAt) - nowMs <= 12 * HOUR_MS);
        state.notified[a.key] = { at: nowMs, kind: a.kind, usedPct: a.usedPct ?? null, remainingPct: a.remainingPct ?? null, final12h };
      }
      pruneOldNotified(nowMs);
      state.lastCheckAt = new Date(nowMs).toISOString();
      await persist();
    }

    return { enabled: state.config.enabled, config: getConfig(), pacing, dueAlerts: due, dispatched };
  }

  let initTimer = null;
  let intervalTimer = null;
  function start() {
    if (initTimer || intervalTimer) return;
    initTimer = setTimeout(() => {
      initTimer = null;
      void evaluate().catch(() => {});
      intervalTimer = setInterval(() => { void evaluate().catch(() => {}); }, checkEveryMs);
      if (intervalTimer.unref) intervalTimer.unref();
    }, initialDelayMs);
    if (initTimer.unref) initTimer.unref();
  }
  function stop() {
    if (initTimer) { clearTimeout(initTimer); initTimer = null; }
    if (intervalTimer) { clearInterval(intervalTimer); intervalTimer = null; }
  }

  return { getConfig, updateConfig, evaluate, start, stop };
}
