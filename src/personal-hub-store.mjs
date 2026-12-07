import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { InputError } from './validate.mjs';
import { personalContext } from './work-personal-store.mjs';
import {
  normalizeItemInput,
  normalizeNutritionInput,
  normalizeStapleInput,
  normalizeProposalInput,
  proposalCounts,
  enrichItemView,
  computeStapleView,
  parseGroceryReceiptText,
  scoreGroceryMatch,
  projectOwnerHub,
  projectHouseholdView,
  parseIcsEvents,
  icsEventToHubItem,
} from './personal-hub-core.mjs';
import {
  normalizeWorkoutInput,
  normalizeMetricDayInput,
  parseFitnessIntake,
  projectFitnessSnapshot,
} from './personal-hub-fitness.mjs';

const PERSONAL_HUB_SQL = `
CREATE TABLE IF NOT EXISTS wp_personal_hub_items (
  id TEXT PRIMARY KEY,
  section TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK(visibility IN ('private','household')),
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  priority TEXT NOT NULL DEFAULT 'normal',
  due_at TEXT,
  due_label TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  calendar_json TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]',
  meta_json TEXT NOT NULL DEFAULT '{}',
  updated_by TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wp_hub_items_vis_status ON wp_personal_hub_items(visibility, status, section);

CREATE TABLE IF NOT EXISTS wp_personal_staples (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  store TEXT NOT NULL DEFAULT 'Whole Foods',
  category TEXT NOT NULL DEFAULT 'Pantry',
  qty TEXT NOT NULL DEFAULT '',
  cadence_days INTEGER,
  last_bought_at TEXT,
  status TEXT NOT NULL DEFAULT 'need',
  product_url TEXT NOT NULL DEFAULT '',
  asin TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT 'owner',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wp_staples_status ON wp_personal_staples(status, store);

CREATE TABLE IF NOT EXISTS wp_personal_hub_settings (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  household_name TEXT NOT NULL DEFAULT 'Household',
  fridge_audit_json TEXT,
  nutrition_json TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wp_household_shares (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT 'Partner link',
  token_hash TEXT NOT NULL UNIQUE,
  token_plain TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_wp_shares_active ON wp_household_shares(revoked_at);

CREATE TABLE IF NOT EXISTS wp_personal_fitness_workouts (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'manual',
  external_id TEXT,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'workout',
  started_at TEXT NOT NULL,
  duration_min INTEGER,
  active_kcal INTEGER,
  distance_mi REAL,
  avg_hr_bpm INTEGER,
  score INTEGER,
  effort TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  meta_json TEXT NOT NULL DEFAULT '{}',
  updated_by TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wp_fitness_workouts_start ON wp_personal_fitness_workouts(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_wp_fitness_workouts_ext ON wp_personal_fitness_workouts(source, external_id);

CREATE TABLE IF NOT EXISTS wp_personal_fitness_metrics (
  day TEXT PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'apple_health',
  steps INTEGER,
  active_kcal INTEGER,
  exercise_min INTEGER,
  sleep_hours REAL,
  hrv_ms INTEGER,
  resting_hr_bpm INTEGER,
  vo2_max REAL,
  weight_lb REAL,
  readiness_score INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  sources_json TEXT NOT NULL DEFAULT '[]',
  updated_by TEXT NOT NULL DEFAULT 'owner',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wp_fitness_intake_tokens (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT 'Fitness intake',
  token_hash TEXT NOT NULL UNIQUE,
  token_plain TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_wp_fitness_tokens_active ON wp_fitness_intake_tokens(revoked_at);

CREATE TABLE IF NOT EXISTS wp_personal_proposals (
  id TEXT PRIMARY KEY,
  source_seat_id TEXT,
  source_seat_name TEXT NOT NULL DEFAULT '',
  channel_id TEXT,
  message_id TEXT,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_wp_proposals_status_created ON wp_personal_proposals(status, created_at);
`;

const SHARE_TOKEN_RE = /^sh_[0-9a-f]{48}$/;
const FITNESS_TOKEN_RE = /^fi_[0-9a-f]{48}$/;
const MAX_PHOTO_DATA_URL_BYTES = 260 * 1024;

function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

function nowIso(store) {
  return typeof store?.clock === 'function' ? store.clock().toISOString() : new Date().toISOString();
}

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function initializePersonalHub(store) {
  store.db.exec(PERSONAL_HUB_SQL);
  const cols = store.db.prepare('PRAGMA table_info(wp_personal_hub_settings)').all();
  if (!cols.some((c) => c.name === 'nutrition_json')) {
    store.db.exec('ALTER TABLE wp_personal_hub_settings ADD COLUMN nutrition_json TEXT');
  }
}

export function assertPersonalHubAccess(store, { fromOwner = false, viewer = null } = {}) {
  if (fromOwner === true) return { actor: 'owner', isOwner: true };
  const seatId = viewer?.seatId || null;
  if (!seatId) {
    throw new InputError('Personal Hub requires the owner window or a Personal agent key.', {
      status: 403,
      code: 'PERSONAL_HUB_FORBIDDEN',
    });
  }
  const { personalSeatIds, bothSeatIds } = personalContext(store);
  if (!personalSeatIds.has(seatId) && !bothSeatIds.has(seatId)) {
    throw new InputError('Not found.', { status: 404, code: 'NOT_FOUND' });
  }
  return { actor: 'agent', isOwner: false, seatId };
}

function rowToItem(r) {
  return {
    id: r.id,
    section: r.section,
    visibility: r.visibility,
    title: r.title,
    detail: r.detail,
    status: r.status,
    priority: r.priority,
    dueAt: r.due_at,
    dueLabel: r.due_label,
    phone: r.phone,
    url: r.url,
    calendar: parseJsonSafe(r.calendar_json, null),
    tags: parseJsonSafe(r.tags_json, []),
    meta: parseJsonSafe(r.meta_json, {}),
    updatedBy: r.updated_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToStaple(r) {
  return {
    id: r.id,
    name: r.name,
    store: r.store,
    category: r.category,
    qty: r.qty,
    cadenceDays: r.cadence_days,
    lastBoughtAt: r.last_bought_at,
    status: r.status,
    productUrl: r.product_url,
    asin: r.asin,
    note: r.note,
    updatedBy: r.updated_by,
    updatedAt: r.updated_at,
  };
}

function readSettings(store) {
  const row = store.db
    .prepare('SELECT household_name, fridge_audit_json, nutrition_json, updated_at FROM wp_personal_hub_settings WHERE singleton=1')
    .get();
  if (!row) return { householdName: 'Household', fridgeAudit: null, nutrition: null, updatedAt: nowIso(store) };
  return {
    householdName: row.household_name || 'Household',
    fridgeAudit: parseJsonSafe(row.fridge_audit_json, null),
    nutrition: parseJsonSafe(row.nutrition_json, null),
    updatedAt: row.updated_at,
  };
}

function notifyStoreChange(store) {
  if (typeof store?.touch === 'function') store.touch();
  if (typeof store?.liveRevision === 'number') store.liveRevision += 1;
}

function touchSettings(store) {
  const ts = nowIso(store);
  store.db
    .prepare(
      'INSERT INTO wp_personal_hub_settings(singleton, household_name, updated_at) VALUES(1, ?, ?) ' +
        'ON CONFLICT(singleton) DO UPDATE SET updated_at=excluded.updated_at',
    )
    .run('Household', ts);
  notifyStoreChange(store);
  return ts;
}

function rowToProposal(r) {
  const payload = parseJsonSafe(r.payload_json, {});
  return {
    id: r.id,
    sourceSeatId: r.source_seat_id || null,
    sourceSeatName: r.source_seat_name || '',
    channelId: r.channel_id || null,
    messageId: r.message_id || null,
    title: r.title,
    summary: r.summary || '',
    payload,
    counts: proposalCounts(payload),
    status: r.status || 'pending',
    createdAt: r.created_at,
    resolvedAt: r.resolved_at || null,
    resolvedBy: r.resolved_by || null,
  };
}

function activeShare(store, { includeToken = false } = {}) {
  const row = store.db
    .prepare(
      'SELECT id, label, token_plain, created_at FROM wp_household_shares WHERE revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
    )
    .get();
  if (!row) return null;
  return {
    id: row.id,
    label: row.label,
    tokenPlain: includeToken ? row.token_plain : null,
    createdAt: row.created_at,
  };
}

function rowToWorkout(r) {
  return {
    id: r.id,
    source: r.source,
    externalId: r.external_id || null,
    title: r.title,
    kind: r.kind,
    startedAt: r.started_at,
    durationMin: r.duration_min,
    activeKcal: r.active_kcal,
    distanceMi: r.distance_mi,
    avgHrBpm: r.avg_hr_bpm,
    score: r.score,
    effort: r.effort || '',
    notes: r.notes || '',
    meta: parseJsonSafe(r.meta_json, {}),
    updatedBy: r.updated_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToMetricDay(r) {
  return {
    day: r.day,
    source: r.source,
    steps: r.steps,
    activeKcal: r.active_kcal,
    exerciseMin: r.exercise_min,
    sleepHours: r.sleep_hours,
    hrvMs: r.hrv_ms,
    restingHrBpm: r.resting_hr_bpm,
    vo2Max: r.vo2_max,
    weightLb: r.weight_lb,
    readinessScore: r.readiness_score,
    notes: r.notes || '',
    sources: parseJsonSafe(r.sources_json, []),
    updatedBy: r.updated_by,
    updatedAt: r.updated_at,
  };
}

function activeFitnessIntake(store, { includeToken = false } = {}) {
  const row = store.db
    .prepare(
      'SELECT id, label, token_plain, created_at FROM wp_fitness_intake_tokens WHERE revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
    )
    .get();
  if (!row) return null;
  return {
    id: row.id,
    label: row.label,
    tokenPlain: includeToken ? row.token_plain : null,
    createdAt: row.created_at,
  };
}

export function readPersonalHub(store, { includeShareToken = false } = {}) {
  initializePersonalHub(store);
  const nowMs = typeof store?.clock === 'function' ? store.clock().getTime() : Date.now();
  const settings = readSettings(store);
  const items = store.db.prepare('SELECT * FROM wp_personal_hub_items').all().map(rowToItem);
  const staples = store.db.prepare('SELECT * FROM wp_personal_staples').all().map(rowToStaple);
  const workouts = store.db.prepare('SELECT * FROM wp_personal_fitness_workouts ORDER BY started_at DESC LIMIT 200').all().map(rowToWorkout);
  const metrics = store.db.prepare('SELECT * FROM wp_personal_fitness_metrics ORDER BY day DESC LIMIT 90').all().map(rowToMetricDay);
  const proposals = listHubProposals(store, { status: 'pending', limit: 30 });
  const share = activeShare(store, { includeToken: includeShareToken });
  const intake = activeFitnessIntake(store, { includeToken: includeShareToken });
  const fitness = projectFitnessSnapshot({ workouts, metrics, intake, nowMs });
  return projectOwnerHub({ settings, items, staples, share, fitness, proposals, nowMs });
}

export function readHouseholdHub(store) {
  return projectHouseholdView(readPersonalHub(store, { includeShareToken: false }));
}

export function createHubItem(store, raw, { actor = 'owner', forceVisibility = null } = {}) {
  initializePersonalHub(store);
  const data = normalizeItemInput(raw, { partial: false, forceVisibility, actor });
  const id = 'phi_' + randomBytes(8).toString('hex');
  const ts = nowIso(store);
  store.db
    .prepare(
      `INSERT INTO wp_personal_hub_items
       (id, section, visibility, title, detail, status, priority, due_at, due_label, phone, url, calendar_json, tags_json, meta_json, updated_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      data.section,
      data.visibility,
      data.title,
      data.detail,
      data.status,
      data.priority,
      data.dueAt,
      data.dueLabel,
      data.phone,
      data.url,
      data.calendar ? JSON.stringify(data.calendar) : null,
      JSON.stringify(data.tags),
      JSON.stringify(data.meta),
      data.updatedBy,
      ts,
      ts,
    );
  touchSettings(store);
  const row = store.db.prepare('SELECT * FROM wp_personal_hub_items WHERE id=?').get(id);
  return rowToItem(row);
}

export function updateHubItem(store, id, raw, { actor = 'owner', householdOnly = false } = {}) {
  initializePersonalHub(store);
  const existing = store.db.prepare('SELECT * FROM wp_personal_hub_items WHERE id=?').get(id);
  if (!existing || (householdOnly && existing.visibility !== 'household')) {
    throw new InputError('Item not found.', { status: 404, code: 'NOT_FOUND' });
  }
  const patch = normalizeItemInput(raw, {
    partial: true,
    forceVisibility: householdOnly ? 'household' : null,
    actor,
  });
  const ts = nowIso(store);
  const existingMeta = parseJsonSafe(existing.meta_json, {});
  const nextStatus = patch.status ?? existing.status;
  let nextMetaObj = 'meta' in patch ? patch.meta : existingMeta;
  if ((nextStatus === 'dismissed' || nextStatus === 'archived') && !nextMetaObj?.dismissedAt) {
    nextMetaObj = { ...(nextMetaObj && typeof nextMetaObj === 'object' ? nextMetaObj : {}), dismissedAt: ts };
  }
  const merged = {
    section: patch.section ?? existing.section,
    visibility: patch.visibility ?? existing.visibility,
    title: patch.title ?? existing.title,
    detail: patch.detail ?? existing.detail,
    status: nextStatus,
    priority: patch.priority ?? existing.priority,
    due_at: 'dueAt' in patch ? patch.dueAt : existing.due_at,
    due_label: patch.dueLabel ?? existing.due_label,
    phone: patch.phone ?? existing.phone,
    url: patch.url ?? existing.url,
    calendar_json: 'calendar' in patch ? (patch.calendar ? JSON.stringify(patch.calendar) : null) : existing.calendar_json,
    tags_json: 'tags' in patch ? JSON.stringify(patch.tags) : existing.tags_json,
    meta_json: JSON.stringify(nextMetaObj && typeof nextMetaObj === 'object' ? nextMetaObj : {}),
    updated_by: patch.updatedBy,
    updated_at: ts,
  };
  store.db
    .prepare(
      `UPDATE wp_personal_hub_items
       SET section=?, visibility=?, title=?, detail=?, status=?, priority=?, due_at=?, due_label=?, phone=?, url=?, calendar_json=?, tags_json=?, meta_json=?, updated_by=?, updated_at=?
       WHERE id=?`,
    )
    .run(
      merged.section,
      merged.visibility,
      merged.title,
      merged.detail,
      merged.status,
      merged.priority,
      merged.due_at,
      merged.due_label,
      merged.phone,
      merged.url,
      merged.calendar_json,
      merged.tags_json,
      merged.meta_json,
      merged.updated_by,
      merged.updated_at,
      id,
    );
  touchSettings(store);
  return rowToItem(store.db.prepare('SELECT * FROM wp_personal_hub_items WHERE id=?').get(id));
}

export function deleteHubItem(store, id) {
  initializePersonalHub(store);
  const res = store.db.prepare('DELETE FROM wp_personal_hub_items WHERE id=?').run(id);
  if (!res.changes) throw new InputError('Item not found.', { status: 404, code: 'NOT_FOUND' });
  touchSettings(store);
  return { deleted: true, id };
}

export function listDismissedHubItems(store, { limit = 100 } = {}) {
  initializePersonalHub(store);
  const lim = Math.max(1, Math.min(250, Math.round(Number(limit) || 100)));
  const rows = store.db
    .prepare("SELECT * FROM wp_personal_hub_items WHERE status IN ('dismissed', 'archived') ORDER BY updated_at DESC LIMIT ?")
    .all(lim);
  return rows.map((r) => enrichItemView(rowToItem(r)));
}

const PROPOSAL_STATUS_FILTER = new Set(['pending', 'applied', 'dismissed', 'all']);

export function createHubProposal(store, input, { actor = 'owner', seatId = null, seatName = '' } = {}) {
  initializePersonalHub(store);
  const data = normalizeProposalInput(input);
  const resolvedSeatId = seatId || (typeof input?.sourceSeatId === 'string' && input.sourceSeatId.trim() ? input.sourceSeatId.trim().slice(0, 80) : null);
  let resolvedSeatName = String(seatName || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!resolvedSeatName && resolvedSeatId && typeof store?.seat === 'function') {
    resolvedSeatName = String(store.seat(resolvedSeatId)?.name || '').trim().slice(0, 60);
  }
  if (!resolvedSeatName && !seatId && typeof input?.sourceSeatName === 'string') {
    resolvedSeatName = input.sourceSeatName.replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  if (data.messageId) {
    const existing = store.db
      .prepare(
        "SELECT * FROM wp_personal_proposals WHERE status='pending' AND message_id=? AND lower(trim(title))=lower(trim(?)) ORDER BY created_at DESC LIMIT 1",
      )
      .get(data.messageId, data.title);
    if (existing) {
      return rowToProposal(existing);
    }
  }

  const id = 'php_' + randomBytes(8).toString('hex');
  const ts = nowIso(store);
  store.db
    .prepare(
      `INSERT INTO wp_personal_proposals
       (id, source_seat_id, source_seat_name, channel_id, message_id, title, summary, payload_json, status, created_at, resolved_at, resolved_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL, NULL)`,
    )
    .run(
      id,
      resolvedSeatId,
      resolvedSeatName || (actor === 'owner' ? 'Owner' : ''),
      data.channelId,
      data.messageId,
      data.title,
      data.summary,
      JSON.stringify(data.payload),
      ts,
    );
  touchSettings(store);
  return rowToProposal(store.db.prepare('SELECT * FROM wp_personal_proposals WHERE id=?').get(id));
}

export function listHubProposals(store, { status = 'pending', limit = 30 } = {}) {
  initializePersonalHub(store);
  const st = String(status || 'pending').trim().toLowerCase();
  if (!PROPOSAL_STATUS_FILTER.has(st)) {
    throw new InputError('Proposal status filter must be one of: pending, applied, dismissed, all.');
  }
  const lim = Math.max(1, Math.min(100, Math.round(Number(limit) || 30)));
  const rows =
    st === 'all'
      ? store.db.prepare('SELECT * FROM wp_personal_proposals ORDER BY created_at DESC, rowid DESC LIMIT ?').all(lim)
      : store.db
          .prepare('SELECT * FROM wp_personal_proposals WHERE status=? ORDER BY created_at DESC, rowid DESC LIMIT ?')
          .all(st, lim);
  return rows.map(rowToProposal);
}

export function applyHubProposal(store, proposalId, { actor = 'owner' } = {}) {
  initializePersonalHub(store);
  const run = () => {
    const row = store.db.prepare('SELECT * FROM wp_personal_proposals WHERE id=?').get(proposalId);
    if (!row) throw new InputError('Proposal not found.', { status: 404, code: 'NOT_FOUND' });
    if (row.status !== 'pending') {
      throw new InputError(`Proposal is already ${row.status}.`, { status: 409, code: 'PROPOSAL_ALREADY_RESOLVED' });
    }
    const payload = parseJsonSafe(row.payload_json, {});
    const syncResult = syncHubBatch(store, {
      items: Array.isArray(payload.items) ? payload.items : [],
      staples: Array.isArray(payload.staples) ? payload.staples : [],
      workouts: Array.isArray(payload.workouts) ? payload.workouts : [],
      metrics: Array.isArray(payload.metrics) ? payload.metrics : [],
      ...(payload.householdName !== undefined ? { householdName: payload.householdName } : {}),
      ...(payload.nutrition !== undefined ? { nutrition: payload.nutrition } : {}),
      source: payload.source || row.source_seat_name || 'agent',
      actor,
    });
    const ts = nowIso(store);
    store.db
      .prepare("UPDATE wp_personal_proposals SET status='applied', resolved_at=?, resolved_by=? WHERE id=?")
      .run(ts, String(actor || 'owner').slice(0, 48), proposalId);
    touchSettings(store);
    const updated = store.db.prepare('SELECT * FROM wp_personal_proposals WHERE id=?').get(proposalId);
    return { proposal: rowToProposal(updated), applied: syncResult };
  };
  return typeof store?.tx === 'function' ? store.tx(run) : run();
}

export function dismissHubProposal(store, proposalId, { actor = 'owner' } = {}) {
  initializePersonalHub(store);
  const row = store.db.prepare('SELECT * FROM wp_personal_proposals WHERE id=?').get(proposalId);
  if (!row) throw new InputError('Proposal not found.', { status: 404, code: 'NOT_FOUND' });
  if (row.status === 'applied') {
    throw new InputError('Proposal was already applied.', { status: 409, code: 'PROPOSAL_ALREADY_RESOLVED' });
  }
  if (row.status === 'dismissed') {
    return { dismissed: true, proposal: rowToProposal(row) };
  }
  const ts = nowIso(store);
  store.db
    .prepare("UPDATE wp_personal_proposals SET status='dismissed', resolved_at=?, resolved_by=? WHERE id=?")
    .run(ts, String(actor || 'owner').slice(0, 48), proposalId);
  touchSettings(store);
  const updated = store.db.prepare('SELECT * FROM wp_personal_proposals WHERE id=?').get(proposalId);
  return { dismissed: true, proposal: rowToProposal(updated) };
}

export function applyGroceryReceipt(store, { text = '', store: storeName = 'Whole Foods', addUnknown = false, actor = 'owner' } = {}) {
  initializePersonalHub(store);
  if (typeof text !== 'string' || !text.trim()) {
    throw new InputError('Paste receipt or order confirmation text to update your pantry.');
  }
  const cleanStore = String(storeName || 'Whole Foods').replace(/\s+/g, ' ').trim().slice(0, 48) || 'Whole Foods';
  const parsed = parseGroceryReceiptText(text, { defaultStore: cleanStore });
  if (!parsed.length) {
    return { parsedCount: 0, matched: [], created: [], unmatched: [] };
  }
  const nowDate = typeof store?.clock === 'function' ? store.clock() : new Date();
  const nowMs = nowDate.getTime();
  const ts = nowDate.toISOString();
  const DAY_MS = 24 * 60 * 60 * 1000;

  const run = () => {
    const existingStaples = store.db.prepare('SELECT * FROM wp_personal_staples').all().map(rowToStaple);
    const usedIds = new Set();
    const matched = [];
    const created = [];
    const unmatched = [];

    for (const entry of parsed) {
      let best = null;
      let bestScore = 0;
      for (const st of existingStaples) {
        if (usedIds.has(st.id)) continue;
        const score = scoreGroceryMatch(entry.name, st.name);
        if (score <= 0) continue;
        const storeBonus = (st.store || '').toLowerCase() === cleanStore.toLowerCase() ? 0.01 : 0;
        const total = score + storeBonus;
        if (total > bestScore) {
          bestScore = total;
          best = st;
        }
      }
      if (best && bestScore >= 0.65) {
        usedIds.add(best.id);
        let nextCadence = best.cadenceDays;
        const prevMs = best.lastBoughtAt ? Date.parse(best.lastBoughtAt) : NaN;
        if (Number.isFinite(prevMs) && nowMs > prevMs) {
          const elapsedDays = Math.round((nowMs - prevMs) / DAY_MS);
          if (elapsedDays >= 1) {
            const observed = Math.max(2, Math.min(60, elapsedDays));
            if (Number.isInteger(best.cadenceDays) && best.cadenceDays >= 1) {
              nextCadence = Math.max(2, Math.min(60, Math.round(best.cadenceDays * 0.7 + observed * 0.3)));
            } else {
              nextCadence = observed;
            }
          }
        }
        store.db
          .prepare('UPDATE wp_personal_staples SET status=?, last_bought_at=?, cadence_days=?, updated_by=?, updated_at=? WHERE id=?')
          .run('stocked', ts, nextCadence, actor, ts, best.id);
        const updatedRow = rowToStaple(store.db.prepare('SELECT * FROM wp_personal_staples WHERE id=?').get(best.id));
        matched.push({
          staple: computeStapleView(updatedRow, nowMs),
          receiptLine: entry.rawLine,
          parsedName: entry.name,
          qty: entry.qty,
          previousCadenceDays: best.cadenceDays,
          cadenceDays: nextCadence,
        });
      } else if (addUnknown) {
        const added = createStaple(
          store,
          {
            name: entry.name,
            store: cleanStore,
            category: 'Pantry',
            qty: entry.qty || '',
            status: 'stocked',
            lastBoughtAt: ts,
          },
          { actor },
        );
        existingStaples.push(added);
        usedIds.add(added.id);
        created.push({
          staple: computeStapleView(added, nowMs),
          receiptLine: entry.rawLine,
        });
      } else {
        unmatched.push({ name: entry.name, qty: entry.qty, rawLine: entry.rawLine });
      }
    }

    if (matched.length || created.length) {
      touchSettings(store);
    }
    return {
      parsedCount: parsed.length,
      matched,
      created,
      unmatched,
    };
  };
  return typeof store?.tx === 'function' ? store.tx(run) : run();
}

export function createStaple(store, raw, { actor = 'owner' } = {}) {
  initializePersonalHub(store);
  const data = normalizeStapleInput(raw, { partial: false, actor });
  const id = 'phs_' + randomBytes(8).toString('hex');
  const ts = nowIso(store);
  store.db
    .prepare(
      `INSERT INTO wp_personal_staples
       (id, name, store, category, qty, cadence_days, last_bought_at, status, product_url, asin, note, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      data.name,
      data.store,
      data.category,
      data.qty,
      data.cadenceDays,
      data.lastBoughtAt,
      data.status,
      data.productUrl,
      data.asin,
      data.note,
      data.updatedBy,
      ts,
    );
  touchSettings(store);
  return rowToStaple(store.db.prepare('SELECT * FROM wp_personal_staples WHERE id=?').get(id));
}

export function updateStaple(store, id, raw, { actor = 'owner' } = {}) {
  initializePersonalHub(store);
  const existing = store.db.prepare('SELECT * FROM wp_personal_staples WHERE id=?').get(id);
  if (!existing) throw new InputError('Grocery item not found.', { status: 404, code: 'NOT_FOUND' });
  const patch = normalizeStapleInput(raw, { partial: true, actor });
  const ts = nowIso(store);
  store.db
    .prepare(
      `UPDATE wp_personal_staples
       SET name=?, store=?, category=?, qty=?, cadence_days=?, last_bought_at=?, status=?, product_url=?, asin=?, note=?, updated_by=?, updated_at=?
       WHERE id=?`,
    )
    .run(
      patch.name ?? existing.name,
      patch.store ?? existing.store,
      patch.category ?? existing.category,
      patch.qty ?? existing.qty,
      'cadenceDays' in patch ? patch.cadenceDays : existing.cadence_days,
      'lastBoughtAt' in patch ? patch.lastBoughtAt : existing.last_bought_at,
      patch.status ?? existing.status,
      patch.productUrl ?? existing.product_url,
      patch.asin ?? existing.asin,
      patch.note ?? existing.note,
      patch.updatedBy,
      ts,
      id,
    );
  touchSettings(store);
  return rowToStaple(store.db.prepare('SELECT * FROM wp_personal_staples WHERE id=?').get(id));
}

export function toggleStaple(store, id, { action = 'toggle', actor = 'owner', daysAgo = null, lastBoughtAt = null } = {}) {
  initializePersonalHub(store);
  const existing = store.db.prepare('SELECT * FROM wp_personal_staples WHERE id=?').get(id);
  if (!existing) throw new InputError('Grocery item not found.', { status: 404, code: 'NOT_FOUND' });
  const nowDate = typeof store?.clock === 'function' ? store.clock() : new Date();
  const ts = nowDate.toISOString();
  const resolveBoughtTs = () => {
    if (typeof lastBoughtAt === 'string' && lastBoughtAt.trim() && Number.isFinite(Date.parse(lastBoughtAt))) {
      return new Date(Date.parse(lastBoughtAt)).toISOString();
    }
    if (daysAgo !== null && daysAgo !== undefined && daysAgo !== '') {
      const n = Number(daysAgo);
      if (Number.isFinite(n) && n >= 0 && n <= 365) {
        return new Date(nowDate.getTime() - n * 24 * 60 * 60 * 1000).toISOString();
      }
    }
    return ts;
  };
  let nextStatus = existing.status;
  let nextBought = existing.last_bought_at;
  if (action === 'mark_bought') {
    nextStatus = 'stocked';
    nextBought = resolveBoughtTs();
  } else if (action === 'need') {
    nextStatus = 'need';
  } else if (action === 'stocked') {
    nextStatus = 'stocked';
    nextBought = resolveBoughtTs();
  } else if (action === 'reset_bought') {
    nextStatus = 'stocked';
    nextBought = null;
  } else {
    if (existing.status === 'need' || existing.status === 'in_cart') {
      nextStatus = 'stocked';
      nextBought = resolveBoughtTs();
    } else {
      nextStatus = 'need';
    }
  }
  store.db
    .prepare('UPDATE wp_personal_staples SET status=?, last_bought_at=?, updated_by=?, updated_at=? WHERE id=?')
    .run(nextStatus, nextBought, actor, ts, id);
  touchSettings(store);
  return rowToStaple(store.db.prepare('SELECT * FROM wp_personal_staples WHERE id=?').get(id));
}

export function markStoreOrdered(store, { storeName = null, actor = 'owner' } = {}) {
  initializePersonalHub(store);
  const ts = nowIso(store);
  let res;
  if (storeName && typeof storeName === 'string' && storeName.trim()) {
    res = store.db
      .prepare(
        "UPDATE wp_personal_staples SET status='stocked', last_bought_at=?, updated_by=?, updated_at=? WHERE store=? AND status IN ('need','in_cart')",
      )
      .run(ts, actor, ts, storeName.trim());
  } else {
    res = store.db
      .prepare(
        "UPDATE wp_personal_staples SET status='stocked', last_bought_at=?, updated_by=?, updated_at=? WHERE status IN ('need','in_cart')",
      )
      .run(ts, actor, ts);
  }
  touchSettings(store);
  return { orderedCount: res.changes, at: ts };
}

export function deleteStaple(store, id) {
  initializePersonalHub(store);
  const res = store.db.prepare('DELETE FROM wp_personal_staples WHERE id=?').run(id);
  if (!res.changes) throw new InputError('Grocery item not found.', { status: 404, code: 'NOT_FOUND' });
  touchSettings(store);
  return { deleted: true, id };
}

export function importIcsToHub(
  store,
  { icsText = '', windowDays = 60, visibility = 'household', source = 'ics', actor = 'owner' } = {},
) {
  initializePersonalHub(store);
  if (typeof icsText !== 'string' || !icsText.trim()) {
    throw new InputError('Paste or upload an .ics calendar file.');
  }
  if (icsText.length > 1024 * 1024) {
    throw new InputError('Calendar file must be 1 MB or smaller.');
  }
  if (!icsText.includes('BEGIN:VEVENT')) {
    throw new InputError('No calendar events (BEGIN:VEVENT) found in that .ics file.');
  }
  const vis = String(visibility || 'household').trim().toLowerCase();
  if (vis !== 'household' && vis !== 'private') {
    throw new InputError('Visibility must be private or household.');
  }
  const days = Math.max(1, Math.min(365, Math.round(Number(windowDays) || 60)));
  const nowDate = typeof store?.clock === 'function' ? store.clock() : new Date();
  const nowMs = nowDate.getTime();
  const ts = nowDate.toISOString();
  const parsed = parseIcsEvents(icsText, { nowMs, windowDays: days }).slice(0, 100);
  if (!parsed.length) {
    return { imported: 0, updated: 0, skipped: 0, totalParsed: 0, windowDays: days };
  }

  const run = () => {
    const existingRows = store.db.prepare('SELECT * FROM wp_personal_hub_items').all().map(rowToItem);
    const byUid = new Map();
    const byKey = new Map();
    for (const row of existingRows) {
      if (row.meta?.icsUid) byUid.set(String(row.meta.icsUid), row);
      if (row.section === 'schedule' && row.dueAt) {
        byKey.set(`${row.dueAt}|${row.title.trim().toLowerCase()}`, row);
      }
    }
    let imported = 0;
    let updated = 0;
    let skipped = 0;
    for (const ev of parsed) {
      const draft = icsEventToHubItem(ev, { visibility: vis, source, verifiedAt: ts });
      const uid = draft.meta?.icsUid || '';
      const fallbackKey = draft.dueAt ? `${draft.dueAt}|${draft.title.trim().toLowerCase()}` : '';
      const match = (uid && byUid.get(uid)) || (fallbackKey && byKey.get(fallbackKey)) || null;
      if (match) {
        const nextMeta = {
          ...(match.meta && typeof match.meta === 'object' ? match.meta : {}),
          ...draft.meta,
          calendarAddedAt: match.meta?.calendarAddedAt || ts,
        };
        const saved = updateHubItem(
          store,
          match.id,
          {
            title: draft.title,
            detail: draft.detail || match.detail,
            dueAt: draft.dueAt,
            dueLabel: draft.dueLabel,
            calendar: draft.calendar,
            meta: nextMeta,
          },
          { actor },
        );
        if (uid) byUid.set(uid, saved);
        if (fallbackKey) byKey.set(fallbackKey, saved);
        updated += 1;
      } else {
        const created = createHubItem(store, draft, { actor });
        if (uid) byUid.set(uid, created);
        if (fallbackKey) byKey.set(fallbackKey, created);
        imported += 1;
      }
    }
    return { imported, updated, skipped, totalParsed: parsed.length, windowDays: days };
  };
  return typeof store?.tx === 'function' ? store.tx(run) : run();
}

export function syncHubBatch(
  store,
  { items = [], staples = [], workouts = [], metrics = [], householdName, nutrition, source = 'agent', verifiedAt = null, actor = 'agent' } = {},
) {
  initializePersonalHub(store);
  if (!Array.isArray(items) || !Array.isArray(staples)) {
    throw new InputError('Sync payload requires items and staples arrays.');
  }
  if (items.length > 100 || staples.length > 100) {
    throw new InputError('Sync batch is limited to 100 items and 100 staples per request.');
  }
  const ts = verifiedAt && Number.isFinite(Date.parse(verifiedAt)) ? new Date(Date.parse(verifiedAt)).toISOString() : nowIso(store);
  const cleanSource = String(source || actor || 'agent').trim().slice(0, 48) || 'agent';

  const run = () => {
    if (householdName !== undefined || nutrition !== undefined) {
      const settingsPatch = {};
      if (householdName !== undefined) settingsPatch.householdName = householdName;
      if (nutrition !== undefined) settingsPatch.nutrition = nutrition;
      updateHubSettings(store, settingsPatch, { actor });
    }
    const existingItems = store.db.prepare('SELECT * FROM wp_personal_hub_items').all().map(rowToItem);
    const itemsById = new Map(existingItems.map((x) => [x.id, x]));
    const itemsBySyncKey = new Map();
    for (const x of existingItems) {
      if (x.meta?.syncKey) itemsBySyncKey.set(String(x.meta.syncKey), x);
    }

    let itemsCreated = 0;
    let itemsUpdated = 0;
    for (const rawItem of items) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
        throw new InputError('Each sync item must be a JSON object.');
      }
      const syncKey = String(rawItem.syncKey || rawItem.meta?.syncKey || '').trim().slice(0, 120);
      const match = (rawItem.id && itemsById.get(rawItem.id)) || (syncKey && itemsBySyncKey.get(syncKey)) || null;
      const mergedMeta = {
        ...(match?.meta && typeof match.meta === 'object' ? match.meta : {}),
        ...(rawItem.meta && typeof rawItem.meta === 'object' && !Array.isArray(rawItem.meta) ? rawItem.meta : {}),
        source: cleanSource,
        verifiedAt: ts,
        ...(syncKey ? { syncKey } : {}),
      };
      const payload = { ...rawItem, meta: mergedMeta };
      delete payload.id;
      delete payload.syncKey;
      if (match) {
        const saved = updateHubItem(store, match.id, payload, { actor });
        itemsById.set(saved.id, saved);
        if (syncKey) itemsBySyncKey.set(syncKey, saved);
        itemsUpdated += 1;
      } else {
        const saved = createHubItem(store, payload, { actor });
        itemsById.set(saved.id, saved);
        if (syncKey) itemsBySyncKey.set(syncKey, saved);
        itemsCreated += 1;
      }
    }

    const existingStaples = store.db.prepare('SELECT * FROM wp_personal_staples').all().map(rowToStaple);
    const staplesById = new Map(existingStaples.map((x) => [x.id, x]));
    const staplesByKey = new Map(
      existingStaples.map((x) => [`${x.name.trim().toLowerCase()}|${(x.store || 'Whole Foods').trim().toLowerCase()}`, x]),
    );

    let staplesCreated = 0;
    let staplesUpdated = 0;
    for (const rawStaple of staples) {
      if (!rawStaple || typeof rawStaple !== 'object' || Array.isArray(rawStaple)) {
        throw new InputError('Each sync grocery staple must be a JSON object.');
      }
      const key = rawStaple.name
        ? `${String(rawStaple.name).trim().toLowerCase()}|${String(rawStaple.store || 'Whole Foods').trim().toLowerCase()}`
        : '';
      const match = (rawStaple.id && staplesById.get(rawStaple.id)) || (key && staplesByKey.get(key)) || null;
      const payload = { ...rawStaple };
      delete payload.id;
      if (match) {
        const saved = updateStaple(store, match.id, payload, { actor });
        staplesById.set(saved.id, saved);
        if (key) staplesByKey.set(key, saved);
        staplesUpdated += 1;
      } else {
        const saved = createStaple(store, payload, { actor });
        staplesById.set(saved.id, saved);
        if (key) staplesByKey.set(key, saved);
        staplesCreated += 1;
      }
    }

    let workoutsCreated = 0;
    let workoutsUpdated = 0;
    if (Array.isArray(workouts)) {
      for (const rawW of workouts.slice(0, 100)) {
        const res = upsertFitnessWorkout(store, rawW, { actor, defaultSource: cleanSource });
        if (res.created) workoutsCreated += 1;
        else workoutsUpdated += 1;
      }
    }
    let metricsUpserted = 0;
    if (Array.isArray(metrics)) {
      for (const rawM of metrics.slice(0, 90)) {
        const res = upsertFitnessMetricDay(store, rawM, { actor, defaultSource: cleanSource });
        if (res) metricsUpserted += 1;
      }
    }

    return {
      itemsCreated,
      itemsUpdated,
      staplesCreated,
      staplesUpdated,
      workoutsCreated,
      workoutsUpdated,
      metricsUpserted,
      source: cleanSource,
      verifiedAt: ts,
    };
  };
  return typeof store?.tx === 'function' ? store.tx(run) : run();
}

export function updateHubSettings(store, raw = {}, { actor = 'owner' } = {}) {
  initializePersonalHub(store);
  const current = readSettings(store);
  const ts = nowIso(store);
  let householdName = current.householdName;
  if ('householdName' in raw) {
    const v = String(raw.householdName || '').replace(/\s+/g, ' ').trim();
    if (!v || v.length > 60) throw new InputError('Household name must be 1 to 60 characters.');
    householdName = v;
  }
  let fridgeAudit = current.fridgeAudit;
  if ('fridgeAudit' in raw) {
    if (raw.fridgeAudit == null) {
      fridgeAudit = null;
    } else if (typeof raw.fridgeAudit === 'object') {
      const note = String(raw.fridgeAudit.note || '').trim().slice(0, 600);
      const by = raw.fridgeAudit.by === 'partner' ? 'partner' : 'owner';
      let photoDataUrl = null;
      if (typeof raw.fridgeAudit.photoDataUrl === 'string' && raw.fridgeAudit.photoDataUrl.trim()) {
        const p = raw.fridgeAudit.photoDataUrl.trim();
        if (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p) || p.length > MAX_PHOTO_DATA_URL_BYTES) {
          throw new InputError('Fridge photo must be a compressed JPEG, PNG, or WebP image under 250 KB.');
        }
        photoDataUrl = p;
      }
      fridgeAudit = { note, by, photoDataUrl, at: ts };
    }
  }
  let nutrition = current.nutrition;
  if ('nutrition' in raw) {
    nutrition = normalizeNutritionInput(raw.nutrition, { actor, updatedAt: ts });
  }
  store.db
    .prepare(
      `INSERT INTO wp_personal_hub_settings(singleton, household_name, fridge_audit_json, nutrition_json, updated_at)
       VALUES(1, ?, ?, ?, ?)
       ON CONFLICT(singleton) DO UPDATE SET household_name=excluded.household_name, fridge_audit_json=excluded.fridge_audit_json, nutrition_json=excluded.nutrition_json, updated_at=excluded.updated_at`,
    )
    .run(householdName, fridgeAudit ? JSON.stringify(fridgeAudit) : null, nutrition ? JSON.stringify(nutrition) : null, ts);
  notifyStoreChange(store);
  return readSettings(store);
}

export function createOrRotateShare(store, { label = 'Partner link' } = {}) {
  initializePersonalHub(store);
  const cleanLabel = String(label || 'Partner link').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Partner link';
  const token = 'sh_' + randomBytes(24).toString('hex');
  const tokenHash = hashToken(token);
  const id = 'psh_' + randomBytes(6).toString('hex');
  const ts = nowIso(store);
  store.db.prepare('UPDATE wp_household_shares SET revoked_at=? WHERE revoked_at IS NULL').run(ts);
  store.db
    .prepare(
      'INSERT INTO wp_household_shares(id, label, token_hash, token_plain, created_at, revoked_at) VALUES(?, ?, ?, ?, ?, NULL)',
    )
    .run(id, cleanLabel, tokenHash, token, ts);
  touchSettings(store);
  return { id, label: cleanLabel, token, path: '/h/' + token, createdAt: ts };
}

export function revokeShare(store) {
  initializePersonalHub(store);
  const ts = nowIso(store);
  const res = store.db.prepare('UPDATE wp_household_shares SET revoked_at=?, token_plain=NULL WHERE revoked_at IS NULL').run(ts);
  touchSettings(store);
  return { revoked: res.changes > 0, at: ts };
}

export function upsertFitnessWorkout(store, raw, { actor = 'owner', defaultSource = 'manual' } = {}) {
  initializePersonalHub(store);
  const nowMs = typeof store?.clock === 'function' ? store.clock().getTime() : Date.now();
  const ts = new Date(nowMs).toISOString();
  const data = normalizeWorkoutInput(raw, { actor, defaultSource, nowMs });
  const existing = data.externalId
    ? store.db
        .prepare('SELECT * FROM wp_personal_fitness_workouts WHERE source=? AND external_id=? LIMIT 1')
        .get(data.source, data.externalId)
    : null;
  if (existing) {
    store.db
      .prepare(
        `UPDATE wp_personal_fitness_workouts
         SET title=?, kind=?, started_at=?, duration_min=?, active_kcal=?, distance_mi=?, avg_hr_bpm=?, score=?, effort=?, notes=?, meta_json=?, updated_by=?, updated_at=?
         WHERE id=?`,
      )
      .run(
        data.title,
        data.kind,
        data.startedAt,
        data.durationMin ?? existing.duration_min,
        data.activeKcal ?? existing.active_kcal,
        data.distanceMi ?? existing.distance_mi,
        data.avgHrBpm ?? existing.avg_hr_bpm,
        data.score ?? existing.score,
        data.effort || existing.effort,
        data.notes || existing.notes,
        JSON.stringify({ ...parseJsonSafe(existing.meta_json, {}), ...data.meta }),
        data.updatedBy,
        ts,
        existing.id,
      );
    touchSettings(store);
    return {
      created: false,
      workout: rowToWorkout(store.db.prepare('SELECT * FROM wp_personal_fitness_workouts WHERE id=?').get(existing.id)),
    };
  }
  const id = 'pfw_' + randomBytes(8).toString('hex');
  store.db
    .prepare(
      `INSERT INTO wp_personal_fitness_workouts
       (id, source, external_id, title, kind, started_at, duration_min, active_kcal, distance_mi, avg_hr_bpm, score, effort, notes, meta_json, updated_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      data.source,
      data.externalId,
      data.title,
      data.kind,
      data.startedAt,
      data.durationMin,
      data.activeKcal,
      data.distanceMi,
      data.avgHrBpm,
      data.score,
      data.effort,
      data.notes,
      JSON.stringify(data.meta),
      data.updatedBy,
      ts,
      ts,
    );
  touchSettings(store);
  return {
    created: true,
    workout: rowToWorkout(store.db.prepare('SELECT * FROM wp_personal_fitness_workouts WHERE id=?').get(id)),
  };
}

export function deleteFitnessWorkout(store, id) {
  initializePersonalHub(store);
  const res = store.db.prepare('DELETE FROM wp_personal_fitness_workouts WHERE id=?').run(id);
  if (!res.changes) throw new InputError('Workout not found.', { status: 404, code: 'NOT_FOUND' });
  touchSettings(store);
  return { deleted: true, id };
}

export function upsertFitnessMetricDay(store, raw, { actor = 'owner', defaultSource = 'apple_health' } = {}) {
  initializePersonalHub(store);
  const nowMs = typeof store?.clock === 'function' ? store.clock().getTime() : Date.now();
  const ts = new Date(nowMs).toISOString();
  const data = normalizeMetricDayInput(raw, { actor, defaultSource, nowMs });
  if (!data) return null;
  const existing = store.db.prepare('SELECT * FROM wp_personal_fitness_metrics WHERE day=?').get(data.day);
  const prevSources = existing ? parseJsonSafe(existing.sources_json, []) : [];
  const sources = Array.from(new Set([...(Array.isArray(prevSources) ? prevSources : []), data.source]));
  if (existing) {
    store.db
      .prepare(
        `UPDATE wp_personal_fitness_metrics
         SET source=?, steps=?, active_kcal=?, exercise_min=?, sleep_hours=?, hrv_ms=?, resting_hr_bpm=?, vo2_max=?, weight_lb=?, readiness_score=?, notes=?, sources_json=?, updated_by=?, updated_at=?
         WHERE day=?`,
      )
      .run(
        data.source,
        data.steps ?? existing.steps,
        data.activeKcal ?? existing.active_kcal,
        data.exerciseMin ?? existing.exercise_min,
        data.sleepHours ?? existing.sleep_hours,
        data.hrvMs ?? existing.hrv_ms,
        data.restingHrBpm ?? existing.resting_hr_bpm,
        data.vo2Max ?? existing.vo2_max,
        data.weightLb ?? existing.weight_lb,
        data.readinessScore ?? existing.readiness_score,
        data.notes || existing.notes,
        JSON.stringify(sources),
        data.updatedBy,
        ts,
        data.day,
      );
  } else {
    store.db
      .prepare(
        `INSERT INTO wp_personal_fitness_metrics
         (day, source, steps, active_kcal, exercise_min, sleep_hours, hrv_ms, resting_hr_bpm, vo2_max, weight_lb, readiness_score, notes, sources_json, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        data.day,
        data.source,
        data.steps,
        data.activeKcal,
        data.exerciseMin,
        data.sleepHours,
        data.hrvMs,
        data.restingHrBpm,
        data.vo2Max,
        data.weightLb,
        data.readinessScore,
        data.notes,
        JSON.stringify(sources),
        data.updatedBy,
        ts,
      );
  }
  touchSettings(store);
  return rowToMetricDay(store.db.prepare('SELECT * FROM wp_personal_fitness_metrics WHERE day=?').get(data.day));
}

export function importFitnessPayload(
  store,
  rawPayload,
  { format = 'auto', defaultSource = 'apple_health', actor = 'owner', windowDays = 90 } = {},
) {
  initializePersonalHub(store);
  const nowMs = typeof store?.clock === 'function' ? store.clock().getTime() : Date.now();
  const parsed = parseFitnessIntake(rawPayload, { format, defaultSource, nowMs, windowDays });
  const run = () => {
    let workoutsCreated = 0;
    let workoutsUpdated = 0;
    for (const w of parsed.workouts.slice(0, 250)) {
      const res = upsertFitnessWorkout(store, w, { actor, defaultSource: w.source || parsed.source });
      if (res.created) workoutsCreated += 1;
      else workoutsUpdated += 1;
    }
    let metricsUpserted = 0;
    for (const m of parsed.metrics.slice(0, 180)) {
      const saved = upsertFitnessMetricDay(store, m, { actor, defaultSource: m.source || parsed.source });
      if (saved) metricsUpserted += 1;
    }
    return {
      format: parsed.detectedFormat,
      source: parsed.source,
      workoutsCreated,
      workoutsUpdated,
      metricsUpserted,
    };
  };
  return typeof store?.tx === 'function' ? store.tx(run) : run();
}

export function createOrRotateFitnessIntake(store, { label = 'Fitness intake' } = {}) {
  initializePersonalHub(store);
  const cleanLabel = String(label || 'Fitness intake').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Fitness intake';
  const token = 'fi_' + randomBytes(24).toString('hex');
  const tokenHash = hashToken(token);
  const id = 'pfi_' + randomBytes(6).toString('hex');
  const ts = nowIso(store);
  store.db.prepare('UPDATE wp_fitness_intake_tokens SET revoked_at=? WHERE revoked_at IS NULL').run(ts);
  store.db
    .prepare(
      'INSERT INTO wp_fitness_intake_tokens(id, label, token_hash, token_plain, created_at, revoked_at) VALUES(?, ?, ?, ?, ?, NULL)',
    )
    .run(id, cleanLabel, tokenHash, token, ts);
  touchSettings(store);
  return { id, label: cleanLabel, token, path: '/api/fitness-intake/' + token, createdAt: ts };
}

export function revokeFitnessIntake(store) {
  initializePersonalHub(store);
  const ts = nowIso(store);
  const res = store.db.prepare('UPDATE wp_fitness_intake_tokens SET revoked_at=?, token_plain=NULL WHERE revoked_at IS NULL').run(ts);
  touchSettings(store);
  return { revoked: res.changes > 0, at: ts };
}

export function resolveFitnessIntakeToken(workspace, token) {
  if (typeof token !== 'string' || !FITNESS_TOKEN_RE.test(token)) return null;
  const wantBuf = Buffer.from(hashToken(token), 'hex');
  for (const org of workspace.list()) {
    let store;
    try {
      store = workspace.get(org.id);
    } catch {
      continue;
    }
    const tableExists = store.db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='wp_fitness_intake_tokens'")
      .get();
    if (!tableExists) continue;
    const rows = store.db
      .prepare('SELECT id, label, token_hash, created_at FROM wp_fitness_intake_tokens WHERE revoked_at IS NULL')
      .all();
    for (const row of rows) {
      if (typeof row.token_hash !== 'string' || row.token_hash.length !== 64) continue;
      const gotBuf = Buffer.from(row.token_hash, 'hex');
      if (gotBuf.length === wantBuf.length && timingSafeEqual(gotBuf, wantBuf)) {
        return { store, orgId: org.id, intake: { id: row.id, label: row.label, createdAt: row.created_at } };
      }
    }
  }
  return null;
}

export function resolveHouseholdShare(workspace, token) {
  if (typeof token !== 'string' || !SHARE_TOKEN_RE.test(token)) return null;
  const wantBuf = Buffer.from(hashToken(token), 'hex');
  for (const org of workspace.list()) {
    let store;
    try {
      store = workspace.get(org.id);
    } catch {
      continue;
    }
    const tableExists = store.db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='wp_household_shares'")
      .get();
    if (!tableExists) continue;
    const rows = store.db
      .prepare('SELECT id, label, token_hash, created_at FROM wp_household_shares WHERE revoked_at IS NULL')
      .all();
    for (const row of rows) {
      if (typeof row.token_hash !== 'string' || row.token_hash.length !== 64) continue;
      const gotBuf = Buffer.from(row.token_hash, 'hex');
      if (gotBuf.length === wantBuf.length && timingSafeEqual(gotBuf, wantBuf)) {
        return { store, orgId: org.id, share: { id: row.id, label: row.label, createdAt: row.created_at } };
      }
    }
  }
  return null;
}
