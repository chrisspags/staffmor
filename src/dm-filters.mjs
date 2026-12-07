import { InputError } from './validate.mjs';

export const DM_FILTERS_SQL = `
CREATE TABLE IF NOT EXISTS member_dm_filters (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  thoughts INTEGER NOT NULL DEFAULT 1,
  office INTEGER NOT NULL DEFAULT 1,
  steps INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
`;

function ensureSchema(db) {
  db.exec(DM_FILTERS_SQL);
}

export function normalizeServerDmFilters(raw) {
  return {
    thoughts: raw?.thoughts !== false && raw?.thoughts !== 0,
    office: raw?.office !== false && raw?.office !== 0,
    steps: raw?.steps !== false && raw?.steps !== 0,
  };
}

export function readDmFilters(store, memberId) {
  ensureSchema(store.db);
  const row = store.db.prepare('SELECT thoughts, office, steps, updated_at FROM member_dm_filters WHERE member_id = ?').get(memberId);
  if (!row) return { thoughts: true, office: true, steps: true, updatedAt: null };
  return {
    thoughts: Boolean(row.thoughts),
    office: Boolean(row.office),
    steps: Boolean(row.steps),
    updatedAt: row.updated_at || null,
  };
}

export function writeDmFilters(store, memberId, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InputError('Send DM filter preferences as {thoughts, office, steps}.', { status: 400, code: 'BAD_DM_FILTERS' });
  }
  for (const k of Object.keys(input)) {
    if (!['thoughts', 'office', 'steps'].includes(k)) {
      throw new InputError('Unexpected DM filter preference field: ' + k, { status: 400, code: 'BAD_DM_FILTERS' });
    }
    if (input[k] !== undefined && typeof input[k] !== 'boolean') {
      throw new InputError('Each DM filter preference must be a boolean.', { status: 400, code: 'BAD_DM_FILTERS' });
    }
  }
  ensureSchema(store.db);
  const current = readDmFilters(store, memberId);
  const next = {
    thoughts: input.thoughts !== undefined ? input.thoughts : current.thoughts,
    office: input.office !== undefined ? input.office : current.office,
    steps: input.steps !== undefined ? input.steps : current.steps,
  };
  const now = store.clock().toISOString();
  store.db.prepare(
    'INSERT INTO member_dm_filters(member_id, thoughts, office, steps, updated_at) VALUES(?, ?, ?, ?, ?) ' +
    'ON CONFLICT(member_id) DO UPDATE SET thoughts=excluded.thoughts, office=excluded.office, steps=excluded.steps, updated_at=excluded.updated_at',
  ).run(memberId, next.thoughts ? 1 : 0, next.office ? 1 : 0, next.steps ? 1 : 0, now);
  return { ...next, updatedAt: now };
}
