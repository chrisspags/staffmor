import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { InputError } from './validate.mjs';
import { newId } from './ids.mjs';
import { personalContext } from './work-personal-store.mjs';
import { fmtDurationShort } from './usage-pacing.mjs';

export const SWARM_LIMITS = Object.freeze({
  maxSwarmsListed: 50,
  maxWorkersPerSwarm: 24,
  defaultWorkers: 3,
  maxTargetAgents: 150,
  maxSubagentsPerWorker: 40,
  maxBranchDepth: 3,
  maxTitleChars: 90,
  maxGoalChars: 4000,
  maxBriefChars: 2400,
  maxSummaryChars: 4000,
});

export const SWARM_SCALES = Object.freeze({
  focused: { id: 'focused', label: 'Focused', defaultTarget: 3, minSquads: 2, maxSquads: 6, tagline: 'Fast quota-ranked squad' },
  deep: { id: 'deep', label: 'Deep · 24', defaultTarget: 24, minSquads: 4, maxSquads: 8, tagline: 'Cross-model squads × sub-agents' },
  moonshot: { id: 'moonshot', label: 'Moonshot · 100', defaultTarget: 100, minSquads: 6, maxSquads: 24, tagline: 'Full-fleet fan-out + recursive waves' },
});

const SWARM_SQL = `
CREATE TABLE IF NOT EXISTS swarms (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  goal TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'excess' CHECK(mode IN ('excess','general','custom')),
  scale TEXT NOT NULL DEFAULT 'focused' CHECK(scale IN ('focused','deep','moonshot')),
  target_agents INTEGER NOT NULL DEFAULT 3,
  parent_swarm_id TEXT,
  root_swarm_id TEXT,
  wave_number INTEGER NOT NULL DEFAULT 1,
  depth INTEGER NOT NULL DEFAULT 0,
  cross_model_matrix INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('running','synthesizing','done','stopped')),
  channel_id TEXT NOT NULL,
  channel_name TEXT NOT NULL DEFAULT '',
  root_message_id TEXT,
  coordinator_seat_id TEXT,
  coordinator_name TEXT NOT NULL DEFAULT '',
  created_by_kind TEXT NOT NULL DEFAULT 'owner' CHECK(created_by_kind IN ('owner','seat')),
  created_by_seat_id TEXT,
  created_by_name TEXT NOT NULL DEFAULT 'Owner',
  max_workers INTEGER NOT NULL DEFAULT 3,
  provider_diversity INTEGER NOT NULL DEFAULT 1,
  include_personal INTEGER NOT NULL DEFAULT 0,
  preferred_providers_json TEXT NOT NULL DEFAULT '[]',
  excluded_seat_ids_json TEXT NOT NULL DEFAULT '[]',
  synthesis_text TEXT NOT NULL DEFAULT '',
  synthesis_message_id TEXT,
  usage_snapshot_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_swarms_updated ON swarms(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_swarms_root ON swarms(root_message_id);

CREATE TABLE IF NOT EXISTS swarm_workers (
  id TEXT PRIMARY KEY,
  swarm_id TEXT NOT NULL REFERENCES swarms(id) ON DELETE CASCADE,
  seat_id TEXT NOT NULL,
  seat_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'worker' CHECK(role IN ('coordinator','worker')),
  squad_role TEXT NOT NULL DEFAULT 'explorer' CHECK(squad_role IN ('explorer','critic','verifier','synthesizer','scout','specialist')),
  paired_with_worker_id TEXT,
  subagent_budget INTEGER NOT NULL DEFAULT 1,
  subagents_active INTEGER NOT NULL DEFAULT 0,
  subagents_done INTEGER NOT NULL DEFAULT 0,
  platform TEXT NOT NULL DEFAULT 'other',
  account_id TEXT NOT NULL DEFAULT '',
  account_label TEXT NOT NULL DEFAULT '',
  slice_title TEXT NOT NULL DEFAULT '',
  brief TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'assigned' CHECK(status IN ('assigned','working','done','failed','reassigned','removed')),
  headroom_score REAL NOT NULL DEFAULT 0,
  remaining_pct REAL,
  reset_text TEXT NOT NULL DEFAULT '',
  pacing_status TEXT NOT NULL DEFAULT '',
  assignment_message_id TEXT,
  last_message_id TEXT,
  last_update_at TEXT,
  result_summary TEXT NOT NULL DEFAULT '',
  failover_from_worker_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_swarm_workers_swarm ON swarm_workers(swarm_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_swarm_workers_seat ON swarm_workers(seat_id, status);

CREATE TABLE IF NOT EXISTS swarm_subagents (
  id TEXT PRIMARY KEY,
  swarm_id TEXT NOT NULL REFERENCES swarms(id) ON DELETE CASCADE,
  worker_id TEXT NOT NULL REFERENCES swarm_workers(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  angle TEXT NOT NULL DEFAULT '',
  model_label TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('queued','running','done','failed')),
  finding_summary TEXT NOT NULL DEFAULT '',
  confidence REAL,
  evidence_ref TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_swarm_subagents_swarm ON swarm_subagents(swarm_id, worker_id, created_at ASC);

CREATE TABLE IF NOT EXISTS swarm_findings (
  id TEXT PRIMARY KEY,
  swarm_id TEXT NOT NULL REFERENCES swarms(id) ON DELETE CASCADE,
  worker_id TEXT,
  subagent_id TEXT,
  seat_name TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'other',
  model_label TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'evidence' CHECK(kind IN ('breakthrough','evidence','challenge','consensus','frontier')),
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  confidence REAL,
  corroborated_by_json TEXT NOT NULL DEFAULT '[]',
  challenged_by_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_swarm_findings_swarm ON swarm_findings(swarm_id, created_at DESC);

CREATE TABLE IF NOT EXISTS swarm_events (
  id TEXT PRIMARY KEY,
  swarm_id TEXT NOT NULL REFERENCES swarms(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_swarm_events_swarm ON swarm_events(swarm_id, created_at DESC);
`;

const ensuredDbs = new WeakSet();
const VALID_SQUAD_ROLES = new Set(['explorer', 'critic', 'verifier', 'synthesizer', 'scout', 'specialist']);
const GOOGLE_RE = /^(google|gemini|antigravity|gemini|google\s*\/\s*antigravity|google\s+antigravity)$/i;
const CUSTOM_CLI_RE = /^(customcli|meta)$/i;
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'over', 'your', 'our', 'all', 'are',
  'have', 'has', 'was', 'were', 'will', 'can', 'could', 'should', 'would', 'about', 'just', 'like',
  'across', 'using', 'through', 'make', 'build', 'check', 'run', 'fix', 'work', 'swarm', 'team',
]);

function ensureColumn(db, table, col, defSql) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === col)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${defSql}`);
  }
}

export function ensureSwarmsTables(store) {
  if (!store?.db || ensuredDbs.has(store.db)) return;
  store.db.exec(SWARM_SQL);
  ensureColumn(store.db, 'swarms', 'scale', "TEXT NOT NULL DEFAULT 'focused'");
  ensureColumn(store.db, 'swarms', 'target_agents', 'INTEGER NOT NULL DEFAULT 3');
  ensureColumn(store.db, 'swarms', 'parent_swarm_id', 'TEXT');
  ensureColumn(store.db, 'swarms', 'root_swarm_id', 'TEXT');
  ensureColumn(store.db, 'swarms', 'wave_number', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(store.db, 'swarms', 'depth', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(store.db, 'swarms', 'cross_model_matrix', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(store.db, 'swarms', 'workload_class', "TEXT NOT NULL DEFAULT 'api-research'");
  ensureColumn(store.db, 'swarms', 'max_local_compute_procs', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(store.db, 'swarms', 'require_verification', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(store.db, 'swarms', 'verification_status', "TEXT NOT NULL DEFAULT 'pending'");
  ensureColumn(store.db, 'swarms', 'manifest_sha256', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(store.db, 'swarms', 'artifact_dir', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(store.db, 'swarms', 'read_only', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(store.db, 'swarm_workers', 'squad_role', "TEXT NOT NULL DEFAULT 'explorer'");
  ensureColumn(store.db, 'swarm_workers', 'paired_with_worker_id', 'TEXT');
  ensureColumn(store.db, 'swarm_workers', 'subagent_budget', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(store.db, 'swarm_workers', 'subagents_active', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(store.db, 'swarm_workers', 'subagents_done', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(store.db, 'swarm_workers', 'current_focus', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(store.db, 'swarm_workers', 'last_heartbeat_at', 'TEXT');
  ensureColumn(store.db, 'swarm_workers', 'quiet_warned_at', 'TEXT');
  ensureColumn(store.db, 'swarm_workers', 'quiet_escalated_at', 'TEXT');
  ensureColumn(store.db, 'swarm_workers', 'local_compute_procs', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(store.db, 'swarm_workers', 'manifest_ok', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(store.db, 'swarm_workers', 'neg_control_caught', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(store.db, 'swarm_workers', 'checks_passed', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(store.db, 'swarm_workers', 'waiting_reason', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(store.db, 'swarm_workers', 'resume_event', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(store.db, 'swarm_workers', 'waiting_since', 'TEXT');
  store.db.exec('CREATE INDEX IF NOT EXISTS idx_swarms_parent ON swarms(parent_swarm_id)');
  store.db.exec('CREATE INDEX IF NOT EXISTS idx_swarms_root_tree ON swarms(root_swarm_id)');
  ensuredDbs.add(store.db);
}

function nowIso() {
  return new Date().toISOString();
}

function safeJsonParse(raw, fallback) {
  try {
    const v = JSON.parse(raw);
    return v == null ? fallback : v;
  } catch {
    return fallback;
  }
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function seatMatchesToken(seatName, entry) {
  const name = String(seatName || '').trim().toLowerCase();
  const tok = String(entry || '').trim().toLowerCase();
  if (!name || !tok) return false;
  if (name === tok) return true;
  return new RegExp('(?:^|[^a-z0-9])' + escapeRegExp(tok) + '(?:$|[^a-z0-9])', 'i').test(name);
}

function normalizeProviderKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'anthropic' || s === 'claude') return 'claude';
  if (s === 'openai' || s === 'chatgpt' || s === 'codex' || s === 'gpt') return 'gpt';
  if (s === 'google' || s === 'gemini' || s === 'antigravity' || s === 'gemini' || s === 'agy') return 'gemini';
  if (s === 'meta' || s === 'customcli') return 'customcli';
  return s;
}

function extractModelFromCommand(command) {
  const s = Array.isArray(command) ? command.join(' ') : String(command || '');
  if (!s) return '';
  const m = /(?:^|\s)--model(?:=|\s+)(?:"([^"]+)"|'([^']+)'|(\S+))/i.exec(s);
  return (m && (m[1] || m[2] || m[3]) || '').trim();
}

export function providerFromModelName(rawModel) {
  const m = String(rawModel || '').trim().toLowerCase();
  if (!m) return null;
  if (/\b(?:claude|anthropic|sonnet|opus|haiku)\b/.test(m) || /^claude[-_]/.test(m)) return { key: 'claude', label: 'Claude' };
  if (/\b(?:gpt|chatgpt|codex|openai)\b/.test(m) || /^(?:gpt|o1|o3|o4)(?:[-._]|$)/.test(m)) return { key: 'gpt', label: 'ChatGPT' };
  if (/\b(?:customcli|llama|meta)\b/.test(m) || /^customcli[-_]/.test(m)) return { key: 'customcli', label: 'contributor' };
  if (/\b(?:gemini|gemini|gemma)\b/.test(m) || /^gemini[-_]/.test(m)) return { key: 'gemini', label: 'Google' };
  return null;
}

export function seatProviderInfo(seat) {
  if (!seat || typeof seat !== 'object') return { key: 'other', label: 'Agent' };
  const connObj = seat.connector && typeof seat.connector === 'object' ? seat.connector : null;
  const explicitModel = seat.model || seat.modelFamily || connObj?.model || connObj?.modelFamily || extractModelFromCommand(connObj?.command);
  const byModel = providerFromModelName(explicitModel);
  if (byModel) return byModel;

  const plat = String(seat.platform || '').trim().toLowerCase();
  const connLabel = connObj ? String(connObj.label || '').trim() : String(seat.connector || '').trim();
  const name = String(seat.name || '').trim();

  if (plat === 'chatgpt' || plat === 'codex' || plat === 'gpt') return { key: 'gpt', label: 'ChatGPT' };
  if (GOOGLE_RE.test(connLabel) || GOOGLE_RE.test(plat)) return { key: 'gemini', label: 'Google' };
  if (CUSTOM_CLI_RE.test(connLabel) || CUSTOM_CLI_RE.test(plat) || /^customcli$/i.test(name)) return { key: 'customcli', label: 'contributor' };
  if (plat === 'claude') return { key: 'claude', label: 'Claude' };
  return { key: plat || 'other', label: connLabel || (plat ? plat[0].toUpperCase() + plat.slice(1) : 'Agent') };
}

function accountProviderKey(acc) {
  const p = String(acc?.provider || '').toLowerCase();
  const id = String(acc?.id || '').toLowerCase();
  if (p === 'gpt' || id === 'chatgpt') return 'gpt';
  if (p === 'gemini' || id === 'gemini') return 'gemini';
  if (p === 'customcli' || id === 'customcli') return 'customcli';
  return 'claude';
}

function pickWindowMetric(acc, pacingAcc) {
  const wins = pacingAcc?.windows || {};
  const rawWins = Array.isArray(acc?.windows) ? acc.windows : [];
  const raw7 = rawWins.find((w) => w && w.key === 'seven_day' && !w.past && Number.isFinite(Number(w.used)));
  const raw5 = rawWins.find((w) => w && w.key === 'five_hour' && !w.past && Number.isFinite(Number(w.used)));

  const w7 = wins.seven_day && wins.seven_day.status !== 'reset' && wins.seven_day.status !== 'unknown'
    ? wins.seven_day
    : raw7
      ? {
          remainingPct: acc?.limited ? 0 : Math.max(0, Math.min(100, Math.round((1 - Number(raw7.used)) * 100))),
          remainingMs: raw7.resetsAt ? Math.max(0, Date.parse(raw7.resetsAt) - Date.now()) : null,
          remainingText: raw7.resetsAt ? fmtDurationShort(Math.max(0, Date.parse(raw7.resetsAt) - Date.now())) : '',
          remainingTimePct: null,
          status: acc?.limited ? 'at-limit' : 'on-pace',
        }
      : null;

  const w5 = wins.five_hour && wins.five_hour.status !== 'reset' && wins.five_hour.status !== 'unknown'
    ? wins.five_hour
    : raw5
      ? {
          remainingPct: acc?.limited ? 0 : Math.max(0, Math.min(100, Math.round((1 - Number(raw5.used)) * 100))),
          remainingMs: raw5.resetsAt ? Math.max(0, Date.parse(raw5.resetsAt) - Date.now()) : null,
          remainingText: raw5.resetsAt ? fmtDurationShort(Math.max(0, Date.parse(raw5.resetsAt) - Date.now())) : '',
          remainingTimePct: null,
          status: acc?.limited ? 'at-limit' : 'on-pace',
        }
      : null;

  const primaryKey = pacingAcc?.primaryWindow || (w7 ? 'seven_day' : w5 ? 'five_hour' : null);
  const primary = primaryKey === 'five_hour' ? (w5 || w7) : (w7 || w5);
  return { w7, w5, primaryKey, primary };
}

export function resolveSeatAccountAndPacing(seat, usageSnapshot) {
  const info = seatProviderInfo(seat);
  const accounts = Array.isArray(usageSnapshot?.accounts) ? usageSnapshot.accounts : [];
  const pacingById = usageSnapshot?.pacing?.accountsById || {};
  const seatName = String(seat?.name || '').trim();

  let matched = seatName
    ? accounts.find((a) => !a.own && Array.isArray(a.seats) && a.seats.some((tok) => seatMatchesToken(seatName, tok)))
    : null;

  if (!matched && info.key === 'gpt') matched = accounts.find((a) => accountProviderKey(a) === 'gpt') || null;
  if (!matched && info.key === 'gemini') matched = accounts.find((a) => accountProviderKey(a) === 'gemini') || null;
  if (!matched && info.key === 'customcli') matched = accounts.find((a) => accountProviderKey(a) === 'customcli') || null;
  if (!matched && info.key === 'claude') {
    const personal = accounts.find((a) => accountProviderKey(a) === 'claude' && (a.id === 'personal' || a.own));
    const hasPersonalData = personal && Array.isArray(personal.windows) && personal.windows.some((w) => !w.past && Number.isFinite(Number(w.used)));
    if (hasPersonalData) {
      matched = personal;
    } else {
      const teamClaude = accounts
        .filter((a) => accountProviderKey(a) === 'claude' && !a.own && a.id !== 'personal')
        .sort((a, b) => (pacingById[b.id]?.dispatchScore ?? -999) - (pacingById[a.id]?.dispatchScore ?? -999));
      matched = teamClaude[0] || personal || null;
    }
  }

  const acc = matched;
  const pacingAcc = acc ? (pacingById[acc.id] || acc.pacing || null) : null;
  const { w7, w5, primaryKey, primary } = pickWindowMetric(acc, pacingAcc);

  const weeklyRemainingPct = w7 && Number.isFinite(w7.remainingPct) ? Math.round(w7.remainingPct) : null;
  const fiveHourRemainingPct = w5 && Number.isFinite(w5.remainingPct) ? Math.round(w5.remainingPct) : null;
  const primaryRemainingPct = primary && Number.isFinite(primary.remainingPct)
    ? Math.round(primary.remainingPct)
    : (weeklyRemainingPct ?? fiveHourRemainingPct);

  const effectiveRemainingPct = weeklyRemainingPct != null && fiveHourRemainingPct != null
    ? Math.min(weeklyRemainingPct, fiveHourRemainingPct)
    : primaryRemainingPct;

  const pacingStatus = pacingAcc?.status || (acc?.limited ? 'at-limit' : primaryRemainingPct != null ? 'on-pace' : 'no-data');
  const allowNewWork = pacingAcc ? Boolean(pacingAcc.allowNewWork) : !acc?.limited;
  const dispatchScore = Number.isFinite(Number(pacingAcc?.dispatchScore)) ? Number(pacingAcc.dispatchScore) : 0;
  const resetText = primary?.remainingText || w7?.remainingText || w5?.remainingText || '';
  const resetMs = Number.isFinite(primary?.remainingMs) ? primary.remainingMs : null;
  const runningJob = Boolean(acc?.running && !acc.running.stopped);

  return {
    provider: info.key,
    providerLabel: info.label,
    accountId: acc?.id || `${info.key}:unmapped`,
    accountLabel: pacingAcc?.label || acc?.label || acc?.id || info.label,
    pacingStatus,
    pacingBadge: pacingAcc?.badge || (pacingStatus === 'no-data' ? 'Unmetered' : 'On pace'),
    allowNewWork,
    dispatchScore,
    primaryWindow: primaryKey,
    remainingPct: primaryRemainingPct,
    effectiveRemainingPct,
    weeklyRemainingPct,
    fiveHourRemainingPct,
    resetText,
    resetMs,
    runningJob,
    stale: Boolean(acc?.stale || acc?.error),
    headline: pacingAcc?.headline || (primaryRemainingPct != null ? `${primaryRemainingPct}% left${resetText ? `, resets in ${resetText}` : ''}` : 'No live usage window reported'),
  };
}

function goalKeywordRelevance(goal, seat, mode = 'excess') {
  const g = String(goal || '').toLowerCase();
  const job = String(seat?.job || '').toLowerCase();
  if (!g || !job) return 0;
  const words = new Set(g.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w)));
  if (!words.size) return 0;
  let hits = 0;
  for (const tok of job.split(/[^a-z0-9]+/)) {
    if (tok.length >= 3 && !STOP_WORDS.has(tok) && words.has(tok)) hits++;
  }
  return mode === 'general' ? Math.min(140, hits * 45) : Math.min(40, hits * 18);
}

function isProtectedExecSeat(seat) {
  const job = String(seat?.job || '');
  return /\b(coo|staffmor\s*lead|ops\s*lead|chief\s+operating|ceo|cto)\b/i.test(job);
}

export function rankSeatsForSwarm(store, usageSnapshot, options = {}) {
  ensureSwarmsTables(store);
  const mode = ['excess', 'general', 'custom'].includes(options.mode) ? options.mode : 'excess';
  const scale = ['focused', 'deep', 'moonshot'].includes(options.scale) ? options.scale : 'focused';
  const includePersonal = Boolean(options.includePersonal);
  const includeProtected = Boolean(options.includeProtected);
  const allowThrottled = Boolean(options.allowThrottled);
  const quick = Boolean(options.quick);
  const minResetBufferMinutes = Number.isFinite(Number(options.minResetBufferMinutes))
    ? Math.max(0, Number(options.minResetBufferMinutes))
    : (quick ? 0 : (scale === 'focused' ? 20 : 40));
  const goal = String(options.goal || '');
  const preferredProviders = new Set(
    (Array.isArray(options.preferredProviders) ? options.preferredProviders : [])
      .map(normalizeProviderKey)
      .filter(Boolean),
  );
  const excludeProviders = new Set(
    (Array.isArray(options.excludeProviders) ? options.excludeProviders : [])
      .map(normalizeProviderKey)
      .filter(Boolean),
  );
  const excludeAccounts = new Set(
    (Array.isArray(options.excludeAccounts) ? options.excludeAccounts : [])
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean),
  );
  const excludeIds = new Set(Array.isArray(options.excludeSeatIds) ? options.excludeSeatIds : []);

  const snap = store.snapshot();
  const pCtx = personalContext(store);
  const activeWorkerRows = store.db.prepare(
    `SELECT seat_id, count(*) AS n FROM swarm_workers w
     JOIN swarms s ON s.id = w.swarm_id
     WHERE s.status IN ('running','synthesizing') AND w.status IN ('assigned','working')
       AND w.waiting_since IS NULL AND w.waiting_reason = '' AND w.resume_event = ''
     GROUP BY seat_id`,
  ).all();
  const activeSwarmLoad = new Map(activeWorkerRows.map((r) => [r.seat_id, Number(r.n || 0)]));

  const ranked = [];
  for (const seat of snap.seats || []) {
    if (!seat || !seat.enabled || seat.staffmor || seat.sharedOnly) continue;
    const isPersonalOnly = pCtx.personalSeatIds.has(seat.id) && !pCtx.bothSeatIds.has(seat.id);
    const domain = pCtx.bothSeatIds.has(seat.id) ? 'both' : isPersonalOnly ? 'personal' : 'work';
    if (isPersonalOnly && !includePersonal) continue;

    const q = resolveSeatAccountAndPacing(seat, usageSnapshot);
    const swarmCount = activeSwarmLoad.get(seat.id) || 0;
    const relevanceBonus = goalKeywordRelevance(goal, seat, mode);
    const protectedFromAutoDraft = isProtectedExecSeat(seat);

    const resetCliff = q.pacingStatus === 'use-it-5h' && minResetBufferMinutes > 0 && q.resetMs != null && q.resetMs < minResetBufferMinutes * 60 * 1000;

    let eligible = true;
    let ineligibleReason = '';

    if (excludeIds.has(seat.id)) {
      eligible = false;
      ineligibleReason = 'Excluded (coordinator or pinned out)';
    } else if (excludeProviders.size && excludeProviders.has(q.provider)) {
      eligible = false;
      ineligibleReason = `Disjoint cross-model guard (excludes ${q.providerLabel})`;
    } else if (excludeAccounts.size && excludeAccounts.has(String(q.accountId || '').toLowerCase())) {
      eligible = false;
      ineligibleReason = `Disjoint account guard (excludes ${q.accountLabel})`;
    } else if (preferredProviders.size && !preferredProviders.has(q.provider)) {
      eligible = false;
      ineligibleReason = `Filtered out (provider: ${q.providerLabel})`;
    } else if (q.pacingStatus === 'at-limit') {
      eligible = false;
      ineligibleReason = `At quota limit${q.resetText ? ` (resets in ${q.resetText})` : ''}`;
    } else if (!allowThrottled && (q.pacingStatus === 'throttle' || q.pacingStatus === 'cooldown-5h')) {
      eligible = false;
      ineligibleReason = q.pacingStatus === 'cooldown-5h'
        ? `5-hour block cooling down${q.resetText ? ` (${q.resetText})` : ''}`
        : `Burning hot — throttled to protect weekly limit`;
    }

    let score = 0;
    const rem = q.remainingPct ?? 50;
    const effRem = q.effectiveRemainingPct ?? rem;

    if (mode === 'excess') {
      if (q.pacingStatus === 'use-it') {
        const urgency = q.resetMs != null ? Math.max(0, 260 - Math.round((q.resetMs / (3600 * 1000)) * 3.5)) : 120;
        score = 1000 + rem * 5 + urgency;
      } else if (q.pacingStatus === 'use-it-5h' && !resetCliff) {
        const urgency = q.resetMs != null ? Math.max(0, 180 - Math.round((q.resetMs / (60 * 1000)) * 1.2)) : 90;
        score = 760 + (q.fiveHourRemainingPct ?? rem) * 4 + urgency;
      } else if (resetCliff) {
        score = 280 + effRem * 2;
      } else if (q.pacingStatus === 'spare') {
        score = 520 + effRem * 4;
      } else if (q.pacingStatus === 'on-pace') {
        score = 300 + effRem * 2.5;
      } else if (q.pacingStatus === 'watch') {
        score = 120 + effRem;
      } else if (q.pacingStatus === 'no-data') {
        score = 180;
      } else if (q.pacingStatus === 'stale') {
        score = 140;
      } else {
        score = -200 + q.dispatchScore;
      }
      score += Math.round(relevanceBonus * 0.5);
    } else {
      if (!q.allowNewWork) {
        score = -200 + q.dispatchScore;
      } else if (q.pacingStatus === 'no-data' || q.pacingStatus === 'stale') {
        score = 220 + relevanceBonus;
      } else {
        score = 250 + effRem * 5 + q.dispatchScore * 2 + relevanceBonus - (resetCliff ? 80 : 0);
      }
    }

    if (q.runningJob) score -= 55;
    if (swarmCount > 0) score -= swarmCount * 90;
    if (protectedFromAutoDraft && !includeProtected) score -= 180;

    let reasonLine = '';
    if (!eligible) {
      reasonLine = ineligibleReason;
    } else if (resetCliff) {
      reasonLine = `5h reset cliff (${q.resetText || '<20m'} left) — demoted so heavy work won't spill into next block`;
    } else if (q.pacingStatus === 'use-it') {
      reasonLine = `Expiring weekly surplus: ${rem}% left${q.resetText ? `, resets in ${q.resetText}` : ''}`;
    } else if (q.pacingStatus === 'use-it-5h') {
      reasonLine = `Expiring 5h block: ${q.fiveHourRemainingPct ?? rem}% left${q.resetText ? `, resets in ${q.resetText}` : ''}`;
    } else if (q.pacingStatus === 'spare') {
      reasonLine = `High headroom: ${effRem}% remaining${q.resetText ? ` (resets in ${q.resetText})` : ''}`;
    } else if (q.remainingPct != null) {
      reasonLine = `${effRem}% quota available${q.resetText ? ` · resets in ${q.resetText}` : ''}`;
    } else {
      reasonLine = 'Available (no active quota meter reported)';
    }

    ranked.push({
      seatId: seat.id,
      seatName: seat.name,
      job: seat.job || '',
      domain,
      provider: q.provider,
      providerLabel: q.providerLabel,
      accountId: q.accountId,
      accountLabel: q.accountLabel,
      eligible,
      ineligibleReason,
      protectedFromAutoDraft,
      resetCliff,
      score: Math.round(score),
      remainingPct: q.remainingPct,
      effectiveRemainingPct: q.effectiveRemainingPct,
      weeklyRemainingPct: q.weeklyRemainingPct,
      fiveHourRemainingPct: q.fiveHourRemainingPct,
      resetText: q.resetText,
      pacingStatus: q.pacingStatus,
      pacingBadge: resetCliff ? 'Reset cliff' : q.pacingBadge,
      allowNewWork: q.allowNewWork,
      runningJob: q.runningJob,
      activeSwarms: swarmCount,
      relevanceBonus,
      reasonLine,
    });
  }

  ranked.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return a.seatName.localeCompare(b.seatName);
  });

  return ranked;
}

export function selectSeatsForSwarm(ranked, {
  count = SWARM_LIMITS.defaultWorkers,
  providerDiversity = true,
  pinnedSeatIds = [],
  excludeSeatIds = [],
} = {}) {
  const targetCount = Math.max(1, Math.min(SWARM_LIMITS.maxWorkersPerSwarm, Number(count) || SWARM_LIMITS.defaultWorkers));
  const exclude = new Set(excludeSeatIds || []);
  const byId = new Map(ranked.map((r) => [r.seatId, r]));
  const picked = [];
  const pickedIds = new Set();

  for (const rawId of pinnedSeatIds || []) {
    const hit = byId.get(rawId) || ranked.find((r) => r.seatName.toLowerCase() === String(rawId || '').trim().toLowerCase());
    if (hit && !pickedIds.has(hit.seatId) && !exclude.has(hit.seatId)) {
      picked.push(hit);
      pickedIds.add(hit.seatId);
    }
  }
  if (picked.length >= targetCount) return picked.slice(0, targetCount);

  const pool = ranked.filter((r) => r.eligible && !pickedIds.has(r.seatId) && !exclude.has(r.seatId));
  if (!providerDiversity) {
    return [...picked, ...pool.slice(0, targetCount - picked.length)];
  }

  const bucketOrder = [];
  const buckets = new Map();
  for (const r of pool) {
    const bk = r.accountId || r.provider;
    if (!buckets.has(bk)) {
      buckets.set(bk, []);
      bucketOrder.push(bk);
    }
    buckets.get(bk).push(r);
  }
  const usedAccounts = new Set(picked.map((p) => p.accountId || p.provider));

  for (const bk of bucketOrder) {
    if (picked.length >= targetCount) break;
    if (usedAccounts.has(bk)) continue;
    const next = buckets.get(bk).shift();
    if (next) {
      picked.push(next);
      pickedIds.add(next.seatId);
      usedAccounts.add(bk);
    }
  }

  while (picked.length < targetCount) {
    let added = false;
    for (const bk of bucketOrder) {
      if (picked.length >= targetCount) break;
      const next = buckets.get(bk).shift();
      if (next) {
        picked.push(next);
        pickedIds.add(next.seatId);
        added = true;
      }
    }
    if (!added) break;
  }

  return picked;
}

export function parseSwarmSlashCommand(rawText) {
  const text = String(rawText || '').trim();
  if (!/^\/swarm(?:\s|$)/i.test(text)) return null;
  let rest = text.replace(/^\/swarm\s*/i, '').trim();
  if (!rest) {
    return { isSwarm: true, openOnly: true, autoStart: false, mode: 'excess', workerCount: SWARM_LIMITS.defaultWorkers, createRoom: false, providerDiversity: true, includePersonal: false, preferredProviders: [], goal: '' };
  }

  let mode = 'excess';
  let autoStart = false;
  let workerCount = SWARM_LIMITS.defaultWorkers;
  let createRoom = false;
  let providerDiversity = true;
  let includePersonal = false;
  let preferredProviders = [];
  let pinnedSeatIds = [];
  let scale = 'focused';
  let targetAgents = null;
  let coordinatorSeatId = null;

  const tokens = rest.split(/\s+/);
  const goalTokens = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '--go' || t === '--run' || t === '--now') { autoStart = true; continue; }
    if (t === '--excess' || t === '--surplus' || t === '--squeeze') { mode = 'excess'; continue; }
    if (t === '--general' || t === '--balanced') { mode = 'general'; continue; }
    if (t === '--moonshot' || t === '--100' || t === '--massive') { scale = 'moonshot'; targetAgents = targetAgents || 100; continue; }
    if (t === '--deep' || t === '--24') { scale = 'deep'; targetAgents = targetAgents || 24; continue; }
    if (t === '--focused') { scale = 'focused'; continue; }
    const msc = /^--scale=(focused|deep|moonshot)$/i.exec(t);
    if (msc) { scale = msc[1].toLowerCase(); continue; }
    const mta = /^--(?:agents|target)=([0-9]{1,3})$/i.exec(t);
    if (mta) {
      targetAgents = Math.max(1, Math.min(SWARM_LIMITS.maxTargetAgents, Number(mta[1])));
      if (targetAgents >= 50) scale = 'moonshot';
      else if (targetAgents >= 12) scale = 'deep';
      continue;
    }
    const mc = /^--(?:coord|coordinator|master)=([a-z0-9 _.-]+)$/i.exec(t);
    if (mc) { coordinatorSeatId = mc[1].trim(); continue; }
    const mm = /^--mode=(excess|general|custom)$/i.exec(t);
    if (mm) { mode = mm[1].toLowerCase(); continue; }
    if (t === '--mode' && i + 1 < tokens.length && /^(excess|general|custom)$/i.test(tokens[i + 1])) {
      mode = tokens[++i].toLowerCase();
      continue;
    }
    if (t === '--room' || t === '--new-room') { createRoom = true; continue; }
    if (t === '--personal' || t === '--all-domains') { includePersonal = true; continue; }
    if (t === '--no-diversity' || t === '--same-provider') { providerDiversity = false; continue; }
    const mn = /^(?:--n|--workers)=([0-9]{1,2})$/i.exec(t);
    if (mn) { workerCount = Math.max(1, Math.min(SWARM_LIMITS.maxWorkersPerSwarm, Number(mn[1]))); continue; }
    if ((t === '-n' || t === '--n' || t === '--workers') && i + 1 < tokens.length && /^[0-9]{1,2}$/.test(tokens[i + 1])) {
      workerCount = Math.max(1, Math.min(SWARM_LIMITS.maxWorkersPerSwarm, Number(tokens[++i])));
      continue;
    }
    const mp = /^--providers?=([a-z0-9,_-]+)$/i.exec(t);
    if (mp) {
      preferredProviders = mp[1].split(',').map(normalizeProviderKey).filter(Boolean);
      continue;
    }
    const ms = /^--seats?=([a-z0-9, _.-]+)$/i.exec(t);
    if (ms) {
      pinnedSeatIds = ms[1].split(',').map((s) => s.trim()).filter(Boolean);
      continue;
    }
    goalTokens.push(t);
  }

  return {
    isSwarm: true,
    openOnly: false,
    autoStart,
    mode,
    scale,
    targetAgents,
    coordinatorSeatId,
    workerCount,
    createRoom,
    providerDiversity,
    includePersonal,
    preferredProviders,
    pinnedSeatIds,
    goal: goalTokens.join(' ').trim(),
  };
}

export function resolveDefaultCoordinatorSeat(store, { explicit = null, viewer = null, fallbackSeatId = null } = {}) {
  const snapSeats = (store?.snapshot?.().seats || []).filter((s) => s && s.enabled && !s.staffmor && !s.sharedOnly);
  if (explicit) {
    const q = String(explicit).trim().toLowerCase();
    const hit = snapSeats.find((s) => s.id === explicit || String(s.name || '').toLowerCase() === q);
    if (hit) return hit;
  }
  if (viewer?.seatId) {
    const caller = snapSeats.find((s) => s.id === viewer.seatId);
    if (caller) return caller;
  }
  const byJob = snapSeats.find((s) => /\bswarm\s*master\b/i.test(String(s.job || '')));
  if (byJob) return byJob;
  const trace = snapSeats.find((s) => /^trace$/i.test(String(s.name || '').trim()));
  if (trace) return trace;
  const lead = snapSeats.find((s) => /\b(coo|lead|coordinator|orchestrator)\b/i.test(String(s.job || '')));
  if (lead) return lead;
  if (fallbackSeatId) {
    const fb = snapSeats.find((s) => s.id === fallbackSeatId);
    if (fb) return fb;
  }
  return snapSeats[0] || null;
}

export function planSwarmAllocation(ranked, options = {}) {
  const scale = ['focused', 'deep', 'moonshot'].includes(options.scale) ? options.scale : 'focused';
  const scaleSpec = SWARM_SCALES[scale] || SWARM_SCALES.focused;
  const providerDiversity = options.providerDiversity !== false;
  const crossModelMatrix = options.crossModelMatrix !== false;
  const pinnedSeatIds = Array.isArray(options.pinnedSeatIds) ? options.pinnedSeatIds : [];
  const excludeSeatIds = Array.isArray(options.excludeSeatIds) ? options.excludeSeatIds : [];

  const eligiblePool = (Array.isArray(ranked) ? ranked : []).filter((r) => r.eligible);
  let targetAgents = Number(options.targetAgents || 0);
  let squadCount = Number(options.workerCount || options.count || 0);

  if (scale === 'focused') {
    squadCount = Math.max(1, Math.min(SWARM_LIMITS.maxWorkersPerSwarm, squadCount || pinnedSeatIds.length || SWARM_LIMITS.defaultWorkers));
    targetAgents = Math.max(squadCount, Math.min(SWARM_LIMITS.maxTargetAgents, targetAgents || squadCount));
  } else {
    targetAgents = Math.max(
      scale === 'moonshot' ? 30 : 8,
      Math.min(SWARM_LIMITS.maxTargetAgents, targetAgents || scaleSpec.defaultTarget),
    );
    const distinctBuckets = new Set(eligiblePool.map((r) => r.accountId || r.seatId)).size;
    const desiredSquads = scale === 'moonshot'
      ? Math.max(distinctBuckets, Math.min(eligiblePool.length, Math.max(6, Math.ceil(targetAgents / 14))))
      : Math.max(Math.min(distinctBuckets, 6), Math.min(eligiblePool.length, Math.max(4, Math.ceil(targetAgents / 6))));
    squadCount = Math.max(
      1,
      Math.min(
        SWARM_LIMITS.maxWorkersPerSwarm,
        pinnedSeatIds.length ? Math.max(pinnedSeatIds.length, squadCount || 0) : (squadCount || desiredSquads),
      ),
    );
  }

  const selected = selectSeatsForSwarm(ranked, {
    count: squadCount,
    providerDiversity,
    pinnedSeatIds,
    excludeSeatIds,
  });

  if (!selected.length) {
    return { scale, targetAgents: 0, squadCount: 0, squads: [], modelMix: {} };
  }

  const weights = selected.map((r) => {
    const rem = r.effectiveRemainingPct ?? r.remainingPct ?? 55;
    const surplusBoost = r.pacingStatus === 'use-it' ? 1.35 : r.pacingStatus === 'use-it-5h' ? 1.2 : r.pacingStatus === 'spare' ? 1.15 : 1.0;
    const fanoutCap = r.provider === 'gemini' ? 1.25 : r.provider === 'claude' ? 1.2 : r.provider === 'gpt' ? 1.0 : 0.9;
    return Math.max(15, rem) * surplusBoost * fanoutCap;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  const budgets = selected.map((_, idx) => {
    if (scale === 'focused' && targetAgents <= selected.length) return 1;
    return Math.max(1, Math.min(SWARM_LIMITS.maxSubagentsPerWorker, Math.round((weights[idx] / totalWeight) * targetAgents)));
  });

  let sumB = budgets.reduce((a, b) => a + b, 0);
  let guard = 0;
  while (sumB < targetAgents && guard++ < 200) {
    const idx = budgets.findIndex((b, i) => b < SWARM_LIMITS.maxSubagentsPerWorker && i === (guard - 1) % budgets.length);
    const pick = idx >= 0 ? idx : budgets.findIndex((b) => b < SWARM_LIMITS.maxSubagentsPerWorker);
    if (pick < 0) break;
    budgets[pick]++;
    sumB++;
  }
  while (sumB > targetAgents && targetAgents >= selected.length && guard++ < 400) {
    let maxIdx = -1;
    for (let i = 0; i < budgets.length; i++) {
      if (budgets[i] > 1 && (maxIdx < 0 || budgets[i] > budgets[maxIdx])) maxIdx = i;
    }
    if (maxIdx < 0) break;
    budgets[maxIdx]--;
    sumB--;
  }

  const optSlices = Array.isArray(options.slices) ? options.slices : [];
  const squads = selected.map((r, i) => ({
    ...r,
    subagentBudget: budgets[i],
    squadRole: 'explorer',
    pairedWithIndex: null,
  }));

  if (crossModelMatrix && squads.length >= 2) {
    const rolePattern = squads.length === 2
      ? ['explorer', 'critic']
      : squads.length === 3
        ? ['explorer', 'critic', 'verifier']
        : ['explorer', 'explorer', 'critic', 'verifier', 'scout'];

    for (let i = 0; i < squads.length; i++) {
      squads[i].squadRole = rolePattern[i % rolePattern.length];
    }
  }

  for (let i = 0; i < squads.length; i++) {
    const sl = optSlices[i];
    const explicitRole = sl && typeof sl === 'object'
      ? String(sl.squadRole || sl.squad_role || sl.role || '').trim().toLowerCase()
      : '';
    if (VALID_SQUAD_ROLES.has(explicitRole)) {
      squads[i].squadRole = explicitRole;
    }
  }

  const pairCounts = new Map();
  for (let i = 0; i < squads.length; i++) {
    const sl = optSlices[i];
    const rawPair = sl && typeof sl === 'object'
      ? (sl.pairedWithSeat ?? sl.paired_with_seat ?? sl.pairedWith ?? sl.paired_with ?? null)
      : null;
    if (rawPair == null || String(rawPair).trim() === '') continue;
    const token = String(rawPair).trim().toLowerCase();
    let targetIdx = -1;
    if (/^[0-9]+$/.test(token)) {
      const n = Number(token);
      if (n >= 0 && n < squads.length && n !== i) targetIdx = n;
    }
    if (targetIdx < 0) {
      targetIdx = squads.findIndex(
        (s, idx) => idx !== i && (String(s.seatId || '').toLowerCase() === token || String(s.seatName || '').toLowerCase() === token),
      );
    }
    if (targetIdx >= 0) {
      squads[i].pairedWithIndex = targetIdx;
      pairCounts.set(targetIdx, (pairCounts.get(targetIdx) || 0) + 1);
    }
  }

  if (crossModelMatrix && squads.length >= 2) {
    const explorerIdxs = squads.map((s, idx) => (s.squadRole === 'explorer' ? idx : -1)).filter((x) => x >= 0);
    let pairCursor = 0;
    for (let i = 0; i < squads.length; i++) {
      const sq = squads[i];
      if (sq.pairedWithIndex != null) continue;
      if (sq.squadRole !== 'critic' && sq.squadRole !== 'verifier') continue;
      const diffExplorers = explorerIdxs.filter((ei) => ei !== i && squads[ei].provider !== sq.provider);
      const candidates = diffExplorers.length ? diffExplorers : explorerIdxs.filter((ei) => ei !== i);
      if (!candidates.length) continue;
      let best = candidates[0];
      let bestCount = Infinity;
      for (let k = 0; k < candidates.length; k++) {
        const ei = candidates[(pairCursor + k) % candidates.length];
        const c = pairCounts.get(ei) || 0;
        if (c < bestCount) {
          bestCount = c;
          best = ei;
        }
      }
      sq.pairedWithIndex = best;
      pairCounts.set(best, (pairCounts.get(best) || 0) + 1);
      pairCursor++;
    }
  }

  const modelMix = {};
  for (const sq of squads) {
    const k = sq.provider || 'other';
    if (!modelMix[k]) modelMix[k] = { provider: k, label: sq.providerLabel || k, squads: 0, agents: 0 };
    modelMix[k].squads += 1;
    modelMix[k].agents += sq.subagentBudget;
  }

  return {
    scale,
    targetAgents: budgets.reduce((a, b) => a + b, 0),
    squadCount: squads.length,
    squads,
    modelMix,
  };
}

function defaultSlicesForCount(goal, count) {
  const templates = [
    { title: 'Core Investigation & Solution', angle: 'Own the primary analysis, concrete plan, or direct implementation for the goal.' },
    { title: 'Verification, Edge Cases & Counter-Check', angle: 'Independently audit assumptions, edge cases, failure modes, and verify claims against real files or data.' },
    { title: 'Alternatives, Polish & UX/Quality', angle: 'Explore high-leverage improvements, alternative approaches, and crisp presentation/usability.' },
    { title: 'Integration, Tests & Risk Audit', angle: 'Focus on integration boundaries, automated verification, security/privacy, and deployment safety.' },
    { title: 'Deep Research & Supporting Evidence', angle: 'Gather concrete external or codebase evidence, benchmarks, and references to strengthen the final output.' },
    { title: 'Synthesis Prep & Action Plan', angle: 'Distill findings into concrete prioritized steps, tradeoffs, and clear recommendations.' },
  ];
  const out = [];
  for (let i = 0; i < count; i++) {
    const tpl = templates[i % templates.length];
    out.push({
      title: tpl.title,
      brief: `${tpl.angle}\nGoal: ${goal}`,
    });
  }
  return out;
}

function deriveSwarmTitle(goal, explicitTitle) {
  const t = String(explicitTitle || '').trim();
  if (t) return t.slice(0, SWARM_LIMITS.maxTitleChars);
  const clean = String(goal || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= 56) return clean || 'Staffmor Swarm';
  return clean.slice(0, 55).trimEnd() + '…';
}

function slugifyRoomName(title) {
  const base = String(title || 'run')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 26) || 'run';
  return `swarm-${base}`;
}

function resolveSwarmRoom(store, { channelId, createRoom, title, viewer }) {
  const snap = store.snapshot();
  if (createRoom) {
    const baseName = slugifyRoomName(title);
    let name = baseName;
    let suffix = 2;
    while (snap.channels.some((c) => c.kind === 'room' && String(c.name || '').toLowerCase() === name)) {
      name = `${baseName.slice(0, 22)}-${suffix++}`;
    }
    const room = store.addChannel({ name, purpose: `Staffmor Swarm: ${title}`.slice(0, 140) });
    return room;
  }
  if (channelId) {
    const ch = store.channel(channelId);
    if (ch && ch.kind === 'room') {
      if (!viewer || store.visible(viewer, ch)) return ch;
    }
  }
  const rooms = snap.channels.filter((c) => c.kind === 'room' && (!viewer || store.visible(viewer, store.channel(c.id))));
  const general = rooms.find((c) => String(c.name || '').toLowerCase() === 'general');
  if (general) return general;
  if (rooms[0]) return rooms[0];
  return store.addChannel({ name: slugifyRoomName(title), purpose: `Staffmor Swarm: ${title}`.slice(0, 140) });
}

function postSwarmMessage(store, { channelId, text, replyTo = null, recipientSeatIds = [], viewer = null, onMessage = null }) {
  const isSeat = Boolean(viewer && viewer.seatId);
  const clientId = `swm-${Date.now()}-${randomBytes(6).toString('hex')}`;
  const resolvedRecipients = recipientSeatIds.length
    ? recipientSeatIds.map((id) => ({ kind: 'seat', id }))
    : null;
  const out = store.post({
    channelId,
    clientId,
    text,
    replyTo,
    via: isSeat ? 'other' : null,
    speakerSeatId: isSeat ? viewer.seatId : null,
    resolvedRecipients,
    viewer,
  });
  if (out?.message && !out.replayed && typeof onMessage === 'function') {
    try { onMessage(channelId, out.message); } catch {}
  }
  return out?.message || null;
}

function recordEvent(store, swarmId, kind, actor, summary, payload = {}) {
  store.db.prepare(
    `INSERT INTO swarm_events (id, swarm_id, kind, actor, summary, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(newId('swe'), swarmId, kind, actor || '', summary || '', JSON.stringify(payload || {}), nowIso());
}

function serializeSubagent(row) {
  return {
    id: row.id,
    swarmId: row.swarm_id,
    workerId: row.worker_id,
    label: row.label,
    angle: row.angle || '',
    modelLabel: row.model_label || '',
    status: row.status,
    findingSummary: row.finding_summary || '',
    confidence: row.confidence == null ? null : Number(row.confidence),
    evidenceRef: row.evidence_ref || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function serializeFinding(row) {
  const corroboratedBy = safeJsonParse(row.corroborated_by_json, []);
  const challengedBy = safeJsonParse(row.challenged_by_json, []);
  const distinctModels = new Set([row.provider, ...corroboratedBy.map((c) => c.provider)].filter(Boolean));
  return {
    id: row.id,
    swarmId: row.swarm_id,
    workerId: row.worker_id || null,
    subagentId: row.subagent_id || null,
    seatName: row.seat_name || '',
    provider: row.provider || 'other',
    modelLabel: row.model_label || row.provider || 'Agent',
    kind: row.kind || 'evidence',
    title: row.title,
    detail: row.detail || '',
    confidence: row.confidence == null ? null : Number(row.confidence),
    corroboratedBy,
    challengedBy,
    crossModelConfirmed: distinctModels.size >= 2,
    confirmingModels: [...distinctModels],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isWorkerWaiting(row) {
  return Boolean(row && (row.status === 'assigned' || row.status === 'working') && (row.waiting_since || row.waiting_reason || row.resume_event));
}

function normalizeWorkerStatus(raw, { defaultStatus = null } = {}) {
  if (raw == null || String(raw).trim() === '') return defaultStatus;
  const s = String(raw).trim().toLowerCase();
  if (s === 'waiting' || s === 'waiting-on-input' || s === 'waiting_on_input') return 'waiting';
  if (['assigned', 'working', 'done', 'failed'].includes(s)) return s;
  throw new InputError(`Unsupported swarm worker status "${raw}". Use assigned, working, waiting, done, or failed.`, {
    status: 400,
    code: 'INVALID_WORKER_STATUS',
  });
}

function serializeWorker(row, subagents = []) {
  const saActive = subagents.length
    ? subagents.filter((s) => s.status === 'running' || s.status === 'queued').length
    : Number(row.subagents_active || 0);
  const saDone = subagents.length
    ? subagents.filter((s) => s.status === 'done').length
    : Number(row.subagents_done || 0);
  const waiting = isWorkerWaiting(row);
  return {
    id: row.id,
    swarmId: row.swarm_id,
    seatId: row.seat_id,
    seatName: row.seat_name,
    role: row.role,
    squadRole: row.squad_role || 'explorer',
    pairedWithWorkerId: row.paired_with_worker_id || null,
    subagentBudget: Math.max(1, Number(row.subagent_budget || 1)),
    subagentsActive: saActive,
    subagentsDone: saDone,
    subagents,
    platform: row.platform,
    accountId: row.account_id,
    accountLabel: row.account_label,
    sliceTitle: row.slice_title,
    brief: row.brief,
    status: waiting ? 'waiting' : row.status,
    waitingReason: waiting ? (row.waiting_reason || '') : '',
    resumeEvent: waiting ? (row.resume_event || '') : '',
    waitingSince: waiting ? (row.waiting_since || null) : null,
    headroomScore: Number(row.headroom_score || 0),
    remainingPct: row.remaining_pct == null ? null : Number(row.remaining_pct),
    resetText: row.reset_text || '',
    pacingStatus: row.pacing_status || '',
    assignmentMessageId: row.assignment_message_id || null,
    lastMessageId: row.last_message_id || null,
    lastUpdateAt: row.last_update_at || null,
    lastHeartbeatAt: row.last_heartbeat_at || null,
    currentFocus: row.current_focus || '',
    localComputeProcs: Number(row.local_compute_procs || 0),
    manifestOk: row.manifest_ok || '',
    negControlCaught: Boolean(row.neg_control_caught),
    checksPassed: Number(row.checks_passed || 0),
    quietWarnedAt: row.quiet_warned_at || null,
    quietEscalatedAt: row.quiet_escalated_at || null,
    resultSummary: row.result_summary || '',
    failoverFromWorkerId: row.failover_from_worker_id || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function serializeSwarm(store, row, { includeEvents = false, includeMessages = false } = {}) {
  if (!row) return null;
  const subRows = store.db.prepare(
    `SELECT * FROM swarm_subagents WHERE swarm_id = ? ORDER BY created_at ASC`,
  ).all(row.id).map(serializeSubagent);
  const subsByWorker = new Map();
  for (const sa of subRows) {
    if (!subsByWorker.has(sa.workerId)) subsByWorker.set(sa.workerId, []);
    subsByWorker.get(sa.workerId).push(sa);
  }

  const workers = store.db.prepare(
    `SELECT * FROM swarm_workers WHERE swarm_id = ? ORDER BY created_at ASC`,
  ).all(row.id).map((w) => serializeWorker(w, subsByWorker.get(w.id) || []));

  const findings = store.db.prepare(
    `SELECT * FROM swarm_findings WHERE swarm_id = ? ORDER BY created_at DESC LIMIT 80`,
  ).all(row.id).map(serializeFinding);

  const childBranches = store.db.prepare(
    `SELECT id, title, status, wave_number, depth, target_agents, created_at FROM swarms WHERE parent_swarm_id = ? ORDER BY created_at ASC`,
  ).all(row.id).map((c) => ({
    id: c.id,
    title: c.title,
    status: c.status,
    waveNumber: Number(c.wave_number || 2),
    depth: Number(c.depth || 1),
    targetAgents: Number(c.target_agents || 3),
    createdAt: c.created_at,
  }));

  const activeWorkers = workers.filter((w) => w.status !== 'reassigned' && w.status !== 'removed');
  const doneCount = activeWorkers.filter((w) => w.status === 'done').length;
  const workingCount = activeWorkers.filter((w) => w.status === 'working').length;
  const waitingCount = activeWorkers.filter((w) => w.status === 'waiting').length;
  const assignedCount = activeWorkers.filter((w) => w.status === 'assigned').length;
  const failedCount = activeWorkers.filter((w) => w.status === 'failed').length;

  const totalBudget = activeWorkers.reduce((sum, w) => sum + w.subagentBudget, 0);
  const totalSubActive = activeWorkers.reduce((sum, w) => sum + w.subagentsActive, 0);
  const totalSubDone = activeWorkers.reduce((sum, w) => sum + w.subagentsDone, 0);
  const effectiveDone = activeWorkers.reduce((sum, w) => {
    if (w.status === 'done') return sum + Math.max(w.subagentBudget, w.subagentsDone);
    return sum + w.subagentsDone;
  }, 0);
  const effectiveActive = activeWorkers.reduce((sum, w) => {
    if (w.status === 'done' || w.status === 'failed' || w.status === 'waiting') return sum;
    return sum + Math.max(1, w.subagentsActive || (w.status === 'working' ? Math.max(1, Math.round(w.subagentBudget * 0.5)) : 1));
  }, 0);

  const modelBreakdown = {};
  for (const w of activeWorkers) {
    const k = w.platform || 'other';
    if (!modelBreakdown[k]) modelBreakdown[k] = { provider: k, squads: 0, agents: 0, done: 0 };
    modelBreakdown[k].squads += 1;
    modelBreakdown[k].agents += w.subagentBudget;
    modelBreakdown[k].done += w.status === 'done' ? w.subagentBudget : w.subagentsDone;
  }

  const crossModelConfirmedCount = findings.filter((f) => f.crossModelConfirmed).length;
  const challengeCount = findings.filter((f) => f.kind === 'challenge' || f.challengedBy.length > 0).length;
  const frontierCount = findings.filter((f) => f.kind === 'frontier').length;

  const out = {
    id: row.id,
    title: row.title,
    goal: row.goal,
    mode: row.mode,
    scale: row.scale || 'focused',
    targetAgents: Math.max(activeWorkers.length, Number(row.target_agents || totalBudget || activeWorkers.length)),
    parentSwarmId: row.parent_swarm_id || null,
    rootSwarmId: row.root_swarm_id || row.id,
    waveNumber: Number(row.wave_number || 1),
    depth: Number(row.depth || 0),
    crossModelMatrix: row.cross_model_matrix !== 0,
    workloadClass: row.workload_class || 'api-research',
    maxLocalComputeProcs: Number(row.max_local_compute_procs || 0),
    requireVerification: Boolean(row.require_verification),
    verificationStatus: row.verification_status || 'pending',
    manifestSha256: row.manifest_sha256 || '',
    artifactDir: row.artifact_dir || '',
    readOnly: row.read_only !== 0,
    status: row.status,
    channelId: row.channel_id,
    channelName: row.channel_name,
    rootMessageId: row.root_message_id || null,
    coordinatorSeatId: row.coordinator_seat_id || null,
    coordinatorName: row.coordinator_name || '',
    createdByKind: row.created_by_kind,
    createdBySeatId: row.created_by_seat_id || null,
    createdByName: row.created_by_name,
    maxWorkers: Number(row.max_workers || 3),
    providerDiversity: Boolean(row.provider_diversity),
    includePersonal: Boolean(row.include_personal),
    preferredProviders: safeJsonParse(row.preferred_providers_json, []),
    excludedSeatIds: safeJsonParse(row.excluded_seat_ids_json, []),
    synthesisText: row.synthesis_text || '',
    synthesisMessageId: row.synthesis_message_id || null,
    usageSummary: safeJsonParse(row.usage_snapshot_json, {}),
    counts: {
      total: activeWorkers.length,
      done: doneCount,
      working: workingCount,
      waiting: waitingCount,
      assigned: assignedCount,
      failed: failedCount,
    },
    metrics: {
      squadLeads: activeWorkers.length,
      targetAgents: Math.max(totalBudget, Number(row.target_agents || activeWorkers.length)),
      effectiveActive,
      effectiveDone,
      subagentsTracked: subRows.length,
      subagentsActive: totalSubActive,
      subagentsDone: totalSubDone,
      modelFamilies: Object.keys(modelBreakdown).length,
      modelBreakdown,
      findingsCount: findings.length,
      crossModelConfirmedCount,
      challengeCount,
      frontierCount,
      childBranchesCount: childBranches.length,
      localComputeProcsActive: activeWorkers.reduce((s, w) => s + Number(w.localComputeProcs || 0), 0),
      maxLocalComputeProcs: Number(row.max_local_compute_procs || 0),
    },
    workers,
    findings,
    childBranches,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at || null,
  };

  if (includeEvents) {
    out.events = store.db.prepare(
      `SELECT * FROM swarm_events WHERE swarm_id = ? ORDER BY created_at DESC LIMIT 40`,
    ).all(row.id).map((e) => ({
      id: e.id,
      kind: e.kind,
      actor: e.actor,
      summary: e.summary,
      payload: safeJsonParse(e.payload_json, {}),
      createdAt: e.created_at,
    }));
  }

  if (includeMessages && row.root_message_id) {
    try {
      const msgs = store.db.prepare(
        `SELECT id, author, speaker_seat_id, text, kind, created_at FROM messages
         WHERE channel_id = ? AND (id = ? OR reply_to = ?)
         ORDER BY seq ASC LIMIT 80`,
      ).all(row.channel_id, row.root_message_id, row.root_message_id);
      const seatNames = new Map(store.snapshot().seats.map((s) => [s.id, s.name]));
      out.messages = msgs.map((m) => ({
        id: m.id,
        author: m.author,
        speakerSeatId: m.speaker_seat_id || null,
        speakerName: m.speaker_seat_id ? (seatNames.get(m.speaker_seat_id) || 'Seat') : (m.author === 'owner' ? 'Owner' : 'Staffmor'),
        text: m.text,
        kind: m.kind || 'message',
        createdAt: m.created_at,
      }));
    } catch {
      out.messages = [];
    }
  }

  return out;
}

export function listSwarms(store, { status = null, limit = 25 } = {}) {
  ensureSwarmsTables(store);
  const lim = Math.max(1, Math.min(SWARM_LIMITS.maxSwarmsListed, Number(limit) || 25));
  const rows = status && ['running', 'synthesizing', 'done', 'stopped'].includes(status)
    ? store.db.prepare(`SELECT * FROM swarms WHERE status = ? ORDER BY updated_at DESC LIMIT ?`).all(status, lim)
    : store.db.prepare(`SELECT * FROM swarms ORDER BY CASE status WHEN 'running' THEN 0 WHEN 'synthesizing' THEN 1 ELSE 2 END, updated_at DESC LIMIT ?`).all(lim);
  return rows.map((r) => serializeSwarm(store, r));
}

export function getSwarm(store, swarmId, { includeEvents = true, includeMessages = true } = {}) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });
  return serializeSwarm(store, row, { includeEvents, includeMessages });
}

const ROLE_LABELS = Object.freeze({
  explorer: 'Explorer Squad Lead',
  critic: 'Adversarial Critic & Red-Team Lead',
  verifier: 'Deep Verifier & Evidence Lead',
  scout: 'Frontier & Contrarian Scout',
  synthesizer: 'Synthesis Lead',
  specialist: 'Specialist Squad Lead',
});

function nativeFanoutHint(provider, budget) {
  if (budget <= 1) return '';
  if (provider === 'gemini') return `Fan out ~${budget} parallel sub-agents using \`invoke_subagent\` / \`run_workflow\` (flash/inherit) across independent sub-questions.`;
  if (provider === 'claude') return `Fan out ~${budget} parallel sub-agents (Agent tool / parallel CLI workers) across independent sub-questions.`;
  if (provider === 'gpt') return `Cover ~${budget} parallel independent verification/critique checks across your slice.`;
  if (provider === 'customcli') return `Cover ~${budget} parallel exploratory & contrarian angles across your slice.`;
  return `Fan out ~${budget} parallel sub-investigations across independent angles.`;
}

const DEFAULT_SHARED_SWARMS_PARENT = '<workspace-root>';

export function resolveDefaultSwarmArtifactDir(swarmId, { explicit = '', parentArtifactDir = '' } = {}) {
  const cleanExplicit = String(explicit || '').trim().slice(0, 300);
  if (cleanExplicit) return cleanExplicit;
  const id = String(swarmId || '').trim();
  if (!id) return '';
  const envRoot = String(process.env.STAFFMOR_SWARM_ARTIFACTS_DIR || '').trim();
  if (envRoot) return path.join(envRoot, id) + '/';
  const cleanParent = String(parentArtifactDir || '').trim().replace(/\/+$/, '');
  if (cleanParent) {
    const parentBase = path.basename(cleanParent);
    if (/^swm_[a-z0-9]+$/i.test(parentBase)) {
      return path.join(path.dirname(cleanParent), id) + '/';
    }
    return path.join(cleanParent, id) + '/';
  }
  try {
    if (fs.existsSync(DEFAULT_SHARED_SWARMS_PARENT)) {
      return path.join(DEFAULT_SHARED_SWARMS_PARENT, 'swarms', id) + '/';
    }
  } catch {}
  return '';
}

function formatWorkerBriefMessage({ swarmId, swarmTitle, mode, scale, workloadClass, maxLocalComputeProcs, artifactDir = '', waveNumber, index, total, seatName, rankedSeat, squadRole, pairedWithSeatName, pairedWithProvider, subagentBudget, sliceTitle, brief, coordinatorName }) {
  const quotaNote = rankedSeat?.remainingPct != null
    ? `${rankedSeat.remainingPct}% ${rankedSeat.pacingStatus === 'use-it-5h' ? '5h' : 'quota'} left${rankedSeat.resetText ? ` · resets in ${rankedSeat.resetText}` : ''} (${rankedSeat.accountLabel})`
    : `${rankedSeat?.providerLabel || 'Available'} headroom`;
  const roleLabel = ROLE_LABELS[squadRole] || 'Squad Lead';
  const lines = [
    `@${seatName} — **${roleLabel} (${index}/${total}${waveNumber > 1 ? ` · Wave ${waveNumber}` : ''})** · ${sliceTitle}`,
    `Swarm: \`${swarmId}\` (${swarmTitle}) · Scale: **${scale}** · Workload: **${workloadClass || 'api-research'}** · Budget: **${subagentBudget} agent${subagentBudget === 1 ? '' : 's'}** · Drafted on: ${quotaNote}`,
  ];
  if (artifactDir) {
    lines.push(`**Shared Artifact Root:** \`${artifactDir}\` (all providers write here — never \`~/.gemini\`).`);
  }
  if (workloadClass === 'local-compute' || workloadClass === 'mixed') {
    lines.push(`**Host Compute Ceiling:** Keep local CPU/RAM compute processes to **≤1 concurrent proc** for your squad (fleet cap: ${maxLocalComputeProcs || 4}); use API sub-agents for research/audit parallelism.`);
  }
  if (pairedWithSeatName) {
    lines.push(`**Cross-Model Pairing:** Independently challenge & cross-verify **${pairedWithSeatName}** (${pairedWithProvider || 'other model family'}) — expose blind spots, confirm convergent breakthroughs, and surface real disagreements.`);
  }
  lines.push('', brief);
  const fanHint = nativeFanoutHint(rankedSeat?.provider, subagentBudget);
  if (fanHint) {
    lines.push('', `**Fan-out guidance:** ${fanHint}`);
  }
  lines.push(
    '',
    `Stream depth into the Swarm Observatory as you go:`,
    `- Heartbeat (keeps watchdog happy without chat noise): \`<seat>_office(action="swarm", args={"cmd":"heartbeat","id":"${swarmId}","focus":"3-6 word current step","subagentsActive":4,"subagentsDone":2})\``,
    `- Sub-agents: \`<seat>_office(action="swarm", args={"cmd":"subagent","id":"${swarmId}","subagents":[{"label":"...","status":"running|done","summary":"..."}]})\``,
    `- Structured findings / cross-model checks: \`<seat>_office(action="swarm", args={"cmd":"finding","id":"${swarmId}","kind":"breakthrough|evidence|challenge|frontier","title":"...","detail":"..."})\``,
    `- Spawn a Wave ${waveNumber + 1} child branch on a hot frontier: \`<seat>_office(action="swarm", args={"cmd":"branch","id":"${swarmId}","goal":"...","scale":"deep"})\``,
    `- Final deliverable: reply in this thread with \`phase="final"\`${coordinatorName ? ` (Swarm Master: @${coordinatorName})` : ''} or call \`<seat>_office(action="swarm", args={"cmd":"report","id":"${swarmId}","status":"done","summary":"..."})\`.`,
  );
  return lines.join('\n');
}

export function createSwarm(store, input = {}, { usageSnapshot = null, viewer = null, onMessage = null } = {}) {
  ensureSwarmsTables(store);
  const goal = String(input.goal || '').trim();
  if (!goal) throw new InputError('Provide a goal for the swarm.', { status: 422, code: 'SWARM_GOAL_REQUIRED' });
  if (goal.length > SWARM_LIMITS.maxGoalChars) {
    throw new InputError(`Swarm goal must be ${SWARM_LIMITS.maxGoalChars} characters or fewer.`, { status: 422, code: 'SWARM_GOAL_TOO_LONG' });
  }

  const mode = ['excess', 'general', 'custom'].includes(input.mode) ? input.mode : 'excess';
  const scale = ['focused', 'deep', 'moonshot'].includes(input.scale) ? input.scale : (Number(input.targetAgents || 0) >= 50 ? 'moonshot' : Number(input.targetAgents || 0) >= 12 ? 'deep' : 'focused');
  const workloadClass = ['api-research', 'mixed', 'local-compute'].includes(input.workloadClass) ? input.workloadClass : 'api-research';
  const maxLocalComputeProcs = workloadClass === 'local-compute'
    ? Math.max(1, Math.min(8, Number(input.maxLocalComputeProcs || 4)))
    : workloadClass === 'mixed'
      ? Math.max(1, Math.min(6, Number(input.maxLocalComputeProcs || 3)))
      : 0;
  const requireVerification = input.requireVerification != null ? Boolean(input.requireVerification) : (scale === 'deep' || scale === 'moonshot');
  const explicitArtifactDir = String(input.artifactDir || '').trim().slice(0, 300);
  const parentArtifactDir = String(input.parentArtifactDir || '').trim().slice(0, 300);
  const readOnly = input.readOnly !== false;
  const title = deriveSwarmTitle(goal, input.title);
  const providerDiversity = input.providerDiversity !== false;
  const crossModelMatrix = input.crossModelMatrix !== false;
  const includePersonal = Boolean(input.includePersonal);
  const includeProtected = Boolean(input.includeProtected);
  const allowThrottled = Boolean(input.allowThrottled);
  const preferredProviders = (Array.isArray(input.preferredProviders) ? input.preferredProviders : [])
    .map(normalizeProviderKey)
    .filter(Boolean);
  const excludeProviders = (Array.isArray(input.excludeProviders) ? input.excludeProviders : [])
    .map(normalizeProviderKey)
    .filter(Boolean);
  const excludeAccounts = (Array.isArray(input.excludeAccounts) ? input.excludeAccounts : []).map((s) => String(s || '').trim()).filter(Boolean);
  const excludedSeatIds = Array.isArray(input.excludedSeatIds) ? input.excludedSeatIds.map(String) : [];
  const pinnedSeatIds = Array.isArray(input.seatIds || input.seats || input.pinnedSeatIds) ? (input.seatIds || input.seats || input.pinnedSeatIds).map(String) : [];
  const parentSwarmId = input.parentSwarmId ? String(input.parentSwarmId) : null;
  const waveNumber = Math.max(1, Number(input.waveNumber || 1));
  const depth = Math.max(0, Math.min(SWARM_LIMITS.maxBranchDepth, Number(input.depth || 0)));

  const rawSlices = Array.isArray(input.tasks || input.slices) ? (input.tasks || input.slices) : [];
  const cleanSlices = rawSlices
    .map((s, i) => {
      if (typeof s === 'string' && s.trim()) {
        return { title: `Slice ${i + 1}`, brief: s.trim().slice(0, SWARM_LIMITS.maxBriefChars), squadRole: null, pairedWithSeat: null };
      }
      if (s && typeof s === 'object' && String(s.brief || s.task || s.title || '').trim()) {
        const rawRole = String(s.squadRole || s.squad_role || s.role || '').trim().toLowerCase();
        const squadRole = VALID_SQUAD_ROLES.has(rawRole) ? rawRole : null;
        const rawPair = s.pairedWithSeat ?? s.paired_with_seat ?? s.pairedWith ?? s.paired_with ?? null;
        const pairedWithSeat = rawPair != null && String(rawPair).trim() ? String(rawPair).trim() : null;
        return {
          title: String(s.title || `Slice ${i + 1}`).trim().slice(0, 100),
          brief: String(s.brief || s.task || s.title).trim().slice(0, SWARM_LIMITS.maxBriefChars),
          squadRole,
          pairedWithSeat,
        };
      }
      return null;
    })
    .filter(Boolean)
    .slice(0, SWARM_LIMITS.maxWorkersPerSwarm);

  const snapSeats = store.snapshot().seats;
  const coordSeat = resolveDefaultCoordinatorSeat(store, {
    explicit: input.coordinatorSeatId || null,
    viewer,
  });
  const pinnedLower = new Set(pinnedSeatIds.map((s) => String(s).toLowerCase()));
  const coordExplicitlyPinned = coordSeat && (pinnedSeatIds.includes(coordSeat.id) || pinnedLower.has(String(coordSeat.name || '').toLowerCase()));
  const effectiveExcludeIds = coordSeat && !coordExplicitlyPinned
    ? [...new Set([...excludedSeatIds, coordSeat.id])]
    : excludedSeatIds;

  let ranked = rankSeatsForSwarm(store, usageSnapshot, {
    mode,
    scale,
    quick: Boolean(input.quick),
    minResetBufferMinutes: input.minResetBufferMinutes,
    goal,
    includePersonal,
    includeProtected,
    allowThrottled,
    preferredProviders,
    excludeProviders,
    excludeAccounts,
    excludeSeatIds: effectiveExcludeIds,
  });

  if (!ranked.some((r) => r.eligible) && coordSeat && !coordExplicitlyPinned) {
    ranked = rankSeatsForSwarm(store, usageSnapshot, {
      mode,
      scale,
      quick: Boolean(input.quick),
      minResetBufferMinutes: input.minResetBufferMinutes,
      goal,
      includePersonal,
      includeProtected: true,
      allowThrottled,
      preferredProviders,
      excludeProviders,
      excludeAccounts,
      excludeSeatIds: excludedSeatIds,
    });
  }

  const plan = planSwarmAllocation(ranked, {
    scale,
    targetAgents: input.targetAgents || null,
    workerCount: input.workerCount || input.count || cleanSlices.length || null,
    providerDiversity,
    crossModelMatrix,
    pinnedSeatIds,
    excludeSeatIds: effectiveExcludeIds,
    slices: cleanSlices,
  });

  const selected = plan.squads;
  if (!selected.length) {
    throw new InputError('No eligible enabled seats with available quota were found for this swarm. Try enabling general mode or adjusting provider filters.', { status: 409, code: 'NO_ELIGIBLE_SEATS' });
  }

  const finalCoordSeat = coordSeat || resolveDefaultCoordinatorSeat(store, { fallbackSeatId: selected[0]?.seatId || null });

  const room = resolveSwarmRoom(store, {
    channelId: input.channelId || null,
    createRoom: Boolean(input.createRoom),
    title,
    viewer,
  });

  const slices = cleanSlices.length >= selected.length
    ? cleanSlices.slice(0, selected.length)
    : [
        ...cleanSlices,
        ...defaultSlicesForCount(goal, selected.length - cleanSlices.length),
      ];

  const swarmId = newId('swm');
  const artifactDir = resolveDefaultSwarmArtifactDir(swarmId, { explicit: explicitArtifactDir, parentArtifactDir });
  const rootSwarmId = input.rootSwarmId ? String(input.rootSwarmId) : swarmId;
  const createdAt = nowIso();
  const createdByKind = viewer?.seatId ? 'seat' : 'owner';
  const createdBySeat = viewer?.seatId ? snapSeats.find((s) => s.id === viewer.seatId) : null;
  const createdByName = createdBySeat ? createdBySeat.name : 'Owner';

  const modelLabels = Object.values(plan.modelMix).map((m) => `${m.label} (${m.agents})`).join(' · ');
  const rosterLines = selected.map((r, i) => {
    const qStr = r.remainingPct != null
      ? `${r.remainingPct}% left${r.resetText ? ` (resets in ${r.resetText})` : ''}`
      : 'unmetered';
    const roleStr = ROLE_LABELS[r.squadRole] || r.squadRole;
    const budgetStr = r.subagentBudget > 1 ? ` · ×${r.subagentBudget} sub-agents` : '';
    return `${i + 1}. **${r.seatName}** (${r.providerLabel} · ${r.accountLabel} · ${qStr}${budgetStr}) — *${roleStr}* · ${slices[i].title}`;
  });

  const kickoffText = [
    `**Staffmor Swarm Started${waveNumber > 1 ? ` (Wave ${waveNumber} Branch)` : ''}: ${title}** (\`${swarmId}\`)`,
    `Scale: **${plan.targetAgents} effective agent${plan.targetAgents === 1 ? '' : 's'}** (${selected.length} Squad Leads${modelLabels ? ` · ${modelLabels}` : ''}) · Mode: **${mode === 'excess' ? 'Excess-Usage Priority' : mode === 'general' ? 'Best Available Quota' : 'Custom Roster'}** · Workload: **${workloadClass}**${finalCoordSeat ? ` · Swarm Master: ${finalCoordSeat.name}` : ''}${requireVerification ? ' · Blind verification required' : ''}`,
    ...(artifactDir ? [`**Shared Artifact Root:** \`${artifactDir}\``] : []),
    '',
    `**Goal:** ${goal}`,
    '',
    `**Cross-Model Drafted Roster (quota-ranked & complementary):**`,
    ...rosterLines,
    '',
    `Squad assignments are posted below in this thread. Every Squad Lead fans out on its budget, streams heartbeats/sub-agents/cross-model findings into the Swarm Observatory, and can spawn Wave ${waveNumber + 1} child branches on high-value frontiers.`,
  ].join('\n');

  const rootMsg = postSwarmMessage(store, {
    channelId: room.id,
    text: kickoffText,
    replyTo: input.parentRootMessageId || null,
    viewer,
    onMessage,
  });

  const usageSummary = {
    mode: usageSnapshot?.pacing?.mode || 'unknown',
    summaryLine: usageSnapshot?.pacing?.summaryLine || '',
    capturedAt: usageSnapshot?.now || createdAt,
    draftedCount: selected.length,
    targetAgents: plan.targetAgents,
    modelMix: plan.modelMix,
    eligiblePoolCount: ranked.filter((r) => r.eligible).length,
  };

  store.db.prepare(
    `INSERT INTO swarms (
      id, title, goal, mode, scale, target_agents, parent_swarm_id, root_swarm_id, wave_number, depth, cross_model_matrix,
      workload_class, max_local_compute_procs, require_verification, verification_status, artifact_dir, read_only,
      status, channel_id, channel_name, root_message_id,
      coordinator_seat_id, coordinator_name, created_by_kind, created_by_seat_id, created_by_name,
      max_workers, provider_diversity, include_personal, preferred_providers_json, excluded_seat_ids_json,
      usage_snapshot_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    swarmId,
    title,
    goal,
    mode,
    plan.scale,
    plan.targetAgents,
    parentSwarmId,
    rootSwarmId,
    waveNumber,
    depth,
    crossModelMatrix ? 1 : 0,
    workloadClass,
    maxLocalComputeProcs,
    requireVerification ? 1 : 0,
    artifactDir,
    readOnly ? 1 : 0,
    room.id,
    room.name || '',
    rootMsg?.id || null,
    finalCoordSeat?.id || null,
    finalCoordSeat?.name || '',
    createdByKind,
    viewer?.seatId || null,
    createdByName,
    selected.length,
    providerDiversity ? 1 : 0,
    includePersonal ? 1 : 0,
    JSON.stringify(preferredProviders),
    JSON.stringify(excludedSeatIds),
    JSON.stringify(usageSummary),
    createdAt,
    createdAt,
  );

  const workerIds = selected.map(() => newId('sww'));

  for (let i = 0; i < selected.length; i++) {
    const r = selected[i];
    const sl = slices[i];
    const workerId = workerIds[i];
    const pairedIdx = r.pairedWithIndex;
    const pairedWorkerId = pairedIdx != null && workerIds[pairedIdx] ? workerIds[pairedIdx] : null;
    const pairedSeat = pairedIdx != null ? selected[pairedIdx] : null;

    const briefText = formatWorkerBriefMessage({
      swarmId,
      swarmTitle: title,
      mode,
      scale: plan.scale,
      workloadClass,
      maxLocalComputeProcs,
      artifactDir,
      waveNumber,
      index: i + 1,
      total: selected.length,
      seatName: r.seatName,
      rankedSeat: r,
      squadRole: r.squadRole,
      pairedWithSeatName: pairedSeat?.seatName || '',
      pairedWithProvider: pairedSeat?.providerLabel || '',
      subagentBudget: r.subagentBudget,
      sliceTitle: sl.title,
      brief: sl.brief,
      coordinatorName: finalCoordSeat?.name || '',
    });

    const assignMsg = postSwarmMessage(store, {
      channelId: room.id,
      text: briefText,
      replyTo: rootMsg?.id || null,
      recipientSeatIds: [r.seatId],
      viewer,
      onMessage,
    });

    store.db.prepare(
      `INSERT INTO swarm_workers (
        id, swarm_id, seat_id, seat_name, role, squad_role, paired_with_worker_id, subagent_budget,
        platform, account_id, account_label,
        slice_title, brief, status, headroom_score, remaining_pct, reset_text, pacing_status,
        assignment_message_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'worker', ?, ?, ?, ?, ?, ?, ?, ?, 'assigned', ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      workerId,
      swarmId,
      r.seatId,
      r.seatName,
      r.squadRole || 'explorer',
      pairedWorkerId,
      r.subagentBudget || 1,
      r.provider,
      r.accountId,
      r.accountLabel,
      sl.title,
      sl.brief,
      r.score,
      r.remainingPct,
      r.resetText || '',
      r.pacingStatus || '',
      assignMsg?.id || null,
      createdAt,
      createdAt,
    );
  }

  recordEvent(store, swarmId, 'created', createdByName, `Drafted ${selected.length} Squad Leads targeting ${plan.targetAgents} effective agents (${selected.map((s) => s.seatName).join(', ')}) in #${room.name}`, {
    mode,
    scale: plan.scale,
    targetAgents: plan.targetAgents,
    waveNumber,
    parentSwarmId,
    channelId: room.id,
    seats: selected.map((s) => ({ seatId: s.seatId, seatName: s.seatName, squadRole: s.squadRole, subagentBudget: s.subagentBudget, score: s.score, remainingPct: s.remainingPct })),
  });

  return getSwarm(store, swarmId, { includeEvents: true, includeMessages: true });
}

export function addSwarmWorker(store, swarmId, input = {}, { usageSnapshot = null, viewer = null, onMessage = null } = {}) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });
  if (row.status === 'done' || row.status === 'stopped') {
    throw new InputError(`Swarm is already ${row.status}.`, { status: 409, code: 'SWARM_CLOSED' });
  }

  const existing = store.db.prepare(`SELECT * FROM swarm_workers WHERE swarm_id = ?`).all(row.id);
  const activeSeats = existing.filter((w) => w.status !== 'removed' && w.status !== 'reassigned').map((w) => w.seat_id);
  if (activeSeats.length >= SWARM_LIMITS.maxWorkersPerSwarm) {
    throw new InputError(`A swarm can hold up to ${SWARM_LIMITS.maxWorkersPerSwarm} active workers.`, { status: 409, code: 'SWARM_WORKER_LIMIT' });
  }

  const excluded = [...new Set([...safeJsonParse(row.excluded_seat_ids_json, []), ...activeSeats])];
  const ranked = rankSeatsForSwarm(store, usageSnapshot, {
    mode: row.mode,
    goal: input.brief || row.goal,
    includePersonal: Boolean(row.include_personal),
    preferredProviders: safeJsonParse(row.preferred_providers_json, []),
    excludeSeatIds: excluded,
  });

  const pinned = input.seatId || input.seat ? [String(input.seatId || input.seat)] : [];
  const chosen = selectSeatsForSwarm(ranked, {
    count: 1,
    providerDiversity: Boolean(row.provider_diversity),
    pinnedSeatIds: pinned,
    excludeSeatIds: excluded,
  })[0];

  if (!chosen) {
    throw new InputError('No additional eligible seats with available quota are free to join this swarm.', { status: 409, code: 'NO_ELIGIBLE_SEATS' });
  }

  const sliceTitle = String(input.sliceTitle || input.title || `Worker ${activeSeats.length + 1}`).trim().slice(0, 100);
  const brief = String(input.brief || input.task || `Join the swarm and cover any open gap or independent verification for: ${row.goal}`).trim().slice(0, SWARM_LIMITS.maxBriefChars);
  const rawSquadRole = String(input.squadRole || input.squad_role || '').trim().toLowerCase();
  const squadRole = VALID_SQUAD_ROLES.has(rawSquadRole) ? rawSquadRole : 'explorer';
  const workerId = newId('sww');
  const t = nowIso();

  const msgText = formatWorkerBriefMessage({
    swarmId: row.id,
    swarmTitle: row.title,
    mode: row.mode,
    scale: row.scale || 'focused',
    workloadClass: row.workload_class || 'api-research',
    maxLocalComputeProcs: Number(row.max_local_compute_procs || 0),
    waveNumber: Number(row.wave_number || 1),
    index: activeSeats.length + 1,
    total: activeSeats.length + 1,
    seatName: chosen.seatName,
    rankedSeat: chosen,
    squadRole,
    subagentBudget: 1,
    sliceTitle,
    brief,
    coordinatorName: row.coordinator_name || '',
  });

  const assignMsg = postSwarmMessage(store, {
    channelId: row.channel_id,
    text: msgText,
    replyTo: row.root_message_id || null,
    recipientSeatIds: [chosen.seatId],
    viewer,
    onMessage,
  });

  store.db.prepare(
    `INSERT INTO swarm_workers (
      id, swarm_id, seat_id, seat_name, role, squad_role, platform, account_id, account_label,
      slice_title, brief, status, headroom_score, remaining_pct, reset_text, pacing_status,
      assignment_message_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'worker', ?, ?, ?, ?, ?, ?, 'assigned', ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    workerId, row.id, chosen.seatId, chosen.seatName, squadRole, chosen.provider, chosen.accountId, chosen.accountLabel,
    sliceTitle, brief, chosen.score, chosen.remainingPct, chosen.resetText || '', chosen.pacingStatus || '',
    assignMsg?.id || null, t, t,
  );
  store.db.prepare(`UPDATE swarms SET updated_at = ? WHERE id = ?`).run(t, row.id);
  recordEvent(store, row.id, 'worker_added', viewer?.seatId ? (store.seat(viewer.seatId)?.name || 'Seat') : 'Owner', `Added ${chosen.seatName} (${chosen.reasonLine})`, { workerId, seatId: chosen.seatId });

  return { swarm: getSwarm(store, row.id), workerId };
}

export function reportSwarmWorker(store, swarmId, workerIdOrSeat, input = {}, { viewer = null, onMessage = null } = {}) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });

  const workers = store.db.prepare(`SELECT * FROM swarm_workers WHERE swarm_id = ?`).all(row.id);
  const w = workers.find((x) => x.id === workerIdOrSeat || x.seat_id === workerIdOrSeat || x.seat_name.toLowerCase() === String(workerIdOrSeat || '').toLowerCase());
  if (!w) throw new InputError('Swarm worker not found.', { status: 404, code: 'SWARM_WORKER_NOT_FOUND' });

  const nextStatus = normalizeWorkerStatus(input.status, { defaultStatus: 'done' });
  const summary = String(input.summary || input.result || '').trim().slice(0, SWARM_LIMITS.maxSummaryChars);
  const focus = input.focus != null || input.currentFocus != null
    ? String(input.focus ?? input.currentFocus).trim().slice(0, 140)
    : w.current_focus;
  const t = nowIso();
  const enteringWaiting = nextStatus === 'waiting';
  const dbStatus = enteringWaiting ? 'working' : nextStatus;
  const waitingReason = enteringWaiting
    ? String(input.waitingReason || input.reason || input.focus || summary || w.waiting_reason || 'Waiting on upstream input').trim().slice(0, 240)
    : '';
  const resumeEvent = enteringWaiting
    ? String(input.resumeEvent || input.waitingOn || w.resume_event || '').trim().slice(0, 240)
    : '';
  const waitingSince = enteringWaiting ? (w.waiting_since || t) : null;
  const localProcs = input.localComputeProcs != null && Number.isFinite(Number(input.localComputeProcs))
    ? Math.max(0, Math.min(8, Number(input.localComputeProcs)))
    : (enteringWaiting ? 0 : Number(w.local_compute_procs || 0));

  let postedMsg = null;
  if (input.postToThread !== false && summary) {
    postedMsg = postSwarmMessage(store, {
      channelId: row.channel_id,
      text: `**Swarm Update (${w.seat_name} · ${nextStatus.toUpperCase()})** — ${w.slice_title}\n${summary}${enteringWaiting && resumeEvent ? `\n*Resume event:* ${resumeEvent}` : ''}`,
      replyTo: row.root_message_id || null,
      viewer,
      onMessage,
    });
  }

  store.db.prepare(
    `UPDATE swarm_workers SET status = ?, current_focus = ?, local_compute_procs = ?,
     waiting_reason = ?, resume_event = ?, waiting_since = ?,
     quiet_warned_at = NULL, quiet_escalated_at = NULL,
     result_summary = CASE WHEN ? != '' THEN ? ELSE result_summary END,
     last_message_id = COALESCE(?, last_message_id), last_update_at = ?, last_heartbeat_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(dbStatus, focus, localProcs, waitingReason, resumeEvent, waitingSince, summary, summary, postedMsg?.id || input.messageId || null, t, t, t, w.id);
  store.db.prepare(`UPDATE swarms SET updated_at = ? WHERE id = ?`).run(t, row.id);
  recordEvent(
    store,
    row.id,
    nextStatus === 'done' ? 'worker_done' : enteringWaiting ? 'worker_waiting' : 'worker_update',
    w.seat_name,
    enteringWaiting
      ? `${w.seat_name} waiting on input${resumeEvent ? ` (resume: ${resumeEvent})` : ''}`
      : `${w.seat_name} marked ${nextStatus}`,
    { workerId: w.id, status: nextStatus, ...(enteringWaiting ? { waitingReason, resumeEvent } : {}) },
  );

  if (nextStatus === 'done') {
    maybeTriggerAutoSynthesisNudge(store, row.id, { onMessage });
  }
  return getSwarm(store, row.id);
}

export function failoverSwarmWorker(store, swarmId, workerId, input = {}, { usageSnapshot = null, viewer = null, onMessage = null } = {}) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });

  const oldW = store.db.prepare(`SELECT * FROM swarm_workers WHERE swarm_id = ? AND id = ?`).get(row.id, String(workerId || ''));
  if (!oldW) throw new InputError('Swarm worker not found.', { status: 404, code: 'SWARM_WORKER_NOT_FOUND' });

  const allWorkers = store.db.prepare(`SELECT * FROM swarm_workers WHERE swarm_id = ?`).all(row.id);
  const excluded = [...new Set([...safeJsonParse(row.excluded_seat_ids_json, []), ...allWorkers.map((x) => x.seat_id)])];
  const ranked = rankSeatsForSwarm(store, usageSnapshot, {
    mode: row.mode,
    goal: oldW.brief || row.goal,
    includePersonal: Boolean(row.include_personal),
    preferredProviders: safeJsonParse(row.preferred_providers_json, []),
    excludeSeatIds: excluded,
  });

  const diffAccountPool = ranked.filter((r) => r.eligible && r.accountId !== oldW.account_id);
  const replacement = (input.seatId
    ? ranked.find((r) => r.seatId === input.seatId || r.seatName.toLowerCase() === String(input.seatId).toLowerCase())
    : null) || diffAccountPool[0] || ranked.find((r) => r.eligible);

  if (!replacement) {
    throw new InputError('No healthy backup seat with available quota could be found for failover.', { status: 409, code: 'NO_BACKUP_SEAT' });
  }

  const reason = String(input.reason || 'Quota/stall failover to highest-headroom backup seat').trim().slice(0, 240);
  const t = nowIso();
  const newWorkerId = newId('sww');

  store.db.prepare(`UPDATE swarm_workers SET status = 'reassigned', result_summary = CASE WHEN result_summary = '' THEN ? ELSE result_summary END, updated_at = ? WHERE id = ?`)
    .run(`Reassigned to ${replacement.seatName}: ${reason}`, t, oldW.id);

  const handoffBrief = [
    `@${replacement.seatName} — **Swarm Failover Takeover** · ${oldW.slice_title}`,
    `Taking over from ${oldW.seat_name} (${reason}). Drafted on: ${replacement.reasonLine}.`,
    '',
    oldW.brief,
    oldW.result_summary ? `\nPrior partial notes from ${oldW.seat_name}: ${oldW.result_summary}` : '',
    '',
    `Reply right in this thread with your findings, or call \`<seat>_office(action="swarm", args={"cmd":"report","id":"${row.id}","status":"done","summary":"..."})\`.`,
  ].filter(Boolean).join('\n');

  const assignMsg = postSwarmMessage(store, {
    channelId: row.channel_id,
    text: handoffBrief,
    replyTo: row.root_message_id || null,
    recipientSeatIds: [replacement.seatId],
    viewer,
    onMessage,
  });

  store.db.prepare(
    `INSERT INTO swarm_workers (
      id, swarm_id, seat_id, seat_name, role, platform, account_id, account_label,
      slice_title, brief, status, headroom_score, remaining_pct, reset_text, pacing_status,
      assignment_message_id, failover_from_worker_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'worker', ?, ?, ?, ?, ?, 'assigned', ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    newWorkerId, row.id, replacement.seatId, replacement.seatName, replacement.provider, replacement.accountId, replacement.accountLabel,
    oldW.slice_title, oldW.brief, replacement.score, replacement.remainingPct, replacement.resetText || '', replacement.pacingStatus || '',
    assignMsg?.id || null, oldW.id, t, t,
  );
  store.db.prepare(`UPDATE swarms SET updated_at = ? WHERE id = ?`).run(t, row.id);
  recordEvent(store, row.id, 'worker_failover', viewer?.seatId ? (store.seat(viewer.seatId)?.name || 'Seat') : 'Owner', `Failed over ${oldW.seat_name} → ${replacement.seatName} (${reason})`, {
    fromWorkerId: oldW.id, toWorkerId: newWorkerId, fromSeatId: oldW.seat_id, toSeatId: replacement.seatId,
  });

  return { swarm: getSwarm(store, row.id), workerId: newWorkerId };
}

function maybeTriggerAutoSynthesisNudge(store, swarmId, { onMessage = null } = {}) {
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(swarmId);
  if (!row || row.status !== 'running' || !row.root_message_id) return;
  const active = store.db.prepare(
    `SELECT * FROM swarm_workers WHERE swarm_id = ? AND status NOT IN ('reassigned','removed')`,
  ).all(swarmId);
  if (!active.length || !active.every((w) => w.status === 'done')) return;

  const t = nowIso();
  store.db.prepare(`UPDATE swarms SET status = 'synthesizing', updated_at = ? WHERE id = ?`).run(t, swarmId);
  const coordName = row.coordinator_name;
  const coordId = row.coordinator_seat_id;
  if (coordId && coordName) {
    const nudgeText = `@${coordName} — All ${active.length} swarm workers finished (\`${swarmId}\`). Review the thread deliverables and post the unified final synthesis, then mark it done with \`<seat>_office(action="swarm", args={"cmd":"synthesize","id":"${swarmId}","summary":"..."})\`.`;
    try {
      postSwarmMessage(store, {
        channelId: row.channel_id,
        text: nudgeText,
        replyTo: row.root_message_id,
        recipientSeatIds: [coordId],
        viewer: null,
        onMessage,
      });
    } catch {}
  }
  recordEvent(store, swarmId, 'synthesizing', 'Staffmor', `All ${active.length} workers reported done — ready for final synthesis`, {});
}

export function synthesizeSwarm(store, swarmId, input = {}, { viewer = null, onMessage = null } = {}) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });

  const summary = String(input.summary || input.synthesis || '').trim().slice(0, SWARM_LIMITS.maxSummaryChars);
  const t = nowIso();

  if (summary) {
    if (Boolean(row.require_verification) && row.verification_status !== 'pass' && !input.force) {
      throw new InputError('Blind verification gate is active on this swarm. Record a passing cross-model verification (`cmd: "verify"`, status="pass") or pass `force: true` to finalize.', { status: 409, code: 'VERIFICATION_REQUIRED' });
    }
    const msg = postSwarmMessage(store, {
      channelId: row.channel_id,
      text: `**Swarm Final Synthesis — ${row.title}** (\`${row.id}\`)\n\n${summary}`,
      replyTo: row.root_message_id || null,
      viewer,
      onMessage,
    });
    store.db.prepare(
      `UPDATE swarms SET status = 'done', synthesis_text = ?, synthesis_message_id = ?, completed_at = ?, updated_at = ? WHERE id = ?`,
    ).run(summary, msg?.id || null, t, t, row.id);
    recordEvent(store, row.id, 'completed', viewer?.seatId ? (store.seat(viewer.seatId)?.name || 'Seat') : 'Owner', 'Published final swarm synthesis', { messageId: msg?.id || null });
    return getSwarm(store, row.id);
  }

  const coordId = row.coordinator_seat_id;
  const coordName = row.coordinator_name;
  store.db.prepare(`UPDATE swarms SET status = 'synthesizing', updated_at = ? WHERE id = ?`).run(t, row.id);
  if (coordId && coordName) {
    postSwarmMessage(store, {
      channelId: row.channel_id,
      text: `@${coordName} — Wrap up & synthesize **${row.title}** (\`${row.id}\`) now based on the worker outputs in this thread.`,
      replyTo: row.root_message_id || null,
      recipientSeatIds: [coordId],
      viewer,
      onMessage,
    });
  }
  recordEvent(store, row.id, 'synthesizing', viewer?.seatId ? (store.seat(viewer.seatId)?.name || 'Seat') : 'Owner', `Requested synthesis from ${coordName || 'coordinator'}`, {});
  return getSwarm(store, row.id);
}

export function stopSwarm(store, swarmId, input = {}, { viewer = null, onMessage = null } = {}) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });

  const reason = String(input.reason || 'Stopped by user').trim().slice(0, 240);
  const t = nowIso();
  store.db.prepare(`UPDATE swarms SET status = 'stopped', completed_at = ?, updated_at = ? WHERE id = ?`).run(t, t, row.id);
  if (input.announce !== false && row.root_message_id) {
    try {
      postSwarmMessage(store, {
        channelId: row.channel_id,
        text: `**Swarm Stopped** (\`${row.id}\`): ${reason}`,
        replyTo: row.root_message_id,
        viewer,
        onMessage,
      });
    } catch {}
  }
  recordEvent(store, row.id, 'stopped', viewer?.seatId ? (store.seat(viewer.seatId)?.name || 'Seat') : 'Owner', reason, {});
  return getSwarm(store, row.id);
}

export function observeMessageForSwarms(store, msg, { onMessage = null } = {}) {
  if (!store?.db || !msg || msg.author !== 'assistant' || !msg.speakerSeatId || !msg.replyTo) return null;
  ensureSwarmsTables(store);

  let swarm = store.db.prepare(
    `SELECT * FROM swarms WHERE root_message_id = ? AND status IN ('running','synthesizing')`,
  ).get(msg.replyTo);
  let worker = null;

  if (swarm) {
    worker = store.db.prepare(
      `SELECT * FROM swarm_workers WHERE swarm_id = ? AND seat_id = ? AND status IN ('assigned','working') ORDER BY created_at DESC LIMIT 1`,
    ).get(swarm.id, msg.speakerSeatId);
  } else {
    worker = store.db.prepare(
      `SELECT w.* FROM swarm_workers w
       JOIN swarms s ON s.id = w.swarm_id
       WHERE w.assignment_message_id = ? AND w.seat_id = ? AND w.status IN ('assigned','working')
         AND s.status IN ('running','synthesizing')
       ORDER BY w.created_at DESC LIMIT 1`,
    ).get(msg.replyTo, msg.speakerSeatId);
    if (worker) {
      swarm = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(worker.swarm_id);
    }
  }
  if (!swarm || !worker) return null;

  const t = nowIso();
  const phase = String(msg.phase || '').toLowerCase();
  const text = String(msg.text || '').trim();
  const explicitDone = phase === 'final' || /\[(?:swarm:)?done\]/i.test(text);
  const nextStatus = explicitDone ? 'done' : 'working';
  const snippet = text.slice(0, 600);

  store.db.prepare(
    `UPDATE swarm_workers SET status = ?, last_message_id = ?, last_update_at = ?, last_heartbeat_at = ?,
     waiting_reason = CASE WHEN ? = 'done' THEN '' ELSE waiting_reason END,
     resume_event = CASE WHEN ? = 'done' THEN '' ELSE resume_event END,
     waiting_since = CASE WHEN ? = 'done' THEN NULL ELSE waiting_since END,
     result_summary = CASE WHEN ? = 'done' OR result_summary = '' THEN ? ELSE result_summary END,
     updated_at = ? WHERE id = ?`,
  ).run(nextStatus, msg.id, t, t, nextStatus, nextStatus, nextStatus, nextStatus, snippet, t, worker.id);
  store.db.prepare(`UPDATE swarms SET updated_at = ? WHERE id = ?`).run(t, swarm.id);
  recordEvent(store, swarm.id, nextStatus === 'done' ? 'worker_done' : 'worker_update', worker.seat_name, `Auto-tracked ${worker.seat_name} reply (${nextStatus})`, { messageId: msg.id });

  if (nextStatus === 'done') {
    maybeTriggerAutoSynthesisNudge(store, swarm.id, { onMessage });
  }
  return { swarmId: swarm.id, workerId: worker.id, status: nextStatus };
}

export function upsertSwarmSubagents(store, swarmId, workerIdOrSeat, input = {}, { viewer = null } = {}) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });

  const workers = store.db.prepare(`SELECT * FROM swarm_workers WHERE swarm_id = ?`).all(row.id);
  const lookup = String(workerIdOrSeat || (viewer?.seatId || '')).trim();
  const w = workers.find((x) => x.id === lookup || x.seat_id === lookup || x.seat_name.toLowerCase() === lookup.toLowerCase());
  if (!w) throw new InputError('Squad Lead worker not found in this swarm.', { status: 404, code: 'SWARM_WORKER_NOT_FOUND' });

  const rawList = Array.isArray(input.subagents) ? input.subagents : [input];
  const items = rawList.filter((it) => it && typeof it === 'object' && String(it.label || it.id || '').trim()).slice(0, SWARM_LIMITS.maxSubagentsPerWorker);
  if (!items.length) throw new InputError('Provide at least one sub-agent with a label.', { status: 422, code: 'SUBAGENT_REQUIRED' });

  const t = nowIso();
  const existing = store.db.prepare(`SELECT * FROM swarm_subagents WHERE swarm_id = ? AND worker_id = ?`).all(row.id, w.id);
  const byId = new Map(existing.map((e) => [e.id, e]));
  const byLabel = new Map(existing.map((e) => [e.label.toLowerCase(), e]));

  for (const it of items) {
    const label = String(it.label || '').trim().slice(0, 120);
    const hit = (it.id && byId.get(String(it.id))) || (label && byLabel.get(label.toLowerCase())) || null;
    const status = ['queued', 'running', 'done', 'failed'].includes(it.status) ? it.status : (hit ? hit.status : 'running');
    const angle = String(it.angle || it.task || (hit?.angle || '')).trim().slice(0, 400);
    const modelLabel = String(it.modelLabel || it.model || (hit?.model_label || w.account_label || w.platform)).trim().slice(0, 80);
    const summary = String(it.summary || it.findingSummary || it.result || (hit?.finding_summary || '')).trim().slice(0, 1200);
    const confidence = it.confidence != null && Number.isFinite(Number(it.confidence)) ? Math.max(0, Math.min(1, Number(it.confidence))) : (hit?.confidence ?? null);
    const evidenceRef = String(it.evidenceRef || it.ref || (hit?.evidence_ref || '')).trim().slice(0, 300);

    if (hit) {
      store.db.prepare(
        `UPDATE swarm_subagents SET status = ?, angle = ?, model_label = ?, finding_summary = ?, confidence = ?, evidence_ref = ?, updated_at = ? WHERE id = ?`,
      ).run(status, angle, modelLabel, summary, confidence, evidenceRef, t, hit.id);
    } else {
      const id = newId('sws');
      store.db.prepare(
        `INSERT INTO swarm_subagents (id, swarm_id, worker_id, label, angle, model_label, status, finding_summary, confidence, evidence_ref, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, row.id, w.id, label || id, angle, modelLabel, status, summary, confidence, evidenceRef, t, t);
    }
  }

  const allSubs = store.db.prepare(`SELECT status FROM swarm_subagents WHERE swarm_id = ? AND worker_id = ?`).all(row.id, w.id);
  const activeCount = allSubs.filter((s) => s.status === 'running' || s.status === 'queued').length;
  const doneCount = allSubs.filter((s) => s.status === 'done').length;
  const nextWorkerStatus = w.status === 'assigned' && (activeCount > 0 || doneCount > 0) ? 'working' : w.status;
  const nextBudget = Math.max(Number(w.subagent_budget || 1), allSubs.length);

  store.db.prepare(
    `UPDATE swarm_workers SET status = ?, subagent_budget = ?, subagents_active = ?, subagents_done = ?, last_update_at = ?, updated_at = ? WHERE id = ?`,
  ).run(nextWorkerStatus, nextBudget, activeCount, doneCount, t, t, w.id);
  store.db.prepare(`UPDATE swarms SET updated_at = ? WHERE id = ?`).run(t, row.id);
  recordEvent(store, row.id, 'subagents_updated', w.seat_name, `${w.seat_name} updated ${items.length} sub-agent(s) (${doneCount}/${allSubs.length} done)`, { workerId: w.id, activeCount, doneCount, total: allSubs.length });

  return getSwarm(store, row.id, { includeEvents: true, includeMessages: false });
}

export function recordSwarmFinding(store, swarmId, input = {}, { viewer = null } = {}) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });

  const t = nowIso();
  const seat = viewer?.seatId ? store.seat(viewer.seatId) : null;
  const workers = store.db.prepare(`SELECT * FROM swarm_workers WHERE swarm_id = ?`).all(row.id);
  const worker = (input.workerId && workers.find((w) => w.id === input.workerId))
    || (viewer?.seatId && workers.find((w) => w.seat_id === viewer.seatId))
    || null;
  const provInfo = seat ? seatProviderInfo(seat) : { key: worker?.platform || 'other', label: worker?.account_label || 'Owner' };
  const actorName = seat?.name || worker?.seat_name || 'Owner';
  const provider = normalizeProviderKey(input.provider) || worker?.platform || provInfo.key || 'other';
  const modelLabel = String(input.modelLabel || provInfo.label || worker?.account_label || provider).trim().slice(0, 80);

  const targetFindingId = input.corroborateFindingId || input.challengeFindingId || null;
  if (targetFindingId) {
    const existing = store.db.prepare(`SELECT * FROM swarm_findings WHERE swarm_id = ? AND id = ?`).get(row.id, String(targetFindingId));
    if (!existing) throw new InputError('Finding not found.', { status: 404, code: 'FINDING_NOT_FOUND' });
    const entry = {
      seatName: actorName,
      provider,
      modelLabel,
      note: String(input.note || input.detail || '').trim().slice(0, 500),
      at: t,
    };
    if (input.corroborateFindingId) {
      const list = safeJsonParse(existing.corroborated_by_json, []).filter((x) => x.seatName !== actorName);
      list.push(entry);
      const distinct = new Set([existing.provider, ...list.map((x) => x.provider)].filter(Boolean));
      const nextKind = distinct.size >= 2 && existing.kind === 'evidence' ? 'consensus' : existing.kind;
      store.db.prepare(`UPDATE swarm_findings SET kind = ?, corroborated_by_json = ?, updated_at = ? WHERE id = ?`)
        .run(nextKind, JSON.stringify(list), t, existing.id);
      recordEvent(store, row.id, 'finding_corroborated', actorName, `${actorName} (${modelLabel}) corroborated "${existing.title}"`, { findingId: existing.id, provider, crossModel: distinct.size >= 2 });
    } else {
      const list = safeJsonParse(existing.challenged_by_json, []).filter((x) => x.seatName !== actorName);
      list.push(entry);
      store.db.prepare(`UPDATE swarm_findings SET challenged_by_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify(list), t, existing.id);
      recordEvent(store, row.id, 'finding_challenged', actorName, `${actorName} (${modelLabel}) challenged "${existing.title}"`, { findingId: existing.id, provider });
    }
    store.db.prepare(`UPDATE swarms SET updated_at = ? WHERE id = ?`).run(t, row.id);
    return { swarm: getSwarm(store, row.id, { includeEvents: true, includeMessages: false }), findingId: existing.id };
  }

  const title = String(input.title || '').trim().slice(0, 160);
  if (!title) throw new InputError('Provide a title for the swarm finding.', { status: 422, code: 'FINDING_TITLE_REQUIRED' });
  const kind = ['breakthrough', 'evidence', 'challenge', 'consensus', 'frontier'].includes(input.kind) ? input.kind : 'evidence';
  const detail = String(input.detail || input.summary || '').trim().slice(0, 2000);
  const confidence = input.confidence != null && Number.isFinite(Number(input.confidence)) ? Math.max(0, Math.min(1, Number(input.confidence))) : null;
  const findingId = newId('swf');

  store.db.prepare(
    `INSERT INTO swarm_findings (id, swarm_id, worker_id, subagent_id, seat_name, provider, model_label, kind, title, detail, confidence, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(findingId, row.id, worker?.id || null, input.subagentId || null, actorName, provider, modelLabel, kind, title, detail, confidence, t, t);
  store.db.prepare(`UPDATE swarms SET updated_at = ? WHERE id = ?`).run(t, row.id);
  recordEvent(store, row.id, 'finding_added', actorName, `${actorName} (${modelLabel}) logged ${kind}: ${title}`, { findingId, kind, provider });

  return { swarm: getSwarm(store, row.id, { includeEvents: true, includeMessages: false }), findingId };
}

export function branchSwarm(store, parentSwarmId, input = {}, { usageSnapshot = null, viewer = null, onMessage = null } = {}) {
  ensureSwarmsTables(store);
  const parent = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(parentSwarmId || ''));
  if (!parent) throw new InputError('Parent swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });
  const nextDepth = Number(parent.depth || 0) + 1;
  if (nextDepth > SWARM_LIMITS.maxBranchDepth) {
    throw new InputError(`Maximum recursive branch depth (${SWARM_LIMITS.maxBranchDepth}) reached.`, { status: 409, code: 'SWARM_DEPTH_LIMIT' });
  }

  const branchGoal = String(input.goal || input.frontier || '').trim();
  if (!branchGoal) throw new InputError('Provide a goal or frontier for the child branch swarm.', { status: 422, code: 'SWARM_GOAL_REQUIRED' });

  const treeNow = getSwarmTree(store, parent.id);
  const remainingCap = Math.max(1, SWARM_LIMITS.maxTargetAgents - Number(treeNow.totals?.targetAgents || 0));
  const requestedBranchAgents = input.targetAgents ? Math.min(remainingCap, Number(input.targetAgents)) : null;

  const branchRole = String(input.role || '').toLowerCase();
  const excludeProviders = new Set((Array.isArray(input.excludeProviders) ? input.excludeProviders : []).map(normalizeProviderKey).filter(Boolean));
  const excludeAccounts = new Set((Array.isArray(input.excludeAccounts) ? input.excludeAccounts : []).map((s) => String(s || '').trim()).filter(Boolean));

  if (input.findingId) {
    const fRow = store.db.prepare(`SELECT * FROM swarm_findings WHERE swarm_id = ? AND id = ?`).get(parent.id, String(input.findingId));
    if (fRow && (branchRole === 'critic' || branchRole === 'verifier' || branchRole === 'tie-breaker' || input.disjoint !== false)) {
      if (fRow.provider) excludeProviders.add(normalizeProviderKey(fRow.provider));
      for (const ch of safeJsonParse(fRow.challenged_by_json, [])) {
        if (branchRole === 'tie-breaker' && ch.provider) excludeProviders.add(normalizeProviderKey(ch.provider));
      }
    }
  }
  if (input.sourceWorkerId) {
    const wRow = store.db.prepare(`SELECT * FROM swarm_workers WHERE swarm_id = ? AND id = ?`).get(parent.id, String(input.sourceWorkerId));
    if (wRow) {
      if (wRow.platform) excludeProviders.add(normalizeProviderKey(wRow.platform));
      if (wRow.account_id) excludeAccounts.add(wRow.account_id);
    }
  }

  const branchInput = {
    title: input.title || `Wave ${Number(parent.wave_number || 1) + 1}${branchRole === 'tie-breaker' ? ' Tie-Breaker' : branchRole === 'verifier' ? ' Blind Verify' : ''} · ${deriveSwarmTitle(branchGoal)}`,
    goal: branchGoal,
    mode: input.mode || parent.mode || 'excess',
    scale: input.scale || (parent.scale === 'moonshot' ? 'deep' : 'focused'),
    workloadClass: input.workloadClass || parent.workload_class || 'api-research',
    targetAgents: requestedBranchAgents,
    workerCount: input.workerCount || input.count || null,
    channelId: input.channelId || parent.channel_id,
    createRoom: Boolean(input.createRoom),
    coordinatorSeatId: input.coordinatorSeatId || parent.coordinator_seat_id || null,
    providerDiversity: input.providerDiversity !== false,
    crossModelMatrix: input.crossModelMatrix !== false,
    requireVerification: input.requireVerification != null ? Boolean(input.requireVerification) : false,
    includePersonal: Boolean(input.includePersonal ?? parent.include_personal),
    preferredProviders: input.preferredProviders || [],
    excludeProviders: [...excludeProviders],
    excludeAccounts: [...excludeAccounts],
    seatIds: input.seatIds || input.seats || input.pinnedSeatIds || [],
    artifactDir: input.artifactDir || '',
    parentArtifactDir: parent.artifact_dir || '',
    slices: input.slices || input.tasks || [],
    parentSwarmId: parent.id,
    rootSwarmId: parent.root_swarm_id || parent.id,
    waveNumber: Number(parent.wave_number || 1) + 1,
    depth: nextDepth,
    parentRootMessageId: null,
  };

  let child;
  try {
    child = createSwarm(store, branchInput, { usageSnapshot, viewer, onMessage });
  } catch (e) {
    if (e?.code === 'NO_ELIGIBLE_SEATS' && excludeProviders.size > 0) {
      child = createSwarm(store, { ...branchInput, excludeProviders: [] }, { usageSnapshot, viewer, onMessage });
    } else {
      throw e;
    }
  }

  recordEvent(store, parent.id, 'branched', viewer?.seatId ? (store.seat(viewer.seatId)?.name || 'Seat') : 'Owner', `Spawned Wave ${child.waveNumber} branch (${child.id}, ${child.targetAgents} agents): ${child.title}`, { childSwarmId: child.id, waveNumber: child.waveNumber, excludeProviders: [...excludeProviders] });
  return { parent: getSwarm(store, parent.id, { includeEvents: true, includeMessages: false }), branch: child };
}

export function heartbeatSwarmWorker(store, swarmId, workerIdOrSeat, input = {}, { viewer = null } = {}) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });

  const workers = store.db.prepare(`SELECT * FROM swarm_workers WHERE swarm_id = ?`).all(row.id);
  const lookup = String(workerIdOrSeat || viewer?.seatId || '').trim();
  const w = workers.find((x) => x.id === lookup || x.seat_id === lookup || x.seat_name.toLowerCase() === lookup.toLowerCase());
  if (!w) throw new InputError('Swarm worker not found.', { status: 404, code: 'SWARM_WORKER_NOT_FOUND' });

  const t = nowIso();
  const focus = input.focus != null || input.currentFocus != null || input.note != null
    ? String(input.focus ?? input.currentFocus ?? input.note).trim().slice(0, 140)
    : w.current_focus;
  const subActive = input.subagentsActive != null && Number.isFinite(Number(input.subagentsActive))
    ? Math.max(0, Math.min(SWARM_LIMITS.maxSubagentsPerWorker, Number(input.subagentsActive)))
    : Number(w.subagents_active || 0);
  const subDone = input.subagentsDone != null && Number.isFinite(Number(input.subagentsDone))
    ? Math.max(0, Math.min(SWARM_LIMITS.maxSubagentsPerWorker, Number(input.subagentsDone)))
    : Number(w.subagents_done || 0);
  const localProcs = input.localComputeProcs != null && Number.isFinite(Number(input.localComputeProcs))
    ? Math.max(0, Math.min(8, Number(input.localComputeProcs)))
    : Number(w.local_compute_procs || 0);
  const manifestOk = input.manifestOk != null ? String(input.manifestOk).trim().slice(0, 60) : (w.manifest_ok || '');
  const negCtrl = input.negControlCaught != null ? (input.negControlCaught ? 1 : 0) : Number(w.neg_control_caught || 0);
  const checksPassed = input.checksPassed != null && Number.isFinite(Number(input.checksPassed))
    ? Math.max(0, Number(input.checksPassed))
    : Number(w.checks_passed || 0);
  const requestedStatus = input.status != null && String(input.status).trim() !== ''
    ? normalizeWorkerStatus(input.status)
    : null;
  if (requestedStatus === 'done' || requestedStatus === 'failed') {
    throw new InputError('Use swarm report (not heartbeat) to mark a worker done or failed.', { status: 400, code: 'INVALID_HEARTBEAT_STATUS' });
  }
  const hasWaitingPayload = input.waitingReason != null || input.resumeEvent != null || input.waitingOn != null;
  const wantsWaiting = requestedStatus === 'waiting' || input.waiting === true || (hasWaitingPayload && requestedStatus !== 'working' && input.waiting !== false && input.resumed !== true);
  const wantsResume = requestedStatus === 'working' || input.waiting === false || input.resumed === true;
  const keepWaiting = !wantsResume && (wantsWaiting || isWorkerWaiting(w));
  const waitingReason = keepWaiting
    ? String(input.waitingReason ?? input.reason ?? (wantsWaiting ? (w.waiting_reason || focus || 'Waiting on upstream input') : w.waiting_reason)).trim().slice(0, 240)
    : '';
  const resumeEvent = keepWaiting
    ? String(input.resumeEvent ?? input.waitingOn ?? w.resume_event ?? '').trim().slice(0, 240)
    : '';
  const waitingSince = keepWaiting ? (w.waiting_since || t) : null;
  const effectiveLocalProcs = input.localComputeProcs != null && Number.isFinite(Number(input.localComputeProcs))
    ? localProcs
    : (wantsWaiting ? 0 : localProcs);
  const nextStatus = w.status === 'assigned' ? 'working' : w.status;

  store.db.prepare(
    `UPDATE swarm_workers
     SET status = ?, current_focus = ?, subagents_active = ?, subagents_done = ?,
         local_compute_procs = ?, manifest_ok = ?, neg_control_caught = ?, checks_passed = ?,
         waiting_reason = ?, resume_event = ?, waiting_since = ?,
         last_heartbeat_at = ?, quiet_warned_at = NULL, quiet_escalated_at = NULL, updated_at = ?
     WHERE id = ?`,
  ).run(nextStatus, focus, subActive, subDone, effectiveLocalProcs, manifestOk, negCtrl, checksPassed, waitingReason, resumeEvent, waitingSince, t, t, w.id);
  store.db.prepare(`UPDATE swarms SET updated_at = ? WHERE id = ?`).run(t, row.id);
  return getSwarm(store, row.id, { includeEvents: false, includeMessages: false });
}

export function verifySwarm(store, swarmId, input = {}, { viewer = null, onMessage = null } = {}) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });

  const status = ['pass', 'fail', 'pending'].includes(String(input.status || '').toLowerCase())
    ? String(input.status).toLowerCase()
    : 'pass';
  const manifestSha256 = String(input.manifestSha256 || row.manifest_sha256 || '').trim().slice(0, 128);
  const note = String(input.note || input.summary || '').trim().slice(0, 1000);
  const negControlCaught = Boolean(input.negControlCaught);
  const checksPassed = Number.isFinite(Number(input.checksPassed)) ? Math.max(0, Number(input.checksPassed)) : 0;
  const t = nowIso();
  const actorName = viewer?.seatId ? (store.seat(viewer.seatId)?.name || 'Verifier') : 'Owner';

  store.db.prepare(
    `UPDATE swarms SET verification_status = ?, manifest_sha256 = ?, updated_at = ? WHERE id = ?`,
  ).run(status, manifestSha256, t, row.id);

  if (viewer?.seatId) {
    const w = store.db.prepare(`SELECT id FROM swarm_workers WHERE swarm_id = ? AND seat_id = ? ORDER BY created_at DESC LIMIT 1`).get(row.id, viewer.seatId);
    if (w) {
      store.db.prepare(
        `UPDATE swarm_workers SET manifest_ok = CASE WHEN ? != '' THEN ? ELSE manifest_ok END,
         neg_control_caught = CASE WHEN ? = 1 THEN 1 ELSE neg_control_caught END,
         checks_passed = CASE WHEN ? > 0 THEN ? ELSE checks_passed END, updated_at = ? WHERE id = ?`,
      ).run(manifestSha256 ? `SHA-256 ${manifestSha256.slice(0, 10)}` : '', manifestSha256 ? `SHA-256 ${manifestSha256.slice(0, 10)}` : '', negControlCaught ? 1 : 0, checksPassed, checksPassed, t, w.id);
    }
  }

  if (input.announce !== false && row.root_message_id) {
    const badge = status === 'pass' ? 'BLIND VERIFICATION PASSED' : status === 'fail' ? 'VERIFICATION FAILED' : 'VERIFICATION RESET';
    const proofBits = [
      manifestSha256 ? `SHA-256: \`${manifestSha256.slice(0, 16)}\`` : '',
      negControlCaught ? 'Negative control caught ✓' : '',
      checksPassed > 0 ? `${checksPassed} checks passed` : '',
    ].filter(Boolean).join(' · ');
    try {
      postSwarmMessage(store, {
        channelId: row.channel_id,
        text: `**${badge}** (${actorName} · \`${row.id}\`)${proofBits ? ` — ${proofBits}` : ''}${note ? `\n${note}` : ''}`,
        replyTo: row.root_message_id,
        viewer,
        onMessage,
      });
    } catch {}
  }

  recordEvent(store, row.id, 'verification_' + status, actorName, `${actorName} marked blind verification ${status.toUpperCase()}`, { manifestSha256, negControlCaught, checksPassed });
  return getSwarm(store, row.id, { includeEvents: true, includeMessages: false });
}

export function sweepQuietSwarms(store, { onMessage = null, nowMs = Date.now() } = {}) {
  if (!store?.db) return { nudged: 0, escalated: 0 };
  ensureSwarmsTables(store);
  const running = store.db.prepare(`SELECT * FROM swarms WHERE status = 'running'`).all();
  let nudged = 0;
  let escalated = 0;
  const tIso = new Date(nowMs).toISOString();

  for (const sw of running) {
    const heavy = sw.workload_class === 'local-compute' || sw.workload_class === 'mixed';
    const warnMs = (heavy ? 25 : 12) * 60 * 1000;
    const escMs = (heavy ? 45 : 25) * 60 * 1000;
    const workers = store.db.prepare(
      `SELECT * FROM swarm_workers
       WHERE swarm_id = ? AND status IN ('assigned','working')
         AND waiting_since IS NULL AND waiting_reason = '' AND resume_event = ''`,
    ).all(sw.id);

    for (const w of workers) {
      const lastTouchIso = w.last_heartbeat_at || w.last_update_at || w.created_at;
      const lastMs = Date.parse(lastTouchIso || '');
      if (!Number.isFinite(lastMs)) continue;
      const quietMs = nowMs - lastMs;
      const quietMins = Math.round(quietMs / 60000);

      if (quietMs >= escMs && !w.quiet_escalated_at) {
        store.db.prepare(`UPDATE swarm_workers SET quiet_escalated_at = ?, updated_at = ? WHERE id = ?`).run(tIso, tIso, w.id);
        if (sw.coordinator_seat_id && sw.coordinator_name && sw.root_message_id) {
          try {
            postSwarmMessage(store, {
              channelId: sw.channel_id,
              text: `@${sw.coordinator_name} — **Swarm Watchdog Escalation** (\`${sw.id}\`): **${w.seat_name}** (${w.account_label || w.platform}) has been quiet for **${quietMins}m**${w.current_focus ? ` (last focus: "${w.current_focus}")` : ''}. Run cross-provider failover with \`<seat>_office(action="swarm", args={"cmd":"failover","id":"${sw.id}","workerId":"${w.id}","reason":"Quiet ${quietMins}m"})\` or open the Swarm Observatory.`,
              replyTo: sw.root_message_id,
              recipientSeatIds: [sw.coordinator_seat_id],
              viewer: null,
              onMessage,
            });
          } catch {}
        }
        recordEvent(store, sw.id, 'watchdog_escalated', 'Staffmor', `Escalated quiet worker ${w.seat_name} (${quietMins}m) to Swarm Master ${sw.coordinator_name || ''}`, { workerId: w.id, quietMins });
        escalated++;
      } else if (quietMs >= warnMs && !w.quiet_warned_at) {
        store.db.prepare(`UPDATE swarm_workers SET quiet_warned_at = ?, updated_at = ? WHERE id = ?`).run(tIso, tIso, w.id);
        if (sw.root_message_id) {
          try {
            postSwarmMessage(store, {
              channelId: sw.channel_id,
              text: `@${w.seat_name} — **Swarm Check-in** (\`${sw.id}\`): no update or heartbeat for ${quietMins}m on *${w.slice_title}*. If still running, send a silent heartbeat via \`<seat>_office(action="swarm", args={"cmd":"heartbeat","id":"${sw.id}","focus":"..."})\` so the watchdog knows you're alive.`,
              replyTo: sw.root_message_id,
              recipientSeatIds: [w.seat_id],
              viewer: null,
              onMessage,
            });
          } catch {}
        }
        recordEvent(store, sw.id, 'watchdog_nudged', 'Staffmor', `Nudged quiet worker ${w.seat_name} (${quietMins}m)`, { workerId: w.id, quietMins });
        nudged++;
      }
    }
  }
  return { nudged, escalated };
}

export function getSwarmTree(store, swarmId) {
  ensureSwarmsTables(store);
  const row = store.db.prepare(`SELECT * FROM swarms WHERE id = ?`).get(String(swarmId || ''));
  if (!row) throw new InputError('Swarm not found.', { status: 404, code: 'SWARM_NOT_FOUND' });
  const rootId = row.root_swarm_id || row.id;
  const nodes = store.db.prepare(
    `SELECT * FROM swarms WHERE id = ? OR root_swarm_id = ? ORDER BY wave_number ASC, created_at ASC`,
  ).all(rootId, rootId).map((r) => serializeSwarm(store, r, { includeEvents: false, includeMessages: false }));

  const modelBreakdown = {};
  let totalTargetAgents = 0;
  let totalEffectiveActive = 0;
  let totalEffectiveDone = 0;
  let totalFindings = 0;
  let totalCrossModelConfirmed = 0;
  let totalChallenges = 0;
  let maxWave = 1;

  for (const n of nodes) {
    maxWave = Math.max(maxWave, n.waveNumber || 1);
    totalTargetAgents += n.metrics.targetAgents;
    totalEffectiveActive += n.metrics.effectiveActive;
    totalEffectiveDone += n.metrics.effectiveDone;
    totalFindings += n.metrics.findingsCount;
    totalCrossModelConfirmed += n.metrics.crossModelConfirmedCount;
    totalChallenges += n.metrics.challengeCount;
    for (const [k, m] of Object.entries(n.metrics.modelBreakdown || {})) {
      if (!modelBreakdown[k]) modelBreakdown[k] = { provider: k, squads: 0, agents: 0, done: 0 };
      modelBreakdown[k].squads += m.squads;
      modelBreakdown[k].agents += m.agents;
      modelBreakdown[k].done += m.done;
    }
  }

  return {
    rootSwarmId: rootId,
    swarmCount: nodes.length,
    maxWave,
    totals: {
      targetAgents: totalTargetAgents,
      effectiveActive: totalEffectiveActive,
      effectiveDone: totalEffectiveDone,
      modelFamilies: Object.keys(modelBreakdown).length,
      modelBreakdown,
      findingsCount: totalFindings,
      crossModelConfirmedCount: totalCrossModelConfirmed,
      challengeCount: totalChallenges,
    },
    nodes,
  };
}
