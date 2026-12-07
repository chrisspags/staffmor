import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { newId } from './ids.mjs';
import { InputError } from './validate.mjs';
import { readySeatMediaAnyChannel, removeBoundMedia } from './message-media.mjs';
import { itemPhotoNotes, photoNotesByItems } from './photo-notes.mjs';
import { personalContext } from './work-personal-store.mjs';
import { seatProviderInfo } from './swarms-store.mjs';
import { itemHarnessReceipt, harnessReceiptsByItems } from './harnesses.mjs';
import { normalizeCodeInMarkdown } from '../public/plain-code.mjs';

export const RETIRED_ROOMS = ['needs-owner'];
export const OWNER_ITEMS_SQL = `
CREATE TABLE IF NOT EXISTS owner_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  source TEXT NOT NULL,
  client_id TEXT NOT NULL,
  clears TEXT,
  text TEXT NOT NULL,
  speaker_seat_id TEXT,
  is_check INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  cleared_at TEXT,
  cleared_by TEXT,
  UNIQUE (source, client_id)
);
CREATE INDEX IF NOT EXISTS owner_items_open ON owner_items(cleared_at, created_at);
CREATE TABLE IF NOT EXISTS owner_item_attachments (
  id TEXT PRIMARY KEY,
  owner_item_id TEXT NOT NULL REFERENCES owner_items(id),
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_item_id, position)
);
CREATE INDEX IF NOT EXISTS owner_item_attachments_by_item ON owner_item_attachments(owner_item_id, position);
CREATE TABLE IF NOT EXISTS retired_rooms (
  channel_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  last_seq INTEGER NOT NULL,
  retired_at TEXT NOT NULL
);`;

const itemId = () => 'oit_' + randomBytes(10).toString('hex');
const refuse = (status, code, message) => new InputError(message, { status, code });

export function retireRooms(db, clock) {
  const t = clock().toISOString();
  for (const name of RETIRED_ROOMS) {
    const c = db.prepare("SELECT id FROM channels WHERE kind = 'room' AND name = ?").get(name);
    if (!c || db.prepare('SELECT 1 FROM retired_rooms WHERE channel_id = ?').get(c.id)) continue;
    const last = db.prepare('SELECT coalesce(max(seq), 0) AS n FROM messages WHERE channel_id = ?').get(c.id).n;
    db.prepare('INSERT INTO retired_rooms (channel_id, name, last_seq, retired_at) VALUES (?, ?, ?, ?)').run(c.id, name, last, t);
  }
}
export function retiredRoom(store, channelId) {
  try {
    const r = store.db.prepare('SELECT * FROM retired_rooms WHERE channel_id = ?').get(channelId);
    if (r) return r;
    const c = store.db.prepare("SELECT name FROM channels WHERE id = ? AND kind = 'room'").get(channelId);
    if (!c || !RETIRED_ROOMS.includes(c.name)) return null;
    retireRooms(store.db, store.clock);
    return store.db.prepare('SELECT * FROM retired_rooms WHERE channel_id = ?').get(channelId) || null;
  } catch { return null; }
}
export function retiredInfo(store) {
  let rows = [];
  try { rows = store.db.prepare('SELECT r.channel_id, r.name, r.last_seq, r.retired_at, (SELECT coalesce(max(seq), 0) FROM messages m WHERE m.channel_id = r.channel_id) AS now_seq FROM retired_rooms r').all(); } catch { return []; }
  return rows.map((r) => ({ name: r.name, channelId: r.channel_id, lastSeq: r.last_seq, newestSeq: r.now_seq, retiredAt: r.retired_at }));
}

const OWNER_ACTION_KINDS = new Set(['create_seats', 'register_harness']);

export function ensureOwnerItemActions(store) {
  if (store.ownerItemActionsReady) return;
  store.db.exec(`
    CREATE TABLE IF NOT EXISTS owner_item_actions (
      owner_item_id TEXT PRIMARY KEY REFERENCES owner_items(id),
      kind TEXT NOT NULL CHECK (kind IN ('create_seats', 'register_harness')),
      payload_json TEXT NOT NULL,
      executed_at TEXT,
      result_json TEXT
    );
  `);
  const tbl = store.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'owner_item_actions'").get();
  if (tbl?.sql && !tbl.sql.includes('register_harness')) {
    const migrate = () => {
      store.db.exec(`
        CREATE TABLE owner_item_actions_v2 (
          owner_item_id TEXT PRIMARY KEY REFERENCES owner_items(id),
          kind TEXT NOT NULL CHECK (kind IN ('create_seats', 'register_harness')),
          payload_json TEXT NOT NULL,
          executed_at TEXT,
          result_json TEXT
        );
        INSERT INTO owner_item_actions_v2 (owner_item_id, kind, payload_json, executed_at, result_json)
          SELECT owner_item_id, kind, payload_json, executed_at, result_json FROM owner_item_actions;
        DROP TABLE owner_item_actions;
        ALTER TABLE owner_item_actions_v2 RENAME TO owner_item_actions;
      `);
    };
    if (store.db.inTransaction) migrate();
    else store.tx(migrate);
  }
  if (!store.db.inTransaction) store.ownerItemActionsReady = true;
}

export function setOwnerItemAction(store, ownerItemId, { kind, payload }) {
  ensureOwnerItemActions(store);
  if (!OWNER_ACTION_KINDS.has(kind)) throw refuse(422, 'INVALID_INPUT', 'Unsupported owner ask action.');
  store.db.prepare(
    'INSERT OR IGNORE INTO owner_item_actions (owner_item_id, kind, payload_json) VALUES (?, ?, ?)'
  ).run(String(ownerItemId), kind, JSON.stringify(payload));
}

export function getOwnerItemAction(store, ownerItemId) {
  ensureOwnerItemActions(store);
  const row = store.db.prepare('SELECT * FROM owner_item_actions WHERE owner_item_id = ?').get(String(ownerItemId));
  if (!row) return null;
  let payload = null, result = null;
  try { payload = JSON.parse(row.payload_json); } catch {}
  try { result = row.result_json ? JSON.parse(row.result_json) : null; } catch {}
  return { ownerItemId: row.owner_item_id, kind: row.kind, payload, executedAt: row.executed_at || null, result };
}

export function claimOwnerItemAction(store, ownerItemId) {
  ensureOwnerItemActions(store);
  const t = store.clock().toISOString();
  const changed = store.db.prepare('UPDATE owner_item_actions SET executed_at = ? WHERE owner_item_id = ? AND executed_at IS NULL').run(t, String(ownerItemId)).changes;
  return changed > 0 ? t : null;
}

export function recordOwnerItemActionResult(store, ownerItemId, result) {
  ensureOwnerItemActions(store);
  store.db.prepare('UPDATE owner_item_actions SET result_json = ? WHERE owner_item_id = ?').run(JSON.stringify(result), String(ownerItemId));
}

export function ensureOwnerItemEdits(store) {
  if (store.ownerItemEditsReady) return;
  const cols = new Set(store.db.prepare('PRAGMA table_info(owner_items)').all().map((c) => c.name));
  if (!cols.has('updated_at')) store.db.exec('ALTER TABLE owner_items ADD COLUMN updated_at TEXT');
  if (!cols.has('edit_count')) store.db.exec('ALTER TABLE owner_items ADD COLUMN edit_count INTEGER NOT NULL DEFAULT 0');
  store.db.exec(`
    CREATE TABLE IF NOT EXISTS owner_item_edits (
      id TEXT PRIMARY KEY,
      owner_item_id TEXT NOT NULL REFERENCES owner_items(id),
      seat_id TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('replace', 'append')),
      previous_text TEXT NOT NULL,
      next_text TEXT NOT NULL,
      added_text TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS owner_item_edits_by_item ON owner_item_edits(owner_item_id, created_at DESC);
  `);
  store.ownerItemEditsReady = true;
}

export function ensureOwnerItemNotes(store) {
  if (store.ownerItemNotesReady) return;
  store.db.exec(`
    CREATE TABLE IF NOT EXISTS owner_item_notes (
      id TEXT PRIMARY KEY,
      owner_item_id TEXT NOT NULL REFERENCES owner_items(id),
      seat_id TEXT NOT NULL,
      seat_name TEXT NOT NULL,
      verdict TEXT NOT NULL DEFAULT 'info',
      text TEXT NOT NULL,
      proof TEXT,
      client_id TEXT,
      post_decision INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS owner_item_notes_by_item ON owner_item_notes(owner_item_id, created_at ASC);
    CREATE UNIQUE INDEX IF NOT EXISTS owner_item_notes_dedup ON owner_item_notes(owner_item_id, seat_id, client_id) WHERE client_id IS NOT NULL;
  `);
  const cols = new Set(store.db.prepare('PRAGMA table_info(owner_item_notes)').all().map((c) => c.name));
  if (!cols.has('post_decision')) store.db.exec('ALTER TABLE owner_item_notes ADD COLUMN post_decision INTEGER NOT NULL DEFAULT 0');
  store.ownerItemNotesReady = true;
}

const REVIEWER_NOTE_VERDICTS = new Set(['info', 'concern', 'blocker', 'clear', 'pass', 'fail']);
const REVIEWER_SECRET_PATH_RE = /(?:^|\/)(?:access\/|\.env(?:\.[^/]+)?$|[^/]*\.(?:header|key|pem|p12|pfx|jks|netrc)$|\.?credentials\.json$|\.?auth\.json$|\.?tokens?\.json$|\.?secrets?\.json$|client_secret[^/]*\.json$|id_(?:rsa|ed25519)(?:\.pub)?$)/i;
const REDTEAM_PRIMARY_ROLE_RE = /\b(?:red[\s-]?team|second\s+opinion|continuity|reviewer|critic|auditor|audit|qa|verif(?:ier|ication))\b/i;
const REDTEAM_SECONDARY_ROLE_RE = /\b(?:fixer|coo|lead|chief|architect)\b/i;

function seatWithConnector(store, seat) {
  if (!seat || typeof seat !== 'object') return null;
  if (seat.connector != null) return seat;
  if (typeof store?.withConnector === 'function') {
    try { return store.withConnector(seat); } catch {}
  }
  return seat;
}

function providerOfSeat(store, seatOrId) {
  if (!seatOrId) return null;
  const seat = typeof seatOrId === 'string'
    ? (typeof store?.seat === 'function' ? store.seat(seatOrId) : null)
    : seatOrId;
  if (!seat) return null;
  return seatProviderInfo(seatWithConnector(store, seat));
}

export function ensureOwnerItemRedTeam(store) {
  if (store.ownerItemRedTeamReady) return;
  store.db.exec(`
    CREATE TABLE IF NOT EXISTS owner_item_redteam (
      owner_item_id TEXT PRIMARY KEY REFERENCES owner_items(id),
      author_provider TEXT NOT NULL,
      author_provider_label TEXT NOT NULL,
      reviewer_seat_id TEXT,
      reviewer_seat_name TEXT,
      reviewer_provider TEXT,
      reviewer_provider_label TEXT,
      raw_proof_paths_json TEXT NOT NULL DEFAULT '[]',
      grader_command TEXT,
      notice_id TEXT,
      message_id TEXT,
      dispatched_at TEXT NOT NULL
    );
  `);
  if (!store.db.inTransaction) store.ownerItemRedTeamReady = true;
}

function parseJsonArray(raw) {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function domainCompatibleForReview(store, authorSeatId, candidateSeatId) {
  try {
    const ctx = personalContext(store);
    const authorPersonalOnly = ctx.personalSeatIds.has(authorSeatId) && !ctx.bothSeatIds.has(authorSeatId);
    const candPersonalOnly = ctx.personalSeatIds.has(candidateSeatId) && !ctx.bothSeatIds.has(candidateSeatId);
    if (authorPersonalOnly) return ctx.personalSeatIds.has(candidateSeatId) || ctx.bothSeatIds.has(candidateSeatId);
    return !candPersonalOnly;
  } catch { return true; }
}

export function pickCrossVendorReviewer(store, { authorSeatId, preferredSeatId = null } = {}) {
  const authorSeat = authorSeatId && typeof store.seat === 'function' ? store.seat(authorSeatId) : null;
  if (!authorSeat) throw refuse(404, 'NOT_FOUND', 'Author seat not found.');
  const authorProv = providerOfSeat(store, authorSeat) || { key: 'other', label: 'Agent' };

  if (preferredSeatId) {
    const pref = typeof store.enabledSeat === 'function' ? store.enabledSeat(preferredSeatId) : store.seat?.(preferredSeatId);
    if (!pref || !pref.enabled) throw refuse(422, 'INVALID_INPUT', 'Requested red-team reviewer seat must exist and be enabled.');
    if (pref.id === authorSeat.id) throw refuse(422, 'SAME_VENDOR_REVIEWER', 'An agent cannot red-team its own Approve card.');
    if (typeof store.sharedOnly === 'function' && store.sharedOnly(pref.id)) {
      throw refuse(422, 'INVALID_INPUT', 'Customer-facing seats cannot be assigned as internal red-team reviewers.');
    }
    if (!domainCompatibleForReview(store, authorSeat.id, pref.id)) {
      throw refuse(403, 'NOT_ALLOWED', 'Red-team reviewer must belong to a compatible Work/Personal scope.');
    }
    const prefProv = providerOfSeat(store, pref) || { key: 'other', label: 'Agent' };
    if (prefProv.key === authorProv.key) {
      throw refuse(
        422,
        'SAME_VENDOR_REVIEWER',
        `Cross-vendor red-team requires a different AI provider than ${authorProv.label}; ${pref.name} also runs on ${prefProv.label}.`,
      );
    }
    return { seat: pref, provider: prefProv, authorProvider: authorProv };
  }

  const allSeats = typeof store.snapshot === 'function' ? (store.snapshot({ totals: false }).seats || []) : [];
  const candidates = [];
  for (const s of allSeats) {
    if (!s || !s.enabled || s.staffmor || s.id === authorSeat.id) continue;
    if (typeof store.sharedOnly === 'function' && store.sharedOnly(s.id)) continue;
    if (!domainCompatibleForReview(store, authorSeat.id, s.id)) continue;
    const prov = providerOfSeat(store, s) || { key: 'other', label: 'Agent' };
    if (prov.key === authorProv.key) continue;
    const jobText = String(s.job || '');
    const roleTier = REDTEAM_PRIMARY_ROLE_RE.test(jobText) ? 0 : (REDTEAM_SECONDARY_ROLE_RE.test(jobText) ? 1 : 2);
    candidates.push({ seat: s, provider: prov, roleTier });
  }
  candidates.sort((a, b) => a.roleTier - b.roleTier || String(a.seat.name || '').localeCompare(String(b.seat.name || '')));
  if (!candidates.length) return { seat: null, provider: null, authorProvider: authorProv };
  return { seat: candidates[0].seat, provider: candidates[0].provider, authorProvider: authorProv };
}

function sanitizeRedTeamPaths(rawProofPaths) {
  if (rawProofPaths == null) return [];
  if (!Array.isArray(rawProofPaths) || rawProofPaths.length > 10) {
    throw refuse(422, 'INVALID_INPUT', 'Provide up to 10 raw proof file paths.');
  }
  const clean = [];
  for (const raw of rawProofPaths) {
    const p = String(raw ?? '').trim();
    if (!p || p.length > 400) throw refuse(422, 'INVALID_INPUT', 'Each raw proof path must be 1 to 400 characters.');
    if (REVIEWER_SECRET_PATH_RE.test(p)) {
      throw refuse(403, 'SECRET_PATH_REFUSED', 'Red-team proof paths cannot reference auth or secret files.');
    }
    if (!clean.includes(p)) clean.push(p);
  }
  return clean;
}

function sanitizeGraderCommand(graderCommand) {
  if (graderCommand == null || String(graderCommand).trim() === '') return null;
  const cmd = String(graderCommand).trim();
  if (cmd.length > 400) throw refuse(422, 'INVALID_INPUT', 'Grader command must be at most 400 characters.');
  if (REVIEWER_SECRET_PATH_RE.test(cmd)) {
    throw refuse(403, 'SECRET_PATH_REFUSED', 'Grader command cannot reference auth or secret files.');
  }
  return cmd;
}

export function dispatchRedTeamForAsk(store, {
  askId,
  authorSeatId = null,
  preferredSeatId = null,
  rawProofPaths = [],
  graderCommand = null,
  fromOwner = false,
} = {}) {
  const r = store.db.prepare("SELECT * FROM owner_items WHERE id = ? AND is_check = 0 AND kind = 'ask'").get(String(askId));
  if (!r) throw refuse(404, 'NOT_FOUND', 'That ask is not here.');
  if (r.source !== 'seat' || !r.speaker_seat_id) throw refuse(403, 'NOT_REVIEWABLE', 'Red-team review applies only to agent asks.');
  if (!fromOwner && authorSeatId && r.speaker_seat_id !== authorSeatId) {
    throw refuse(403, 'NOT_YOUR_ITEM', 'Only the asking agent or owner can dispatch a red-team check on this ask.');
  }
  if (r.cleared_at) throw refuse(409, 'ALREADY_DECIDED', 'That ask was already answered or closed.');

  const cleanPaths = sanitizeRedTeamPaths(rawProofPaths);
  const cleanGrader = sanitizeGraderCommand(graderCommand);
  const picked = pickCrossVendorReviewer(store, { authorSeatId: r.speaker_seat_id, preferredSeatId });
  ensureOwnerItemRedTeam(store);

  const existing = store.db.prepare('SELECT * FROM owner_item_redteam WHERE owner_item_id = ?').get(r.id);
  if (existing) {
    return {
      dispatched: Boolean(existing.reviewer_seat_id),
      duplicate: true,
      reviewerSeatId: existing.reviewer_seat_id || null,
      reviewerSeatName: existing.reviewer_seat_name || null,
      reviewerProvider: existing.reviewer_provider || null,
      reviewerProviderLabel: existing.reviewer_provider_label || null,
      messageId: existing.message_id || null,
      roomId: null,
      item: itemView(store, r),
    };
  }

  const t = store.clock().toISOString();

  return store.tx(() => {
    let messageId = null;
    let roomId = null;
    let noticeId = null;
    if (picked.seat) {
      const owner = store.ownerMember();
      let room = owner && store.db.prepare("SELECT id FROM channels WHERE kind = 'direct' AND seat_id = ? AND member_id = ?").get(picked.seat.id, owner.id);
      if (!room && owner && typeof store.openDirect === 'function') {
        try {
          const opened = store.openDirect({ seatId: picked.seat.id, memberId: owner.id });
          if (opened?.channel?.id) room = { id: opened.channel.id };
        } catch {}
      }
      if (room) {
        roomId = room.id;
        messageId = newId('msg');
        const lines = [
          `Cross-vendor blind red-team check (${picked.authorProvider.label} → ${picked.provider.label}) for Approve ${r.id}`,
          'Falsify using raw data and the grader only (builder prose intentionally omitted). Informational receipt — does not block owner approval.',
        ];
        if (cleanPaths.length) lines.push('Raw proof files:\n' + cleanPaths.map((p) => '- ' + p).join('\n'));
        if (cleanGrader) lines.push('Grader command: `' + cleanGrader + '`');
        lines.push(`Attach your verdict via POST /api/orgs/${store.id}/owner-items/${r.id}/notes (or ask_note with id="${r.id}", verdict="pass|concern|blocker|fail|clear", text="...", proof="...").`);
        const ctx = {
          redTeamRequest: {
            version: 1,
            ownerItemId: r.id,
            authorProvider: picked.authorProvider.key,
            reviewerProvider: picked.provider.key,
            rawProofPaths: cleanPaths,
            graderCommand: cleanGrader,
          },
        };
        store.db.prepare("INSERT INTO messages(id,channel_id,author,kind,text,created_at,context) VALUES(?,?,'staffmor','note',?,?,?)")
          .run(messageId, room.id, lines.join('\n\n'), t, JSON.stringify(ctx));
        const n = store.addNotice({ messageId, seatId: picked.seat.id, staffmor: false, stepId: messageId, t });
        noticeId = n?.id || null;
      }
    }

    store.db.prepare(`
      INSERT INTO owner_item_redteam (
        owner_item_id, author_provider, author_provider_label,
        reviewer_seat_id, reviewer_seat_name, reviewer_provider, reviewer_provider_label,
        raw_proof_paths_json, grader_command, notice_id, message_id, dispatched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      r.id,
      picked.authorProvider.key,
      picked.authorProvider.label,
      picked.seat?.id || null,
      picked.seat?.name || null,
      picked.provider?.key || null,
      picked.provider?.label || null,
      JSON.stringify(cleanPaths),
      cleanGrader,
      noticeId,
      messageId,
      t,
    );
    store.touch();
    const toldRow = messageId && typeof store.messageRow === 'function' ? store.messageRow(messageId) : null;
    return {
      dispatched: Boolean(picked.seat),
      duplicate: false,
      reason: picked.seat ? null : 'NO_CROSS_VENDOR_SEAT',
      reviewerSeatId: picked.seat?.id || null,
      reviewerSeatName: picked.seat?.name || null,
      reviewerProvider: picked.provider?.key || null,
      reviewerProviderLabel: picked.provider?.label || null,
      messageId,
      roomId,
      message: toldRow && typeof store.messageView === 'function' ? store.messageView(toldRow) : null,
      item: itemView(store, r),
    };
  });
}

function itemRedTeamRow(store, ownerItemId) {
  try {
    return store.db.prepare('SELECT * FROM owner_item_redteam WHERE owner_item_id = ?').get(ownerItemId) || null;
  } catch { return null; }
}

function redTeamByItems(store, itemIds) {
  const map = new Map();
  if (!itemIds.length) return map;
  try {
    for (let i = 0; i < itemIds.length; i += 200) {
      const rows = store.db.prepare('SELECT * FROM owner_item_redteam WHERE owner_item_id IN (SELECT value FROM json_each(?))')
        .all(JSON.stringify(itemIds.slice(i, i + 200)));
      for (const row of rows) map.set(row.owner_item_id, row);
    }
  } catch {   }
  return map;
}

function buildRedTeamSummary(store, authorProv, reviewerNotes, rtRow) {
  if (!rtRow && (!reviewerNotes || !reviewerNotes.length)) return null;
  const effAuthorProv = authorProv || (rtRow ? { key: rtRow.author_provider, label: rtRow.author_provider_label } : null);
  const notes = Array.isArray(reviewerNotes) ? reviewerNotes : [];

  let chosen = null;
  if (rtRow?.reviewer_seat_id) {
    for (let idx = notes.length - 1; idx >= 0; idx--) {
      if (notes[idx].seatId === rtRow.reviewer_seat_id) { chosen = notes[idx]; break; }
    }
  }
  if (!chosen) {
    for (let idx = notes.length - 1; idx >= 0; idx--) {
      if (notes[idx].crossVendor === true) { chosen = notes[idx]; break; }
    }
  }
  if (!chosen && notes.length) {
    chosen = notes[notes.length - 1];
  }

  const rawProofPaths = rtRow ? parseJsonArray(rtRow.raw_proof_paths_json) : [];
  const graderCommand = rtRow?.grader_command || null;

  if (chosen) {
    const revProv = chosen.provider
      ? { key: chosen.provider, label: chosen.providerLabel || chosen.provider }
      : (rtRow?.reviewer_provider ? { key: rtRow.reviewer_provider, label: rtRow.reviewer_provider_label } : null);
    const crossVendor = Boolean(effAuthorProv && revProv && effAuthorProv.key !== revProv.key);
    return {
      status: 'reviewed',
      crossVendor,
      informationalOnly: true,
      authorProvider: effAuthorProv?.key || null,
      authorProviderLabel: effAuthorProv?.label || null,
      reviewerSeatId: chosen.seatId || rtRow?.reviewer_seat_id || null,
      reviewerSeatName: chosen.seatName || rtRow?.reviewer_seat_name || null,
      reviewerProvider: revProv?.key || null,
      reviewerProviderLabel: revProv?.label || null,
      verdict: chosen.verdict || 'info',
      text: chosen.text || null,
      proof: chosen.proof || null,
      noteId: chosen.id || null,
      ...(chosen.postDecision ? { postDecision: true } : {}),
      ...(rawProofPaths.length ? { rawProofPaths } : {}),
      ...(graderCommand ? { graderCommand } : {}),
      ...(rtRow?.dispatched_at ? { dispatchedAt: rtRow.dispatched_at } : {}),
      reviewedAt: chosen.createdAt || null,
    };
  }

  if (rtRow?.reviewer_seat_id) {
    const crossVendor = Boolean(effAuthorProv && rtRow.reviewer_provider && effAuthorProv.key !== rtRow.reviewer_provider);
    return {
      status: 'pending',
      crossVendor,
      informationalOnly: true,
      authorProvider: effAuthorProv?.key || null,
      authorProviderLabel: effAuthorProv?.label || null,
      reviewerSeatId: rtRow.reviewer_seat_id,
      reviewerSeatName: rtRow.reviewer_seat_name || null,
      reviewerProvider: rtRow.reviewer_provider || null,
      reviewerProviderLabel: rtRow.reviewer_provider_label || null,
      verdict: null,
      text: null,
      proof: null,
      noteId: null,
      ...(rawProofPaths.length ? { rawProofPaths } : {}),
      ...(graderCommand ? { graderCommand } : {}),
      dispatchedAt: rtRow.dispatched_at || null,
      reviewedAt: null,
    };
  }

  return {
    status: 'unavailable',
    crossVendor: false,
    informationalOnly: true,
    authorProvider: effAuthorProv?.key || null,
    authorProviderLabel: effAuthorProv?.label || null,
    reviewerSeatId: null,
    reviewerSeatName: null,
    reviewerProvider: null,
    reviewerProviderLabel: null,
    verdict: null,
    text: null,
    proof: null,
    noteId: null,
    ...(rawProofPaths.length ? { rawProofPaths } : {}),
    ...(graderCommand ? { graderCommand } : {}),
    dispatchedAt: rtRow?.dispatched_at || null,
    reviewedAt: null,
  };
}

export function addOwnerItemNote(store, id, { text = null, verdict = null, proof = null, clientId = null, reviewerSeatId = null } = {}) {
  if (!reviewerSeatId) throw refuse(403, 'NOT_ALLOWED', 'An agent attaches a reviewer note with its own key.');
  const reviewer = typeof store.enabledSeat === 'function' ? store.enabledSeat(reviewerSeatId) : store.seat?.(reviewerSeatId);
  if (!reviewer) throw refuse(403, 'NOT_ALLOWED', 'Only an enabled agent seat can attach a reviewer note.');

  const body = String(text ?? '').trim();
  if (body.length < 3 || body.length > 1500) {
    throw refuse(400, 'BAD_TEXT', 'Keep reviewer notes between 3 and 1500 characters.');
  }
  const cleanVerdict = verdict == null || String(verdict).trim() === '' ? 'info' : String(verdict).trim().toLowerCase();
  if (!REVIEWER_NOTE_VERDICTS.has(cleanVerdict)) {
    throw refuse(422, 'INVALID_INPUT', 'Reviewer note verdict must be one of info, concern, blocker, clear, pass, or fail.');
  }
  const cleanProof = proof == null ? null : String(proof).trim().slice(0, 400) || null;
  if (cleanProof && REVIEWER_SECRET_PATH_RE.test(cleanProof)) {
    throw refuse(403, 'SECRET_PATH_REFUSED', 'Reviewer note proof cannot reference auth or secret files.');
  }
  const cleanClientId = clientId == null ? null : String(clientId).trim().slice(0, 80) || null;
  ensureOwnerItemNotes(store);

  return store.tx(() => {
    const r = store.db.prepare("SELECT * FROM owner_items WHERE id = ? AND is_check = 0 AND kind = 'ask'").get(String(id));
    if (!r) throw refuse(404, 'NOT_FOUND', 'That ask is not here.');
    if (r.source !== 'seat' || !r.speaker_seat_id) throw refuse(403, 'NOT_REVIEWABLE', 'Reviewer notes apply only to agent asks.');

    if (cleanClientId) {
      const priorByKey = store.db.prepare(
        'SELECT * FROM owner_item_notes WHERE owner_item_id = ? AND seat_id = ? AND client_id = ?',
      ).get(r.id, reviewer.id, cleanClientId);
      if (priorByKey) {
        const aProv = providerOfSeat(store, r.speaker_seat_id);
        return { note: formatReviewerNote(priorByKey, store, aProv), item: itemView(store, r), unchanged: true };
      }
    }
    const priorSameText = store.db.prepare(
      'SELECT * FROM owner_item_notes WHERE owner_item_id = ? AND seat_id = ? AND text = ? ORDER BY created_at DESC LIMIT 1',
    ).get(r.id, reviewer.id, body);
    if (priorSameText) {
      const aProv = providerOfSeat(store, r.speaker_seat_id);
      return { note: formatReviewerNote(priorSameText, store, aProv), item: itemView(store, r), unchanged: true };
    }

    const existingCount = store.db.prepare('SELECT count(*) AS n FROM owner_item_notes WHERE owner_item_id = ?').get(r.id).n;
    if (existingCount >= 20) {
      throw refuse(409, 'NOTE_LIMIT', 'This ask already has the maximum of 20 reviewer notes.');
    }

    const t = store.clock().toISOString();
    const noteId = 'oin_' + randomBytes(10).toString('hex');
    const postDecision = r.cleared_at ? 1 : 0;
    store.db.prepare(
      'INSERT INTO owner_item_notes (id, owner_item_id, seat_id, seat_name, verdict, text, proof, client_id, post_decision, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(noteId, r.id, reviewer.id, reviewer.name, cleanVerdict, body, cleanProof, cleanClientId, postDecision, t);
    store.touch();
    const saved = store.db.prepare('SELECT * FROM owner_item_notes WHERE id = ?').get(noteId);
    const aProv = providerOfSeat(store, r.speaker_seat_id);
    return { note: formatReviewerNote(saved, store, aProv), item: itemView(store, r), unchanged: false };
  });
}

function formatReviewerNote(n, store = null, authorProv = null) {
  const revProv = store && n.seat_id ? providerOfSeat(store, n.seat_id) : null;
  const crossVendor = authorProv && revProv ? authorProv.key !== revProv.key : null;
  return {
    id: n.id,
    ownerItemId: n.owner_item_id,
    seatId: n.seat_id,
    seatName: n.seat_name,
    verdict: n.verdict || 'info',
    text: n.text,
    ...(n.proof ? { proof: n.proof } : {}),
    ...(revProv ? { provider: revProv.key, providerLabel: revProv.label } : {}),
    ...(crossVendor !== null ? { crossVendor } : {}),
    ...(Number(n.post_decision || 0) === 1 ? { postDecision: true } : {}),
    createdAt: n.created_at,
  };
}

export function getOwnerAsk(store, id, { viewer = null, fromOwner = false } = {}) {
  const r = store.db.prepare("SELECT * FROM owner_items WHERE id = ? AND is_check = 0 AND kind = 'ask' AND source = 'seat' AND speaker_seat_id IS NOT NULL").get(String(id));
  if (!r) throw refuse(404, 'NOT_FOUND', 'That ask is not here.');
  if (!fromOwner && viewer?.seatId) {
    const reqSeatId = viewer.seatId;
    if (typeof store.sharedOnly === 'function' && store.sharedOnly(reqSeatId) && reqSeatId !== r.speaker_seat_id) {
      throw refuse(404, 'NOT_FOUND', 'That ask is not here.');
    }
    try {
      const ctx = personalContext(store);
      const speakerPersonalOnly = ctx.personalSeatIds.has(r.speaker_seat_id) && !ctx.bothSeatIds.has(r.speaker_seat_id);
      if (speakerPersonalOnly && reqSeatId !== r.speaker_seat_id && !ctx.personalSeatIds.has(reqSeatId) && !ctx.bothSeatIds.has(reqSeatId)) {
        throw refuse(404, 'NOT_FOUND', 'That ask is not here.');
      }
    } catch (e) {
      if (e?.status === 404) throw e;
    }
  }
  const decision = !r.cleared_at
    ? 'open'
    : r.cleared_by === 'owner-approve' ? 'approved'
    : r.cleared_by === 'owner-deny' ? 'denied'
    : r.cleared_by === 'owner-revise' ? 'revised'
    : r.cleared_by === 'recovery' ? 'withdrawn'
    : 'closed';
  return {
    item: {
      ...itemView(store, r),
      open: !r.cleared_at,
      decision,
    },
  };
}

export function listOwnerItemNotes(store, id) {
  const r = store.db.prepare("SELECT id, kind, source, speaker_seat_id, cleared_at, cleared_by FROM owner_items WHERE id = ? AND is_check = 0 AND kind = 'ask'").get(String(id));
  if (!r) throw refuse(404, 'NOT_FOUND', 'That ask is not here.');
  ensureOwnerItemNotes(store);
  const authorProv = r.speaker_seat_id ? providerOfSeat(store, r.speaker_seat_id) : null;
  return {
    ownerItemId: r.id,
    open: !r.cleared_at,
    clearedAt: r.cleared_at || null,
    clearedBy: r.cleared_by || null,
    acceptsNotes: r.source === 'seat' && Boolean(r.speaker_seat_id),
    notes: itemReviewerNotes(store, r.id, authorProv),
  };
}

function itemReviewerNotes(store, ownerItemId, authorProv = null) {
  try {
    return store.db.prepare('SELECT * FROM owner_item_notes WHERE owner_item_id = ? ORDER BY created_at ASC')
      .all(ownerItemId)
      .map((n) => formatReviewerNote(n, store, authorProv));
  } catch { return []; }
}

function reviewerNotesByItem(store, itemIds, authorProvByItem = null) {
  const map = new Map();
  if (!itemIds.length) return map;
  try {
    for (let i = 0; i < itemIds.length; i += 200) {
      const rows = store.db.prepare('SELECT * FROM owner_item_notes WHERE owner_item_id IN (SELECT value FROM json_each(?)) ORDER BY owner_item_id, created_at ASC')
        .all(JSON.stringify(itemIds.slice(i, i + 200)));
      for (const n of rows) {
        if (!map.has(n.owner_item_id)) map.set(n.owner_item_id, []);
        const aProv = authorProvByItem ? authorProvByItem.get(n.owner_item_id) || null : null;
        map.get(n.owner_item_id).push(formatReviewerNote(n, store, aProv));
      }
    }
  } catch {   }
  return map;
}

export function updateOwnerItem(store, id, { text = null, append = null, speakerSeatId = null } = {}) {
  if (!speakerSeatId) throw refuse(403, 'NOT_ALLOWED', 'An agent edits its own open ask with its own key.');
  if (text != null) {
    throw refuse(422, 'APPEND_ONLY', 'Open asks are append-only so line 1 and existing text stay intact (required by release watchers); pass append to add a line.');
  }
  if (append == null) throw refuse(422, 'INVALID_INPUT', 'Provide append with the line to add to the open ask.');
  ensureOwnerItemEdits(store);

  return store.tx(() => {
    const r = store.db.prepare("SELECT * FROM owner_items WHERE id = ? AND is_check = 0 AND kind = 'ask'").get(String(id));
    if (!r) throw refuse(404, 'NOT_FOUND', 'That ask is not here.');
    if (r.source !== 'seat' || !r.speaker_seat_id) throw refuse(403, 'NOT_YOUR_ITEM', 'Only an agent\'s own ask can be edited.');
    if (r.speaker_seat_id !== speakerSeatId) throw refuse(403, 'NOT_YOUR_ITEM', 'Only the agent who raised this ask can edit it. Other seats can attach a reviewer note via POST /owner-items/' + r.id + '/notes (or ask_note).');
    if (r.cleared_at) throw refuse(409, 'ALREADY_DECIDED', 'That ask was already answered or closed and cannot be edited. Attach an append-only reviewer receipt via POST /owner-items/' + r.id + '/notes (or ask_note) instead.');

    const prevText = String(r.text || '');
    const addedText = String(append).trim();
    if (!addedText) throw refuse(400, 'BAD_TEXT', 'Write the line to add to the ask.');
    if (prevText.split('\n').some((line) => line.trim() === addedText)) {
      return { item: itemView(store, r), unchanged: true, editId: null, editCount: Number(r.edit_count || 0) };
    }
    const nextText = prevText.trimEnd() + '\n' + addedText;

    const nextTextClean = normalizeCodeInMarkdown(nextText);
    if (nextTextClean.length < 3 || nextTextClean.length > 4000) {
      throw refuse(400, 'BAD_TEXT', 'Keep the ask between 3 and 4000 characters.');
    }

    const t = store.clock().toISOString();
    const editId = 'oie_' + randomBytes(10).toString('hex');
    const changed = store.db.prepare(
      'UPDATE owner_items SET text = ?, updated_at = ?, edit_count = coalesce(edit_count, 0) + 1 WHERE id = ? AND speaker_seat_id = ? AND cleared_at IS NULL',
    ).run(nextTextClean, t, r.id, speakerSeatId).changes;
    if (!changed) throw refuse(409, 'ALREADY_DECIDED', 'That ask was already answered or closed and cannot be edited.');

    store.db.prepare(
      'INSERT INTO owner_item_edits (id, owner_item_id, seat_id, mode, previous_text, next_text, added_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(editId, r.id, speakerSeatId, 'append', prevText, nextTextClean, addedText, t);
    store.touch();
    const updated = store.db.prepare('SELECT * FROM owner_items WHERE id = ?').get(r.id);
    return { item: itemView(store, updated), unchanged: false, editId, editCount: Number(updated.edit_count || 1) };
  });
}

export function addOwnerItem(store, { kind, source, clientId, text, speakerSeatId = null, check = false, clears = null, attachments = [] }) {
  text = normalizeCodeInMarkdown(text);
  if (!Array.isArray(attachments) || attachments.length > 6 || attachments.some((id) => typeof id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) || new Set(attachments).size !== attachments.length) throw refuse(422, 'INVALID_INPUT', 'Attach up to six distinct image uploads.');
  const own = source === 'seat';
  const prior = store.db.prepare('SELECT * FROM owner_items WHERE source = ? AND client_id = ?').get(source, clientId);
  if (prior && own && (prior.speaker_seat_id || null) !== (speakerSeatId || null)) throw refuse(409, 'CLIENT_ID_TAKEN', 'That retry key is already used by another agent. Use a new one.');
  if (prior) return { item: itemView(store, prior), duplicate: true };
  const t = store.clock().toISOString(), id = itemId();
  if (clears) {
    if (own) {
      const target = store.db.prepare('SELECT speaker_seat_id FROM owner_items WHERE source = ? AND client_id = ?').get(source, clears);
      if (target && (target.speaker_seat_id || null) !== (speakerSeatId || null)) throw refuse(409, 'NOT_YOUR_ITEM', 'That item is another agent\'s; only its own agent can clear it.');
    }
    const ended = own
      ? store.db.prepare("UPDATE owner_items SET cleared_at = ?, cleared_by = 'recovery' WHERE source = ? AND client_id = ? AND speaker_seat_id = ? AND cleared_at IS NULL AND clears IS NULL").run(t, source, clears, speakerSeatId).changes
      : store.db.prepare("UPDATE owner_items SET cleared_at = ?, cleared_by = 'recovery' WHERE source = ? AND client_id = ? AND cleared_at IS NULL AND clears IS NULL").run(t, source, clears).changes;
    store.db.prepare("INSERT INTO owner_items (id, kind, source, client_id, clears, text, speaker_seat_id, is_check, created_at, cleared_at, cleared_by) VALUES (?, 'recovery', ?, ?, ?, ?, ?, ?, ?, ?, 'itself')").run(id, source, clientId, clears, text, speakerSeatId, check ? 1 : 0, t, t);
    store.touch();
    return { item: itemView(store, store.db.prepare('SELECT * FROM owner_items WHERE id = ?').get(id)), cleared: ended, duplicate: false };
  }
  if (attachments.length && !speakerSeatId) throw refuse(403, 'WRONG_SEAT', 'A seat attaches pictures to its own ask, with its own key.');
  const media = attachments.length ? readySeatMediaAnyChannel(store, speakerSeatId, attachments) : [];
  return store.tx(() => {
    store.db.prepare('INSERT INTO owner_items (id, kind, source, client_id, text, speaker_seat_id, is_check, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, kind, source, clientId, text, speakerSeatId, check ? 1 : 0, t);
    for (const [position, a] of media.entries()) {
      if (store.db.prepare('SELECT 1 FROM owner_item_attachments WHERE id = ?').get(a.attachmentId)) throw refuse(422, 'INVALID_INPUT', 'This file is already attached to another message.');
      fs.mkdirSync(store.files, { recursive: true, mode: 0o700 });
      const file = path.join(store.files, a.sha256);
      if (!fs.existsSync(file)) fs.writeFileSync(file, a.bytes, { flag: 'wx', mode: 0o600 });
      else if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== a.sha256) throw refuse(422, 'INVALID_INPUT', 'The image storage did not match its checksum.');
      store.db.prepare('INSERT INTO owner_item_attachments (id, owner_item_id, position, name, mime, size, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(a.attachmentId, id, position, a.name, a.mime, a.size, a.sha256, t);
    }
    if (media.length) {
      if (store.afterCommit) store.afterCommit.push(() => removeBoundMedia(store, media));
      else removeBoundMedia(store, media);
    }
    store.touch();
    const item = itemView(store, store.db.prepare('SELECT * FROM owner_items WHERE id = ?').get(id));
    if (!check && (kind === 'ask' || kind === 'alert') && typeof store.onOwnerItem === 'function') {
      const fire = () => { try { store.onOwnerItem(item); } catch {} };
      if (store.afterCommit) store.afterCommit.push(fire);
      else fire();
    }
    return { item, duplicate: false };
  });
}
export function clearOwnerItem(store, { source, clientId }, by) {
  const n = store.db.prepare('UPDATE owner_items SET cleared_at = ?, cleared_by = ? WHERE source = ? AND client_id = ? AND cleared_at IS NULL').run(store.clock().toISOString(), by, source, clientId).changes;
  if (n) store.touch();
  return n;
}
export function doneOwnerItem(store, id) {
  const r = store.db.prepare("SELECT * FROM owner_items WHERE id = ? AND is_check = 0 AND kind != 'recovery'").get(String(id));
  if (!r) throw refuse(404, 'NOT_FOUND', 'That For you item is not here.');
  if (!r.cleared_at) { store.db.prepare("UPDATE owner_items SET cleared_at = ?, cleared_by = 'owner' WHERE id = ?").run(store.clock().toISOString(), r.id); store.touch(); }
  return { item: itemView(store, store.db.prepare('SELECT * FROM owner_items WHERE id = ?').get(r.id)) };
}
export function promoteReviseNotesToDmMessages(db) {
  try {
    const owner = db.prepare("SELECT id FROM members WHERE role = 'owner' ORDER BY created_at LIMIT 1").get();
    if (!owner?.id) return 0;
    const rows = db.prepare(`
      SELECT id, text FROM messages
      WHERE kind = 'note'
        AND context LIKE '%"ownerAsk"%'
        AND json_extract(context, '$.ownerAsk.decision') = 'revise'
    `).all();
    if (!rows.length) return 0;
    const upd = db.prepare("UPDATE messages SET author = 'owner', member_id = COALESCE(member_id, ?), kind = 'message', text = ? WHERE id = ?");
    for (const row of rows) {
      let nextText = String(row.text || '');
      const m = /^[^\n]+?\s+asked to revise your ask:\s*([^\n]+)\n\nRevision requested:\s*([\s\S]*)$/.exec(nextText);
      if (m) nextText = 'Revision on your ask: ' + m[1].trim() + '\n\n' + m[2].trim();
      upd.run(owner.id, nextText, row.id);
    }
    return rows.length;
  } catch { return 0; }
}
export function decideOwnerItem(store, id, { decision, note = null, onCommittedInTx = null }) {
  if (!['approve', 'deny', 'revise'].includes(decision)) throw refuse(400, 'BAD_DECISION', 'Choose approve, revise or deny.');
  const cleanNote = decision === 'revise' ? String(note ?? '').trim().slice(0, 2000) : '';
  if (decision === 'revise' && !cleanNote) throw refuse(422, 'INVALID_INPUT', 'Tell the agent what to revise.');
  const r = store.db.prepare("SELECT * FROM owner_items WHERE id = ? AND is_check = 0 AND kind = 'ask'").get(String(id));
  if (!r) throw refuse(404, 'NOT_FOUND', 'That ask is not here.');
  if (r.source !== 'seat' || !r.speaker_seat_id) throw refuse(409, 'NOT_DECIDABLE', 'Only an agent\'s ask takes Yes, Revise or No; put this one away with Done.');
  const done = 'owner-' + decision;
  if (r.cleared_at) { if (r.cleared_by === done) return { item: itemView(store, r), replayed: true }; throw refuse(409, 'ALREADY_DECIDED', 'That ask was already answered.'); }
  const t = store.clock().toISOString();
  return store.tx(() => {
    store.db.prepare('UPDATE owner_items SET cleared_at = ?, cleared_by = ? WHERE id = ?').run(t, done, r.id);
    const owner = store.ownerMember();
    let room = owner && store.db.prepare("SELECT id FROM channels WHERE kind = 'direct' AND seat_id = ? AND member_id = ?").get(r.speaker_seat_id, owner.id);
    if (!room && owner && typeof store.openDirect === 'function') {
      try {
        const opened = store.openDirect({ seatId: r.speaker_seat_id, memberId: owner.id });
        if (opened?.channel?.id) room = { id: opened.channel.id };
      } catch {}
    }
    let told = null;
    if (room) {
      const first = String(r.text).trim().split('\n')[0].slice(0, 300), who = (owner.name && owner.name !== 'Owner') ? owner.name : 'The owner';
      told = newId('msg');
      const ctx = decision === 'revise'
        ? { ownerAsk: { version: 1, itemId: r.id, decision, note: cleanNote } }
        : { ownerAsk: { version: 1, itemId: r.id, decision } };
      if (decision === 'revise') {
        const text = 'Revision on your ask: ' + first + '\n\n' + cleanNote;
        store.db.prepare("INSERT INTO messages(id,channel_id,author,member_id,kind,text,created_at,context) VALUES(?,?,'owner',?,'message',?,?,?)")
          .run(told, room.id, owner.id, text, t, JSON.stringify(ctx));
      } else {
        const text = decision === 'approve'
          ? who + ' approved your ask: ' + first
          : who + ' said no to your ask: ' + first;
        store.db.prepare("INSERT INTO messages(id,channel_id,author,kind,text,created_at,context) VALUES(?,?,'staffmor','note',?,?,?)")
          .run(told, room.id, text, t, JSON.stringify(ctx));
      }
      store.addNotice({ messageId: told, seatId: r.speaker_seat_id, staffmor: false, stepId: told, t });
    }
    const decidedItem = itemView(store, store.db.prepare('SELECT * FROM owner_items WHERE id = ?').get(r.id));
    if (typeof onCommittedInTx === 'function') {
      onCommittedInTx({ item: decidedItem, decision, note: cleanNote, t });
    }
    store.touch();
    const toldRow = told && typeof store.messageRow === 'function' ? store.messageRow(told) : null;
    return {
      item: decidedItem,
      told,
      roomId: room?.id || null,
      message: toldRow && typeof store.messageView === 'function' ? store.messageView(toldRow) : null,
      replayed: false,
    };
  });
}
function itemAttachments(store, itemId) {
  try {
    return store.db.prepare('SELECT * FROM owner_item_attachments WHERE owner_item_id = ? ORDER BY position').all(itemId)
      .map((a) => ({ id: a.id, name: a.name, mime: a.mime, size: a.size, sha256: a.sha256, url: '/api/orgs/' + store.id + '/attachments/' + a.id }));
  } catch { return []; }
}
function attachmentsByItem(store, itemIds) {
  const map = new Map();
  if (!itemIds.length) return map;
  try {
    for (let i = 0; i < itemIds.length; i += 200) {
      const rows = store.db.prepare('SELECT * FROM owner_item_attachments WHERE owner_item_id IN (SELECT value FROM json_each(?)) ORDER BY owner_item_id, position').all(JSON.stringify(itemIds.slice(i, i + 200)));
      for (const a of rows) {
        if (!map.has(a.owner_item_id)) map.set(a.owner_item_id, []);
        map.get(a.owner_item_id).push({ id: a.id, name: a.name, mime: a.mime, size: a.size, sha256: a.sha256, url: '/api/orgs/' + store.id + '/attachments/' + a.id });
      }
    }
  } catch {   }
  return map;
}
function itemView(store, r, preloadedAttachments = null, preloadedNotes = null, preloadedPhotoNotes = null, preloadedRedTeam = undefined, preloadedHarness = undefined) {
  const seat = r.speaker_seat_id && typeof store.seat === 'function' ? store.seat(r.speaker_seat_id) : null;
  const authorProv = seat ? providerOfSeat(store, seat) : null;
  const attachments = preloadedAttachments || itemAttachments(store, r.id);
  const reviewerNotes = preloadedNotes || itemReviewerNotes(store, r.id, authorProv);
  const photoNotes = preloadedPhotoNotes || itemPhotoNotes(store, r.id);
  const rtRow = preloadedRedTeam !== undefined ? preloadedRedTeam : itemRedTeamRow(store, r.id);
  const redTeam = buildRedTeamSummary(store, authorProv, reviewerNotes, rtRow);
  const harnessReceipt = preloadedHarness !== undefined ? preloadedHarness : itemHarnessReceipt(store, r.id);
  const customerFacing = Boolean(seat && typeof store.sharedOnly === 'function' && store.sharedOnly(seat.id));
  return { id: r.id, kind: r.kind, source: r.source, clientId: r.client_id, text: r.text, speakerSeatId: r.speaker_seat_id || null, speaker: seat ? seat.name : (r.speaker || null),
    ...(authorProv ? { authorProvider: authorProv.key, authorProviderLabel: authorProv.label } : {}),
    check: r.is_check === 1, createdAt: r.created_at, clearedAt: r.cleared_at || null, clearedBy: r.cleared_by || null,
    decidable: !r.cleared_at && r.kind === 'ask' && r.source === 'seat' && Boolean(r.speaker_seat_id),
    ...(r.updated_at ? { updatedAt: r.updated_at } : {}),
    ...(Number(r.edit_count || 0) > 0 ? { editCount: Number(r.edit_count) } : {}),
    ...(attachments.length ? { attachments } : {}),
    ...(reviewerNotes.length ? { reviewerNotes } : {}),
    ...(redTeam ? { redTeam } : {}),
    ...(harnessReceipt ? { harnessReceipt } : {}),
    ...(photoNotes.length ? { photoNotes } : {}),
    ...(customerFacing ? { customerFacing: true } : {}) };
}
export function approvedOwnerItems(store, { limit = 500 } = {}) {
  try {
    const rows = store.db.prepare(
      `SELECT o.id, o.kind, o.source, o.client_id, o.text, o.speaker_seat_id, o.is_check, o.created_at, o.cleared_at, o.cleared_by, s.name AS speaker
       FROM owner_items o LEFT JOIN seats s ON s.id = o.speaker_seat_id
       WHERE o.cleared_by = 'owner-approve' AND o.kind = 'ask' AND o.is_check = 0
       ORDER BY o.cleared_at DESC LIMIT ?`,
    ).all(limit);
    const ids = rows.map((r) => r.id);
    const authorProvMap = new Map(rows.map((r) => [r.id, r.speaker_seat_id ? providerOfSeat(store, r.speaker_seat_id) : null]));
    const byItem = attachmentsByItem(store, ids);
    const notesByItem = reviewerNotesByItem(store, ids, authorProvMap);
    const photoNotesMap = photoNotesByItems(store, ids);
    const rtMap = redTeamByItems(store, ids);
    const hrMap = harnessReceiptsByItems(store, ids);
    const asks = rows.map((r) => itemView(store, r, byItem.get(r.id) || [], notesByItem.get(r.id) || [], photoNotesMap.get(r.id) || [], rtMap.get(r.id) || null, hrMap.get(r.id) || null));
    const decs = approvedInboxDecisions(store, { limit: Math.min(limit, 200) });
    if (!decs.length) return asks;
    return [...asks, ...decs].sort((a, b) => Date.parse(b.clearedAt || 0) - Date.parse(a.clearedAt || 0)).slice(0, limit);
  } catch { return []; }
}
export function approvedInboxDecisions(store, { limit = 200 } = {}) {
  try {
    const rows = store.db.prepare(
      `SELECT d.request_id, d.item_id, d.client_id, d.at, d.recipient_id,
              req.text AS req_text, req.created_at AS req_created_at, req.speaker_seat_id AS req_seat_id,
              it.text AS item_text, it.assignee_id AS item_seat_id,
              s.name AS speaker
       FROM inbox_decisions d
       LEFT JOIN messages req ON req.id = d.request_id
       LEFT JOIN messages it ON it.id = d.item_id
       LEFT JOIN seats s ON s.id = coalesce(d.recipient_id, req.speaker_seat_id, it.assignee_id)
       WHERE d.decision = 'approve'
       ORDER BY d.at DESC LIMIT ?`,
    ).all(limit);
    const reqIds = rows.map((r) => r.request_id).filter(Boolean);
    const attByMsg = new Map();
    if (reqIds.length) {
      for (let i = 0; i < reqIds.length; i += 200) {
        const part = JSON.stringify(reqIds.slice(i, i + 200));
        for (const a of store.db.prepare('SELECT * FROM attachments WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY message_id, position').all(part)) {
          if (!attByMsg.has(a.message_id)) attByMsg.set(a.message_id, []);
          attByMsg.get(a.message_id).push({ id: a.id, name: a.name, mime: a.mime, size: a.size, sha256: a.sha256, url: '/api/orgs/' + store.id + '/attachments/' + a.id });
        }
      }
    }
    return rows.map((r) => {
      const seatId = r.recipient_id || r.req_seat_id || r.item_seat_id || null;
      const attachments = attByMsg.get(r.request_id) || [];
      return {
        id: 'dec_' + r.request_id,
        kind: 'ask',
        source: 'task-decision',
        clientId: r.client_id,
        text: String(r.req_text || r.item_text || 'Approved request'),
        speakerSeatId: seatId,
        speaker: r.speaker || 'Staffmor',
        check: false,
        createdAt: r.req_created_at || r.at,
        clearedAt: r.at,
        clearedBy: 'owner-approve',
        decidable: false,
        ...(attachments.length ? { attachments } : {}),
      };
    });
  } catch { return []; }
}
export function allApprovedItems(store, { limit = 500 } = {}) {
  const combined = [...approvedOwnerItems(store, { limit }), ...approvedInboxDecisions(store, { limit: Math.min(limit, 200) })];
  return combined.sort((a, b) => Date.parse(b.clearedAt || 0) - Date.parse(a.clearedAt || 0)).slice(0, limit);
}
export function isOwnerAction(r) { return Boolean(r) && r.is_check !== 1 && r.kind !== 'recovery' && (r.kind === 'ask' || (r.kind === 'alert' && (r.source === 'quiet' || r.source === 'delivery-fail' || r.source === 'commitment' || r.source === 'pipeline'))); }
export function ownerItems(store, { limit = 50 } = {}) {
  try {
    const rows = store.db.prepare("SELECT * FROM owner_items WHERE cleared_at IS NULL AND is_check = 0 AND kind != 'recovery' ORDER BY created_at DESC LIMIT 500").all().filter(isOwnerAction).slice(0, limit);
    const ids = rows.map((r) => r.id);
    const authorProvMap = new Map(rows.map((r) => [r.id, r.speaker_seat_id ? providerOfSeat(store, r.speaker_seat_id) : null]));
    const byItem = attachmentsByItem(store, ids);
    const notesByItem = reviewerNotesByItem(store, ids, authorProvMap);
    const photoNotesMap = photoNotesByItems(store, ids);
    const rtMap = redTeamByItems(store, ids);
    const hrMap = harnessReceiptsByItems(store, ids);
    return rows.map((r) => itemView(store, r, byItem.get(r.id) || [], notesByItem.get(r.id) || [], photoNotesMap.get(r.id) || [], rtMap.get(r.id) || null, hrMap.get(r.id) || null));
  } catch { return []; }
}
export function ownerItemState(store, source, clientId, { speakerless = false } = {}) {
  const r = store.db.prepare('SELECT * FROM owner_items WHERE source = ? AND client_id = ?' + (speakerless ? ' AND speaker_seat_id IS NULL' : '')).get(source, String(clientId));
  if (!r) return null;
  return { id: r.id, listed: !r.cleared_at && r.kind !== 'recovery', cleared: Boolean(r.cleared_at), check: r.is_check === 1, clearedBy: r.cleared_by || null };
}

export function retiredPost(store, { channelId, clientId, text, via, speakerSeatId, viewer }) {
  const room = retiredRoom(store, channelId);
  if (via == null) throw refuse(409, 'ROOM_RETIRED', '#' + room.name + ' is archived. Asks and alerts now come to For you; write to an agent or a room instead.');
  const source = viewer?.connector ? 'bridge' : speakerSeatId ? 'seat' : 'program';
  const kind = source === 'bridge' ? 'alert' : 'ask';
  const clears = /-ok$/.test(clientId) ? clientId.slice(0, -3) : null;
  const r = addOwnerItem(store, { kind, source, clientId, text, speakerSeatId, clears });
  return { message: null, forYou: r.item, duplicate: r.duplicate, retired: room.name, unmatched: [] };
}

const EXPLICIT_GATE_HEADER_RE = /^(?:\*{1,2})?(?:policy\s+call(?:\s+for\s+you)?|decision\s+(?:for\s+you|needed)|approval\s+(?:needed|requested)|human\s+(?:call|decision|approval)|owner\s+(?:call|decision|approval)|needs?\s+your\s+(?:call|decision|approval|sign-?off|ruling|go-?ahead)|waiting\s+on\s+(?:you|your\s+(?:call|decision|approval|go-?ahead|ok)|owner)|blocked\s+on\s+(?:you|your\s+(?:call|decision|approval|go-?ahead|ok)|owner))\b/i;
const EXPLICIT_BLOCKER_PHRASE_RE = /\b(?:(?:i'?m|we'?re|currently|now)\s+(?:blocked|waiting)\s+on\s+(?:you|your\s+(?:call|decision|approval|go-?ahead|ok)|owner)|need(?:s)?\s+your\s+(?:call|decision|approval|sign-?off|ruling|go-?ahead)\s+(?:before|to|on)\b|please\s+(?:confirm|approve|choose|pick|decide|tell\s+(?:me|us))\b)/i;
const EXPLICIT_HUMAN_GATE_Q_RE = /\b(policy\s+call(?:\s+for\s+you)?|needs?\s+your\s+(?:call|decision|approval|sign-?off|ruling|go-?ahead|ok)|decision\s+(?:for\s+you|needed)|approval\s+(?:needed|requested)|(?:your|owner)\s+(?:call|approval|sign-?off|ruling|go-?ahead)\s*[:(—–-]|before\s+(?:i|we)\s+(?:deploy|ship|merge|publish|push|spend|charge|delete|send|email|modify|overwrite|enable|disable|switch|run\s+live))\b/i;
const DIRECT_OWNER_DECISION_Q_RE = /\b(do\s+you\s+want\s+(?:us|me)\s+to|should\s+(?:i|we)\s+(?:allow|fix|switch|ship|deploy|merge|publish|change|use|keep|drop|remove|enable|disable|run|move|go\s+with|build|update|rewrite)|would\s+you\s+(?:like|prefer)\s+(?:us|me)\s+to|which\s+(?:one|option|direction|approach|version|font|palette)\s+(?:do\s+you\s+want|should\s+(?:i|we))|can\s+(?:i|we)\s+(?:go\s+ahead|deploy|ship|fix|allow|publish|spend|delete|merge|switch)|(?:can|could|would)\s+you\s+(?:confirm|approve|decide|clarify|tell\s+(?:me|us))\s+(?:whether|if|which|what)\s+(?:i|we|to))\b/i;
const META_EXPLANATION_RE = /^(?:\*{1,2})?(?:shipped|fixed|deployed|verified|live\s+now|completed|summary|standing\s+rule|rule:|note:|what\s+changed|root\s+cause|human-?needed\s+asks|human-?required\s+asks)\b|\b(?:standing\s+rule\s+for\s+all\s+seats|automatically\s+detects|now\s+automatically\s+promotes|whenever\s+you\s+hit\s+a\s+decision)\b/i;
const OPTIONAL_CLOSER_RE = /\b(anything\s+else|check\s+anything\s+else|let\s+me\s+know\s+if\s+you(?:'d| would)?\s+(?:like|want)|just\s+say\s+the\s+word|happy\s+to\s+(?:do|check|run|switch|help)|if\s+you(?:'d| would)?\s+like|sound\s+good|make\s+sense|how\s+does\s+that\s+look|what\s+do\s+you\s+think|does\s+that\s+work|want\s+a\s+quick\s+summary)\b/i;
const PEER_ADDRESS_RE = /^@(?!owner\b)[a-z0-9_-]{2,32}\b/i;
const OWNER_ADDRESS_RE = /^@(?:owner)\b/i;
const AUTOMATIC_PREFIX_RE = /^\[Automatic\]\s+/i;
const ASK_STOP = new Set('a an and are as at be by do for from has have in into is it its me my of on or our should that the their this to us we with you your'.split(' '));

function askTokens(s) {
  return new Set((String(s || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter((w) => !ASK_STOP.has(w)));
}

function stripAskMarkdown(s) {
  return String(s || '')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/^\*{1,2}\s*|\s*\*{1,2}$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractHumanAsk(rawText) {
  const raw = String(rawText || '').trim();
  if (!raw || AUTOMATIC_PREFIX_RE.test(raw)) return null;
  let clean = raw
    .replace(/^\[Mirrored from desktop(?:\s*[—–-]\s*[^\]]+)?\]\s*/i, '')
    .trim();
  if (!clean || clean.length < 24) return null;
  if (PEER_ADDRESS_RE.test(clean)) return null;

  const rawBlocks = clean
    .split(/\n{2,}|(?=\n\s*(?:\d+[.)]|[-*•])\s+)/)
    .map((b) => stripAskMarkdown(b.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, '').trim()))
    .filter(Boolean);
  const blocks = rawBlocks.length ? rawBlocks : [stripAskMarkdown(clean)];

  for (const block of blocks) {
    if (block.length < 24 || PEER_ADDRESS_RE.test(block)) continue;
    const hasQuestion = block.includes('?');
    if (!hasQuestion && META_EXPLANATION_RE.test(block)) continue;
    const hasGateHeader = EXPLICIT_GATE_HEADER_RE.test(block);
    const hasExplicitBlocker = EXPLICIT_BLOCKER_PHRASE_RE.test(block);
    const hasExplicitGateQ = hasQuestion && EXPLICIT_HUMAN_GATE_Q_RE.test(block);
    const hasDirectDecisionQ = hasQuestion && DIRECT_OWNER_DECISION_Q_RE.test(block);
    if (!hasGateHeader && !hasExplicitBlocker && !hasExplicitGateQ && !hasDirectDecisionQ) continue;
    if (!hasGateHeader && !hasExplicitBlocker && OPTIONAL_CLOSER_RE.test(block)) continue;
    const text = block.slice(0, 900);
    if (text.length >= 24) return text;
  }
  return null;
}

const MIRRORED_DESKTOP_PREFIX_RE = /^\[Mirrored from desktop[^\]]*\]/i;

export function maybeCaptureHumanAsk(store, message, { channelKind = null } = {}) {
  if (!store || !message || !message.id || !message.speakerSeatId) return null;
  if (message.author !== 'assistant') return null;
  if (message.context?.turnPhase === 'pickup') return null;
  if (message.kind && message.kind !== 'message') return null;
  const trimmedText = String(message.text || '').trim();
  if (AUTOMATIC_PREFIX_RE.test(trimmedText)) return null;
  if (MIRRORED_DESKTOP_PREFIX_RE.test(trimmedText) && message.channelId) {
    const refMs = Date.parse(message.createdAt || '') || store.clock().getTime();
    const loIso = new Date(refMs - 180e3).toISOString();
    const hiIso = new Date(refMs + 180e3).toISOString();
    const recentReal = store.db.prepare(`
      SELECT text FROM messages
      WHERE channel_id = ?
        AND author = 'assistant'
        AND speaker_seat_id = ?
        AND id != ?
        AND retracted_at IS NULL
        AND created_at >= ?
        AND created_at <= ?
      ORDER BY seq DESC
      LIMIT 20
    `).all(message.channelId, message.speakerSeatId, message.id, loIso, hiIso);
    const hasRealPost = recentReal.some((r) => {
      const t = String(r.text || '').trim();
      return t && !AUTOMATIC_PREFIX_RE.test(t) && !MIRRORED_DESKTOP_PREFIX_RE.test(t);
    });
    if (hasRealPost) return null;
  }
  const extracted = extractHumanAsk(message.text);
  if (!extracted) return null;
  if (channelKind && channelKind !== 'direct' && !EXPLICIT_GATE_HEADER_RE.test(extracted) && !EXPLICIT_BLOCKER_PHRASE_RE.test(extracted) && !OWNER_ADDRESS_RE.test(extracted)) return null;

  const clientId = 'auto-ask:' + message.id;
  const existing = store.db.prepare("SELECT id FROM owner_items WHERE source = 'seat' AND client_id = ?").get(clientId);
  if (existing) return null;

  const recentSince = new Date(store.clock().getTime() - 15 * 60e3).toISOString();
  const openRecent = store.db.prepare(
    "SELECT id, text FROM owner_items WHERE source = 'seat' AND speaker_seat_id = ? AND kind = 'ask' AND cleared_at IS NULL AND created_at >= ? ORDER BY created_at DESC LIMIT 10",
  ).all(message.speakerSeatId, recentSince);
  const candTok = askTokens(extracted);
  for (const row of openRecent) {
    const prev = String(row.text || '').toLowerCase();
    const cur = extracted.toLowerCase();
    if (prev.includes(cur.slice(0, 48)) || cur.includes(prev.slice(0, 48))) return null;
    const prevTok = askTokens(row.text);
    if (candTok.size && prevTok.size) {
      let overlap = 0;
      for (const w of candTok) if (prevTok.has(w)) overlap++;
      if (overlap / Math.min(candTok.size, prevTok.size) >= 0.55) return null;
    }
  }

  const res = addOwnerItem(store, {
    kind: 'ask',
    source: 'seat',
    clientId,
    text: extracted,
    speakerSeatId: message.speakerSeatId,
  });
  return res.duplicate ? null : res.item;
}
