import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomBytes } from 'node:crypto';
const execFileAsync = promisify(execFile);
import { newId } from './ids.mjs';
import { InputError, str, notFound } from './validate.mjs';
import { addOwnerItem } from './owner-items.mjs';
import { extractAllReleaseTags } from './release-state.mjs';

const refuse = (status, code, message) => new InputError(message, { status, code });
const newPipelineId = () => 'pip_' + randomBytes(10).toString('hex');
const newEventId = () => 'pev_' + randomBytes(10).toString('hex');
const newLinkId = () => 'plk_' + randomBytes(10).toString('hex');
const newWakeId = () => 'pwk_' + randomBytes(10).toString('hex');
const newDiscId = () => 'pds_' + randomBytes(10).toString('hex');

export const PIPELINE_CADENCES = new Set(['once', 'daily', 'weekly']);
export const CHAMPION_STATES = new Set([
  'none',
  'candidate',
  'verified',
  'cleared',
  'staged',
  'approve_open',
  'approved',
  'revision_requested',
  'denied',
  'shipped',
  'shipped_default_off',
  'rolled_back',
]);

const CARRYOVER_ELIGIBLE_STATES = new Set([
  'cleared',
  'staged',
  'approve_open',
  'approved',
  'revision_requested',
  'rolled_back',
]);

const SECRET_PATH_RE = /(\.header$|\.key$|\.pem$|oauth|credential|secret|token|\.env$|\/access\/|auth)/i;
const HANDOFF_PASS_RE = /^\W*(?:RESULT:?\s*)?\**\s*(?:PASS|CLEAR|DONE|SHIP)\b/i;
const HANDOFF_FAIL_RE = /^\W*(?:RESULT:?\s*)?\**\s*(?:FAIL|HOLD)\b/i;
const HANDOFF_NOTDONE_RE = /^\W*(?:RESULT:?\s*)?\**\s*not\s+done\b/i;
const HANDOFF_EXPLICIT_RESULT_RE = /^\W*RESULT\b/i;
const SWEEP_RESTORED_OK_RE = /^\s*NEW RED, RESTORED [0-9a-f]{8,}/;
const SWEEP_CAPS_RESTORED_OK_RE = /^\s*RESTORED [0-9a-f]{8,} at once/;
const HEX_SHA_RE = /\b([0-9a-f]{7,40})\b/gi;
const FULL_HEX_RE = /^[0-9a-f]{7,40}$/i;

export function isSweepRestored(sweep) {
  if (!sweep || typeof sweep !== 'object') return false;
  if (!sweep.old_head || !String(sweep.old_head).trim()) return false;
  const restoreStr = String(sweep.restore || '');
  const capsStr = String(sweep.restored_for_caps || '');
  return SWEEP_RESTORED_OK_RE.test(restoreStr) || SWEEP_CAPS_RESTORED_OK_RE.test(capsStr);
}

export const DEFAULT_MILESTONES_BY_CADENCE = Object.freeze({
  weekly: Object.freeze({
    exploreFreezeHours: 48,
    integrateFreezeHours: 24,
    stageFreezeHours: 12,
    noChampionAlarmHours: 36,
    shelfAlertMin: 30,
    approvedUnshippedMin: 15,
    rolloverAfterHours: 2,
  }),
  daily: Object.freeze({
    exploreFreezeHours: 16,
    integrateFreezeHours: 8,
    stageFreezeHours: 3,
    noChampionAlarmHours: 8,
    shelfAlertMin: 30,
    approvedUnshippedMin: 15,
    rolloverAfterHours: 2,
  }),
  once: Object.freeze({
    exploreFreezeHours: 48,
    integrateFreezeHours: 24,
    stageFreezeHours: 12,
    noChampionAlarmHours: 36,
    shelfAlertMin: 30,
    approvedUnshippedMin: 15,
    rolloverAfterHours: 0,
  }),
});

export const DELIVERY_PIPELINES_SQL = `
CREATE TABLE IF NOT EXISTS delivery_pipelines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  product TEXT,
  cadence TEXT NOT NULL DEFAULT 'weekly',
  deadline_at TEXT NOT NULL,
  owner_seat_id TEXT,
  release_seat_id TEXT,
  coordinator_seat_id TEXT,
  channel_id TEXT,
  harness_id TEXT,
  baseline_ref TEXT,
  baseline_score_json TEXT,
  champion_ref TEXT,
  champion_summary TEXT,
  champion_score_json TEXT,
  champion_harness_run_id TEXT,
  champion_state TEXT NOT NULL DEFAULT 'none',
  champion_updated_at TEXT,
  champion_cleared_at TEXT,
  champion_staged_at TEXT,
  champion_approved_at TEXT,
  champion_shipped_at TEXT,
  approve_item_id TEXT,
  release_id TEXT,
  decision_status TEXT,
  decision_note TEXT,
  decision_at TEXT,
  deploy_mode TEXT,
  live_verified_artifact TEXT,
  carryover_json TEXT,
  config_json TEXT NOT NULL DEFAULT '{}',
  milestones_json TEXT NOT NULL DEFAULT '{}',
  fired_milestones_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS delivery_pipelines_active ON delivery_pipelines(enabled, deadline_at ASC);

CREATE TABLE IF NOT EXISTS delivery_pipeline_events (
  id TEXT PRIMARY KEY,
  pipeline_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  seat_id TEXT,
  ref TEXT,
  state TEXT,
  summary TEXT,
  score_json TEXT,
  harness_run_id TEXT,
  owner_item_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS delivery_pipeline_events_by_pip ON delivery_pipeline_events(pipeline_id, created_at DESC);

CREATE TABLE IF NOT EXISTS delivery_pipeline_links (
  id TEXT PRIMARY KEY,
  owner_item_id TEXT NOT NULL,
  pipeline_id TEXT NOT NULL,
  cycle_deadline_at TEXT NOT NULL,
  candidate_ref TEXT,
  release_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(owner_item_id, pipeline_id)
);
CREATE INDEX IF NOT EXISTS delivery_pipeline_links_by_item ON delivery_pipeline_links(owner_item_id);
CREATE INDEX IF NOT EXISTS delivery_pipeline_links_by_pip ON delivery_pipeline_links(pipeline_id, created_at DESC);

CREATE TABLE IF NOT EXISTS delivery_decision_wakes (
  id TEXT PRIMARY KEY,
  owner_item_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  target_seat_ids_json TEXT NOT NULL,
  channel_id TEXT,
  client_id TEXT NOT NULL UNIQUE,
  text TEXT NOT NULL,
  meta_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  message_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS delivery_decision_wakes_pending ON delivery_decision_wakes(status, created_at ASC);

CREATE TABLE IF NOT EXISTS delivery_discovered_handoffs (
  id TEXT PRIMARY KEY,
  source_kind TEXT NOT NULL,
  source_key TEXT NOT NULL UNIQUE,
  content_sha256 TEXT NOT NULL,
  product TEXT,
  pipeline_id TEXT,
  owner_name TEXT,
  verdict TEXT NOT NULL,
  candidate_ref TEXT,
  summary TEXT,
  deploy_status TEXT NOT NULL DEFAULT 'unverified',
  deploy_proof TEXT,
  first_seen_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  dismissed_at TEXT
);
CREATE INDEX IF NOT EXISTS delivery_discovered_active ON delivery_discovered_handoffs(dismissed_at, updated_at DESC);
`;

function ensureColumn(db, table, col, ddl) {
  const cols = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
  if (!cols.has(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

export function ensureDeliveryPipelines(store) {
  if (store.deliveryPipelinesReady) return;
  store.db.exec(DELIVERY_PIPELINES_SQL);
  ensureColumn(store.db, 'delivery_pipelines', 'release_id', 'release_id TEXT');
  ensureColumn(store.db, 'delivery_pipelines', 'decision_status', 'decision_status TEXT');
  ensureColumn(store.db, 'delivery_pipelines', 'decision_note', 'decision_note TEXT');
  ensureColumn(store.db, 'delivery_pipelines', 'decision_at', 'decision_at TEXT');
  ensureColumn(store.db, 'delivery_pipelines', 'deploy_mode', 'deploy_mode TEXT');
  ensureColumn(store.db, 'delivery_pipelines', 'live_verified_artifact', 'live_verified_artifact TEXT');
  ensureColumn(store.db, 'delivery_pipelines', 'carryover_json', 'carryover_json TEXT');
  ensureColumn(store.db, 'delivery_pipelines', 'config_json', "config_json TEXT NOT NULL DEFAULT '{}'");
  if (!store.db.inTransaction) store.deliveryPipelinesReady = true;
}

const normSlug = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const clip = (s, n = 260) => {
  const t = String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
const parseJson = (raw, fallback = null) => {
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
};

export function refsMatch(a, b) {
  const x = String(a || '').trim().toLowerCase();
  const y = String(b || '').trim().toLowerCase();
  if (!x || !y) return false;
  if (x === y) return true;
  if (FULL_HEX_RE.test(x) && FULL_HEX_RE.test(y)) {
    const short = x.length <= y.length ? x : y;
    const long = x.length <= y.length ? y : x;
    return short.length >= 7 && long.startsWith(short);
  }
  return false;
}

function resolveSeatRef(store, ref) {
  if (!ref) return null;
  const s = String(ref).trim();
  if (!s) return null;
  return store.seat(s)
    || store.db.prepare('SELECT * FROM seats WHERE lower(name) = lower(?) AND enabled = 1 LIMIT 1').get(s)
    || null;
}

function resolveChannelRef(store, ref) {
  if (ref) {
    const s = String(ref).trim();
    if (s) {
      const exact = store.channel(s);
      if (exact) return exact;
      const want = s.replace(/^#/, '').toLowerCase();
      const byName = store.db.prepare("SELECT * FROM channels WHERE kind = 'room' AND lower(name) = ? LIMIT 1").get(want);
      if (byName) return byName;
    }
  }
  return store.db.prepare("SELECT * FROM channels WHERE kind = 'room' AND lower(name) = 'lab' ORDER BY created_at LIMIT 1").get()
    || store.db.prepare("SELECT * FROM channels WHERE kind = 'room' AND lower(name) = 'general' ORDER BY created_at LIMIT 1").get()
    || store.db.prepare("SELECT * FROM channels WHERE kind = 'room' ORDER BY created_at LIMIT 1").get()
    || null;
}

function normalizeConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const key of ['handoffDir', 'deployQueueDir', 'releaseRepoDir']) {
    if (raw[key] != null && String(raw[key]).trim()) {
      const v = String(raw[key]).trim().slice(0, 400);
      if (SECRET_PATH_RE.test(v)) throw refuse(403, 'SECRET_PATH_REFUSED', `config.${key} cannot point to a secret path.`);
      out[key] = v;
    }
  }
  for (const key of ['expectedLane', 'expectedCorpusSha256']) {
    if (raw[key] != null && String(raw[key]).trim()) {
      out[key] = String(raw[key]).trim().slice(0, 128);
    }
  }
  if (raw.calendarTimezone != null && String(raw.calendarTimezone).trim()) {
    out.calendarTimezone = String(raw.calendarTimezone).trim().slice(0, 80);
  }
  if (raw.notifyDiscovery !== undefined) out.notifyDiscovery = Boolean(raw.notifyDiscovery);
  if (raw.lookbackDays != null) {
    const d = Number(raw.lookbackDays);
    if (Number.isFinite(d) && d >= 1 && d <= 30) out.lookbackDays = Math.round(d);
  }
  return out;
}

function normalizeMilestones(cadence, raw) {
  const base = DEFAULT_MILESTONES_BY_CADENCE[cadence] || DEFAULT_MILESTONES_BY_CADENCE.weekly;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...base };
  const out = { ...base };
  const numKeys = [
    ['exploreFreezeHours', 1, 168],
    ['integrateFreezeHours', 1, 168],
    ['stageFreezeHours', 0.5, 72],
    ['noChampionAlarmHours', 1, 168],
    ['shelfAlertMin', 5, 1440],
    ['approvedUnshippedMin', 5, 240],
    ['rolloverAfterHours', 0, 48],
  ];
  for (const [k, lo, hi] of numKeys) {
    if (raw[k] !== undefined && raw[k] !== null && raw[k] !== '') {
      const v = Number(raw[k]);
      if (!Number.isFinite(v) || v < lo || v > hi) {
        throw new InputError(`milestones.${k} must be between ${lo} and ${hi}.`);
      }
      out[k] = v;
    }
  }
  return out;
}

function validateDeadlineIso(raw) {
  const s = String(raw || '').trim();
  const ms = Date.parse(s);
  if (!s || !Number.isFinite(ms)) {
    throw new InputError('deadlineAt must be a valid ISO-8601 timestamp (e.g. 2026-12-13T18:00:00Z).');
  }
  return new Date(ms).toISOString();
}

function formatHoursLeft(ms) {
  if (!Number.isFinite(ms)) return 'unknown';
  if (ms <= 0) {
    const mins = Math.round(Math.abs(ms) / 60000);
    return mins < 90 ? `${mins}m past lock` : `${(Math.abs(ms) / 3600e3).toFixed(1)}h past lock`;
  }
  const hrs = ms / 3600e3;
  if (hrs >= 2) return `${hrs.toFixed(1)}h to lock`;
  return `${Math.max(1, Math.round(ms / 60000))}m to lock`;
}

export function normalizePipelineRefList(input) {
  const raw = [];
  if (Array.isArray(input)) raw.push(...input);
  else if (typeof input === 'string' && input.trim()) raw.push(input.trim());
  const out = [];
  const seen = new Set();
  for (const x of raw) {
    const s = String(x || '').trim();
    if (!s) continue;
    const k = s.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(s);
    }
  }
  return out;
}

export function resolveExplicitPipelines(store, refs = []) {
  ensureDeliveryPipelines(store);
  const list = normalizePipelineRefList(refs);
  const rows = [];
  const seenIds = new Set();
  for (const ref of list) {
    const row = findPipelineRow(store, ref);
    if (!row || Number(row.enabled) === 0) {
      throw refuse(404, 'PIPELINE_NOT_FOUND', `Delivery pipeline "${ref}" was not found or is disabled.`);
    }
    if (!seenIds.has(row.id)) {
      seenIds.add(row.id);
      rows.push(row);
    }
  }
  return rows;
}

function matchUnambiguousPipelinesFromText(store, text, { allowedStates = null } = {}) {
  const txt = String(text || '');
  if (!txt.trim()) return { matched: [], ambiguous: false, reason: null };
  const allEnabled = store.db.prepare('SELECT * FROM delivery_pipelines WHERE enabled = 1 ORDER BY deadline_at ASC').all();
  if (!allEnabled.length) return { matched: [], ambiguous: false, reason: null };

  const slugHits = [];
  for (const row of allEnabled) {
    const escaped = String(row.name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (escaped && new RegExp(`(?:^|[^a-z0-9_-])${escaped}(?:$|[^a-z0-9_-])`, 'i').test(txt)) {
      slugHits.push(row);
    }
  }
  if (slugHits.length) {
    const filtered = allowedStates ? slugHits.filter((r) => allowedStates.has(r.champion_state)) : slugHits;
    return { matched: filtered, ambiguous: false, reason: 'slug' };
  }

  const tags = extractAllReleaseTags(txt);
  const products = [...new Set(tags.map((x) => String(x.product || '').toLowerCase()).filter(Boolean))];
  if (!products.length) return { matched: [], ambiguous: false, reason: null };

  const matched = [];
  let ambiguous = false;
  for (const prod of products) {
    const prodRows = allEnabled.filter((r) => String(r.product || '').toLowerCase() === prod);
    if (prodRows.length === 1) {
      if (!allowedStates || allowedStates.has(prodRows[0].champion_state)) matched.push(prodRows[0]);
    } else if (prodRows.length > 1) {
      ambiguous = true;
    }
  }
  return { matched, ambiguous, reason: ambiguous ? 'multiple_lanes_for_product' : (matched.length ? 'unique_product' : null) };
}

export function evaluatePipelineActions(row, { nowMs }) {
  if (!row || Number(row.enabled) === 0) return [];
  const deadlineMs = Date.parse(row.deadline_at || '');
  if (!Number.isFinite(deadlineMs)) return [];
  const cadence = PIPELINE_CADENCES.has(row.cadence) ? row.cadence : 'weekly';
  const cfg = normalizeMilestones(cadence, parseJson(row.milestones_json, {}));
  const fired = parseJson(row.fired_milestones_json, {}) || {};
  const cycleKey = row.deadline_at;
  const hasFired = (key) => Boolean(fired[`${cycleKey}|${key}`]);

  const msLeft = deadlineMs - nowMs;
  const hoursLeft = msLeft / 3600e3;
  const state = CHAMPION_STATES.has(row.champion_state) ? row.champion_state : 'none';
  const actions = [];

  if ((cadence === 'daily' || cadence === 'weekly') && cfg.rolloverAfterHours > 0 && nowMs >= deadlineMs + cfg.rolloverAfterHours * 3600e3) {
    if (!hasFired('auto_rollover')) {
      const stepMs = (cadence === 'daily' ? 24 : 7 * 24) * 3600e3;
      let nextMs = deadlineMs + stepMs;
      while (nextMs <= nowMs + 3600e3) nextMs += stepMs;
      actions.push({
        key: 'auto_rollover',
        kind: 'auto_rollover',
        nextDeadlineAt: new Date(nextMs).toISOString(),
        hoursLeft,
      });
      return actions;
    }
  }

  if (hoursLeft > 0) {
    if (state === 'none' && hoursLeft <= cfg.noChampionAlarmHours && !hasFired('alarm_no_champion')) {
      actions.push({
        key: 'alarm_no_champion',
        kind: 'alarm_no_champion',
        hoursLeft,
        raiseOwnerAlert: hoursLeft <= Math.min(cfg.noChampionAlarmHours, 12),
      });
    }

    if ((state === 'none' || state === 'candidate') && hoursLeft <= cfg.exploreFreezeHours && hoursLeft > cfg.integrateFreezeHours && !hasFired('milestone_explore_freeze')) {
      actions.push({
        key: 'milestone_explore_freeze',
        kind: 'milestone_explore_freeze',
        hoursLeft,
      });
    }

    if (!['staged', 'approve_open', 'approved', 'shipped', 'shipped_default_off'].includes(state) && hoursLeft <= cfg.integrateFreezeHours && hoursLeft > cfg.stageFreezeHours && !hasFired('milestone_integrate_freeze')) {
      actions.push({
        key: 'milestone_integrate_freeze',
        kind: 'milestone_integrate_freeze',
        hoursLeft,
      });
    }

    if (!['approve_open', 'approved', 'shipped', 'shipped_default_off'].includes(state) && hoursLeft <= cfg.stageFreezeHours && !hasFired('milestone_stage_freeze')) {
      actions.push({
        key: 'milestone_stage_freeze',
        kind: 'milestone_stage_freeze',
        hoursLeft,
      });
    }
  }

  if ((state === 'cleared' || state === 'staged') && !row.approve_item_id) {
    const refIso = state === 'cleared'
      ? (row.champion_cleared_at || row.champion_updated_at)
      : (row.champion_staged_at || row.champion_cleared_at || row.champion_updated_at);
    const refMs = Date.parse(refIso || '');
    if (Number.isFinite(refMs) && nowMs - refMs >= cfg.shelfAlertMin * 60000) {
      const shelfKey = `alarm_shelf:${row.champion_ref || state}:${refIso}`;
      if (!hasFired(shelfKey)) {
        actions.push({
          key: shelfKey,
          kind: 'alarm_shelf',
          shelfMin: Math.round((nowMs - refMs) / 60000),
          hoursLeft,
        });
      }
    }
  }

  if (state === 'approved' && !row.champion_shipped_at) {
    const appMs = Date.parse(row.champion_approved_at || row.champion_updated_at || '');
    if (Number.isFinite(appMs) && nowMs - appMs >= cfg.approvedUnshippedMin * 60000) {
      const appKey = `alarm_approved_unshipped:${row.approve_item_id || row.champion_ref || 'approved'}`;
      if (!hasFired(appKey)) {
        actions.push({
          key: appKey,
          kind: 'alarm_approved_unshipped',
          waitMin: Math.round((nowMs - appMs) / 60000),
          hoursLeft,
        });
      }
    }
  }

  return actions;
}

function summarizeFreeCapacity(usageSnapshot) {
  if (!usageSnapshot || !Array.isArray(usageSnapshot.accounts)) return '';
  const free = [];
  for (const acc of usageSnapshot.accounts) {
    if (!acc || acc.stale) continue;
    const rem = Number(acc.remainingPct ?? acc.remaining_pct);
    const label = acc.label || acc.name || acc.provider || '';
    if (label && Number.isFinite(rem) && rem >= 40) {
      free.push(`${label} ${Math.round(rem)}%`);
    }
  }
  return free.length ? `Available capacity: ${free.slice(0, 4).join(', ')}.` : '';
}

function computeNextSeatAndBlocker(row, ownerSeat, releaseSeat, coordSeat, shelfMin, carryover) {
  const st = row.champion_state || 'none';
  if (carryover && carryover.state === 'approved') {
    return {
      nextSeatId: releaseSeat?.id || null,
      nextSeatName: releaseSeat?.name || 'Release Owner',
      blocker: `Carryover approved (${carryover.ref || carryover.approveItemId || 'prev cycle'}) awaiting live deploy`,
    };
  }
  if (carryover && carryover.state === 'approve_open') {
    return {
      nextSeatId: null,
      nextSeatName: 'Owner',
      blocker: `Carryover Approve card ${carryover.approveItemId || ''} still open from previous cycle`,
    };
  }
  switch (st) {
    case 'none':
      return { nextSeatId: ownerSeat?.id || null, nextSeatName: ownerSeat?.name || 'Lead', blocker: 'No candidate yet' };
    case 'candidate':
      return {
        nextSeatId: ownerSeat?.id || null,
        nextSeatName: ownerSeat?.name || 'Lead',
        blocker: row.harness_id ? 'Needs passing canonical $0 harness run' : 'No canonical $0 harness bound',
      };
    case 'verified':
      return { nextSeatId: ownerSeat?.id || null, nextSeatName: ownerSeat?.name || 'Lead', blocker: 'Verified — ready to mark cleared' };
    case 'cleared':
      return {
        nextSeatId: releaseSeat?.id || null,
        nextSeatName: releaseSeat?.name || 'Release Owner',
        blocker: shelfMin >= 30 ? `Cleared on shelf ${shelfMin}m — stage & open Approve card` : 'Cleared — waiting for staging',
      };
    case 'staged':
      return {
        nextSeatId: releaseSeat?.id || null,
        nextSeatName: releaseSeat?.name || 'Release Owner',
        blocker: shelfMin >= 30 ? `Staged ${shelfMin}m with no Approve card` : 'Staged — open Approve card',
      };
    case 'approve_open':
      return { nextSeatId: null, nextSeatName: 'Owner', blocker: `Waiting for owner decision on ${row.approve_item_id || 'Approve card'}` };
    case 'approved':
      return { nextSeatId: releaseSeat?.id || null, nextSeatName: releaseSeat?.name || 'Release Owner', blocker: 'Owner approved — push live & verify artifact' };
    case 'revision_requested':
      return {
        nextSeatId: ownerSeat?.id || releaseSeat?.id || null,
        nextSeatName: ownerSeat?.name || releaseSeat?.name || 'Lead',
        blocker: row.decision_note ? `Revise requested: ${clip(row.decision_note, 100)}` : 'Owner requested revision',
      };
    case 'denied':
      return {
        nextSeatId: ownerSeat?.id || null,
        nextSeatName: ownerSeat?.name || 'Lead',
        blocker: row.decision_note ? `Denied: ${clip(row.decision_note, 100)}` : 'Owner denied candidate',
      };
    case 'rolled_back':
      return {
        nextSeatId: releaseSeat?.id || ownerSeat?.id || null,
        nextSeatName: releaseSeat?.name || ownerSeat?.name || 'Release Owner',
        blocker: 'Rolled back — baseline unchanged; investigate & re-stage',
      };
    case 'shipped_default_off':
      return {
        nextSeatId: releaseSeat?.id || coordSeat?.id || null,
        nextSeatName: releaseSeat?.name || coordSeat?.name || 'Release Owner',
        blocker: 'Shipped default-off (not active baseline yet)',
      };
    case 'shipped':
      return { nextSeatId: null, nextSeatName: null, blocker: null };
    default:
      return { nextSeatId: ownerSeat?.id || null, nextSeatName: ownerSeat?.name || null, blocker: null };
  }
}

function pipelineView(store, row, { nowMs = store.clock().getTime(), includeEvents = false } = {}) {
  const ownerSeat = row.owner_seat_id ? store.seat(row.owner_seat_id) : null;
  const releaseSeat = row.release_seat_id ? store.seat(row.release_seat_id) : null;
  const coordSeat = row.coordinator_seat_id ? store.seat(row.coordinator_seat_id) : null;
  const deadlineMs = Date.parse(row.deadline_at || '');
  const hoursToDeadline = Number.isFinite(deadlineMs) ? Number(((deadlineMs - nowMs) / 3600e3).toFixed(2)) : null;
  const milestones = normalizeMilestones(row.cadence, parseJson(row.milestones_json, {}));
  const shelfRefMs = (row.champion_state === 'cleared' || row.champion_state === 'staged') && !row.approve_item_id
    ? Date.parse(row.champion_cleared_at || row.champion_staged_at || row.champion_updated_at || '')
    : NaN;
  const shelfMin = Number.isFinite(shelfRefMs) ? Math.max(0, Math.round((nowMs - shelfRefMs) / 60000)) : 0;
  const carryover = parseJson(row.carryover_json, null);
  const config = parseJson(row.config_json, {}) || {};
  const { nextSeatId, nextSeatName, blocker } = computeNextSeatAndBlocker(row, ownerSeat, releaseSeat, coordSeat, shelfMin, carryover);

  let harnessName = null;
  if (row.harness_id) {
    try {
      const h = store.db.prepare('SELECT name FROM office_harnesses WHERE id = ?').get(row.harness_id);
      harnessName = h?.name || null;
    } catch {}
  }

  let events;
  if (includeEvents) {
    events = store.db.prepare('SELECT * FROM delivery_pipeline_events WHERE pipeline_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(row.id)
      .map((e) => ({
        id: e.id,
        kind: e.kind,
        seatId: e.seat_id || null,
        seatName: e.seat_id ? (store.seat(e.seat_id)?.name || null) : null,
        ref: e.ref || null,
        state: e.state || null,
        summary: e.summary || null,
        score: parseJson(e.score_json, null),
        harnessRunId: e.harness_run_id || null,
        ownerItemId: e.owner_item_id || null,
        createdAt: e.created_at,
      }));
  }

  return {
    id: row.id,
    name: row.name,
    title: row.title,
    product: row.product || null,
    cadence: row.cadence,
    deadlineAt: row.deadline_at,
    hoursToDeadline,
    countdown: formatHoursLeft(Number.isFinite(deadlineMs) ? deadlineMs - nowMs : NaN),
    ownerSeatId: row.owner_seat_id || null,
    ownerName: ownerSeat?.name || null,
    releaseSeatId: row.release_seat_id || null,
    releaseName: releaseSeat?.name || null,
    coordinatorSeatId: row.coordinator_seat_id || null,
    coordinatorName: coordSeat?.name || null,
    channelId: row.channel_id || null,
    harnessId: row.harness_id || null,
    harnessName,
    baseline: {
      ref: row.baseline_ref || null,
      score: parseJson(row.baseline_score_json, null),
      verifiedArtifact: row.live_verified_artifact || null,
    },
    champion: {
      state: row.champion_state || 'none',
      ref: row.champion_ref || null,
      summary: row.champion_summary || null,
      score: parseJson(row.champion_score_json, null),
      harnessRunId: row.champion_harness_run_id || null,
      updatedAt: row.champion_updated_at || null,
      clearedAt: row.champion_cleared_at || null,
      stagedAt: row.champion_staged_at || null,
      approvedAt: row.champion_approved_at || null,
      shippedAt: row.champion_shipped_at || null,
      approveItemId: row.approve_item_id || null,
      releaseId: row.release_id || null,
      decisionStatus: row.decision_status || null,
      decisionNote: row.decision_note || null,
      decisionAt: row.decision_at || null,
      deployMode: row.deploy_mode || null,
      liveVerifiedArtifact: row.live_verified_artifact || null,
      shelfMin,
    },
    nextSeatId,
    nextSeatName,
    blocker,
    carryover,
    config,
    milestones,
    notes: row.notes || null,
    enabled: Number(row.enabled) !== 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(events ? { events } : {}),
  };
}

function recordPipelineEvent(store, pipelineId, { kind, seatId = null, ref = null, state = null, summary = null, score = null, harnessRunId = null, ownerItemId = null, t }) {
  store.db.prepare(`
    INSERT INTO delivery_pipeline_events (id, pipeline_id, kind, seat_id, ref, state, summary, score_json, harness_run_id, owner_item_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newEventId(),
    pipelineId,
    kind,
    seatId,
    ref ? String(ref).slice(0, 160) : null,
    state,
    summary ? clip(summary, 500) : null,
    score != null ? JSON.stringify(score) : null,
    harnessRunId,
    ownerItemId,
    t,
  );
}

function postPipelineNotice(store, row, { clientId, text, targetSeatIds = [], meta = {}, now = store.clock().getTime(), onMessage = null }) {
  const ch = resolveChannelRef(store, row.channel_id);
  if (!ch) return { messageId: null, channelId: null, notifiedSeatIds: [] };
  const t = new Date(now).toISOString();
  const uniqueSeats = [...new Set(targetSeatIds.filter(Boolean))];

  let mid = null;
  let posted = null;
  const notifiedSeatIds = [];

  store.tx(() => {
    const dup = store.db.prepare('SELECT id FROM messages WHERE channel_id = ? AND client_id = ?').get(ch.id, clientId);
    if (dup?.id) {
      mid = dup.id;
      return;
    }
    mid = newId('msg');
    const ctx = JSON.stringify({ deliveryPipeline: { version: 1, pipelineId: row.id, name: row.name, ...meta } });
    store.db.prepare("INSERT INTO messages (id, channel_id, author, kind, text, reply_to, created_at, context, client_id) VALUES (?, ?, 'staffmor', 'message', ?, NULL, ?, ?, ?)")
      .run(mid, ch.id, text, t, ctx, clientId);
    for (const sid of uniqueSeats) {
      const seat = store.seat(sid);
      if (seat && seat.enabled && store.visible({ seatId: sid }, ch)) {
        store.db.prepare("INSERT INTO mentions (message_id, target_kind, target_id) VALUES (?, 'seat', ?) ON CONFLICT DO NOTHING").run(mid, sid);
        store.addNotice({ messageId: mid, seatId: sid, staffmor: false, stepId: mid, t });
        notifiedSeatIds.push(sid);
      }
    }
    posted = store.messageView(store.messageRow(mid));
    store.touch();
  });

  if (posted) onMessage?.(ch.id, posted);
  return { messageId: mid, channelId: ch.id, notifiedSeatIds, message: posted, replayed: !posted };
}

export function findPipelineRow(store, idOrName) {
  ensureDeliveryPipelines(store);
  const key = String(idOrName || '').trim();
  if (!key) return null;
  return store.db.prepare('SELECT * FROM delivery_pipelines WHERE id = ? OR lower(name) = lower(?) LIMIT 1').get(key, normSlug(key)) || null;
}

function discoveredView(r) {
  return {
    id: r.id,
    sourceKind: r.source_kind,
    sourceKey: r.source_key,
    contentSha256: r.content_sha256,
    product: r.product || null,
    pipelineId: r.pipeline_id || null,
    ownerName: r.owner_name || null,
    verdict: r.verdict,
    candidateRef: r.candidate_ref || null,
    summary: r.summary || null,
    deployStatus: r.deploy_status,
    deployProof: r.deploy_proof || null,
    firstSeenAt: r.first_seen_at,
    updatedAt: r.updated_at,
    dismissedAt: r.dismissed_at || null,
  };
}

export function listDiscoveredHandoffs(store, { product = null, includeDismissed = false } = {}) {
  ensureDeliveryPipelines(store);
  const rows = includeDismissed
    ? store.db.prepare('SELECT * FROM delivery_discovered_handoffs ORDER BY updated_at DESC LIMIT 100').all()
    : store.db.prepare('SELECT * FROM delivery_discovered_handoffs WHERE dismissed_at IS NULL ORDER BY updated_at DESC LIMIT 100').all();
  return rows
    .filter((r) => !product || String(r.product || '').toLowerCase() === String(product).toLowerCase())
    .map(discoveredView);
}

export function dismissDiscoveredHandoff(store, id, { reason = null, restore = false, viewer = null, now = store.clock().getTime() } = {}) {
  ensureDeliveryPipelines(store);
  const key = String(id || '').trim();
  if (!key) throw new InputError('A discovered handoff id is required.');
  const existing = store.db.prepare('SELECT * FROM delivery_discovered_handoffs WHERE id = ?').get(key);
  if (!existing) throw notFound('That discovered handoff');
  const t = new Date(now).toISOString();
  const cleanReason = reason != null ? clip(String(reason), 240) : '';
  const actor = viewer?.seatId ? (store.seat(viewer.seatId)?.name || viewer.seatId) : (viewer?.owner ? 'owner' : null);
  let nextProof = existing.deploy_proof || null;
  if (!restore && cleanReason) {
    const tag = actor ? `dismissed by ${actor}: ${cleanReason}` : `dismissed: ${cleanReason}`;
    nextProof = existing.deploy_proof && !existing.deploy_proof.includes(cleanReason)
      ? clip(`${existing.deploy_proof} · ${tag}`, 400)
      : tag;
  }
  const updated = store.tx(() => {
    store.db.prepare(`
      UPDATE delivery_discovered_handoffs
      SET dismissed_at = ?, deploy_proof = ?, updated_at = ?
      WHERE id = ?
    `).run(restore ? null : t, nextProof, t, key);
    store.touch();
    return store.db.prepare('SELECT * FROM delivery_discovered_handoffs WHERE id = ?').get(key);
  });
  return { ok: true, discovered: discoveredView(updated) };
}

export function listPipelines(store, { product = null, includeDisabled = false, includeDiscovered = true, nowMs = store.clock().getTime() } = {}) {
  ensureDeliveryPipelines(store);
  const rows = includeDisabled
    ? store.db.prepare('SELECT * FROM delivery_pipelines ORDER BY deadline_at ASC').all()
    : store.db.prepare('SELECT * FROM delivery_pipelines WHERE enabled = 1 ORDER BY deadline_at ASC').all();
  const pipelines = rows
    .filter((r) => !product || String(r.product || '').toLowerCase() === String(product).toLowerCase())
    .map((r) => pipelineView(store, r, { nowMs }));
  const discovered = includeDiscovered ? listDiscoveredHandoffs(store, { product }) : [];
  const pendingWakes = Number(store.db.prepare("SELECT count(*) AS n FROM delivery_decision_wakes WHERE status = 'pending'").get()?.n || 0);
  const summary = {
    total: pipelines.length,
    noChampion: pipelines.filter((p) => p.champion.state === 'none').length,
    clearedOnShelf: pipelines.filter((p) => (p.champion.state === 'cleared' || p.champion.state === 'staged') && !p.champion.approveItemId).length,
    approveOpen: pipelines.filter((p) => p.champion.state === 'approve_open').length,
    approvedUnshipped: pipelines.filter((p) => p.champion.state === 'approved').length,
    revisionRequested: pipelines.filter((p) => p.champion.state === 'revision_requested').length,
    denied: pipelines.filter((p) => p.champion.state === 'denied').length,
    rolledBack: pipelines.filter((p) => p.champion.state === 'rolled_back').length,
    shippedDefaultOff: pipelines.filter((p) => p.champion.state === 'shipped_default_off').length,
    shipped: pipelines.filter((p) => p.champion.state === 'shipped').length,
    carryovers: pipelines.filter((p) => Boolean(p.carryover)).length,
    discoveredClearedNotLive: discovered.filter((d) => d.verdict === 'cleared' && d.deployStatus !== 'live').length,
    pendingWakes,
  };
  return { pipelines, discovered, summary };
}

export function getPipeline(store, idOrName, { nowMs = store.clock().getTime() } = {}) {
  const row = findPipelineRow(store, idOrName);
  if (!row) throw notFound('That delivery pipeline');
  return { pipeline: pipelineView(store, row, { nowMs, includeEvents: true }) };
}

export function upsertPipeline(store, input = {}, { viewer = null } = {}) {
  ensureDeliveryPipelines(store);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InputError('The delivery pipeline must be a JSON object.');
  }
  const existing = input.id ? findPipelineRow(store, input.id) : (input.name ? findPipelineRow(store, input.name) : null);
  const slug = existing ? existing.name : normSlug(str(input.name, 'Pipeline name', { min: 2, max: 80 }));
  if (!slug || slug.length < 2) throw new InputError('Pipeline name must contain letters or digits.');
  const title = input.title != null ? str(input.title, 'Pipeline title', { min: 2, max: 140 }) : (existing?.title || input.name || slug);
  const product = input.product !== undefined ? (String(input.product || '').trim().toLowerCase() || null) : (existing?.product || null);
  const cadence = input.cadence != null ? String(input.cadence).trim().toLowerCase() : (existing?.cadence || 'weekly');
  if (!PIPELINE_CADENCES.has(cadence)) {
    throw new InputError('cadence must be one of: ' + [...PIPELINE_CADENCES].join(', '));
  }
  const deadlineAt = input.deadlineAt != null
    ? validateDeadlineIso(input.deadlineAt)
    : (existing?.deadline_at || (() => { throw new InputError('deadlineAt is required when creating a pipeline.'); })());

  const ownerSeat = input.ownerSeatId !== undefined || input.ownerSeat !== undefined
    ? resolveSeatRef(store, input.ownerSeatId ?? input.ownerSeat)
    : (existing?.owner_seat_id ? store.seat(existing.owner_seat_id) : (viewer?.seatId ? store.seat(viewer.seatId) : null));
  const releaseSeat = input.releaseSeatId !== undefined || input.releaseSeat !== undefined
    ? resolveSeatRef(store, input.releaseSeatId ?? input.releaseSeat)
    : (existing?.release_seat_id ? store.seat(existing.release_seat_id) : null);
  const coordSeat = input.coordinatorSeatId !== undefined || input.coordinatorSeat !== undefined
    ? resolveSeatRef(store, input.coordinatorSeatId ?? input.coordinatorSeat)
    : (existing?.coordinator_seat_id ? store.seat(existing.coordinator_seat_id) : null);
  const channel = input.channelId !== undefined || input.channel !== undefined
    ? resolveChannelRef(store, input.channelId ?? input.channel)
    : (existing?.channel_id ? store.channel(existing.channel_id) : resolveChannelRef(store, null));

  const harnessId = input.harnessId !== undefined ? (String(input.harnessId || '').trim() || null) : (existing?.harness_id || null);
  const baselineRef = input.baselineRef !== undefined ? (String(input.baselineRef || '').trim().slice(0, 160) || null) : (existing?.baseline_ref || null);
  const baselineScoreJson = input.baselineScore !== undefined
    ? (input.baselineScore == null ? null : JSON.stringify(input.baselineScore))
    : (existing?.baseline_score_json || null);
  const milestones = normalizeMilestones(cadence, input.milestones !== undefined ? input.milestones : parseJson(existing?.milestones_json, {}));
  const config = input.config !== undefined ? normalizeConfig(input.config) : (parseJson(existing?.config_json, {}) || {});
  const notes = input.notes !== undefined ? (String(input.notes || '').trim().slice(0, 1000) || null) : (existing?.notes || null);
  const enabled = input.enabled !== undefined ? (input.enabled ? 1 : 0) : (existing ? existing.enabled : 1);

  const t = store.clock().toISOString();
  const saved = store.tx(() => {
    if (existing) {
      const deadlineChanged = deadlineAt !== existing.deadline_at;
      store.db.prepare(`
        UPDATE delivery_pipelines
        SET title = ?, product = ?, cadence = ?, deadline_at = ?,
            owner_seat_id = ?, release_seat_id = ?, coordinator_seat_id = ?,
            channel_id = ?, harness_id = ?, baseline_ref = ?, baseline_score_json = ?,
            milestones_json = ?, fired_milestones_json = ?, config_json = ?, notes = ?, enabled = ?, updated_at = ?
        WHERE id = ?
      `).run(
        title, product, cadence, deadlineAt,
        ownerSeat?.id || null, releaseSeat?.id || null, coordSeat?.id || null,
        channel?.id || null, harnessId, baselineRef, baselineScoreJson,
        JSON.stringify(milestones),
        deadlineChanged ? '{}' : existing.fired_milestones_json,
        JSON.stringify(config),
        notes, enabled, t, existing.id,
      );
      recordPipelineEvent(store, existing.id, {
        kind: 'updated',
        seatId: viewer?.seatId || null,
        summary: deadlineChanged ? `Updated deadline to ${deadlineAt}` : 'Updated pipeline settings',
        t,
      });
      store.touch();
      return store.db.prepare('SELECT * FROM delivery_pipelines WHERE id = ?').get(existing.id);
    }
    const id = newPipelineId();
    store.db.prepare(`
      INSERT INTO delivery_pipelines (
        id, name, title, product, cadence, deadline_at,
        owner_seat_id, release_seat_id, coordinator_seat_id, channel_id, harness_id,
        baseline_ref, baseline_score_json, milestones_json, config_json, notes, enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, slug, title, product, cadence, deadlineAt,
      ownerSeat?.id || null, releaseSeat?.id || null, coordSeat?.id || null,
      channel?.id || null, harnessId,
      baselineRef, baselineScoreJson, JSON.stringify(milestones), JSON.stringify(config), notes, enabled, t, t,
    );
    recordPipelineEvent(store, id, {
      kind: 'created',
      seatId: viewer?.seatId || null,
      ref: baselineRef,
      state: 'none',
      summary: `Created ${cadence} pipeline targeting ${deadlineAt}`,
      t,
    });
    store.touch();
    return store.db.prepare('SELECT * FROM delivery_pipelines WHERE id = ?').get(id);
  });

  return { pipeline: pipelineView(store, saved), created: !existing };
}

export function recordPipelineChampion(store, idOrName, input = {}, { viewer = null, onMessage = null } = {}) {
  const row = findPipelineRow(store, idOrName);
  if (!row) throw notFound('That delivery pipeline');
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InputError('Champion update must be a JSON object.');
  }
  const nextState = input.state != null ? String(input.state).trim().toLowerCase() : (row.champion_state === 'none' ? 'candidate' : row.champion_state);
  if (!CHAMPION_STATES.has(nextState)) {
    throw new InputError('state must be one of: ' + [...CHAMPION_STATES].join(', '));
  }
  const ref = input.ref !== undefined ? (String(input.ref || '').trim().slice(0, 160) || null) : row.champion_ref;
  if (nextState !== 'none' && !ref) {
    throw new InputError('ref (commit, build tag, or candidate label) is required when setting a Champion.');
  }

  const refChanged = Boolean(ref && row.champion_ref && !refsMatch(ref, row.champion_ref));
  const resetting = nextState === 'none' || refChanged;

  const summary = input.summary !== undefined ? (clip(input.summary, 400) || null) : (resetting ? null : row.champion_summary);
  const scoreJson = input.score !== undefined
    ? (input.score == null ? null : JSON.stringify(input.score))
    : (resetting ? null : row.champion_score_json);
  const harnessRunId = input.harnessRunId !== undefined
    ? (String(input.harnessRunId || '').trim() || null)
    : (resetting ? null : row.champion_harness_run_id);
  const approveItemId = input.approveItemId !== undefined
    ? (String(input.approveItemId || '').trim() || null)
    : (resetting ? null : row.approve_item_id);
  const releaseId = input.releaseId !== undefined
    ? (String(input.releaseId || '').trim() || null)
    : (resetting ? null : row.release_id);
  const liveVerifiedArtifact = input.liveVerifiedArtifact !== undefined
    ? (String(input.liveVerifiedArtifact || '').trim().slice(0, 240) || null)
    : (resetting ? null : row.live_verified_artifact);

  const now = store.clock().getTime();
  const t = new Date(now).toISOString();
  const prevState = row.champion_state || 'none';

  const clearedAt = nextState === 'cleared'
    ? (!refChanged && prevState === 'cleared' ? (row.champion_cleared_at || t) : t)
    : (['staged', 'approve_open', 'approved', 'shipped', 'shipped_default_off'].includes(nextState)
      ? (resetting ? t : (row.champion_cleared_at || t))
      : (resetting ? null : row.champion_cleared_at));
  const stagedAt = nextState === 'staged'
    ? (!refChanged && row.champion_staged_at ? row.champion_staged_at : t)
    : (['approve_open', 'approved', 'shipped', 'shipped_default_off'].includes(nextState)
      ? (resetting ? t : (row.champion_staged_at || t))
      : (resetting ? null : row.champion_staged_at));
  const approvedAt = nextState === 'approved'
    ? t
    : (['shipped', 'shipped_default_off'].includes(nextState)
      ? (resetting ? null : (row.champion_approved_at || t))
      : ((resetting || nextState === 'revision_requested' || nextState === 'denied' || nextState === 'rolled_back') ? null : row.champion_approved_at));
  const shippedAt = (nextState === 'shipped' || nextState === 'shipped_default_off')
    ? t
    : ((resetting || nextState === 'rolled_back') ? null : row.champion_shipped_at);
  const deployMode = nextState === 'shipped'
    ? 'live_on'
    : (nextState === 'shipped_default_off'
      ? 'default_off'
      : (nextState === 'rolled_back' ? 'rolled_back' : (resetting ? null : row.deploy_mode)));
  const decisionStatus = nextState === 'approved'
    ? 'approved'
    : (nextState === 'revision_requested'
      ? 'revised'
      : (nextState === 'denied' ? 'denied' : (resetting || nextState === 'approve_open' ? null : row.decision_status)));
  const decisionNote = input.decisionNote !== undefined
    ? (clip(input.decisionNote, 400) || null)
    : ((resetting || nextState === 'approve_open') ? null : row.decision_note);
  const decisionAt = ['approved', 'revision_requested', 'denied'].includes(nextState)
    ? t
    : ((resetting || nextState === 'approve_open') ? null : row.decision_at);

  const hasVerifiedLiveArtifact = Boolean(liveVerifiedArtifact && String(liveVerifiedArtifact).trim());
  const nextBaselineRef = nextState === 'shipped' && ref && hasVerifiedLiveArtifact ? ref : row.baseline_ref;
  const nextBaselineScoreJson = nextState === 'shipped' && scoreJson && hasVerifiedLiveArtifact ? scoreJson : row.baseline_score_json;

  const updated = store.tx(() => {
    store.db.prepare(`
      UPDATE delivery_pipelines
      SET champion_ref = ?,
          champion_summary = ?,
          champion_score_json = ?,
          champion_harness_run_id = ?,
          champion_state = ?,
          champion_updated_at = ?,
          champion_cleared_at = ?,
          champion_staged_at = ?,
          champion_approved_at = ?,
          champion_shipped_at = ?,
          approve_item_id = ?,
          release_id = ?,
          decision_status = ?,
          decision_note = ?,
          decision_at = ?,
          deploy_mode = ?,
          live_verified_artifact = ?,
          baseline_ref = ?,
          baseline_score_json = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      nextState === 'none' ? null : ref,
      nextState === 'none' ? null : summary,
      nextState === 'none' ? null : scoreJson,
      nextState === 'none' ? null : harnessRunId,
      nextState,
      t,
      clearedAt,
      stagedAt,
      approvedAt,
      shippedAt,
      nextState === 'none' ? null : approveItemId,
      nextState === 'none' ? null : releaseId,
      decisionStatus,
      decisionNote,
      decisionAt,
      deployMode,
      nextState === 'none' ? null : liveVerifiedArtifact,
      nextBaselineRef,
      nextBaselineScoreJson,
      t,
      row.id,
    );
    if (approveItemId && nextState !== 'none') {
      store.db.prepare(`
        INSERT INTO delivery_pipeline_links (id, owner_item_id, pipeline_id, cycle_deadline_at, candidate_ref, release_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(owner_item_id, pipeline_id) DO UPDATE SET
          cycle_deadline_at = excluded.cycle_deadline_at,
          candidate_ref = COALESCE(excluded.candidate_ref, delivery_pipeline_links.candidate_ref),
          release_id = COALESCE(excluded.release_id, delivery_pipeline_links.release_id)
      `).run(newLinkId(), approveItemId, row.id, row.deadline_at, ref, releaseId, t);
    }
    recordPipelineEvent(store, row.id, {
      kind: 'champion_' + nextState,
      seatId: viewer?.seatId || null,
      ref,
      state: nextState,
      summary: summary || (refChanged
        ? `Replaced Champion ${row.champion_ref} -> ${ref} (${nextState}; cleared prior card/grade)`
        : `Champion transitioned ${prevState} -> ${nextState}`),
      score: input.score ?? null,
      harnessRunId,
      ownerItemId: approveItemId,
      t,
    });
    store.touch();
    return store.db.prepare('SELECT * FROM delivery_pipelines WHERE id = ?').get(row.id);
  });

  let handoffNotice = null;
  if (nextState === 'cleared' && updated.release_seat_id && updated.release_seat_id !== viewer?.seatId && !updated.approve_item_id) {
    const relSeat = store.seat(updated.release_seat_id);
    const deadlineMs = Date.parse(updated.deadline_at || '');
    const leftText = formatHoursLeft(deadlineMs - now);
    const runPart = harnessRunId ? ` | harness ${harnessRunId}` : '';
    const sumPart = summary ? `\n${summary}` : '';
    const text = [
      `${relSeat ? '@' + relSeat.name : 'Release Owner'} Pipeline cleared — ready to stage now (${updated.title} · ${leftText}).`,
      `Champion: ${ref}${runPart}`,
      sumPart.trim(),
      `Stage and open ONE Approve card bound to pipeline \`${updated.name}\` so cleared work never sits on the shelf.`,
    ].filter(Boolean).join('\n');
    handoffNotice = postPipelineNotice(store, updated, {
      clientId: `pipeline-cleared:${updated.id}:${updated.deadline_at}:${String(ref).slice(0, 32)}`,
      text,
      targetSeatIds: [updated.release_seat_id],
      meta: { event: 'cleared_handoff', ref, harnessRunId },
      now,
      onMessage,
    });
  }

  return {
    pipeline: pipelineView(store, updated, { nowMs: now }),
    ...(refChanged ? { clearedPriorEvidence: true } : {}),
    ...(handoffNotice ? { handoffNotice: { messageId: handoffNotice.messageId, channelId: handoffNotice.channelId, notifiedSeatIds: handoffNotice.notifiedSeatIds } } : {}),
  };
}

export function rolloverPipeline(store, idOrName, { nextDeadlineAt = null, newBaselineRef = null, newBaselineScore = undefined, viewer = null, onMessage = null, now = store.clock().getTime() } = {}) {
  const row = findPipelineRow(store, idOrName);
  if (!row) throw notFound('That delivery pipeline');
  const prevDeadlineMs = Date.parse(row.deadline_at || '') || now;
  const stepMs = (row.cadence === 'daily' ? 24 : 7 * 24) * 3600e3;
  let targetIso;
  if (nextDeadlineAt) {
    targetIso = validateDeadlineIso(nextDeadlineAt);
  } else {
    let nextMs = prevDeadlineMs + stepMs;
    while (nextMs <= now + 3600e3) nextMs += stepMs;
    targetIso = new Date(nextMs).toISOString();
  }
  const t = new Date(now).toISOString();
  const baseRef = newBaselineRef || (row.champion_state === 'shipped' && row.champion_ref ? row.champion_ref : row.baseline_ref);
  const baseScoreJson = newBaselineScore !== undefined
    ? (newBaselineScore == null ? null : JSON.stringify(newBaselineScore))
    : (row.champion_state === 'shipped' && row.champion_score_json ? row.champion_score_json : row.baseline_score_json);

  let nextCarryoverJson = row.carryover_json || null;
  if (CARRYOVER_ELIGIBLE_STATES.has(row.champion_state) && (row.champion_ref || row.approve_item_id || row.release_id)) {
    nextCarryoverJson = JSON.stringify({
      previousDeadlineAt: row.deadline_at,
      state: row.champion_state,
      ref: row.champion_ref || null,
      summary: row.champion_summary || null,
      approveItemId: row.approve_item_id || null,
      releaseId: row.release_id || null,
      harnessRunId: row.champion_harness_run_id || null,
      decisionStatus: row.decision_status || null,
      decisionNote: row.decision_note || null,
      deployMode: row.deploy_mode || null,
      carriedAt: t,
    });
  }

  const updated = store.tx(() => {
    store.db.prepare(`
      UPDATE delivery_pipelines
      SET deadline_at = ?,
          baseline_ref = ?,
          baseline_score_json = ?,
          champion_ref = NULL,
          champion_summary = NULL,
          champion_score_json = NULL,
          champion_harness_run_id = NULL,
          champion_state = 'none',
          champion_updated_at = NULL,
          champion_cleared_at = NULL,
          champion_staged_at = NULL,
          champion_approved_at = NULL,
          champion_shipped_at = NULL,
          approve_item_id = NULL,
          release_id = NULL,
          decision_status = NULL,
          decision_note = NULL,
          decision_at = NULL,
          deploy_mode = NULL,
          carryover_json = ?,
          fired_milestones_json = '{}',
          updated_at = ?
      WHERE id = ?
    `).run(targetIso, baseRef, baseScoreJson, nextCarryoverJson, t, row.id);
    recordPipelineEvent(store, row.id, {
      kind: 'rollover',
      seatId: viewer?.seatId || null,
      ref: baseRef,
      state: 'none',
      summary: nextCarryoverJson
        ? `Rolled pipeline to ${targetIso} (preserved unresolved ${row.champion_state} carryover for ${row.champion_ref || row.approve_item_id})`
        : `Rolled pipeline to next lock ${targetIso} (baseline: ${baseRef || 'current live'})`,
      ownerItemId: row.approve_item_id || null,
      t,
    });
    store.touch();
    return store.db.prepare('SELECT * FROM delivery_pipelines WHERE id = ?').get(row.id);
  });

  let notice = null;
  if (updated.owner_seat_id) {
    const ownerSeat = store.seat(updated.owner_seat_id);
    const leftText = formatHoursLeft(Date.parse(targetIso) - now);
    const harnessPart = updated.harness_id ? ` against canonical harness ${updated.harness_id}` : '';
    const carryPart = nextCarryoverJson ? '\nNote: unresolved previous-cycle release preserved in carryover until shipped or dismissed.' : '';
    const text = [
      `${ownerSeat ? '@' + ownerSeat.name : 'Lead'} Next cycle open — ${updated.title} (${leftText}, lock ${targetIso}).`,
      `Live baseline: ${baseRef || 'current live'}. Start parallel challenger arms now${harnessPart} so a verified Champion is ready before T-${normalizeMilestones(updated.cadence, parseJson(updated.milestones_json, {})).integrateFreezeHours}h.${carryPart}`,
    ].join('\n');
    notice = postPipelineNotice(store, updated, {
      clientId: `pipeline-rollover:${updated.id}:${targetIso}`,
      text,
      targetSeatIds: [updated.owner_seat_id],
      meta: { event: 'rollover', deadlineAt: targetIso, hasCarryover: Boolean(nextCarryoverJson) },
      now,
      onMessage,
    });
  }

  return { pipeline: pipelineView(store, updated, { nowMs: now }), rolledOver: true, notice: notice ? { messageId: notice.messageId, channelId: notice.channelId } : null };
}

export function clearPipelineCarryover(store, idOrName, { viewer = null } = {}) {
  const row = findPipelineRow(store, idOrName);
  if (!row) throw notFound('That delivery pipeline');
  const t = store.clock().toISOString();
  store.tx(() => {
    store.db.prepare('UPDATE delivery_pipelines SET carryover_json = NULL, updated_at = ? WHERE id = ?').run(t, row.id);
    recordPipelineEvent(store, row.id, { kind: 'carryover_cleared', seatId: viewer?.seatId || null, summary: 'Cleared resolved carryover release', t });
    store.touch();
  });
  return { pipeline: pipelineView(store, store.db.prepare('SELECT * FROM delivery_pipelines WHERE id = ?').get(row.id)) };
}

export function deletePipeline(store, idOrName) {
  const row = findPipelineRow(store, idOrName);
  if (!row) throw notFound('That delivery pipeline');
  const t = store.clock().toISOString();
  store.tx(() => {
    store.db.prepare('UPDATE delivery_pipelines SET enabled = 0, updated_at = ? WHERE id = ?').run(t, row.id);
    store.touch();
  });
  return { disabled: true, id: row.id, name: row.name };
}

export function bindAskToPipelines(store, item, { pipelineRefs = [], candidateRef = null, releaseId = null, viewer = null } = {}) {
  if (!item || !item.id) return { bound: [], ambiguous: false };
  ensureDeliveryPipelines(store);
  const explicitList = normalizePipelineRefList(pipelineRefs);
  let targetRows = [];
  let ambiguous = false;

  if (explicitList.length) {
    targetRows = resolveExplicitPipelines(store, explicitList);
  } else {
    const releaseLike = extractAllReleaseTags(item.text || '').length > 0
      && /\b(?:ship|deploy|promote|go\s+live|release|live|stage|staging)\b/i.test(String(item.text || ''));
    const guess = matchUnambiguousPipelinesFromText(store, item.text || '', {
      allowedStates: new Set(['candidate', 'verified', 'cleared', 'staged', 'revision_requested', 'approve_open']),
    });
    if (guess.reason === 'slug' || (releaseLike && guess.matched.length)) {
      targetRows = guess.matched;
    }
    ambiguous = Boolean(releaseLike && guess.ambiguous && !targetRows.length);
  }

  if (!targetRows.length) return { bound: [], ambiguous };

  const t = store.clock().toISOString();
  const bound = [];
  const run = () => {
    for (const row of targetRows) {
      const candRef = candidateRef ? String(candidateRef).trim().slice(0, 160) : (row.champion_ref || null);
      const relId = releaseId ? String(releaseId).trim().slice(0, 120) : (row.release_id || null);
      store.db.prepare(`
        INSERT INTO delivery_pipeline_links (id, owner_item_id, pipeline_id, cycle_deadline_at, candidate_ref, release_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(owner_item_id, pipeline_id) DO UPDATE SET
          cycle_deadline_at = excluded.cycle_deadline_at,
          candidate_ref = COALESCE(excluded.candidate_ref, delivery_pipeline_links.candidate_ref),
          release_id = COALESCE(excluded.release_id, delivery_pipeline_links.release_id)
      `).run(newLinkId(), item.id, row.id, row.deadline_at, candRef, relId, t);

      const nextRef = candRef || row.champion_ref;
      const shouldAdvance = !['shipped', 'approved'].includes(row.champion_state);
      if (shouldAdvance) {
        store.db.prepare(`
          UPDATE delivery_pipelines
          SET champion_state = 'approve_open',
              champion_ref = COALESCE(?, champion_ref),
              approve_item_id = ?,
              release_id = COALESCE(?, release_id),
              decision_status = NULL,
              decision_note = NULL,
              decision_at = NULL,
              champion_cleared_at = COALESCE(champion_cleared_at, ?),
              champion_staged_at = COALESCE(champion_staged_at, ?),
              champion_updated_at = ?,
              updated_at = ?
          WHERE id = ?
        `).run(nextRef, item.id, relId, t, t, t, t, row.id);
      }
      recordPipelineEvent(store, row.id, {
        kind: 'ask_bound',
        seatId: viewer?.seatId || item.speakerSeatId || null,
        ref: nextRef,
        state: shouldAdvance ? 'approve_open' : row.champion_state,
        summary: `Bound Approve card ${item.id} (cycle ${row.deadline_at}${relId ? `, release ${relId}` : ''})`,
        ownerItemId: item.id,
        t,
      });
      bound.push({ pipelineId: row.id, name: row.name, cycleDeadlineAt: row.deadline_at, candidateRef: nextRef, releaseId: relId });
    }
    store.touch();
  };
  if (store.db.inTransaction) run();
  else store.tx(run);
  return { bound, ambiguous: false };
}

export function bindHarnessToPipelines(store, harnessId, pipelineRefs = [], { viewer = null, ownerItemId = null } = {}) {
  const list = normalizePipelineRefList(pipelineRefs);
  if (!harnessId || !list.length) return [];
  const rows = resolveExplicitPipelines(store, list);
  const t = store.clock().toISOString();
  const bound = [];
  const run = () => {
    for (const row of rows) {
      store.db.prepare('UPDATE delivery_pipelines SET harness_id = ?, updated_at = ? WHERE id = ?').run(String(harnessId), t, row.id);
      recordPipelineEvent(store, row.id, {
        kind: 'harness_bound',
        seatId: viewer?.seatId || null,
        summary: `Bound canonical $0 harness ${harnessId} to ${row.name}`,
        ownerItemId,
        t,
      });
      bound.push({ pipelineId: row.id, name: row.name, harnessId: String(harnessId) });
    }
    store.touch();
  };
  if (store.db.inTransaction) run();
  else store.tx(run);
  return bound;
}

const NON_LIVE_SCOPE_RE = /(?:synthetic|self[_-]?test|lab[_-]?only|dry[_-]?run|partial|dev[_-]?only|mock)/i;
const LIVE_SCOPE_RE = /^(?:LIVE(?:[_-].*)?|FULL[_-].*(?:AUDITED|CORPUS|LIVE|batches|NIGHTS).*)$/i;
const EMBEDDED_SHA_RE = /(?:^|[^0-9a-f])([0-9a-f]{7,40})(?:$|[^0-9a-f])/i;

function extractHexSha(ref) {
  const s = String(ref || '').trim();
  if (!s) return null;
  if (FULL_HEX_RE.test(s) && !/^\d+$/.test(s)) return s;
  const m = EMBEDDED_SHA_RE.exec(s);
  if (m && !/^\d+$/.test(m[1]) && /[a-f]/i.test(m[1]) && /\d/.test(m[1])) return m[1];
  return null;
}

function laneMatchesPipeline(runLane, row, harnessLane = null) {
  const lane = String(runLane || '').trim().toLowerCase();
  if (!lane) return false;
  const cfg = parseJson(row?.config_json, {}) || {};
  const explicitLane = cfg.expectedLane ? String(cfg.expectedLane).trim().toLowerCase() : '';
  if (explicitLane) return lane === explicitLane;

  const slug = String(row?.name || '').trim().toLowerCase();
  const prod = String(row?.product || '').trim().toLowerCase();
  const hLane = String(harnessLane || '').trim().toLowerCase();

  const allowed = new Set();
  if (slug) allowed.add(slug);
  if (prod) {
    if (!slug || slug === prod || slug === `${prod}-main`) {
      if (!hLane || hLane === prod) allowed.add(prod);
    } else if (slug.startsWith(`${prod}-focused-`)) {
      if (!hLane || hLane === `${prod}-focused` || hLane === slug) allowed.add(`${prod}-focused`);
    }
  }
  if (!allowed.has(lane)) return false;
  if (hLane && lane !== hLane && lane !== slug) return false;
  return true;
}

export function syncPipelineFromHarnessRun(store, run) {
  if (!run || !run.harnessId) return [];
  ensureDeliveryPipelines(store);
  const rows = run.pipelineId
    ? store.db.prepare('SELECT * FROM delivery_pipelines WHERE enabled = 1 AND harness_id = ? AND id = ?').all(run.harnessId, run.pipelineId)
    : store.db.prepare('SELECT * FROM delivery_pipelines WHERE enabled = 1 AND harness_id = ?').all(run.harnessId);
  if (!rows.length) return [];

  let configuredHarnessLane = run.harnessLane ? String(run.harnessLane).trim() : null;
  if (!configuredHarnessLane) {
    try {
      const hRow = store.db.prepare('SELECT lane FROM office_harnesses WHERE id = ?').get(run.harnessId);
      configuredHarnessLane = hRow?.lane ? String(hRow.lane).trim() : null;
    } catch {}
  }

  const t = run.ranAt || run.finishedAt || store.clock().toISOString();
  const gates = Array.isArray(run.gates) ? run.gates : [];
  const hasFullCorpusFalse = gates.some((g) => g && String(g.name || '').toLowerCase() === 'fullcorpus' && g.ok !== true);
  const hasFailedGate = gates.some((g) => !g || g.ok !== true);
  const scopeStr = String(run.scope || '').trim();
  const isNonLiveScope = Boolean(scopeStr && NON_LIVE_SCOPE_RE.test(scopeStr));
  const hasPositiveLiveScope = Boolean(scopeStr && LIVE_SCOPE_RE.test(scopeStr) && !isNonLiveScope);
  const exportSha = run.exportSha256 ? String(run.exportSha256).trim().toLowerCase() : null;
  const gradedSha = run.gradedFileSha256 ? String(run.gradedFileSha256).trim().toLowerCase() : null;
  const hasExportPair = Boolean(exportSha && gradedSha && exportSha.length >= 8 && gradedSha.length >= 8);
  const artifactHashMismatch = Boolean(exportSha && gradedSha && exportSha !== gradedSha);
  const artifactHashMissing = !hasExportPair;

  const strictEvidenceOk = (
    run.receiptMode === 'structured_json'
    && run.receiptValid === true
    && run.ok === true
    && Number(run.exitCode) === 0
    && run.alertTriggered !== true
    && gates.length > 0
    && !hasFailedGate
    && !hasFullCorpusFalse
    && hasPositiveLiveScope
    && !artifactHashMismatch
    && !artifactHashMissing
    && Boolean(run.commitSha && String(run.commitSha).trim())
    && Boolean(run.corpusSha256 && String(run.corpusSha256).trim())
  );

  const promoted = [];
  const apply = () => {
    for (const row of rows) {
      const rowCfg = parseJson(row.config_json, {}) || {};
      let rejectReason = null;
      if (!strictEvidenceOk) {
        if (isNonLiveScope || hasFullCorpusFalse) {
          rejectReason = `non-live/synthetic scope (${scopeStr || 'fullCorpus=false'}) cannot promote Champion`;
        } else if (!hasPositiveLiveScope) {
          rejectReason = `missing or unrecognized live-path scope (${scopeStr || 'omitted'}) — stays unresolved`;
        } else if (artifactHashMismatch) {
          rejectReason = `exportSha256 (${exportSha.slice(0, 12)}) != gradedFileSha256 (${gradedSha.slice(0, 12)})`;
        } else if (artifactHashMissing) {
          rejectReason = 'missing required exportSha256/gradedFileSha256 live-export hash pair — stays unresolved';
        } else {
          rejectReason = 'harness run lacked strict passing structured_json receipt evidence';
        }
      } else if (!laneMatchesPipeline(run.lane, row, configuredHarnessLane)) {
        rejectReason = `lane mismatch (run.lane=${run.lane || 'none'}, pipeline=${row.name}, harness.lane=${configuredHarnessLane || 'none'})`;
      } else if (rowCfg.expectedCorpusSha256 && !refsMatch(run.corpusSha256, rowCfg.expectedCorpusSha256)) {
        rejectReason = `corpus mismatch (run.corpusSha256=${String(run.corpusSha256).slice(0, 12)}, expected=${String(rowCfg.expectedCorpusSha256).slice(0, 12)})`;
      } else if (run.cycleDeadlineAt && run.cycleDeadlineAt !== row.deadline_at) {
        rejectReason = `cycle mismatch (run=${run.cycleDeadlineAt}, pipeline=${row.deadline_at})`;
      } else if (run.baselineRef && row.baseline_ref && !refsMatch(run.baselineRef, row.baseline_ref)) {
        rejectReason = `baseline mismatch (run=${run.baselineRef}, pipeline=${row.baseline_ref})`;
      } else if (row.champion_ref) {
        const champSha = extractHexSha(row.champion_ref);
        if (champSha && !refsMatch(run.commitSha, champSha)) {
          rejectReason = `measured commitSha mismatch (pipeline=${row.champion_ref}, run.commitSha=${run.commitSha || 'none'})`;
        } else if (run.candidateRef && !refsMatch(run.candidateRef, row.champion_ref)) {
          rejectReason = `candidateRef mismatch (pipeline=${row.champion_ref}, run.candidateRef=${run.candidateRef})`;
        } else if (!champSha && (!run.candidateRef || !refsMatch(run.candidateRef, row.champion_ref))) {
          rejectReason = `candidate mismatch (pipeline=${row.champion_ref}, run.commitSha=${run.commitSha || 'none'}, run.candidateRef=${run.candidateRef || 'none'})`;
        }
      } else {
        rejectReason = 'pipeline has no active candidate ref to verify';
      }

      if (rejectReason) {
        recordPipelineEvent(store, row.id, {
          kind: 'harness_run_unmatched',
          ref: run.candidateRef || run.commitSha || null,
          state: row.champion_state,
          summary: `Harness ${run.harnessName || run.harnessId} (${run.id}) did not promote: ${rejectReason}`,
          score: run.metrics || null,
          harnessRunId: run.id,
          t,
        });
        continue;
      }

      const nextState = row.champion_state === 'candidate' ? 'verified' : row.champion_state;
      store.db.prepare(`
        UPDATE delivery_pipelines
        SET champion_harness_run_id = ?,
            champion_state = ?,
            champion_updated_at = COALESCE(champion_updated_at, ?),
            updated_at = ?
        WHERE id = ?
      `).run(run.id, nextState, t, t, row.id);
      recordPipelineEvent(store, row.id, {
        kind: 'harness_pass',
        ref: row.champion_ref,
        state: nextState,
        summary: `Pinned canonical harness ${run.harnessName || run.harnessId} verified ${row.champion_ref} (${run.id})`,
        score: run.metrics || null,
        harnessRunId: run.id,
        t,
      });
      promoted.push(row.id);
    }
    store.touch();
  };

  if (store.db.inTransaction) apply();
  else store.tx(apply);
  return promoted;
}

export function syncPipelinesFromReleaseState(store, release, {
  pipelineRefs = [],
  commitSha = null,
  defaultOff = false,
  liveVerified = false,
  servedArtifact = null,
  viewer = null,
} = {}) {
  if (!release || !release.name) return { updated: [], ambiguous: false };
  ensureDeliveryPipelines(store);

  const explicitList = normalizePipelineRefList(pipelineRefs);
  let targetRows = [];
  let ambiguous = false;

  if (explicitList.length) {
    targetRows = resolveExplicitPipelines(store, explicitList);
  } else {
    if (release.ownerItem?.id || release.ownerItemId) {
      const oid = release.ownerItem?.id || release.ownerItemId;
      targetRows = store.db.prepare(`
        SELECT p.* FROM delivery_pipelines p
        JOIN delivery_pipeline_links l ON l.pipeline_id = p.id
        WHERE p.enabled = 1 AND l.owner_item_id = ?
      `).all(oid);
    }
    if (!targetRows.length && release.id) {
      targetRows = store.db.prepare('SELECT * FROM delivery_pipelines WHERE enabled = 1 AND (release_id = ? OR release_id = ?)').all(release.id, release.name);
    }
    if (!targetRows.length && release.product) {
      const prodRows = store.db.prepare('SELECT * FROM delivery_pipelines WHERE enabled = 1 AND lower(product) = lower(?)').all(release.product);
      if (prodRows.length === 1) targetRows = prodRows;
      else if (prodRows.length > 1) ambiguous = true;
    }
  }

  if (!targetRows.length) return { updated: [], ambiguous };

  const t = store.clock().toISOString();
  const stage = String(release.stage || '').toLowerCase();
  const ref = commitSha || release.liveBuild || release.stagedBuild || release.name;
  const verifiedArtifact = (servedArtifact && String(servedArtifact).trim())
    || (release.liveReceipt?.id ? String(release.liveReceipt.id).trim() : null)
    || (liveVerified === true ? (release.liveBuild || release.artifactPath || release.liveUrl || null) : null);
  const hasLiveProof = Boolean(verifiedArtifact);
  const artifact = verifiedArtifact;
  const updated = [];

  store.tx(() => {
    for (const row of targetRows) {
      const carry = parseJson(row.carryover_json, null);
      const matchesCarryover = Boolean(
        carry
        && ((carry.approveItemId && release.ownerItem?.id && carry.approveItemId === release.ownerItem.id)
          || (carry.releaseId && (carry.releaseId === release.id || carry.releaseId === release.name)))
        && (!row.approve_item_id || row.approve_item_id !== carry.approveItemId)
      );
      if (matchesCarryover) {
        if (stage === 'live' && hasLiveProof && !defaultOff) {
          store.db.prepare('UPDATE delivery_pipelines SET carryover_json = NULL, baseline_ref = ?, live_verified_artifact = COALESCE(?, live_verified_artifact), updated_at = ? WHERE id = ?')
            .run(release.name, artifact, t, row.id);
          recordPipelineEvent(store, row.id, { kind: 'carryover_shipped', seatId: viewer?.seatId || null, ref: release.name, state: 'shipped', summary: `Carried-over release ${release.name} verified live`, t });
        } else if (stage === 'rolled-back') {
          carry.state = 'rolled_back';
          carry.deployMode = 'rolled_back';
          store.db.prepare('UPDATE delivery_pipelines SET carryover_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(carry), t, row.id);
          recordPipelineEvent(store, row.id, { kind: 'carryover_rolled_back', seatId: viewer?.seatId || null, ref: release.name, state: 'rolled_back', summary: `Carried-over release ${release.name} rolled back`, t });
        }
        updated.push({ pipelineId: row.id, name: row.name, carryover: true, stage });
        continue;
      }

      if (stage === 'staged') {
        if (!['approve_open', 'approved', 'shipped', 'shipped_default_off'].includes(row.champion_state)) {
          store.db.prepare(`
            UPDATE delivery_pipelines
            SET champion_state = 'staged',
                champion_ref = COALESCE(champion_ref, ?),
                release_id = ?,
                champion_cleared_at = COALESCE(champion_cleared_at, ?),
                champion_staged_at = COALESCE(champion_staged_at, ?),
                champion_updated_at = ?,
                updated_at = ?
            WHERE id = ?
          `).run(ref, release.id || release.name, t, t, t, t, row.id);
          recordPipelineEvent(store, row.id, { kind: 'release_staged', seatId: viewer?.seatId || null, ref: row.champion_ref || ref, state: 'staged', summary: `Release ${release.name} staged`, t });
          updated.push({ pipelineId: row.id, name: row.name, state: 'staged' });
        }
      } else if (stage === 'rolled-back') {
        store.db.prepare(`
          UPDATE delivery_pipelines
          SET champion_state = 'rolled_back',
              release_id = COALESCE(?, release_id),
              deploy_mode = 'rolled_back',
              champion_shipped_at = NULL,
              champion_updated_at = ?,
              updated_at = ?
          WHERE id = ?
        `).run(release.id || release.name, t, t, row.id);
        recordPipelineEvent(store, row.id, { kind: 'release_rolled_back', seatId: viewer?.seatId || null, ref: row.champion_ref || ref, state: 'rolled_back', summary: `Release ${release.name} rolled back (baseline ${row.baseline_ref || 'unchanged'} kept)`, t });
        updated.push({ pipelineId: row.id, name: row.name, state: 'rolled_back' });
      } else if (stage === 'live' && hasLiveProof) {
        if (defaultOff) {
          store.db.prepare(`
            UPDATE delivery_pipelines
            SET champion_state = 'shipped_default_off',
                release_id = COALESCE(?, release_id),
                deploy_mode = 'default_off',
                live_verified_artifact = COALESCE(?, live_verified_artifact),
                champion_shipped_at = ?,
                champion_updated_at = ?,
                updated_at = ?
            WHERE id = ?
          `).run(release.id || release.name, artifact, t, t, t, row.id);
          recordPipelineEvent(store, row.id, { kind: 'release_shipped_default_off', seatId: viewer?.seatId || null, ref: release.name, state: 'shipped_default_off', summary: `Release ${release.name} verified live (default-off; baseline unchanged)`, t });
          updated.push({ pipelineId: row.id, name: row.name, state: 'shipped_default_off' });
        } else {
          store.db.prepare(`
            UPDATE delivery_pipelines
            SET champion_state = 'shipped',
                champion_ref = COALESCE(champion_ref, ?),
                release_id = COALESCE(?, release_id),
                deploy_mode = 'live_on',
                live_verified_artifact = COALESCE(?, live_verified_artifact),
                baseline_ref = ?,
                champion_shipped_at = ?,
                champion_updated_at = ?,
                updated_at = ?
            WHERE id = ?
          `).run(ref, release.id || release.name, artifact, release.name, t, t, t, row.id);
          recordPipelineEvent(store, row.id, { kind: 'release_shipped', seatId: viewer?.seatId || null, ref: release.name, state: 'shipped', summary: `Release ${release.name} verified live (${artifact || 'live proof'})`, t });
          updated.push({ pipelineId: row.id, name: row.name, state: 'shipped' });
        }
      } else if (stage === 'live' && !hasLiveProof) {
        recordPipelineEvent(store, row.id, {
          kind: 'release_live_unverified',
          seatId: viewer?.seatId || null,
          ref: release.name,
          state: row.champion_state,
          summary: `Release ${release.name} marked live without verified served artifact — baseline ${row.baseline_ref || 'unchanged'} kept`,
          t,
        });
      }
    }
    if (updated.length) store.touch();
  });

  return { updated, ambiguous };
}

export function flushPendingDecisionWakes(store, { onMessage = null, now = store.clock().getTime() } = {}) {
  ensureDeliveryPipelines(store);
  const pending = store.db.prepare("SELECT * FROM delivery_decision_wakes WHERE status = 'pending' ORDER BY created_at ASC LIMIT 50").all();
  if (!pending.length) return [];
  const t = new Date(now).toISOString();
  const flushed = [];

  for (const w of pending) {
    const ch = resolveChannelRef(store, w.channel_id || 'general');
    if (!ch) continue;
    const targets = (parseJson(w.target_seat_ids_json, []) || []).filter((sid) => {
      const s = store.seat(sid);
      return Boolean(s && s.enabled);
    });
    const meta = parseJson(w.meta_json, {}) || {};
    let mid = null;
    let posted = null;
    const notified = [];

    store.tx(() => {
      const dup = store.db.prepare('SELECT id FROM messages WHERE channel_id = ? AND client_id = ?').get(ch.id, w.client_id);
      if (dup?.id) {
        mid = dup.id;
      } else {
        mid = newId('msg');
        const ctx = JSON.stringify({ approveReleaseWake: { version: 2, ownerItemId: w.owner_item_id, targets, ...meta } });
        store.db.prepare("INSERT INTO messages (id, channel_id, author, kind, text, reply_to, created_at, context, client_id) VALUES (?, ?, 'staffmor', 'message', ?, NULL, ?, ?, ?)")
          .run(mid, ch.id, w.text, t, ctx, w.client_id);
        for (const sid of targets) {
          if (store.visible({ seatId: sid }, ch)) {
            store.db.prepare("INSERT INTO mentions (message_id, target_kind, target_id) VALUES (?, 'seat', ?) ON CONFLICT DO NOTHING").run(mid, sid);
            store.addNotice({ messageId: mid, seatId: sid, staffmor: false, stepId: mid, t });
            notified.push(sid);
          }
        }
        posted = store.messageView(store.messageRow(mid));
      }
      store.db.prepare("UPDATE delivery_decision_wakes SET status = 'sent', message_id = ?, attempts = attempts + 1, sent_at = ? WHERE id = ?")
        .run(mid, t, w.id);
      store.touch();
    });

    if (posted) onMessage?.(ch.id, posted);
    flushed.push({ wakeId: w.id, ownerItemId: w.owner_item_id, messageId: mid, channelId: ch.id, notifiedSeatIds: notified });
  }
  return flushed;
}

export function syncPipelinesAndWakeReleaseOnOwnerDecision(store, item, decision, {
  note = null,
  onMessage = null,
  now = store.clock().getTime(),
  deferWakeFlush = false,
} = {}) {
  if (!item || !item.id) return { updatedPipelines: [], releaseWake: null, queuedWakeId: null };
  ensureDeliveryPipelines(store);
  const t = new Date(now).toISOString();
  const updatedPipelines = [];

  const linkedRows = store.db.prepare(`
    SELECT p.*, l.cycle_deadline_at AS link_cycle_deadline_at, l.candidate_ref AS link_candidate_ref, l.release_id AS link_release_id
    FROM delivery_pipelines p
    JOIN delivery_pipeline_links l ON l.pipeline_id = p.id
    WHERE p.enabled = 1 AND l.owner_item_id = ?
  `).all(item.id);
  const directRows = store.db.prepare('SELECT * FROM delivery_pipelines WHERE enabled = 1 AND approve_item_id = ?').all(item.id);
  const byId = new Map();
  for (const r of linkedRows) byId.set(r.id, r);
  for (const r of directRows) if (!byId.has(r.id)) byId.set(r.id, r);

  const allActive = store.db.prepare('SELECT * FROM delivery_pipelines WHERE enabled = 1 AND carryover_json IS NOT NULL').all();
  for (const r of allActive) {
    const c = parseJson(r.carryover_json, null);
    if (c && c.approveItemId === item.id && !byId.has(r.id)) byId.set(r.id, r);
  }

  const tags = extractAllReleaseTags(item.text || '');
  const products = new Set(tags.map((x) => String(x.product || '').toLowerCase()).filter(Boolean));
  const releaseLike = tags.length > 0 && /\b(?:ship|deploy|promote|go\s+live|release|live)\b/i.test(String(item.text || ''));

  if (!byId.size && releaseLike) {
    const guess = matchUnambiguousPipelinesFromText(store, item.text || '', {
      allowedStates: new Set(['cleared', 'staged', 'approve_open']),
    });
    for (const r of guess.matched) byId.set(r.id, r);
  }

  const matchedPipelines = [...byId.values()];
  const decState = decision === 'approve' ? 'approved' : (decision === 'revise' ? 'revision_requested' : 'denied');
  const decStatus = decision === 'approve' ? 'approved' : (decision === 'revise' ? 'revised' : 'denied');
  const cleanNote = note ? clip(note, 400) : null;

  let queuedWakeId = null;

  const apply = () => {
    for (const p of matchedPipelines) {
      const carry = parseJson(p.carryover_json, null);
      const isCarryoverCard = Boolean(
        (carry && carry.approveItemId === item.id)
        || (p.link_cycle_deadline_at && p.link_cycle_deadline_at !== p.deadline_at && p.approve_item_id !== item.id)
      );

      if (isCarryoverCard && carry) {
        if (carry.state !== decState || carry.decisionStatus !== decStatus) {
          carry.state = decState;
          carry.decisionStatus = decStatus;
          carry.decisionNote = cleanNote;
          carry.decisionAt = t;
          store.db.prepare('UPDATE delivery_pipelines SET carryover_json = ?, updated_at = ? WHERE id = ?')
            .run(JSON.stringify(carry), t, p.id);
          recordPipelineEvent(store, p.id, {
            kind: 'carryover_owner_' + decision,
            ref: carry.ref || p.link_candidate_ref || null,
            state: decState,
            summary: `Owner ${decision}d carried-over Approve card ${item.id}${cleanNote ? `: ${cleanNote}` : ''}`,
            ownerItemId: item.id,
            t,
          });
          updatedPipelines.push(p.id);
        }
        continue;
      }

      if (p.link_candidate_ref && p.champion_ref && !refsMatch(p.link_candidate_ref, p.champion_ref) && p.approve_item_id !== item.id) {
        recordPipelineEvent(store, p.id, {
          kind: 'owner_decision_stale_ref',
          ref: p.link_candidate_ref,
          state: p.champion_state,
          summary: `Owner ${decision}d older card ${item.id} for superseded ref ${p.link_candidate_ref}; current ref ${p.champion_ref} untouched`,
          ownerItemId: item.id,
          t,
        });
        continue;
      }

      const isPostShipState = p.champion_state === 'shipped'
        || p.champion_state === 'shipped_default_off'
        || p.champion_state === 'rolled_back'
        || Boolean(p.champion_shipped_at);
      if (decision === 'approve' && isPostShipState && (p.approve_item_id === item.id || !p.approve_item_id || (p.link_candidate_ref && p.champion_ref && refsMatch(p.link_candidate_ref, p.champion_ref)))) {
        continue;
      }
      if (p.approve_item_id === item.id && p.decision_status === decStatus && p.champion_state === decState) {
        continue;
      }

      store.db.prepare(`
        UPDATE delivery_pipelines
        SET champion_state = ?,
            approve_item_id = COALESCE(approve_item_id, ?),
            decision_status = ?,
            decision_note = ?,
            decision_at = ?,
            champion_approved_at = CASE WHEN ? = 'approve' THEN ? ELSE NULL END,
            champion_updated_at = ?,
            updated_at = ?
        WHERE id = ?
      `).run(decState, item.id, decStatus, cleanNote, t, decision, t, t, t, p.id);
      recordPipelineEvent(store, p.id, {
        kind: 'owner_' + decision,
        ref: p.champion_ref,
        state: decState,
        summary: `Owner ${decision}d Approve card ${item.id}${cleanNote ? `: ${cleanNote}` : ''}`,
        ownerItemId: item.id,
        t,
      });
      updatedPipelines.push(p.id);
    }

    if (decision === 'approve') {
      const targetReleaseSeatIds = new Set();
      let wakeChannelId = null;
      let hasExplicitReleaseOwner = false;

      for (const p of matchedPipelines) {
        if (p.release_seat_id) {
          hasExplicitReleaseOwner = true;
          if (p.release_seat_id !== item.speakerSeatId) {
            targetReleaseSeatIds.add(p.release_seat_id);
            if (!wakeChannelId && p.channel_id) wakeChannelId = p.channel_id;
          }
        }
      }

      if (releaseLike && !hasExplicitReleaseOwner) {
        try {
          const relRows = store.db.prepare('SELECT owner_seat_id FROM release_states WHERE owner_item_id = ?').all(item.id);
          for (const rr of relRows) {
            if (rr.owner_seat_id) {
              hasExplicitReleaseOwner = true;
              if (rr.owner_seat_id !== item.speakerSeatId) targetReleaseSeatIds.add(rr.owner_seat_id);
            }
          }
        } catch {}

        if (!hasExplicitReleaseOwner && !targetReleaseSeatIds.size && products.size) {
          for (const prod of products) {
            const pr = store.db.prepare('SELECT release_seat_id, channel_id FROM delivery_pipelines WHERE enabled = 1 AND lower(product) = ? AND release_seat_id IS NOT NULL LIMIT 1').get(prod);
            if (pr?.release_seat_id) {
              hasExplicitReleaseOwner = true;
              if (pr.release_seat_id !== item.speakerSeatId) {
                targetReleaseSeatIds.add(pr.release_seat_id);
                if (!wakeChannelId && pr.channel_id) wakeChannelId = pr.channel_id;
              }
            }
          }
        }

        if (!hasExplicitReleaseOwner && !targetReleaseSeatIds.size) {
          const seats = store.db.prepare('SELECT id, name, job FROM seats WHERE enabled = 1 ORDER BY position ASC').all();
          const relSeat = seats.find((s) => s.id !== item.speakerSeatId && /\b(?:release|ship|deploy|product)\b/i.test(String(s.job || '')));
          if (relSeat) targetReleaseSeatIds.add(relSeat.id);
        }
      }

      const targets = [...targetReleaseSeatIds].filter((sid) => {
        const s = store.seat(sid);
        return Boolean(s && s.enabled);
      });

      if (targets.length) {
        const ch = resolveChannelRef(store, wakeChannelId || 'general');
        if (ch) {
          const mentions = targets.map((sid) => '@' + store.seat(sid).name).join(' ');
          const firstLine = String(item.text || '').trim().split('\n')[0].slice(0, 200);
          const authorName = item.speakerSeatId ? (store.seat(item.speakerSeatId)?.name || 'a teammate') : 'the team';
          const laneNames = matchedPipelines.map((p) => p.name);
          const laneSuffix = laneNames.length ? ` [lanes: ${laneNames.join(', ')}]` : '';
          const cid = `approve-release-wake:${item.id}:${targets.join(',')}`;
          const text = [
            `${mentions} Owner approved release card ${item.id} (filed by ${authorName})${laneSuffix}: ${firstLine}`,
            'Push live now with rollback and post the live deploy receipt (direct Staffmor wakeup — durable outbox).',
          ].join('\n');
          const existingWake = store.db.prepare('SELECT id FROM delivery_decision_wakes WHERE client_id = ?').get(cid);
          if (existingWake?.id) {
            queuedWakeId = existingWake.id;
          } else {
            queuedWakeId = newWakeId();
            store.db.prepare(`
              INSERT INTO delivery_decision_wakes (id, owner_item_id, decision, target_seat_ids_json, channel_id, client_id, text, meta_json, status, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
            `).run(queuedWakeId, item.id, decision, JSON.stringify(targets), ch.id, cid, text, JSON.stringify({ pipelineIds: updatedPipelines, laneNames }), t);
          }
        }
      }
    }

    if (updatedPipelines.length || queuedWakeId) store.touch();
  };

  if (store.db.inTransaction) apply();
  else store.tx(apply);

  let releaseWake = null;
  if (queuedWakeId && !deferWakeFlush && !store.db.inTransaction) {
    const flushed = flushPendingDecisionWakes(store, { onMessage, now });
    releaseWake = flushed.find((f) => f.wakeId === queuedWakeId) || flushed[0] || null;
  }

  return { updatedPipelines, releaseWake, queuedWakeId };
}

export function reconcileCommittedDecisionsForPipelines(store, { ownerItemId = null, onMessage = null, now = store.clock().getTime() } = {}) {
  ensureDeliveryPipelines(store);
  const candidates = [];
  if (ownerItemId) {
    const row = store.db.prepare("SELECT id, text, speaker_seat_id, cleared_by FROM owner_items WHERE id = ? AND cleared_by IN ('owner-approve', 'owner-revise', 'owner-deny')").get(String(ownerItemId));
    if (row) candidates.push(row);
  } else {
    const stuck = store.db.prepare(`
      SELECT DISTINCT o.id, o.text, o.speaker_seat_id, o.cleared_by
      FROM owner_items o
      LEFT JOIN delivery_pipeline_links l ON l.owner_item_id = o.id
      LEFT JOIN delivery_pipelines p ON p.id = l.pipeline_id OR p.approve_item_id = o.id
      LEFT JOIN delivery_decision_wakes w ON w.owner_item_id = o.id
      WHERE o.kind = 'ask'
        AND o.cleared_by IN ('owner-approve', 'owner-revise', 'owner-deny')
        AND p.id IS NOT NULL
        AND p.enabled = 1
        AND p.champion_state NOT IN ('shipped', 'shipped_default_off', 'rolled_back')
        AND (
          p.champion_state = 'approve_open'
          OR (
            o.cleared_by = 'owner-approve'
            AND l.owner_item_id IS NOT NULL
            AND w.id IS NULL
            AND p.champion_shipped_at IS NULL
            AND (p.release_seat_id IS NULL OR o.speaker_seat_id IS NULL OR p.release_seat_id != o.speaker_seat_id)
          )
        )
      ORDER BY o.cleared_at DESC LIMIT 30
    `).all();
    candidates.push(...stuck);
  }

  const healed = [];
  for (const row of candidates) {
    const decision = String(row.cleared_by || '').replace(/^owner-/, '');
    if (!['approve', 'revise', 'deny'].includes(decision)) continue;
    const res = syncPipelinesAndWakeReleaseOnOwnerDecision(
      store,
      { id: row.id, text: row.text, speakerSeatId: row.speaker_seat_id },
      decision,
      { onMessage, now },
    );
    if (res.updatedPipelines.length || res.releaseWake || res.queuedWakeId) {
      healed.push({ ownerItemId: row.id, decision, ...res });
    }
  }
  const flushed = flushPendingDecisionWakes(store, { onMessage, now });
  return { healed, flushed };
}

async function loadDeployQueueReceiptsAsync(deployQueueDir, { maxFiles = 60 } = {}) {
  if (!deployQueueDir || SECRET_PATH_RE.test(deployQueueDir)) return [];
  try {
    const st = await fs.promises.stat(deployQueueDir).catch(() => null);
    if (!st || !st.isDirectory()) return [];
    const names = (await fs.promises.readdir(deployQueueDir)).filter((f) => f.endsWith('.result.json'));
    if (!names.length) return [];
    const withTime = [];
    const BATCH = 32;
    for (let i = 0; i < names.length; i += BATCH) {
      const slice = names.slice(i, i + BATCH);
      const stats = await Promise.all(slice.map(async (f) => {
        const p = path.join(deployQueueDir, f);
        try {
          const s = await fs.promises.stat(p);
          return { file: f, path: p, mtime: s.mtimeMs };
        } catch {
          return null;
        }
      }));
      for (const item of stats) if (item) withTime.push(item);
    }
    withTime.sort((a, b) => b.mtime - a.mtime);
    const top = withTime.slice(0, maxFiles);
    const receipts = await Promise.all(top.map(async (e) => {
      try {
        const res = parseJson(await fs.promises.readFile(e.path, 'utf8'), null);
        if (!res || typeof res !== 'object') return null;
        const stem = e.path.slice(0, -'.result.json'.length);
        const [req, sweep] = await Promise.all([
          fs.promises.readFile(stem + '.json', 'utf8').then((raw) => parseJson(raw, {})).catch(() => ({})),
          fs.promises.readFile(stem + '.sweep.json', 'utf8').then((raw) => parseJson(raw, null)).catch(() => null),
        ]);
        return { file: e.file, res, req, sweep, mtimeMs: e.mtime };
      } catch {
        return null;
      }
    }));
    return receipts.filter(Boolean);
  } catch {
    return [];
  }
}

export function evaluateDeployProof(store, {
  candidateRef = null,
  product = null,
  approveItemId = null,
  deployQueueDir = null,
  cachedReleases = null,
  cachedQueueReceipts = null,
} = {}) {
  const ref = String(candidateRef || '').trim();
  const prodLower = product ? String(product).trim().toLowerCase() : '';
  const askId = approveItemId ? String(approveItemId).trim() : '';

  try {
    const rels = Array.isArray(cachedReleases)
      ? cachedReleases
      : store.db.prepare('SELECT * FROM release_states ORDER BY updated_at DESC LIMIT 60').all();
    for (const r of rels) {
      if (prodLower && r.product && String(r.product).toLowerCase() !== prodLower) continue;
      const matchesRef = ref && (
        refsMatch(ref, r.live_build)
        || refsMatch(ref, r.staged_build)
        || refsMatch(ref, r.name)
        || (r.notes && r.notes.toLowerCase().includes(ref.toLowerCase()))
      );
      if (!matchesRef) continue;
      const st = String(r.stage || '').toLowerCase();
      if (st === 'rolled-back') {
        return { deployStatus: 'rolled_back', deployProof: `release ${r.name} marked rolled-back`, liveVerifiedArtifact: null, restoredRef: null };
      }
      if (st === 'live') {
        const isDefaultOff = /\bdefault[-_\s]?off\b/i.test(String(r.notes || ''));
        const artifact = r.live_url || r.live_build ? `release ${r.name} (${r.live_build || r.live_url})` : null;
        return {
          deployStatus: isDefaultOff ? 'default_off' : 'live',
          deployProof: `release ${r.name} live (${r.live_build || r.live_url || 'verified'})`,
          liveVerifiedArtifact: isDefaultOff ? null : artifact,
          restoredRef: null,
        };
      }
      if (st === 'staged' || st === 'approve-open' || st === 'approved') {
        return { deployStatus: 'not_live', deployProof: `release ${r.name} is ${st} (not live)`, liveVerifiedArtifact: null, restoredRef: null };
      }
    }
  } catch {}

  let receipts = Array.isArray(cachedQueueReceipts) ? cachedQueueReceipts : null;
  if (!receipts && deployQueueDir && !SECRET_PATH_RE.test(deployQueueDir)) {
    receipts = [];
    try {
      if (fs.existsSync(deployQueueDir) && fs.statSync(deployQueueDir).isDirectory()) {
        const entries = fs.readdirSync(deployQueueDir)
          .filter((f) => f.endsWith('.result.json'))
          .map((f) => {
            const p = path.join(deployQueueDir, f);
            let mtime = 0;
            try { mtime = fs.statSync(p).mtimeMs; } catch {}
            return { file: f, path: p, mtime };
          })
          .sort((a, b) => b.mtime - a.mtime)
          .slice(0, 30);
        for (const e of entries) {
          const res = parseJson(fs.readFileSync(e.path, 'utf8'), null);
          if (!res || typeof res !== 'object') continue;
          const stem = e.path.slice(0, -'.result.json'.length);
          const req = fs.existsSync(stem + '.json') ? parseJson(fs.readFileSync(stem + '.json', 'utf8'), {}) : {};
          const sweep = fs.existsSync(stem + '.sweep.json') ? parseJson(fs.readFileSync(stem + '.sweep.json', 'utf8'), null) : null;
          receipts.push({ file: e.file, res, req, sweep });
        }
      }
    } catch {}
  }

  for (const entry of (receipts || [])) {
    const { file, res, req, sweep } = entry;
    const head = String(res.head || res.commit || res.servedCommit || req?.head || '').trim();
    const resProduct = String(res.sport || res.product || req?.sport || req?.product || '').toLowerCase();
    const reqId = String(res.request_id || req?.request_id || '').trim();
    const prodBuildInfo = prodLower ? res.smoke?.build_id?.ids?.[prodLower] : null;
    const prodBuildVer = prodBuildInfo && prodBuildInfo.ok === true && prodBuildInfo.file
      ? String(prodBuildInfo.file).trim()
      : (prodLower && res.build_ids?.[prodLower] ? String(res.build_ids[prodLower]).trim() : '');
    const productMatches = !prodLower
      || !resProduct
      || resProduct === prodLower
      || (askId && reqId && reqId === askId)
      || Boolean(prodBuildInfo && prodBuildInfo.ok === true && prodBuildInfo.file);
    if (!productMatches) continue;
    const requestMatches = Boolean(askId && reqId && reqId === askId);
    let riderCarryingSha = null;
    if (!requestMatches && ref && SAFE_GIT_SHA_RE.test(ref)) {
      const riderLines = Array.isArray(req?.riders) ? req.riders : [];
      for (const line of riderLines) {
        const lm = /^\s*-\s+([0-9a-f]{7,40})\b(.*)$/i.exec(String(line || ''));
        if (!lm) continue;
        const commitSha = lm[1];
        const subject = lm[2] || '';
        if (refsMatch(ref, commitSha) || matchShaInMessageBody(subject, ref)) {
          riderCarryingSha = commitSha;
          break;
        }
      }
      if (!riderCarryingSha && Array.isArray(req?.includes)) {
        for (const inc of req.includes) {
          const s = typeof inc === 'string' ? inc : JSON.stringify(inc || '');
          if (matchShaInMessageBody(s, ref)) {
            riderCarryingSha = head || ref;
            break;
          }
        }
      }
    }
    const refMatches = Boolean(
      requestMatches
      || riderCarryingSha
      || (
        ref
        && (
          (head && refsMatch(ref, head))
          || (res.id && refsMatch(ref, res.id))
          || (res.version && refsMatch(ref, res.version))
          || (res.deploy_id && refsMatch(ref, res.deploy_id))
        )
      )
    );
    if (!refMatches) continue;

    const stateWord = String(res.state || res.status || '').trim().toLowerCase();
    const actionWord = String(res.action || req?.action || '').trim().toLowerCase();
    const sweepRestored = isSweepRestored(sweep);
    const isRollback = Boolean(
      sweepRestored
      || res.rolledBack === true
      || res.rolled_back === true
      || stateWord === 'rolled-back'
      || stateWord === 'rolled_back'
      || actionWord === 'rollback'
    );
    if (isRollback) {
      const why = sweepRestored ? 'restored by post-ship sweep' : 'rolled back';
      const restoredRef = String(sweep?.old_head || req?.pre?.live_commit || req?.base || res.rollback_deploy_id || '').trim() || null;
      return {
        deployStatus: 'rolled_back',
        deployProof: `deploy receipt ${file} ${why} (${res.deploy_id || head.slice(0, 10)})`,
        liveVerifiedArtifact: null,
        restoredRef,
        receiptFile: file,
      };
    }
    const smokeFailed = res.smoke?.pages?.ok === false
      || res.smoke?.build_id?.ok === false
      || res.smoke?.readback?.ok === false
      || res.smoke?.sri?.ok === false
      || (prodLower && res.smoke?.build_id?.ids?.[prodLower]?.ok === false);
    const succeeded = !smokeFailed && Boolean(
      stateWord === 'shipped'
      || stateWord === 'live'
      || stateWord === 'ok'
      || stateWord === 'succeeded'
      || stateWord === 'success'
      || (res.ok === true && !stateWord)
    );
    if (!succeeded) {
      return {
        deployStatus: 'not_live',
        deployProof: `deploy receipt ${file} not live (${smokeFailed ? 'smoke failed' : (stateWord || 'ok:false')})`,
        liveVerifiedArtifact: null,
        restoredRef: null,
        receiptFile: file,
      };
    }
    if (res.defaultOff === true || res.default_off === true || req?.defaultOff === true) {
      return {
        deployStatus: 'default_off',
        deployProof: `deploy receipt ${file} shipped default-off (${res.deploy_id || head.slice(0, 10)})`,
        liveVerifiedArtifact: null,
        restoredRef: null,
        receiptFile: file,
      };
    }
    const hasVerifiedSmoke = Boolean(
      res.deploy_id
      && res.smoke?.pages?.ok === true
      && (res.smoke?.build_id?.ok === true || res.smoke?.readback?.ok === true)
    );
    const shortDeploy = res.deploy_id ? String(res.deploy_id).slice(0, 12) : '';
    const liveVerifiedArtifact = hasVerifiedSmoke
      ? (prodBuildVer && prodLower
        ? `${prodLower.toUpperCase()} ${prodBuildVer} · deploy ${shortDeploy} (${file})`
        : `deploy ${shortDeploy} (${file})`)
      : null;
    return {
      deployStatus: 'live',
      deployProof: riderCarryingSha
        ? `deploy receipt ${file} carried ${ref.slice(0, 10)} via ${String(riderCarryingSha).slice(0, 10)} (${res.deploy_id || head.slice(0, 10)})`
        : `deploy receipt ${file} shipped (${res.deploy_id || head.slice(0, 10)})`,
      liveVerifiedArtifact,
      shippedRef: head ? head.slice(0, 40) : null,
      restoredRef: null,
      receiptFile: file,
    };
  }

  return { deployStatus: ref ? 'not_live' : 'unverified', deployProof: ref ? `no verified live deploy for ${ref.slice(0, 12)}` : null, liveVerifiedArtifact: null, restoredRef: null };
}

const SAFE_GIT_SHA_RE = /^[0-9a-f]{7,40}$/i;
const MSG_HEX_TOKEN_RE = /(?:^|[^0-9a-f])([0-9a-f]{7,40})(?=$|[^0-9a-f])/gi;
const LIVE_HISTORY_INDEX_CACHE = new Map();

async function defaultGitExec(repoDir, args, { timeoutMs = 10000, maxBuffer = 8 * 1024 * 1024 } = {}) {
  try {
    const { stdout } = await execFileAsync('git', ['--no-pager', '-C', repoDir, ...args], {
      timeout: timeoutMs,
      maxBuffer,
      env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0', GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0' },
    });
    return { rc: 0, stdout: String(stdout || ''), timedOut: false };
  } catch (err) {
    const timedOut = Boolean(err?.killed || err?.signal === 'SIGTERM' || err?.code === 'ETIMEDOUT');
    return { rc: typeof err?.code === 'number' ? err.code : 1, stdout: String(err?.stdout || ''), timedOut };
  }
}

export async function loadGitLiveHistoryIndex({
  repoDir = null,
  liveHead = null,
  maxCommits = 200,
  gitExec = defaultGitExec,
} = {}) {
  const dir = String(repoDir || '').trim();
  const live = String(liveHead || '').trim();
  const cap = Math.max(50, Math.min(2000, Number(maxCommits) || 200));
  if (!dir || SECRET_PATH_RE.test(dir) || !SAFE_GIT_SHA_RE.test(live)) {
    return { ok: false, timedOut: false, partial: false, complete: false, count: 0, byHash7: new Map(), byMsgSha7: new Map() };
  }
  const res = await gitExec(dir, ['log', live, '-n', String(cap), '--format=%H%x1f%B%x1e']);
  const timedOut = Boolean(res.timedOut);
  const rawOut = String(res.stdout || '');
  if (res.rc !== 0 && (!timedOut || !rawOut.includes('\x1e'))) {
    return { ok: false, timedOut, partial: false, complete: false, count: 0, byHash7: new Map(), byMsgSha7: new Map() };
  }
  const byHash7 = new Map();
  const byMsgSha7 = new Map();
  const parts = rawOut.split('\x1e');
  const completeParts = rawOut.endsWith('\x1e') ? parts : parts.slice(0, -1);
  let count = 0;
  for (const raw of completeParts) {
    const sep = raw.indexOf('\x1f');
    if (sep <= 0) continue;
    const hash = raw.slice(0, sep).trim();
    if (!SAFE_GIT_SHA_RE.test(hash)) continue;
    count += 1;
    const hashLow = hash.toLowerCase();
    const h7 = hashLow.slice(0, 7);
    const hList = byHash7.get(h7);
    if (hList) hList.push(hash);
    else byHash7.set(h7, [hash]);

    const body = raw.slice(sep + 1);
    MSG_HEX_TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = MSG_HEX_TOKEN_RE.exec(body)) !== null) {
      const tok = m[1].toLowerCase();
      if (/^\d+$/.test(tok)) continue;
      const k7 = tok.slice(0, 7);
      const list = byMsgSha7.get(k7);
      if (list) list.push({ carrying: hash, token: tok });
      else byMsgSha7.set(k7, [{ carrying: hash, token: tok }]);
    }
  }
  const partial = timedOut && count > 0;
  return {
    ok: count > 0 || res.rc === 0,
    timedOut,
    partial,
    complete: res.rc === 0 && !timedOut && count < cap,
    count,
    byHash7,
    byMsgSha7,
  };
}

function matchShaInMessageBody(body, sha) {
  MSG_HEX_TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = MSG_HEX_TOKEN_RE.exec(String(body || ''))) !== null) {
    const tok = m[1].toLowerCase();
    if (/^\d+$/.test(tok)) continue;
    if (refsMatch(sha, tok)) return tok;
  }
  return null;
}

export async function checkCommitLiveInGitRepo({
  repoDir = null,
  liveHead = null,
  candidateRef = null,
  gitExec = defaultGitExec,
  historyIndex = null,
} = {}) {
  const dir = String(repoDir || '').trim();
  const live = String(liveHead || '').trim();
  const sha = String(candidateRef || '').trim();
  if (!dir || SECRET_PATH_RE.test(dir) || !SAFE_GIT_SHA_RE.test(live) || !SAFE_GIT_SHA_RE.test(sha)) {
    return { live: false, via: 'invalid_inputs', timedOut: false, proof: null };
  }
  if (refsMatch(sha, live)) {
    return { live: true, via: 'exact', timedOut: false, proof: `commit ${sha.slice(0, 10)} matches live ${live.slice(0, 10)}` };
  }

  const shaLow = sha.toLowerCase();
  const sha7 = shaLow.slice(0, 7);

  if (historyIndex && historyIndex.ok) {
    const ancHits = historyIndex.byHash7?.get(sha7) || [];
    if (ancHits.some((h) => refsMatch(shaLow, h))) {
      return { live: true, via: 'ancestor', timedOut: false, proof: `commit ${sha.slice(0, 10)} is ancestor of live ${live.slice(0, 10)}` };
    }
    const msgHits = historyIndex.byMsgSha7?.get(sha7) || [];
    const matchedMsg = msgHits.find((e) => refsMatch(shaLow, e.token));
    if (matchedMsg) {
      return {
        live: true,
        via: 'commit-message-ref',
        carryingRef: matchedMsg.carrying,
        timedOut: false,
        proof: `commit ${sha.slice(0, 10)} carried in live ${live.slice(0, 10)} via ${matchedMsg.carrying.slice(0, 10)}`,
      };
    }
  }

  let anyTimeout = Boolean(historyIndex && historyIndex.timedOut);

  const rev = await gitExec(dir, ['rev-parse', '--verify', '-q', `${sha}^{commit}`]);
  if (rev.timedOut) anyTimeout = true;
  const full = rev.rc === 0 ? rev.stdout.trim().split(/\s+/)[0] : '';
  if (full && SAFE_GIT_SHA_RE.test(full)) {
    if (!historyIndex || !historyIndex.ok || !historyIndex.complete) {
      const anc = await gitExec(dir, ['merge-base', '--is-ancestor', full, live]);
      if (anc.timedOut) anyTimeout = true;
      if (anc.rc === 0) {
        return { live: true, via: 'ancestor', timedOut: false, proof: `commit ${sha.slice(0, 10)} is ancestor of live ${live.slice(0, 10)}` };
      }
    }
    const ch = await gitExec(dir, ['cherry', live, full, `${full}^`]);
    if (ch.timedOut) anyTimeout = true;
    if (ch.rc === 0 && ch.stdout.trim().startsWith('-')) {
      return { live: true, via: 'cherry-patch-id', timedOut: false, proof: `patch-id of ${sha.slice(0, 10)} is live in ${live.slice(0, 10)} (git cherry)` };
    }
  }

  if (!historyIndex || !historyIndex.ok || !historyIndex.complete) {
    const needle10 = shaLow.slice(0, 10);
    if (needle10.length >= 7) {
      const gr = await gitExec(dir, ['log', live, '-n', '2000', '--format=%H', '-1', '-i', '-F', `--grep=${needle10}`]);
      if (gr.timedOut) anyTimeout = true;
      const carrying = gr.rc === 0 ? gr.stdout.trim().split(/\s+/)[0] : '';
      if (carrying && SAFE_GIT_SHA_RE.test(carrying)) {
        return {
          live: true,
          via: 'commit-message-ref',
          carryingRef: carrying,
          timedOut: false,
          proof: `commit ${needle10} carried in live ${live.slice(0, 10)} via ${carrying.slice(0, 10)}`,
        };
      }
    }
    if (shaLow.length > 7) {
      const gr7 = await gitExec(dir, ['log', live, '-n', '2000', '--format=%H%x1f%B%x1e', '-5', '-i', '-F', `--grep=${sha7}`]);
      if (gr7.timedOut) anyTimeout = true;
      if (gr7.rc === 0 && gr7.stdout) {
        for (const rec of String(gr7.stdout).split('\x1e')) {
          const sep = rec.indexOf('\x1f');
          if (sep <= 0) continue;
          const carrying = rec.slice(0, sep).trim();
          const body = rec.slice(sep + 1);
          if (SAFE_GIT_SHA_RE.test(carrying) && matchShaInMessageBody(body, shaLow)) {
            return {
              live: true,
              via: 'commit-message-ref',
              carryingRef: carrying,
              timedOut: false,
              proof: `commit ${sha.slice(0, 10)} carried in live ${live.slice(0, 10)} via ${carrying.slice(0, 10)}`,
            };
          }
        }
      }
    }
  }

  if (anyTimeout) {
    return { live: false, via: 'git_timeout', timedOut: true, proof: null };
  }
  return { live: false, via: full ? 'not_in_live' : 'unknown_commit', timedOut: false, proof: null };
}

export function resolveLiveDeployHead({
  product = null,
  cachedQueueReceipts = [],
  cachedReleases = [],
  activePipelines = [],
  releaseRepoDir = null,
} = {}) {
  const prodLower = product ? String(product).trim().toLowerCase() : '';
  let configuredRepo = releaseRepoDir && !SECRET_PATH_RE.test(releaseRepoDir) ? String(releaseRepoDir).trim() : null;
  if (!configuredRepo) {
    for (const p of (activePipelines || [])) {
      const cfg = parseJson(p.config_json, {}) || {};
      if (!cfg.releaseRepoDir || SECRET_PATH_RE.test(cfg.releaseRepoDir)) continue;
      if (!prodLower || String(p.product || '').toLowerCase() === prodLower) {
        configuredRepo = cfg.releaseRepoDir;
        break;
      }
    }
  }
  if (!configuredRepo) {
    for (const p of (activePipelines || [])) {
      const cfg = parseJson(p.config_json, {}) || {};
      if (cfg.releaseRepoDir && !SECRET_PATH_RE.test(cfg.releaseRepoDir)) {
        configuredRepo = cfg.releaseRepoDir;
        break;
      }
    }
  }

  const events = [];
  let fallbackReceiptRepo = null;
  const receipts = Array.isArray(cachedQueueReceipts) ? cachedQueueReceipts : [];
  for (let i = 0; i < receipts.length; i++) {
    const entry = receipts[i];
    const { file, res, req, sweep, mtimeMs } = entry || {};
    if (!res || typeof res !== 'object') continue;
    const reqRepo = req?.repo && !SECRET_PATH_RE.test(req.repo) ? String(req.repo).trim() : null;
    if (!fallbackReceiptRepo && reqRepo) fallbackReceiptRepo = reqRepo;

    const head = String(res.head || res.commit || res.servedCommit || req?.head || '').trim();
    if (!SAFE_GIT_SHA_RE.test(head)) continue;
    const resProduct = String(res.sport || res.product || req?.sport || req?.product || '').toLowerCase();
    const prodBuildOk = Boolean(prodLower && res.smoke?.build_id?.ids?.[prodLower]?.ok === true && res.smoke?.build_id?.ids?.[prodLower]?.file);
    const sameRepo = Boolean(configuredRepo && reqRepo && configuredRepo === reqRepo);
    const productMatches = !prodLower || !resProduct || resProduct === prodLower || prodBuildOk || sameRepo;
    if (!productMatches) continue;

    const stateWord = String(res.state || res.status || '').trim().toLowerCase();
    const actionWord = String(res.action || req?.action || '').trim().toLowerCase();
    const directRollback = Boolean(
      res.rolledBack === true
      || res.rolled_back === true
      || stateWord === 'rolled-back'
      || stateWord === 'rolled_back'
      || actionWord === 'rollback'
    );
    if (directRollback) continue;
    const smokeFailed = res.smoke?.pages?.ok === false
      || res.smoke?.build_id?.ok === false
      || res.smoke?.readback?.ok === false
      || res.smoke?.sri?.ok === false
      || (prodLower && res.smoke?.build_id?.ids?.[prodLower]?.ok === false);
    const succeeded = !smokeFailed && Boolean(
      stateWord === 'shipped'
      || stateWord === 'live'
      || stateWord === 'ok'
      || stateWord === 'succeeded'
      || stateWord === 'success'
      || (res.ok === true && !stateWord)
    );
    const hasVerifiedSmoke = Boolean(
      res.deploy_id
      && res.smoke?.pages?.ok === true
      && (res.smoke?.build_id?.ok === true || res.smoke?.readback?.ok === true)
    );
    if (!succeeded || !hasVerifiedSmoke) continue;
    if (res.defaultOff === true || res.default_off === true || req?.defaultOff === true) continue;

    const rawAt = String(res.at || req?.at || req?.created || '').trim();
    const atMs = Date.parse(rawAt) || Number(mtimeMs) || (receipts.length - i);
    events.push({ atMs, rawAt, subOrder: 0, head, repo: reqRepo, file });
    if (isSweepRestored(sweep)) {
      const oldHead = String(sweep.old_head || '').trim();
      if (SAFE_GIT_SHA_RE.test(oldHead)) {
        events.push({ atMs, rawAt, subOrder: 1, head: oldHead, repo: reqRepo, file: `${file} (restored by sweep)` });
      }
    }
  }

  events.sort((a, b) => (a.atMs - b.atMs) || a.rawAt.localeCompare(b.rawAt) || (a.subOrder - b.subOrder));
  const latest = events.length ? events[events.length - 1] : null;
  let liveHead = latest?.head || null;
  const repoDir = configuredRepo || latest?.repo || fallbackReceiptRepo || null;

  if (!liveHead) {
    for (const r of (cachedReleases || [])) {
      if (prodLower && r.product && String(r.product).toLowerCase() !== prodLower) continue;
      if (String(r.stage || '').toLowerCase() !== 'live') continue;
      if (/\bdefault[-_\s]?off\b/i.test(String(r.notes || ''))) continue;
      const cand = String(r.live_build || '').trim();
      if (SAFE_GIT_SHA_RE.test(cand)) { liveHead = cand; break; }
    }
  }
  if (!liveHead) {
    for (const p of (activePipelines || [])) {
      if (prodLower && String(p.product || '').toLowerCase() !== prodLower) continue;
      if (p.champion_state !== 'shipped') continue;
      const cand = String(p.baseline_ref || p.champion_ref || '').trim();
      if (SAFE_GIT_SHA_RE.test(cand)) { liveHead = cand; break; }
    }
  }

  return { liveHead, repoDir };
}

function inferProductFromName(name) {
  const s = String(name || '').toLowerCase();
  if (/\bnfl\b|nfl/.test(s)) return 'nfl';
  if (/\bnba\b|nba/.test(s)) return 'nba';
  if (/\bmlb\b|mlb/.test(s)) return 'mlb';
  if (/\bnhl\b|nhl/.test(s)) return 'nhl';
  if (/\bgolf\b|\bpga\b/.test(s)) return 'pga';
  return null;
}

const CANDIDATE_LINE_RE = /^\s*(?:[-*]\s*)?(?:\*\*)?(?:candidate(?:\s+(?:sha|commit|ref|head))?|commit(?:\s+sha)?|head(?:\s+sha)?|ship(?:\s+sha|\s+commit)?|build(?:\s+sha|\s+commit)?|new(?:\s+sha|\s+commit)?)(?:\*\*)?\s*[:=]/i;
const BASE_LINE_RE = /^\s*(?:[-*]\s*)?(?:\*\*)?(?:base(?:line)?(?:\s+(?:sha|commit|ref|head))?|live(?:\s+(?:sha|commit|ref|head))?|incumbent(?:\s+(?:sha|commit))?|parent(?:\s+(?:sha|commit))?|against|rollback(?:\s+(?:sha|commit|deploy))?|previous|prior|old)(?:\*\*)?\s*[:=]/i;
const INLINE_CANDIDATE_RE = /\b(?:candidate(?:\s+(?:sha|commit|ref|head))?|head(?:\s+sha)?|new\s+(?:commit|sha)|ship\s+(?:commit|sha)|commit(?:\s+sha)?)\s*[:=]\s*`?([0-9a-f]{7,40})`?/gi;
const INLINE_BASE_RE = /\b(?:base(?:line)?(?:\s+(?:sha|commit|ref|head))?|live(?:\s+(?:sha|commit|ref|head))?|incumbent(?:\s+(?:sha|commit))?|parent(?:\s+(?:sha|commit))?|rollback(?:\s+(?:sha|commit|deploy))?)\s*[:=]\s*`?([0-9a-f]{7,40})`?/gi;

function isPlausibleGitSha(tok) {
  const t = String(tok || '').trim();
  return FULL_HEX_RE.test(t) && !/^\d+$/.test(t) && /[a-f]/i.test(t) && /\d/.test(t);
}

function dedupShas(list) {
  const out = [];
  for (const raw of list) {
    if (!isPlausibleGitSha(raw)) continue;
    const existingIdx = out.findIndex((x) => refsMatch(x, raw));
    if (existingIdx === -1) out.push(raw);
    else if (raw.length > out[existingIdx].length) out[existingIdx] = raw;
  }
  return out;
}

export function parseHandoffContent(rawText) {
  const text = String(rawText || '');
  const lines = text.split(/\r?\n/);
  const topLines = lines.slice(0, 8).map((l) => l.trim()).filter(Boolean);
  let chosen = null;
  for (const l of topLines) {
    if (HANDOFF_EXPLICIT_RESULT_RE.test(l)) { chosen = l; break; }
  }
  if (!chosen) {
    for (const l of topLines) {
      if (!l.startsWith('#') && (HANDOFF_PASS_RE.test(l) || HANDOFF_FAIL_RE.test(l) || HANDOFF_NOTDONE_RE.test(l))) {
        chosen = l;
        break;
      }
    }
  }
  let verdict = 'open';
  if (chosen) {
    if (HANDOFF_PASS_RE.test(chosen)) verdict = 'cleared';
    else if (HANDOFF_FAIL_RE.test(chosen)) verdict = 'failed';
    else if (HANDOFF_NOTDONE_RE.test(chosen)) verdict = 'not_done';
  }
  const firstLine = chosen || (topLines[0] ? `no RESULT line: ${topLines[0]}` : '');

  const explicitCandRaw = [];
  const explicitBaseRaw = [];
  const unlabeledRaw = [];

  let m;
  INLINE_BASE_RE.lastIndex = 0;
  while ((m = INLINE_BASE_RE.exec(text)) !== null) explicitBaseRaw.push(m[1]);
  INLINE_CANDIDATE_RE.lastIndex = 0;
  while ((m = INLINE_CANDIDATE_RE.exec(text)) !== null) explicitCandRaw.push(m[1]);

  for (const line of lines) {
    const isBaseLine = BASE_LINE_RE.test(line);
    const isCandLine = !isBaseLine && CANDIDATE_LINE_RE.test(line);
    HEX_SHA_RE.lastIndex = 0;
    while ((m = HEX_SHA_RE.exec(line)) !== null) {
      if (!isPlausibleGitSha(m[1])) continue;
      if (isBaseLine) explicitBaseRaw.push(m[1]);
      else if (isCandLine) explicitCandRaw.push(m[1]);
      else unlabeledRaw.push(m[1]);
    }
  }

  const baseShas = dedupShas(explicitBaseRaw);
  const candShas = dedupShas(explicitCandRaw);
  if (candShas.length === 1) {
    return { verdict, candidateRef: candShas[0], ambiguousRef: false, summary: clip(firstLine, 200) };
  }
  if (candShas.length > 1) {
    return { verdict, candidateRef: null, ambiguousRef: true, summary: clip(firstLine, 200) };
  }

  const nonBase = dedupShas(unlabeledRaw).filter((sha) => !baseShas.some((b) => refsMatch(sha, b)));
  if (nonBase.length === 1) {
    return { verdict, candidateRef: nonBase[0], ambiguousRef: false, summary: clip(firstLine, 200) };
  }
  return {
    verdict,
    candidateRef: null,
    ambiguousRef: nonBase.length > 1,
    summary: clip(firstLine, 200),
  };
}

export async function reconcilePipelinesFromDeployProof(store, {
  deployQueueDir = null,
  product = null,
  cachedReleases = null,
  cachedQueueReceiptsByDir = null,
  onlyRecentShippedMs = null,
  now = store.clock().getTime(),
  onMessage = null,
} = {}) {
  ensureDeliveryPipelines(store);
  const prodFilter = product ? String(product).trim().toLowerCase() : '';
  const rows = store.db.prepare(`
    SELECT * FROM delivery_pipelines
    WHERE enabled = 1
      AND champion_ref IS NOT NULL
      AND champion_state IN ('approved', 'shipped', 'shipped_default_off')
    ORDER BY deadline_at ASC LIMIT 100
  `).all();

  const targets = rows.filter((p) => {
    if (prodFilter && String(p.product || '').toLowerCase() !== prodFilter) return false;
    if (p.champion_state === 'approved') return true;
    if (onlyRecentShippedMs == null) return true;
    const shippedAtMs = p.champion_shipped_at ? Date.parse(p.champion_shipped_at) : NaN;
    return Number.isFinite(shippedAtMs) && (now - shippedAtMs) <= onlyRecentShippedMs;
  });
  if (!targets.length) return { checked: 0, updatedPipelines: [] };

  let rels = Array.isArray(cachedReleases) ? cachedReleases : null;
  if (!rels) {
    try { rels = store.db.prepare('SELECT * FROM release_states ORDER BY updated_at DESC LIMIT 60').all(); }
    catch { rels = []; }
  }

  const receiptsMap = cachedQueueReceiptsByDir instanceof Map ? cachedQueueReceiptsByDir : new Map();
  const dirsToLoad = new Set();
  for (const p of targets) {
    const cfg = parseJson(p.config_json, {}) || {};
    const qDir = deployQueueDir || cfg.deployQueueDir || null;
    if (qDir && !receiptsMap.has(qDir)) dirsToLoad.add(qDir);
  }
  for (const qDir of dirsToLoad) {
    receiptsMap.set(qDir, await loadDeployQueueReceiptsAsync(qDir, { maxFiles: 60 }));
  }

  const updatedPipelines = [];
  const t = new Date(now).toISOString();
  for (const p of targets) {
    const cfg = parseJson(p.config_json, {}) || {};
    const qDir = deployQueueDir || cfg.deployQueueDir || null;
    const qReceipts = qDir ? (receiptsMap.get(qDir) || []) : [];
    const proof = evaluateDeployProof(store, {
      candidateRef: p.champion_ref,
      product: p.product,
      approveItemId: p.approve_item_id,
      cachedReleases: rels,
      cachedQueueReceipts: qReceipts,
    });

    if (p.champion_state === 'approved') {
      if (proof.deployStatus === 'live') {
        const nextRef = proof.shippedRef && !refsMatch(proof.shippedRef, p.champion_ref)
          ? proof.shippedRef
          : p.champion_ref;
        recordPipelineChampion(store, p.id, {
          ref: nextRef,
          state: 'shipped',
          approveItemId: p.approve_item_id || undefined,
          harnessRunId: p.champion_harness_run_id || undefined,
          releaseId: p.release_id || undefined,
          liveVerifiedArtifact: proof.liveVerifiedArtifact || null,
          summary: p.champion_summary || proof.deployProof,
        }, { onMessage });
        updatedPipelines.push({
          pipelineId: p.id,
          name: p.name,
          from: p.champion_state,
          to: 'shipped',
          ref: nextRef,
          deployProof: proof.deployProof,
          liveVerifiedArtifact: proof.liveVerifiedArtifact || null,
        });
      } else if (proof.deployStatus === 'default_off') {
        recordPipelineChampion(store, p.id, {
          ref: p.champion_ref,
          state: 'shipped_default_off',
          summary: p.champion_summary || proof.deployProof,
        }, { onMessage });
        updatedPipelines.push({
          pipelineId: p.id,
          name: p.name,
          from: p.champion_state,
          to: 'shipped_default_off',
          ref: p.champion_ref,
          deployProof: proof.deployProof,
          liveVerifiedArtifact: null,
        });
      } else if (proof.deployStatus === 'rolled_back') {
        recordPipelineChampion(store, p.id, {
          ref: p.champion_ref,
          state: 'rolled_back',
          summary: proof.deployProof,
        }, { onMessage });
        updatedPipelines.push({
          pipelineId: p.id,
          name: p.name,
          from: p.champion_state,
          to: 'rolled_back',
          ref: p.champion_ref,
          deployProof: proof.deployProof,
          liveVerifiedArtifact: null,
        });
      }
    } else if ((p.champion_state === 'shipped' || p.champion_state === 'shipped_default_off') && proof.deployStatus === 'rolled_back') {
      recordPipelineChampion(store, p.id, {
        ref: p.champion_ref,
        state: 'rolled_back',
        liveVerifiedArtifact: null,
        summary: proof.deployProof,
      }, { onMessage });
      if (proof.restoredRef && p.baseline_ref && refsMatch(p.baseline_ref, p.champion_ref)) {
        store.tx(() => {
          store.db.prepare('UPDATE delivery_pipelines SET baseline_ref = ?, updated_at = ? WHERE id = ?')
            .run(proof.restoredRef.slice(0, 160), t, p.id);
          store.touch();
        });
      }
      updatedPipelines.push({
        pipelineId: p.id,
        name: p.name,
        from: p.champion_state,
        to: 'rolled_back',
        ref: p.champion_ref,
        deployProof: proof.deployProof,
        restoredRef: proof.restoredRef || null,
      });
    }
  }

  return { checked: targets.length, updatedPipelines };
}

export async function reconcilePipelineDiscovery(store, {
  handoffDir = null,
  deployQueueDir = null,
  releaseRepoDir = null,
  product = null,
  lookbackDays = null,
  notify = false,
  onlyRecentShippedMs = null,
  maxRecentDirs = 200,
  gitExec = defaultGitExec,
  onMessage = null,
  now = store.clock().getTime(),
} = {}) {
  ensureDeliveryPipelines(store);
  const t = new Date(now).toISOString();
  const activePipelines = store.db.prepare('SELECT * FROM delivery_pipelines WHERE enabled = 1').all();
  if (!activePipelines.length && !handoffDir && !deployQueueDir) {
    return { scanned: 0, newlyDiscovered: 0, updatedPipelines: [], discovered: [], clearedNotLive: [], notices: [] };
  }

  const dirSet = new Set();
  const queueDirSet = new Set();
  let configMaxLookback = 0;
  const lookbackByProduct = new Map();
  if (handoffDir) {
    if (SECRET_PATH_RE.test(handoffDir)) throw refuse(403, 'SECRET_PATH_REFUSED', 'handoffDir cannot reference secret paths.');
    dirSet.add(handoffDir);
  }
  if (deployQueueDir) {
    if (SECRET_PATH_RE.test(deployQueueDir)) throw refuse(403, 'SECRET_PATH_REFUSED', 'deployQueueDir cannot reference secret paths.');
    queueDirSet.add(deployQueueDir);
  }
  if (releaseRepoDir && SECRET_PATH_RE.test(releaseRepoDir)) {
    throw refuse(403, 'SECRET_PATH_REFUSED', 'releaseRepoDir cannot reference secret paths.');
  }
  for (const p of activePipelines) {
    const cfg = parseJson(p.config_json, {}) || {};
    if (!handoffDir && cfg.handoffDir) dirSet.add(cfg.handoffDir);
    if (!deployQueueDir && cfg.deployQueueDir) queueDirSet.add(cfg.deployQueueDir);
    const lb = Number(cfg.lookbackDays);
    if (Number.isFinite(lb) && lb >= 1) {
      if (lb > configMaxLookback) configMaxLookback = lb;
      const pk = String(p.product || '').toLowerCase();
      if (pk) lookbackByProduct.set(pk, Math.max(lookbackByProduct.get(pk) || 0, Math.min(60, lb)));
    }
  }
  const effectiveLookbackDays = Math.max(1, Math.min(60, Number(lookbackDays ?? (configMaxLookback || 8)) || 8));
  const cutoffMs = now - effectiveLookbackDays * 86400e3;
  const cutoffForProduct = (prod) => {
    if (lookbackDays != null) return cutoffMs;
    const pk = prod ? String(prod).toLowerCase() : '';
    const lb = pk ? lookbackByProduct.get(pk) : null;
    return lb ? (now - lb * 86400e3) : cutoffMs;
  };

  let cachedReleases = [];
  try { cachedReleases = store.db.prepare('SELECT * FROM release_states ORDER BY updated_at DESC LIMIT 60').all(); } catch {}
  const receiptsByDir = new Map();
  const cachedQueueReceipts = [];
  for (const qDir of queueDirSet) {
    const recs = await loadDeployQueueReceiptsAsync(qDir, { maxFiles: 60 });
    receiptsByDir.set(qDir, recs);
    for (const r of recs) cachedQueueReceipts.push(r);
  }

  const deploySync = await reconcilePipelinesFromDeployProof(store, {
    deployQueueDir: deployQueueDir || null,
    product,
    cachedReleases,
    cachedQueueReceiptsByDir: receiptsByDir,
    ...(onlyRecentShippedMs != null ? { onlyRecentShippedMs } : {}),
    now,
    onMessage,
  });

  const liveCtxCache = new Map();
  const repoDirExistsCache = new Map();
  const historyIndexPromiseCache = new Map();
  const gitLivePromiseCache = new Map();
  let gitFallbackChain = Promise.resolve();
  const runGitSerialized = (fn) => {
    const next = gitFallbackChain.then(fn, fn);
    gitFallbackChain = next.catch(() => {});
    return next;
  };
  const upgradeProofViaGit = async (proof, candidateRef, prod, { allowSlowFallback = true } = {}) => {
    if (!proof || proof.deployStatus !== 'not_live' || !candidateRef || !SAFE_GIT_SHA_RE.test(String(candidateRef).trim())) {
      return proof;
    }
    const prodKey = String(prod || '').toLowerCase();
    let ctx = liveCtxCache.get(prodKey);
    if (!ctx) {
      ctx = resolveLiveDeployHead({
        product: prodKey || null,
        cachedQueueReceipts,
        cachedReleases,
        activePipelines,
        releaseRepoDir,
      });
      liveCtxCache.set(prodKey, ctx);
    }
    if (!ctx.liveHead || !ctx.repoDir) return proof;
    if (!repoDirExistsCache.has(ctx.repoDir)) {
      const st = await fs.promises.stat(ctx.repoDir).catch(() => null);
      repoDirExistsCache.set(ctx.repoDir, Boolean(st && st.isDirectory()));
    }
    if (!repoDirExistsCache.get(ctx.repoDir)) return proof;
    const histKey = `${ctx.repoDir}|${ctx.liveHead.toLowerCase()}`;
    const useModuleCache = gitExec === defaultGitExec;
    let histPromise = historyIndexPromiseCache.get(histKey);
    if (!histPromise) {
      const cached = useModuleCache ? LIVE_HISTORY_INDEX_CACHE.get(histKey) : null;
      if (cached && cached.ok && !cached.timedOut) {
        histPromise = Promise.resolve(cached);
      } else {
        histPromise = runGitSerialized(async () => {
          const loaded = await loadGitLiveHistoryIndex({ repoDir: ctx.repoDir, liveHead: ctx.liveHead, gitExec });
          if (useModuleCache && loaded.ok && !loaded.timedOut) {
            if (LIVE_HISTORY_INDEX_CACHE.size >= 8) {
              const oldest = LIVE_HISTORY_INDEX_CACHE.keys().next().value;
              if (oldest) LIVE_HISTORY_INDEX_CACHE.delete(oldest);
            }
            LIVE_HISTORY_INDEX_CACHE.set(histKey, loaded);
          }
          return loaded;
        });
      }
      historyIndexPromiseCache.set(histKey, histPromise);
    }
    const historyIndex = await histPromise;
    const cacheKey = `${histKey}|${String(candidateRef).trim().toLowerCase()}|${allowSlowFallback ? '1' : '0'}`;
    let gitPromise = gitLivePromiseCache.get(cacheKey);
    if (!gitPromise) {
      gitPromise = (async () => {
        const fast = historyIndex.ok
          ? await checkCommitLiveInGitRepo({ repoDir: ctx.repoDir, liveHead: ctx.liveHead, candidateRef, historyIndex, gitExec: async () => ({ rc: 1, stdout: '', timedOut: false }) })
          : null;
        if (fast && fast.live) return fast;
        if (historyIndex.timedOut) {
          return { live: false, via: 'git_timeout', timedOut: true, proof: null };
        }
        if (!allowSlowFallback) {
          return { live: false, via: 'not_in_index', timedOut: false, proof: null };
        }
        return runGitSerialized(() => checkCommitLiveInGitRepo({ repoDir: ctx.repoDir, liveHead: ctx.liveHead, candidateRef, historyIndex, gitExec }));
      })();
      gitLivePromiseCache.set(cacheKey, gitPromise);
    }
    const gitRes = await gitPromise;
    if (gitRes.live) {
      return { ...proof, deployStatus: 'live', deployProof: gitRes.proof };
    }
    if (gitRes.timedOut) {
      return {
        ...proof,
        deployStatus: 'unverified',
        deployProof: `git live check timed out for ${String(candidateRef).trim().slice(0, 10)}; will retry next sweep`,
        transientError: true,
      };
    }
    return proof;
  };

  const found = [];

  try {
    const jobs = store.db.prepare('SELECT * FROM office_jobs WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 80')
      .all(new Date(cutoffMs).toISOString());
    for (const j of jobs) {
      const handbackPath = j.handback_path || null;
      let raw = '';
      if (handbackPath && !SECRET_PATH_RE.test(handbackPath)) {
        raw = await fs.promises.readFile(handbackPath, 'utf8').catch(() => '');
      }
      if (!raw && j.summary) raw = String(j.summary);
      if (!raw) continue;
      const hash = createHash('sha256').update(raw, 'utf8').digest('hex');
      const parsed = parseHandoffContent(raw);
      const prod = inferProductFromName(`${j.label || ''} ${j.cwd || ''} ${handbackPath || ''}`);
      if (product && prod && prod !== String(product).toLowerCase()) continue;
      const jobMs = Date.parse(j.updated_at || '') || now;
      if (jobMs < cutoffForProduct(prod)) continue;
      let proof = parsed.ambiguousRef
        ? { deployStatus: 'ambiguous', deployProof: 'multiple candidate SHAs in handoff; add explicit Candidate: <sha>' }
        : evaluateDeployProof(store, { candidateRef: parsed.candidateRef, product: prod, cachedReleases, cachedQueueReceipts });
      proof = await upgradeProofViaGit(proof, parsed.candidateRef, prod, { allowSlowFallback: parsed.verdict === 'cleared' });
      const seatId = j.launcher_seat_id || j.owner_seat_id || null;
      const seat = seatId ? store.seat(seatId) : null;
      const baseSummary = parsed.summary || clip(j.label || j.id, 180);
      const labeledSummary = j.label && !baseSummary.toLowerCase().includes(String(j.label).toLowerCase())
        ? clip(`${j.label}: ${baseSummary}`, 220)
        : baseSummary;
      found.push({
        sourceKind: 'job',
        sourceKey: `job:${j.id}`,
        contentSha256: hash,
        product: prod,
        ownerName: seat?.name || null,
        verdict: parsed.verdict,
        candidateRef: parsed.candidateRef,
        summary: labeledSummary,
        deployStatus: proof.deployStatus,
        deployProof: proof.deployProof,
        transientError: Boolean(proof.transientError),
      });
    }
  } catch {}

  const BATCH = 16;
  const yieldTick = () => new Promise((resolve) => setImmediate(resolve));
  const capRecentDirs = Math.max(10, Math.min(500, Number(maxRecentDirs) || 200));
  for (const baseDir of dirSet) {
    if (!baseDir || SECRET_PATH_RE.test(baseDir)) continue;
    const entries = await fs.promises.readdir(baseDir, { withFileTypes: true }).catch(() => []);
    const candidateDirs = entries.filter((ent) => {
      if (!ent.isDirectory() || ent.name.startsWith('.')) return false;
      const prod = inferProductFromName(ent.name);
      if (product && prod !== String(product).toLowerCase()) return false;
      if (!product && !prod) return false;
      return true;
    });

    const recentOutDirs = [];
    for (let i = 0; i < candidateDirs.length; i += BATCH) {
      const slice = candidateDirs.slice(i, i + BATCH);
      const stats = await Promise.all(slice.map(async (ent) => {
        const outDir = path.join(baseDir, ent.name, 'out');
        const stOut = await fs.promises.stat(outDir).catch(() => null);
        const prod = inferProductFromName(ent.name);
        if (!stOut || !stOut.isDirectory() || stOut.mtimeMs < cutoffForProduct(prod)) return null;
        return { ent, outDir, prod, mtimeMs: stOut.mtimeMs };
      }));
      for (const s of stats) if (s) recentOutDirs.push(s);
      if (i + BATCH < candidateDirs.length) await yieldTick();
    }

    recentOutDirs.sort((a, b) => b.mtimeMs - a.mtimeMs);
    const boundedDirs = recentOutDirs.slice(0, capRecentDirs);

    for (let i = 0; i < boundedDirs.length; i += BATCH) {
      const slice = boundedDirs.slice(i, i + BATCH);
      const batchResults = await Promise.all(slice.map(async ({ ent, outDir, prod }) => {
        const outFiles = await fs.promises.readdir(outDir).catch(() => null);
        if (!outFiles || !outFiles.length) return null;
        const hbNames = outFiles.filter((f) => f.startsWith('HANDOFF') && f.endsWith('.md'));
        if (!hbNames.length) return null;
        const hbs = (await Promise.all(hbNames.map(async (f) => {
          const fp = path.join(outDir, f);
          const hs = await fs.promises.stat(fp).catch(() => null);
          return hs ? { path: fp, mtime: hs.mtimeMs } : null;
        }))).filter(Boolean).sort((a, b) => b.mtime - a.mtime);
        if (!hbs.length || hbs[0].mtime < cutoffForProduct(prod)) return null;
        const latest = hbs[0];
        const buf = await fs.promises.readFile(latest.path).catch(() => null);
        if (!buf) return null;
        const hash = createHash('sha256').update(buf).digest('hex');
        const parsed = parseHandoffContent(buf.toString('utf8'));
        let proof = parsed.ambiguousRef
          ? { deployStatus: 'ambiguous', deployProof: 'multiple candidate SHAs in handoff; add explicit Candidate: <sha>' }
          : evaluateDeployProof(store, { candidateRef: parsed.candidateRef, product: prod, cachedReleases, cachedQueueReceipts });
        proof = await upgradeProofViaGit(proof, parsed.candidateRef, prod, { allowSlowFallback: parsed.verdict === 'cleared' });
        const ownerPrefix = ent.name.split('-')[0];
        return {
          sourceKind: 'file',
          sourceKey: latest.path,
          contentSha256: hash,
          product: prod,
          ownerName: ownerPrefix ? ownerPrefix[0].toUpperCase() + ownerPrefix.slice(1) : null,
          verdict: parsed.verdict,
          candidateRef: parsed.candidateRef,
          summary: `${ent.name}: ${parsed.summary}`,
          deployStatus: proof.deployStatus,
          deployProof: proof.deployProof,
          transientError: Boolean(proof.transientError),
        };
      }));
      for (const r of batchResults) if (r) found.push(r);
      if (i + BATCH < boundedDirs.length) await yieldTick();
    }
  }

  const eligibleCleared = [];
  let newlyDiscoveredCount = 0;
  store.tx(() => {
    for (const item of found) {
      let matchedPip = null;
      const slugMatch = matchUnambiguousPipelinesFromText(store, item.sourceKey);
      if (slugMatch.matched.length === 1) matchedPip = slugMatch.matched[0];
      else if (item.product) {
        const prodPips = activePipelines.filter((p) => String(p.product || '').toLowerCase() === item.product);
        if (prodPips.length === 1) matchedPip = prodPips[0];
      }

      const prev = store.db.prepare('SELECT * FROM delivery_discovered_handoffs WHERE source_key = ?').get(item.sourceKey);
      const effectiveStatus = item.transientError && prev && prev.content_sha256 === item.contentSha256 && prev.deploy_status === 'live'
        ? prev.deploy_status
        : item.deployStatus;
      const effectiveProof = item.transientError && prev && prev.content_sha256 === item.contentSha256 && prev.deploy_status === 'live'
        ? prev.deploy_proof
        : item.deployProof;
      const changed = !prev || prev.content_sha256 !== item.contentSha256 || prev.deploy_status !== effectiveStatus;
      const isDismissed = Boolean(prev && prev.content_sha256 === item.contentSha256 && prev.dismissed_at);
      if (prev) {
        store.db.prepare(`
          UPDATE delivery_discovered_handoffs
          SET content_sha256 = ?, product = ?, pipeline_id = ?, owner_name = ?,
              verdict = ?, candidate_ref = ?, summary = ?, deploy_status = ?, deploy_proof = ?,
              dismissed_at = CASE WHEN content_sha256 != ? THEN NULL ELSE dismissed_at END,
              updated_at = ?
          WHERE id = ?
        `).run(
          item.contentSha256, item.product, matchedPip?.id || null, item.ownerName,
          item.verdict, item.candidateRef, item.summary, effectiveStatus, effectiveProof,
          item.contentSha256, t, prev.id,
        );
      } else {
        store.db.prepare(`
          INSERT INTO delivery_discovered_handoffs (
            id, source_kind, source_key, content_sha256, product, pipeline_id, owner_name,
            verdict, candidate_ref, summary, deploy_status, deploy_proof, first_seen_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          newDiscId(), item.sourceKind, item.sourceKey, item.contentSha256,
          item.product, matchedPip?.id || null, item.ownerName,
          item.verdict, item.candidateRef, item.summary, effectiveStatus, effectiveProof,
          t, t,
        );
      }
      if (changed) newlyDiscoveredCount += 1;
      if (!isDismissed && !item.transientError && item.verdict === 'cleared' && effectiveStatus !== 'live') {
        eligibleCleared.push({ ...item, deployStatus: effectiveStatus, deployProof: effectiveProof, pipelineId: matchedPip?.id || null });
      }
    }
    if (found.length) store.touch();
  });

  const notices = [];
  const notifyEnabled = notify === true || notify === 'configured';
  if (notifyEnabled && eligibleCleared.length) {
    const isNotifyConfigured = (p) => Boolean(parseJson(p?.config_json, {})?.notifyDiscovery);
    for (const d of eligibleCleared) {
      let pip = d.pipelineId ? activePipelines.find((p) => p.id === d.pipelineId) : null;
      if (notify === 'configured') {
        if (pip) {
          if (!isNotifyConfigured(pip)) continue;
        } else {
          pip = activePipelines.find((p) => String(p.product || '').toLowerCase() === String(d.product || '').toLowerCase() && isNotifyConfigured(p)) || null;
          if (!pip) continue;
        }
      } else if (!pip) {
        pip = activePipelines.find((p) => String(p.product || '').toLowerCase() === String(d.product || '').toLowerCase()) || null;
        if (!pip) continue;
      }
      const targets = [pip.release_seat_id, pip.owner_seat_id].filter(Boolean);
      const mentions = [...new Set(targets)].map((sid) => '@' + (store.seat(sid)?.name || '')).filter((x) => x.length > 1).join(' ');
      const statusLabel = d.deployStatus === 'rolled_back' ? 'ROLLED BACK (not live)' : (d.deployStatus === 'default_off' ? 'LIVE DEFAULT-OFF' : 'CLEARED ON DISK, NOT LIVE');
      const res = postPipelineNotice(store, pip, {
        clientId: `pipeline-disc:${d.contentSha256.slice(0, 16)}:${d.deployStatus}`,
        text: `${mentions || 'Team'} Discovery reconciler (${statusLabel}): ${d.summary}\nRef: ${d.candidateRef || 'unknown'} · Proof: ${d.deployProof || 'none'}`,
        targetSeatIds: targets,
        meta: { event: 'discovered_handoff', contentSha256: d.contentSha256, deployStatus: d.deployStatus },
        now,
        onMessage,
      });
      if (res.messageId && !res.replayed) {
        notices.push({ messageId: res.messageId, channelId: res.channelId, pipelineId: pip.id, pipelineName: pip.name });
      }
    }
  }

  return {
    scanned: found.length,
    newlyDiscovered: newlyDiscoveredCount,
    updatedPipelines: deploySync.updatedPipelines,
    discovered: listDiscoveredHandoffs(store, { product }),
    clearedNotLive: listDiscoveredHandoffs(store, { product }).filter((d) => d.verdict === 'cleared' && d.deployStatus !== 'live'),
    notices,
  };
}

export function sweepDeliveryPipelines(store, { now = store.clock().getTime(), usageSnapshot = null, onMessage = null } = {}) {
  ensureDeliveryPipelines(store);
  const acted = [];

  try {
    const rec = reconcileCommittedDecisionsForPipelines(store, { onMessage, now });
    for (const f of (rec.flushed || [])) {
      acted.push({ kind: 'flushed_decision_wake', wakeId: f.wakeId, ownerItemId: f.ownerItemId, messageId: f.messageId });
    }
  } catch {}

  const rows = store.db.prepare('SELECT * FROM delivery_pipelines WHERE enabled = 1 ORDER BY deadline_at ASC LIMIT 100').all();
  const t = new Date(now).toISOString();
  const capHint = summarizeFreeCapacity(usageSnapshot);

  for (const row of rows) {
    const due = evaluatePipelineActions(row, { nowMs: now });
    if (!due.length) continue;

    const fired = parseJson(row.fired_milestones_json, {}) || {};
    const ownerSeat = row.owner_seat_id ? store.seat(row.owner_seat_id) : null;
    const relSeat = row.release_seat_id ? store.seat(row.release_seat_id) : null;
    const coordSeat = row.coordinator_seat_id ? store.seat(row.coordinator_seat_id) : null;
    const leftText = formatHoursLeft(Date.parse(row.deadline_at) - now);

    let firedChanged = false;
    for (const act of due) {
      if (act.kind === 'auto_rollover') {
        const res = rolloverPipeline(store, row.id, { nextDeadlineAt: act.nextDeadlineAt, now, onMessage });
        acted.push({ pipelineId: row.id, name: row.name, kind: 'auto_rollover', nextDeadlineAt: res.pipeline.deadlineAt });
        firedChanged = false;
        break;
      }

      const targets = [];
      let text = '';
      if (act.kind === 'alarm_no_champion') {
        if (ownerSeat) targets.push(ownerSeat.id);
        if (coordSeat) targets.push(coordSeat.id);
        const mentions = targets.map((sid) => '@' + store.seat(sid).name).join(' ') || 'Team';
        text = [
          `${mentions} RED ALARM — ${row.title} (${leftText}) still has NO verified Champion (baseline: ${row.baseline_ref || 'current live'}).`,
          `Fan out parallel bounded challenger arms now${row.harness_id ? ` against harness ${row.harness_id}` : ''} — do not wait until lock night to punt.`,
          capHint,
        ].filter(Boolean).join('\n');
        if (act.raiseOwnerAlert) {
          try {
            addOwnerItem(store, {
              kind: 'alert',
              source: 'pipeline',
              clientId: `pipeline-no-champ:${row.id}:${row.deadline_at}`,
              text: `${row.title} (${leftText}): still NO verified Champion before lock. Escalated to ${targets.map((sid) => store.seat(sid).name).join(', ') || 'team'}.`,
              speakerSeatId: row.owner_seat_id || null,
            });
          } catch {}
        }
      } else if (act.kind === 'milestone_explore_freeze') {
        if (ownerSeat) targets.push(ownerSeat.id);
        text = [
          `${ownerSeat ? '@' + ownerSeat.name : 'Lead'} Explore Freeze — ${row.title} (${leftText}).`,
          `Current Champion: ${row.champion_ref ? `${row.champion_ref} (${row.champion_state})` : 'NONE'}. Lock top challenger from parallel arms onto the canonical harness now.`,
          capHint,
        ].filter(Boolean).join('\n');
      } else if (act.kind === 'milestone_integrate_freeze') {
        if (ownerSeat) targets.push(ownerSeat.id);
        text = [
          `${ownerSeat ? '@' + ownerSeat.name : 'Lead'} Integration Freeze — ${row.title} (${leftText}).`,
          `Current Champion: ${row.champion_ref ? `${row.champion_ref} (${row.champion_state})` : 'NONE'}. Wire Champion onto the real live code path now (no lab side-channels).`,
        ].join('\n');
      } else if (act.kind === 'milestone_stage_freeze') {
        if (ownerSeat) targets.push(ownerSeat.id);
        if (relSeat) targets.push(relSeat.id);
        const mentions = [...new Set(targets)].map((sid) => '@' + store.seat(sid).name).join(' ') || 'Team';
        text = [
          `${mentions} Stage & Approve Freeze — ${row.title} (${leftText}).`,
          `Current Champion: ${row.champion_ref ? `${row.champion_ref} (${row.champion_state})` : 'NONE'}. Stage the best verified Champion and open ONE Approve card bound to \`${row.name}\`.`,
        ].join('\n');
      } else if (act.kind === 'alarm_shelf') {
        if (relSeat) targets.push(relSeat.id);
        if (ownerSeat) targets.push(ownerSeat.id);
        const mentions = [...new Set(targets)].map((sid) => '@' + store.seat(sid).name).join(' ') || 'Team';
        text = [
          `${mentions} Cleared work on the shelf (${act.shelfMin}m) — ${row.title} (${leftText}).`,
          `Champion ${row.champion_ref} has been \`${row.champion_state}\` for ${act.shelfMin} min with no Approve card. Stage and put it in For You bound to \`${row.name}\`.`,
        ].join('\n');
      } else if (act.kind === 'alarm_approved_unshipped') {
        if (relSeat) targets.push(relSeat.id);
        if (coordSeat) targets.push(coordSeat.id);
        const mentions = [...new Set(targets)].map((sid) => '@' + store.seat(sid).name).join(' ') || 'Team';
        text = [
          `${mentions} Owner-approved release unshipped (${act.waitMin}m) — ${row.title} (${leftText}).`,
          `Approve card ${row.approve_item_id || '(linked)'} for ${row.champion_ref || 'Champion'} was approved ${act.waitMin} min ago. Push live now and record live release state.`,
        ].join('\n');
      }

      if (text) {
        const res = postPipelineNotice(store, row, {
          clientId: `pipeline:${row.id}:${row.deadline_at}:${act.key}`,
          text,
          targetSeatIds: targets,
          meta: { event: act.kind, hoursLeft: Number(act.hoursLeft?.toFixed?.(2) ?? 0) },
          now,
          onMessage,
        });
        fired[`${row.deadline_at}|${act.key}`] = t;
        firedChanged = true;
        acted.push({ pipelineId: row.id, name: row.name, kind: act.kind, messageId: res.messageId, notifiedSeatIds: res.notifiedSeatIds });
      }
    }

    if (firedChanged) {
      store.tx(() => {
        store.db.prepare('UPDATE delivery_pipelines SET fired_milestones_json = ?, updated_at = ? WHERE id = ?')
          .run(JSON.stringify(fired), t, row.id);
        store.touch();
      });
    }
  }

  return { acted };
}
