import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { newId } from './ids.mjs';
import { seatKey, seatWorkspaceFor } from './seat-auto.mjs';
import { InputError, obj, str, notFound } from './validate.mjs';

const refuse = (status, code, message) => new InputError(message, { status, code });
const newReviewId = () => 'rev_' + randomBytes(10).toString('hex');

const SECRET_PATH_RE = /(\.header$|\.key$|\.pem$|\.p12$|\.p8$|oauth|credential|secret|token|\.env$|\/access\/|\/auth\/|id_rsa|id_ed25519)/i;
const MAX_FILES = 50;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const REVIEW_HANDOFFS_SQL = `
CREATE TABLE IF NOT EXISTS review_handoffs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  task_id TEXT,
  origin_channel_id TEXT,
  origin_message_id TEXT,
  channel_id TEXT NOT NULL,
  thread_id TEXT,
  requester_seat_id TEXT,
  reviewer_seat_id TEXT NOT NULL,
  stage_dir TEXT NOT NULL,
  in_dir TEXT NOT NULL,
  out_dir TEXT NOT NULL,
  manifest_path TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL,
  files_json TEXT NOT NULL,
  instructions TEXT,
  state TEXT NOT NULL DEFAULT 'open',
  verdict TEXT,
  verdict_line TEXT,
  verdict_message_id TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS review_handoffs_open ON review_handoffs(state, updated_at DESC);
CREATE INDEX IF NOT EXISTS review_handoffs_thread ON review_handoffs(thread_id);
`;

export function ensureReviewHandoffs(store) {
  if (store.reviewHandoffsReady) return;
  store.db.exec(REVIEW_HANDOFFS_SQL);
  store.reviewHandoffsReady = true;
}

const slugify = (s) => String(s || '')
  .toLowerCase()
  .replace(/[^a-z0-9._-]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 64) || 'review';

const sha256Buf = (buf) => createHash('sha256').update(buf).digest('hex');

const parseJson = (raw, fallback = []) => {
  try { return JSON.parse(raw || '[]'); } catch { return fallback; }
};

function resolveSeatRef(store, ref) {
  if (!ref) return null;
  const s = String(ref).trim();
  if (!s) return null;
  return store.seat(s) || store.db.prepare('SELECT * FROM seats WHERE lower(name) = lower(?) AND enabled = 1 LIMIT 1').get(s) || null;
}

function generalRoom(store) {
  return store.db.prepare("SELECT * FROM channels WHERE kind = 'room' AND lower(name) = 'general' ORDER BY created_at LIMIT 1").get()
    || store.db.prepare("SELECT * FROM channels WHERE kind = 'room' ORDER BY created_at LIMIT 1").get()
    || null;
}

export function resolveReviewerStageBase(store, reviewerSeat, { dataDir = null, explicitRoot = null, home = os.homedir() } = {}) {
  const key = seatKey(reviewerSeat?.name) || reviewerSeat?.id || 'reviewer';
  if (explicitRoot) {
    const clean = path.resolve(String(explicitRoot));
    if (SECRET_PATH_RE.test(clean)) throw refuse(403, 'SECRET_PATH_REFUSED', 'stagingRoot cannot point to a secret/auth path.');
    return clean;
  }
  const envRoot = (process.env.STAFFMOR_REVIEW_STAGE_ROOT || '').trim();
  if (envRoot) return path.join(path.resolve(envRoot), key);

  try {
    const full = typeof store.withConnector === 'function' ? store.withConnector(reviewerSeat, { full: true }) : null;
    if (full?.connector?.workspace && path.isAbsolute(full.connector.workspace)) {
      return path.join(full.connector.workspace, 'reviews');
    }
  } catch {}

  const safeName = String(reviewerSeat?.name || '').replace(/[^A-Za-z0-9 ._-]/g, '').trim();
  if (home && safeName) {
    const docsSeatDir = path.join(home, 'Documents', safeName);
    try {
      if (fs.existsSync(docsSeatDir) && fs.statSync(docsSeatDir).isDirectory()) {
        return path.join(docsSeatDir, 'reviews');
      }
    } catch {}
  }

  const ws = seatWorkspaceFor(reviewerSeat?.name, home);
  if (ws) return path.join(ws, 'reviews');
  return path.join(dataDir || os.tmpdir(), 'reviews', key);
}

function reviewView(store, r) {
  if (!r) return null;
  const reqSeat = r.requester_seat_id ? store.seat(r.requester_seat_id) : null;
  const revSeat = r.reviewer_seat_id ? store.seat(r.reviewer_seat_id) : null;
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    taskId: r.task_id || null,
    originChannelId: r.origin_channel_id || null,
    originMessageId: r.origin_message_id || null,
    channelId: r.channel_id,
    threadId: r.thread_id || null,
    requesterSeatId: r.requester_seat_id || null,
    requesterName: reqSeat?.name || 'Owner',
    reviewerSeatId: r.reviewer_seat_id,
    reviewerName: revSeat?.name || 'Reviewer',
    stageDir: r.stage_dir,
    inDir: r.in_dir,
    outDir: r.out_dir,
    manifestPath: r.manifest_path,
    manifestSha256: r.manifest_sha256,
    files: parseJson(r.files_json, []),
    instructions: r.instructions || null,
    state: r.state,
    verdict: r.verdict || null,
    verdictLine: r.verdict_line || null,
    verdictMessageId: r.verdict_message_id || null,
    createdAt: r.created_at,
    completedAt: r.completed_at || null,
    updatedAt: r.updated_at,
  };
}

export function createReviewHandoff(store, input = {}, {
  viewer = null,
  dataDir = null,
  allowedSourceRoots = null,
  home = os.homedir(),
  onMessage = null,
} = {}) {
  ensureReviewHandoffs(store);
  const allowed = [
    'name', 'reviewerSeatId', 'reviewer', 'files', 'taskId',
    'channelId', 'replyTo', 'originChannelId', 'originMessageId',
    'instructions', 'stagingRoot',
  ];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InputError(`The review handoff must be a JSON object. Accepted fields: ${allowed.join(', ')}.`);
  }
  const bad = Object.keys(input).filter((k) => !allowed.includes(k));
  if (bad.length) {
    throw new InputError(`The review handoff does not accept: ${bad.join(', ')}. Accepted fields: ${allowed.join(', ')}.`);
  }
  if (!input.name || !input.files) {
    throw new InputError(`The review handoff requires name and files (plus reviewer or reviewerSeatId). Accepted fields: ${allowed.join(', ')}.`);
  }

  const name = str(input.name, 'Review name', { min: 2, max: 120 });
  const reviewerSeat = resolveSeatRef(store, input.reviewerSeatId || input.reviewer);
  if (!reviewerSeat || !reviewerSeat.enabled) {
    throw new InputError('reviewer (or reviewerSeatId) must name an enabled seat.');
  }

  if (!Array.isArray(input.files) || input.files.length < 1 || input.files.length > MAX_FILES) {
    throw new InputError(`files must list between 1 and ${MAX_FILES} readable file paths.`);
  }

  const resolvedSources = [];
  for (const rawFile of input.files) {
    const p = str(rawFile, 'File path', { min: 1, max: 500 });
    if (!path.isAbsolute(p)) throw new InputError(`File path must be absolute: ${p}`);
    if (SECRET_PATH_RE.test(p)) throw refuse(403, 'SECRET_FILE_REFUSED', `Refused to stage sensitive/auth file: ${path.basename(p)}`);
    let real;
    try { real = fs.realpathSync(p); }
    catch { throw refuse(404, 'FILE_NOT_FOUND', `Source file does not exist: ${p}`); }
    if (SECRET_PATH_RE.test(real)) throw refuse(403, 'SECRET_FILE_REFUSED', `Refused to stage sensitive/auth file: ${path.basename(real)}`);
    if (Array.isArray(allowedSourceRoots) && allowedSourceRoots.length) {
      const ok = allowedSourceRoots.some((r) => {
        try {
          const rr = fs.realpathSync(r);
          return real === rr || real.startsWith(rr.endsWith(path.sep) ? rr : rr + path.sep);
        } catch { return false; }
      });
      if (!ok) throw refuse(403, 'SOURCE_OUTSIDE_ALLOWED_ROOTS', `Source file is outside allowed roots: ${p}`);
    }
    const st = fs.statSync(real);
    if (!st.isFile()) throw new InputError(`Path is not a regular file: ${p}`);
    if (st.size > MAX_FILE_BYTES) throw new InputError(`File exceeds 10 MB staging limit: ${path.basename(p)}`);
    resolvedSources.push({ raw: p, real, size: st.size, base: path.basename(real) });
  }

  let targetChannel = input.channelId ? store.channel(String(input.channelId)) : generalRoom(store);
  if (!targetChannel) throw notFound('Review channel');
  if (viewer && !store.visible(viewer, targetChannel)) throw notFound('Review channel');
  if (!store.visible({ seatId: reviewerSeat.id }, targetChannel)) {
    throw refuse(403, 'REVIEWER_NOT_IN_CHANNEL', `${reviewerSeat.name} cannot see that channel.`);
  }

  const reviewId = newReviewId();
  const slug = slugify(name);
  const stageBase = resolveReviewerStageBase(store, reviewerSeat, {
    dataDir,
    explicitRoot: input.stagingRoot || null,
    home,
  });
  const stageDir = path.join(stageBase, `${slug}-${reviewId.slice(-6)}`);
  const inDir = path.join(stageDir, 'in');
  const outDir = path.join(stageDir, 'out');
  fs.mkdirSync(inDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });

  const usedNames = new Set();
  const stagedFiles = [];
  const shaLines = [];
  for (let i = 0; i < resolvedSources.length; i++) {
    const src = resolvedSources[i];
    let destName = src.base.replace(/[^A-Za-z0-9._-]/g, '_');
    if (usedNames.has(destName.toLowerCase()) || destName === 'MANIFEST.json' || destName === 'MANIFEST.sha256') {
      destName = `${String(i + 1).padStart(2, '0')}_${destName}`;
    }
    usedNames.add(destName.toLowerCase());
    const destPath = path.join(inDir, destName);
    const bytes = fs.readFileSync(src.real);
    fs.writeFileSync(destPath, bytes, { mode: 0o644 });
    const digest = sha256Buf(bytes);
    stagedFiles.push({
      sourcePath: src.real,
      stagedName: destName,
      stagedPath: destPath,
      size: bytes.length,
      sha256: digest,
    });
    shaLines.push(`${digest}  ${destName}`);
  }

  const manifestShaPath = path.join(inDir, 'MANIFEST.sha256');
  const manifestShaBody = shaLines.join('\n') + '\n';
  fs.writeFileSync(manifestShaPath, manifestShaBody, 'utf8');
  const manifestSha256 = sha256Buf(Buffer.from(manifestShaBody, 'utf8'));

  const instructions = input.instructions ? str(input.instructions, 'instructions', { min: 1, max: 2000, multiline: true }) : null;
  if (instructions) {
    const orderLines = [
      `# Review: ${name}`,
      `review_id: ${reviewId}`,
      `reviewer: ${reviewerSeat.name}`,
      `manifest_sha256: ${manifestSha256}`,
      `output_dir: ${outDir}`,
      '',
      instructions,
      '',
    ].join('\n');
    fs.writeFileSync(path.join(inDir, 'ORDER-review.md'), orderLines, 'utf8');
  }

  const t = store.clock().toISOString();
  const requesterName = viewer?.seatId ? (store.seat(viewer.seatId)?.name || 'Seat') : 'Owner';
  const manifestJson = {
    reviewId,
    name,
    slug,
    taskId: input.taskId || null,
    requester: requesterName,
    reviewer: reviewerSeat.name,
    inDir,
    outDir,
    manifestSha256,
    createdAt: t,
    files: stagedFiles.map(({ stagedName, stagedPath, size, sha256 }) => ({ stagedName, stagedPath, size, sha256 })),
  };
  const manifestJsonPath = path.join(inDir, 'MANIFEST.json');
  fs.writeFileSync(manifestJsonPath, JSON.stringify(manifestJson, null, 2) + '\n', 'utf8');

  const cleanNote = instructions
    ? ' Scope: ' + instructions.replace(/^\s*>+\s*/gm, '').replace(/\s+/g, ' ').trim().slice(0, 180)
    : '';
  const msgText = `@${reviewerSeat.name} Review ${reviewId} (${name}): ${stagedFiles.length} file${stagedFiles.length === 1 ? '' : 's'} staged at ${inDir} (MANIFEST.sha256 ${manifestSha256.slice(0, 12)}).${cleanNote} Write notes in ${outDir}/REVIEW.md and reply here with RESULT — N findings, CLEAR or HOLD.`;

  let openedMsg = null;
  let threadId = input.replyTo || null;
  const saved = store.tx(() => {
    const mid = newId('msg');
    if (!threadId) threadId = mid;
    const ctx = JSON.stringify({
      reviewHandoff: {
        version: 1,
        reviewId,
        name,
        slug,
        stageDir,
        inDir,
        outDir,
        manifestSha256,
        taskId: input.taskId || null,
      },
    });
    const author = viewer?.seatId ? 'assistant' : 'staffmor';
    let msgTaskId = null;
    if (input.taskId) {
      try {
        if (store.db.prepare('SELECT 1 FROM tasks WHERE id = ?').get(input.taskId)) msgTaskId = input.taskId;
      } catch {}
    }
    store.db.prepare(`
      INSERT INTO messages (id, channel_id, author, speaker_seat_id, kind, text, reply_to, task_id, created_at, context)
      VALUES (?, ?, ?, ?, 'message', ?, ?, ?, ?, ?)
    `).run(mid, targetChannel.id, author, viewer?.seatId || null, msgText, input.replyTo || null, msgTaskId, t, ctx);
    store.addNotice({ messageId: mid, seatId: reviewerSeat.id, staffmor: false, stepId: mid, t });

    store.db.prepare(`
      INSERT INTO review_handoffs (
        id, name, slug, task_id, origin_channel_id, origin_message_id,
        channel_id, thread_id, requester_seat_id, reviewer_seat_id,
        stage_dir, in_dir, out_dir, manifest_path, manifest_sha256,
        files_json, instructions, state, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
    `).run(
      reviewId, name, slug,
      input.taskId || null,
      input.originChannelId || targetChannel.id,
      input.originMessageId || input.replyTo || null,
      targetChannel.id, threadId,
      viewer?.seatId || null, reviewerSeat.id,
      stageDir, inDir, outDir, manifestShaPath, manifestSha256,
      JSON.stringify(stagedFiles.map(({ stagedName, stagedPath, size, sha256 }) => ({ stagedName, stagedPath, size, sha256 }))),
      instructions, t, t,
    );
    store.touch();
    openedMsg = store.messageView(store.messageRow(mid));
    return store.db.prepare('SELECT * FROM review_handoffs WHERE id = ?').get(reviewId);
  });

  if (openedMsg) onMessage?.(targetChannel.id, openedMsg);
  return { review: reviewView(store, saved), message: openedMsg };
}

export function listReviewHandoffs(store, { state = 'all', taskId = null, reviewerSeatId = null } = {}) {
  ensureReviewHandoffs(store);
  const rows = state === 'all'
    ? store.db.prepare('SELECT * FROM review_handoffs ORDER BY updated_at DESC LIMIT 100').all()
    : store.db.prepare('SELECT * FROM review_handoffs WHERE state = ? ORDER BY updated_at DESC LIMIT 100').all(state);
  let reviews = rows.map((r) => reviewView(store, r));
  if (taskId) reviews = reviews.filter((r) => r.taskId === taskId);
  if (reviewerSeatId) reviews = reviews.filter((r) => r.reviewerSeatId === reviewerSeatId);
  return { reviews };
}

export function getReviewHandoff(store, id) {
  ensureReviewHandoffs(store);
  const row = store.db.prepare('SELECT * FROM review_handoffs WHERE id = ? OR slug = ? ORDER BY created_at DESC LIMIT 1').get(String(id || ''), String(id || ''));
  if (!row) throw notFound('That review handoff');
  return { review: reviewView(store, row) };
}

export function parseVerdictLine(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const resultLine = lines.find((l) => /^(?:[*_#>\s-]*)(?:RESULT|VERDICT)\s*[:—–-]/i.test(l));
  const candidate = resultLine || lines.find((l) => /\b\d+\s+findings?\s*,\s*(?:CLEAR|HOLD)\b/i.test(l)) || '';
  if (!candidate) return null;
  const cleanLine = candidate.replace(/^[#>*_\-\s]+/, '').replace(/[*_`]+/g, '').trim().slice(0, 260);
  const verdict = /\bHOLD\b/i.test(cleanLine) ? 'HOLD' : /\bCLEAR\b/i.test(cleanLine) ? 'CLEAR' : 'NOTES';
  return { verdict, verdictLine: cleanLine };
}

export function recordReviewVerdict(store, id, { verdictLine, verdict = null, messageId = null, viewer = null, onMessage = null } = {}) {
  ensureReviewHandoffs(store);
  const row = store.db.prepare('SELECT * FROM review_handoffs WHERE id = ?').get(String(id || ''));
  if (!row) throw notFound('That review handoff');

  const cleanLine = str(verdictLine, 'verdictLine', { min: 2, max: 300 });
  const parsed = parseVerdictLine(cleanLine);
  const resolvedVerdict = verdict
    ? String(verdict).trim().toUpperCase()
    : (parsed?.verdict || (/\bHOLD\b/i.test(cleanLine) ? 'HOLD' : /\bCLEAR\b/i.test(cleanLine) ? 'CLEAR' : 'NOTES'));

  const t = store.clock().toISOString();
  const pushed = [];
  const updated = store.tx(() => {
    store.db.prepare(`
      UPDATE review_handoffs
      SET state = 'completed', verdict = ?, verdict_line = ?, verdict_message_id = COALESCE(?, verdict_message_id),
          completed_at = COALESCE(completed_at, ?), updated_at = ?
      WHERE id = ?
    `).run(resolvedVerdict, cleanLine, messageId || null, t, t, row.id);

    if (row.task_id) {
      try {
        const ww = store.db.prepare('SELECT id, trigger_json FROM work_watches WHERE id = ?').get(row.task_id);
        if (ww) {
          const trig = parseJson(ww.trigger_json, {});
          trig.reviewVerdict = { reviewId: row.id, verdict: resolvedVerdict, line: cleanLine, at: t };
          store.db.prepare('UPDATE work_watches SET trigger_json = ?, updated_at = ? WHERE id = ?')
            .run(JSON.stringify(trig), t, ww.id);
        }
      } catch {}
    }

    const backChannelId = row.origin_channel_id || row.channel_id;
    const shouldWriteBack = Boolean(
      backChannelId
      && (row.task_id || (row.origin_channel_id && row.origin_channel_id !== row.channel_id) || (row.origin_message_id && row.origin_message_id !== row.thread_id))
    );
    if (shouldWriteBack) {
      const cid = 'review-verdict:' + row.id;
      const exists = store.db.prepare('SELECT 1 FROM messages WHERE channel_id = ? AND client_id = ?').get(backChannelId, cid);
      if (!exists) {
        const reviewerName = store.seat(row.reviewer_seat_id)?.name || 'Reviewer';
        const noteText = `Review verdict (${row.name}, ${reviewerName}): ${cleanLine}`;
        const backRoom = store.channel(backChannelId);
        const replyTo = backRoom && backRoom.kind !== 'direct' ? (row.origin_message_id || null) : null;
        const mid = newId('msg');
        const ctx = JSON.stringify({ reviewVerdict: { version: 1, reviewId: row.id, verdict: resolvedVerdict, taskId: row.task_id || null } });
        let backTaskId = null;
        if (row.task_id) {
          try {
            if (store.db.prepare('SELECT 1 FROM tasks WHERE id = ?').get(row.task_id)) backTaskId = row.task_id;
          } catch {}
        }
        store.db.prepare(`
          INSERT INTO messages (id, channel_id, author, kind, text, reply_to, task_id, created_at, context, client_id)
          VALUES (?, ?, 'staffmor', 'note', ?, ?, ?, ?, ?, ?)
        `).run(mid, backChannelId, noteText, replyTo, backTaskId, t, ctx, cid);
        if (row.requester_seat_id && row.requester_seat_id !== row.reviewer_seat_id) {
          const reqSeat = store.seat(row.requester_seat_id);
          if (reqSeat && reqSeat.enabled && backRoom && store.visible({ seatId: reqSeat.id }, backRoom)) {
            store.addNotice({ messageId: mid, seatId: reqSeat.id, staffmor: false, stepId: mid, t });
          }
        }
        pushed.push({ channelId: backChannelId, message: store.messageView(store.messageRow(mid)) });
      }
    }
    store.touch();
    return store.db.prepare('SELECT * FROM review_handoffs WHERE id = ?').get(row.id);
  });

  for (const p of pushed) onMessage?.(p.channelId, p.message);
  return { review: reviewView(store, updated) };
}

export function observeMessageForReviewVerdict(store, message, { onMessage = null } = {}) {
  if (!message || message.author !== 'assistant' || !message.speakerSeatId || !message.text) return null;
  ensureReviewHandoffs(store);
  const parsed = parseVerdictLine(message.text);
  if (!parsed) return null;

  const openRows = store.db.prepare("SELECT * FROM review_handoffs WHERE state = 'open' AND reviewer_seat_id = ? ORDER BY created_at DESC LIMIT 20")
    .all(message.speakerSeatId);
  if (!openRows.length) return null;

  const txtLow = String(message.text || '').toLowerCase();
  const match = openRows.find((r) =>
    (message.replyTo && r.thread_id && message.replyTo === r.thread_id)
    || txtLow.includes(r.id.toLowerCase())
    || (r.slug.length >= 4 && txtLow.includes(r.slug.toLowerCase()))
  );
  if (!match) return null;

  return recordReviewVerdict(store, match.id, {
    verdictLine: parsed.verdictLine,
    verdict: parsed.verdict,
    messageId: message.id,
    onMessage,
  });
}
