import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { InputError, obj, str, clientId as checkClientId, notFound } from './validate.mjs';
import { LIMITS } from './contract.mjs';
import { claudeModels as readClaudeModels, customCliModels as readCustomCliModels, geminiModels as readGeminiModels, CLAUDE_EFFORTS, CUSTOM_CLI_EFFORTS, CLAUDE_FALLBACK, claudeCliModels, claudeCliVersion as readClaudeCliVersion } from './agent-models.mjs';

const TABLE = `CREATE TABLE IF NOT EXISTS seat_profile_changes(
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id TEXT NOT NULL UNIQUE,
  seat_id TEXT NOT NULL,
  field TEXT NOT NULL CHECK (field IN ('name', 'job', 'model', 'effort', 'backupModel', 'backupEffort')),
  before TEXT,
  after TEXT,
  member_id TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS seat_profile_changes_by_seat ON seat_profile_changes(seat_id, field, seq);
CREATE TABLE IF NOT EXISTS seat_model_uses(
  seat_id TEXT PRIMARY KEY,
  model TEXT NOT NULL,
  turn_id TEXT,
  at TEXT NOT NULL
);`;
const USE_COLUMNS = { effort: 'TEXT', backup_model: 'TEXT', backup_effort: 'TEXT', backup_turn_id: 'TEXT', backup_outcome: 'TEXT', backup_at: 'TEXT' };
const ready = new WeakSet();
function table(store) { if (!ready.has(store.db)) { store.db.exec(TABLE); upgrade(store); ready.add(store.db); } }
function upgrade(store) {
  const t = store.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'seat_profile_changes'").get();
  const old = !String(t && t.sql).includes("'backupEffort'");
  const have = new Set(store.db.prepare('PRAGMA table_info(seat_model_uses)').all().map((c) => c.name));
  const add = Object.keys(USE_COLUMNS).filter((c) => !have.has(c));
  if (!old && !add.length) return;
  store.tx(() => {
    if (old) {
      store.db.exec(TABLE.split(';')[0].replace('IF NOT EXISTS seat_profile_changes(', 'seat_profile_changes_1020gr('));
      store.db.exec('INSERT INTO seat_profile_changes_1020gr(seq, client_id, seat_id, field, before, after, member_id, at) SELECT seq, client_id, seat_id, field, before, after, member_id, at FROM seat_profile_changes');
      store.db.exec('DROP TABLE seat_profile_changes');
      store.db.exec('ALTER TABLE seat_profile_changes_1020gr RENAME TO seat_profile_changes');
      store.db.exec('CREATE INDEX IF NOT EXISTS seat_profile_changes_by_seat ON seat_profile_changes(seat_id, field, seq)');
    }
    for (const c of add) store.db.exec('ALTER TABLE seat_model_uses ADD COLUMN ' + c + ' ' + USE_COLUMNS[c]);
  });
}

const refuse = (message, status = 422, code = 'PROFILE_REFUSED') => new InputError(message, { status, code });
const FIELD_WORD = { name: 'name', job: 'title', model: 'model', effort: 'reasoning effort', backupModel: 'backup model', backupEffort: 'backup’s effort' };
const FIELDS = Object.keys(FIELD_WORD);
const MODEL_FIELDS = ['model', 'effort', 'backupModel', 'backupEffort'];
const EFFORT = /^[a-z][a-z0-9_-]{0,19}$/;
export const EFFORT_WORD = Object.freeze({ none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra' });

export const CLAUDE_MODELS = CLAUDE_FALLBACK;
export const RUNNER_DEFAULT = 'claude-opus-5-5';
const CLAUDE_EFFORT_LIST = CLAUDE_EFFORTS.map((id) => ({ id, label: EFFORT_WORD[id] || id }));
const CUSTOM_CLI_EFFORT_LIST = CUSTOM_CLI_EFFORTS.map((id) => ({ id, label: EFFORT_WORD[id] || id }));

function parseRunnerSeats(raw) {
  const j = JSON.parse(raw);
  const out = new Map();
  for (const [project, seatId] of Object.entries(j && j.projects || {})) if (/^[a-z0-9][a-z0-9._-]{0,63}$/.test(project) && /^seat_[a-z2-7]{20}$/.test(String(seatId))) out.set(seatId, [...(out.get(seatId) || []), project]);
  return out;
}
export function runnerSeats(runner) {
  if (!runner) return new Map();
  try { return parseRunnerSeats(fs.readFileSync(path.join(runner, 'seat-projects.json'), 'utf8')); } catch { return new Map(); }
}
export async function runnerSeatsAsync(runner) {
  if (!runner) return new Map();
  try { return parseRunnerSeats(await fsp.readFile(path.join(runner, 'seat-projects.json'), 'utf8')); } catch { return new Map(); }
}

export function modelKind(seat, cli, program = null) {
  if (seat.platform === 'chatgpt') return 'gpt';
  if (seat.platform === 'claude') return cli.has(seat.id) ? 'claude-cli' : 'claude-app';
  if (seat.platform === 'connector' && program === 'customcli') return 'customcli';
  if (seat.platform === 'connector' && (program === 'agy' || program === 'gemini')) return 'gemini';
  return 'none';
}
const CHOICE_KINDS = ['gpt', 'claude-cli', 'customcli', 'gemini'];

function chosenModel(store, seatId) { const c = chosen(store, seatId, 'model'); return c ? { model: c.value, at: c.at } : null; }
function chosen(store, seatId, field) {
  table(store);
  const r = store.db.prepare('SELECT after, at FROM seat_profile_changes WHERE seat_id = ? AND field = ? ORDER BY seq DESC LIMIT 1').get(seatId, field);
  return r && r.after ? { value: r.after, at: r.at } : null;
}
const valueOf = (store, seatId, field) => chosen(store, seatId, field)?.value ?? null;

export function seatProfile(store, seatId, { runner, runnerSeatsMap = null, gptModels, claudeModels = readClaudeModels, customCliModels = readCustomCliModels, geminiModels = readGeminiModels, claudeCliVersion = readClaudeCliVersion, connectorProgram = null, desktopRunning = null }) {
  table(store);
  const seat = store.seat(seatId);
  if (!seat) throw notFound('That agent');
  const kind = modelKind(seat, runnerSeatsMap || runnerSeats(runner), connectorProgram);
  const chosen = CHOICE_KINDS.includes(kind) ? chosenModel(store, seat.id) : null;
  const use = CHOICE_KINDS.includes(kind) ? store.db.prepare('SELECT * FROM seat_model_uses WHERE seat_id = ?').get(seat.id) : null;
  const effort = CHOICE_KINDS.includes(kind) ? valueOf(store, seat.id, 'effort') : null, backupModel = kind === 'gpt' ? valueOf(store, seat.id, 'backupModel') : null;
  const backupEffort = backupModel ? valueOf(store, seat.id, 'backupEffort') : null;
  const list = kind === 'gpt' ? gptModels() : kind === 'claude-cli' ? claudeCliModels(claudeModels(), claudeCliVersion()) : kind === 'claude-app' ? claudeModels() : kind === 'customcli' ? customCliModels() : kind === 'gemini' ? geminiModels() : null;
  const options = list ? (list.models || []) : [];
  const efforts = kind === 'claude-cli' || kind === 'claude-app' ? CLAUDE_EFFORT_LIST : kind === 'customcli' ? CUSTOM_CLI_EFFORT_LIST : [];
  const running = kind === 'claude-app' && desktopRunning ? desktopRunning(seat.id) : null;
  const owner = store.ownerMember();
  const changes = store.db.prepare('SELECT field, before, after, member_id, at FROM seat_profile_changes WHERE seat_id = ? ORDER BY seq DESC LIMIT 3').all(seat.id)
    .map((r) => ({ field: r.field, before: r.before, after: r.after, by: owner && r.member_id === owner.id ? 'owner' : 'member', at: r.at }));
  return {
    seat: { id: seat.id, name: seat.name, job: seat.job, platform: seat.platform, enabled: seat.enabled },
    model: {
      kind,
      chosen: chosen ? chosen.model : null,
      chosenAt: chosen ? chosen.at : null,
      usedAt: use && chosen && use.model === chosen.model && use.at >= chosen.at ? use.at : null,
      options: options.map((m) => ({ id: m.id, label: m.label || m.id, ...(kind === 'gpt' ? { efforts: (m.efforts || []).map((e) => ({ id: e, label: EFFORT_WORD[e] || e })), defaultEffort: m.defaultEffort || null } : {}) })),
      efforts,
      effort,
      backupModel,
      backupEffort,
      backupUse: use && use.backup_at && use.backup_model ? { model: use.backup_model, effort: use.backup_effort || null, outcome: use.backup_outcome || 'started', at: use.backup_at } : null,
      lastOnBackup: !!(use && use.backup_at && use.backup_model && (!use.model || !use.at || use.backup_at > use.at)),
      running,
      unchanged: kind === 'gpt' ? 'Not set here' : kind === 'claude-cli' ? 'Runner default (' + RUNNER_DEFAULT + ')' : kind === 'customcli' || kind === 'gemini' ? 'Not set here' : null,
      canUnset: kind === 'claude-cli' || kind === 'customcli' || kind === 'gemini',
      listedBy: list ? list.source || null : null,
      listError: kind === 'gpt' && !options.length ? (list.error || 'Codex lists no models on this computer.') : null,
    },
    changes,
  };
}

export function changeSeatProfile(store, { memberId, seatId, input, runner, runnerSeatsMap = null, gptModels, claudeModels = readClaudeModels, customCliModels = readCustomCliModels, geminiModels = readGeminiModels, claudeCliVersion = readClaudeCliVersion, connectorProgram = null, desktopRunning = null, at = store.clock().toISOString() }) {
  table(store);
  obj(input, 'The change', ['clientId', 'field', 'value', 'was'], ['clientId', 'field', 'value', 'was']);
  checkClientId(input.clientId, 'The change’s retry key');
  if (!FIELDS.includes(input.field)) throw refuse('Only an agent’s name, title, model, reasoning effort or backup model can be changed here.');
  const owner = store.ownerMember();
  if (!owner || memberId !== owner.id) throw refuse('Only the owner of this office can change an agent’s name, title or model. Nothing was changed.', 403, 'OWNER_ONLY');
  const again = store.db.prepare('SELECT * FROM seat_profile_changes WHERE client_id = ?').get(input.clientId);
  if (again) {
    if (again.seat_id !== seatId || again.field !== input.field || (again.after ?? null) !== (input.value ?? null)) throw refuse('That retry key was used for a different change. Nothing was changed.', 409, 'PROFILE_RETRY_CONFLICT');
    return { replayed: true, profile: seatProfile(store, seatId, { runner, runnerSeatsMap, gptModels, claudeModels, customCliModels, geminiModels, claudeCliVersion, connectorProgram, desktopRunning }) };
  }
  const deps = { runner, runnerSeatsMap, gptModels, claudeModels, customCliModels, geminiModels, claudeCliVersion, connectorProgram, desktopRunning };
  return store.tx(() => {
    const seat = store.seat(seatId);
    if (!seat) throw notFound('That agent');
    if (!seat.enabled) throw refuse(seat.name + ' is archived. Bring them back before changing their ' + FIELD_WORD[input.field] + '.', 409, 'SEAT_ARCHIVED');
    let before, after;
    if (input.field !== 'model' && MODEL_FIELDS.includes(input.field)) {
      ({ before, after } = modelChoice(store, seat, input, deps));
    } else if (input.field === 'model') {
      const kind = modelKind(seat, runnerSeatsMap || runnerSeats(runner), connectorProgram);
      if (kind === 'claude-app') throw refuse(seat.name + '’s model is set in the Claude app, not here. Staffmor can’t set it yet; another Claude session can, in the app. Nothing was changed.', 409, 'MODEL_CHOSEN_IN_APP');
      if (kind === 'none') throw refuse(seat.name + ' has no app chosen yet, so there is no model to pick. Nothing was changed.', 409, 'MODEL_NO_APP');
      before = chosenModel(store, seat.id)?.model ?? null;
      if ((input.was ?? null) !== before) throw refuse(seat.name + '’s model was changed meanwhile, to ' + (before || 'the one set outside Staffmor') + '. Nothing was changed; look again and choose.', 409, 'PROFILE_CHANGED');
      if (input.value === null && kind === 'gpt') throw refuse('Choose one of the models Codex lists. Nothing was changed.', 422, 'MODEL_NOT_LISTED');
      if (input.value !== null && typeof input.value !== 'string') throw refuse('A model is named by its id. Nothing was changed.');
      after = input.value;
      if (after !== null) {
        const list = kind === 'gpt' ? gptModels() : kind === 'claude-cli' ? claudeCliModels(claudeModels(), claudeCliVersion()) : kind === 'customcli' ? customCliModels() : geminiModels();
        if (!(list.models || []).some((m) => m.id === after)) {
          throw refuse(kind === 'gpt'
            ? '“' + after.slice(0, 60) + '” is not one of the models Codex lists on this computer' + (list.error ? ' (' + list.error + ')' : '') + '. Nothing was changed.'
            : '“' + after.slice(0, 60) + '” is not one of the models listed for ' + seat.name + ' here. Nothing was changed.', 422, 'MODEL_NOT_LISTED');
        }
      }
    } else {
      const value = str(input.value, seat.name + '’s ' + FIELD_WORD[input.field], { min: 1, max: input.field === 'name' ? LIMITS.seatName : LIMITS.job });
      before = seat[input.field];
      if (input.was !== before) throw refuse(seat.name + '’s ' + FIELD_WORD[input.field] + ' was changed meanwhile, to “' + before + '”. Nothing was changed; look again and edit.', 409, 'PROFILE_CHANGED');
      after = value;
      if (input.field === 'name' && after !== before && store.snapshot({ totals: false }).seats.some((s) => s.id !== seat.id && s.name.toLowerCase() === after.toLowerCase())) {
        throw refuse('Another agent is already called ' + after + '. Two agents with one name can’t be told apart in the Office. Nothing was changed.', 409, 'NAME_TAKEN');
      }
      if (after !== before) store.updateSeat(seat.id, { [input.field]: after });
    }
    if (after === before) return { replayed: false, unchanged: true, profile: seatProfile(store, seat.id, deps) };
    store.db.prepare('INSERT INTO seat_profile_changes(client_id, seat_id, field, before, after, member_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(input.clientId, seat.id, input.field, before, after, memberId, at);
    store.touch();
    return { replayed: false, profile: seatProfile(store, seat.id, deps) };
  });
}

function modelChoice(store, seat, input, { runner, runnerSeatsMap = null, gptModels, connectorProgram = null }) {
  const kind = modelKind(seat, runnerSeatsMap || runnerSeats(runner), connectorProgram), word = FIELD_WORD[input.field];
  if (kind === 'claude-app') throw refuse(seat.name + '’s ' + word + ' is set in the Claude app, not here. Staffmor can’t set it yet; another Claude session can, in the app. Nothing was changed.', 409, 'MODEL_CHOSEN_IN_APP');
  if (kind === 'gemini' && input.field === 'effort') throw refuse(seat.name + '’s effort is part of its model’s name here, not a separate choice. Nothing was changed.', 409, 'EFFORT_IN_MODEL');
  if (kind !== 'gpt' && input.field !== 'effort') throw refuse(seat.name + '’s ' + word + ' is not set here: only a GPT agent has one in Staffmor. Nothing was changed.', 409, 'MODEL_FIELD_GPT_ONLY');
  if (kind === 'claude-cli' || kind === 'customcli') {
    const before = valueOf(store, seat.id, 'effort');
    if ((input.was ?? null) !== before) throw refuse(seat.name + '’s ' + word + ' was changed meanwhile, to ' + (before || 'none') + '. Nothing was changed; look again and choose.', 409, 'PROFILE_CHANGED');
    const after = input.value === '' ? null : input.value;
    if (after === null) return { before, after };
    if (typeof after !== 'string') throw refuse('An effort is named by its id. Nothing was changed.');
    const list = kind === 'claude-cli' ? CLAUDE_EFFORTS : CUSTOM_CLI_EFFORTS;
    if (!list.includes(after)) throw refuse('“' + after.slice(0, 20) + '” is not an effort ' + seat.name + ' can run with. Nothing was changed.', 422, 'EFFORT_NOT_LISTED');
    return { before, after };
  }
  const before = valueOf(store, seat.id, input.field);
  if ((input.was ?? null) !== before) throw refuse(seat.name + '’s ' + word + ' was changed meanwhile, to ' + (before || 'none') + '. Nothing was changed; look again and choose.', 409, 'PROFILE_CHANGED');
  const after = input.value === '' ? null : input.value;
  if (after === null) return { before, after };
  if (typeof after !== 'string') throw refuse('A ' + word + ' is named by its id. Nothing was changed.');
  const list = gptModels(), models = list.models || [];
  const find = (id) => models.find((m) => m.id === id);
  if (input.field === 'backupModel') {
    if (!find(after)) throw refuse('“' + after.slice(0, 60) + '” is not one of the models Codex lists on this computer' + (list.error ? ' (' + list.error + ')' : '') + '. Nothing was changed.', 422, 'MODEL_NOT_LISTED');
    return { before, after };
  }
  const of = input.field === 'effort' ? chosenModel(store, seat.id)?.model : valueOf(store, seat.id, 'backupModel');
  if (!of) throw refuse(input.field === 'effort' ? 'Choose ' + seat.name + '’s model first; the effort goes with it. Nothing was changed.' : 'Choose a backup model first; the effort goes with it. Nothing was changed.', 409, 'MODEL_FIRST');
  const m = find(of);
  if (!EFFORT.test(after) || !m || !(m.efforts || []).includes(after)) throw refuse('“' + after.slice(0, 20) + '” is not an effort Codex lists for ' + ((m && m.label) || of) + '. Nothing was changed.', 422, 'EFFORT_NOT_LISTED');
  return { before, after };
}

export function recordModelUse(store, seatId, input, at = store.clock().toISOString()) {
  table(store);
  obj(input, 'The model use', ['model', 'turnId', 'effort', 'backup', 'outcome'], ['model']);
  const seat = store.seat(seatId);
  if (!seat) throw notFound('That agent');
  if (typeof input.model !== 'string' || !/^[a-z0-9][a-z0-9._:-]{0,99}$/.test(input.model)) throw refuse('A model is named by its id.');
  const turnId = typeof input.turnId === 'string' && input.turnId.length <= 120 ? input.turnId : null;
  if (input.effort !== undefined && input.effort !== null && (typeof input.effort !== 'string' || !EFFORT.test(input.effort))) throw refuse('An effort is named by its id.');
  if (input.backup !== undefined && typeof input.backup !== 'boolean') throw refuse('“backup” is true or false.');
  if (input.outcome !== undefined && !['started', 'answered'].includes(input.outcome)) throw refuse('A turn’s outcome is “started” or “answered”.');
  const effort = input.effort || null;
  if (input.backup) {
    const outcome = input.outcome || 'started';
    store.db.prepare("INSERT INTO seat_model_uses(seat_id, model, turn_id, at, backup_model, backup_effort, backup_turn_id, backup_outcome, backup_at) VALUES (?, '', NULL, '', ?, ?, ?, ?, ?) ON CONFLICT(seat_id) DO UPDATE SET backup_model = excluded.backup_model, backup_effort = excluded.backup_effort, backup_turn_id = excluded.backup_turn_id, backup_outcome = excluded.backup_outcome, backup_at = excluded.backup_at")
      .run(seat.id, input.model, effort, turnId, outcome, at);
    return { seatId: seat.id, model: input.model, effort, backup: true, outcome, at };
  }
  store.db.prepare('INSERT INTO seat_model_uses(seat_id, model, turn_id, at, effort) VALUES (?, ?, ?, ?, ?) ON CONFLICT(seat_id) DO UPDATE SET model = excluded.model, turn_id = excluded.turn_id, at = excluded.at, effort = excluded.effort').run(seat.id, input.model, turnId, at, effort);
  return { seatId: seat.id, model: input.model, effort, at };
}

export function seatModel(store, seatId) {
  table(store);
  const seat = store.seat(seatId);
  if (!seat) throw notFound('That agent');
  const c = chosenModel(store, seat.id);
  const backupModel = valueOf(store, seat.id, 'backupModel');
  return { seatId: seat.id, platform: seat.platform, model: c ? c.model : null, chosenAt: c ? c.at : null,
    effort: valueOf(store, seat.id, 'effort'), backupModel, backupEffort: backupModel ? valueOf(store, seat.id, 'backupEffort') : null };
}

export const defaultRunner = () => process.env.STAFFMOR_RUNNER_DIR || '';
