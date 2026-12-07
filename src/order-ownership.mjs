import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { newId } from './ids.mjs';
import { InputError, obj, str, notFound } from './validate.mjs';

const newOrderId = () => 'ord_' + randomBytes(10).toString('hex');
const SECRET_PATH_RE = /(\.header$|\.key$|\.pem$|oauth|credential|secret|token|\.env$|\/access\/|auth)/i;

const GENERIC_BASENAMES = new Set([
  'index.js', 'index.mjs', 'index.ts', 'index.html', 'main.js', 'main.py',
  'app.js', 'app.py', 'styles.css', 'style.css', 'package.json', 'readme.md', 'handoff.md', 'review.md',
]);

const STOP_WORDS = new Set([
  'order', 'fix', 'update', 'change', 'add', 'remove', 'check', 'review', 'file', 'files',
  'the', 'and', 'for', 'with', 'from', 'into', 'this', 'that', 'when', 'only', 'open', 'close',
  'closed', 'done', 'seat', 'task', 'work', 'build', 'test', 'tests', 'run', 'new', 'use',
]);

export const ORDER_CLAIMS_SQL = `
CREATE TABLE IF NOT EXISTS order_claims (
  id TEXT PRIMARY KEY,
  order_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  order_path TEXT,
  owner_seat_id TEXT,
  owner_name TEXT,
  files_json TEXT NOT NULL DEFAULT '[]',
  keywords_json TEXT NOT NULL DEFAULT '[]',
  channel_id TEXT,
  message_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  closed_at TEXT,
  closed_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS order_claims_open ON order_claims(status, updated_at DESC);
`;

export function ensureOrderClaims(store) {
  if (store.orderClaimsReady) return;
  store.db.exec(ORDER_CLAIMS_SQL);
  store.orderClaimsReady = true;
}

const parseArr = (raw) => {
  try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
};

export function normalizeTargetFile(rawPath) {
  const cleaned = String(rawPath || '')
    .trim()
    .replace(/^['"`(\[]+|['"`)\],;:]+$/g, '')
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/');
  if (!cleaned || cleaned.length > 260) return null;
  if (/^https?:\/\//i.test(cleaned) || SECRET_PATH_RE.test(cleaned)) return null;
  const noLine = cleaned.replace(/#L\d+(?:-L?\d+)?$/i, '').replace(/:\d+(?::\d+)?$/, '');
  if (!/\.[a-z0-9]{1,8}$/i.test(noLine)) return null;
  const parts = noLine.split('/').filter((p) => p && p !== '.');
  if (!parts.length) return null;
  const tail = parts.slice(-3).join('/').toLowerCase();
  return tail;
}

function fileMatchKeys(normFile) {
  const parts = String(normFile || '').split('/').filter(Boolean);
  const keys = new Set();
  if (!parts.length) return keys;
  keys.add(parts.join('/'));
  if (parts.length >= 2) keys.add(parts.slice(-2).join('/'));
  const base = parts[parts.length - 1];
  if (parts.length === 1 || !GENERIC_BASENAMES.has(base)) keys.add(base);
  return keys;
}

export function extractFileMentions(text) {
  const s = String(text || '');
  const found = new Set();
  const re = /(?:^|[\s(`"'\[])((?:\/?[A-Za-z0-9._-]+\/){0,8}[A-Za-z0-9._-]+\.(?:mjs|cjs|js|ts|tsx|jsx|py|sh|html|css|sql|json|yaml|yml|toml|go|rs|swift|md))(?:[:#][A-Za-z0-9_-]+)?(?=$|[\s`"'.,;:)\]])/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const raw = m[1];
    if (/(?:^|\/)(?:ORDER[-_][^/]+\.md|HANDOFF[^/]*\.md|REVIEW[^/]*\.md)$/i.test(raw)) continue;
    const norm = normalizeTargetFile(raw);
    if (norm) found.add(norm);
  }
  return [...found].slice(0, 60);
}

const IGNORED_ORDER_KEYS = new Set(['gpt', 'claude', 'review', 'check', 'audit', 'test', 'template', 'example']);

const cleanOrderKey = (raw) => {
  const k = String(raw || '').trim().replace(/\.md$/i, '').toLowerCase();
  if (!k || k.length < 3 || /^\d+$/.test(k) || IGNORED_ORDER_KEYS.has(k)) return null;
  return k;
};

export function extractOrderKeyAndPath(text) {
  const s = String(text || '');
  const pathMatch = s.match(/(?:^|[\s`"'(\[])((?:\/[^\s`"')\]\n]+)?ORDER[-_]([A-Za-z0-9][A-Za-z0-9._-]{1,64})\.md)/i);
  if (pathMatch) {
    const rawPath = pathMatch[1].trim();
    const key = cleanOrderKey(pathMatch[2]);
    if (key) return { orderPath: rawPath.startsWith('/') ? rawPath : null, orderKey: key };
  }
  const codeMatch = s.match(/\bORDER[-_]([A-Za-z0-9][A-Za-z0-9._-]{1,64})\b/i);
  if (codeMatch) {
    const key = cleanOrderKey(codeMatch[1]);
    if (key) return { orderPath: null, orderKey: key };
  }
  const namedOrder = s.match(/\b(?:(?:ordered|ordering)[^\n]{0,80}?\bas|RESULT(?:\s+\d{1,2}:\d{2}\s*(?:AM|PM))?|order)\s+`?(\d{4}[A-Z][A-Za-z0-9_-]{1,18})`?\b/i);
  if (namedOrder && !/^\d{4}px$/i.test(namedOrder[1])) {
    const key = cleanOrderKey(namedOrder[1]);
    if (key) return { orderPath: null, orderKey: key };
  }
  return { orderPath: null, orderKey: null };
}

function titleTokens(text) {
  const words = String(text || '')
    .toLowerCase()
    .replace(/\border[-_][a-z0-9._-]+\b/gi, ' ')
    .match(/[a-z0-9][a-z0-9_-]{1,28}/g) || [];
  const out = [];
  for (const w of words) {
    for (const p of w.split(/[-_]+/)) {
      if (p.length < 2 || STOP_WORDS.has(p) || /^\d+$/.test(p)) continue;
      if (!out.includes(p)) out.push(p);
      if (out.length >= 16) return out;
    }
  }
  return out;
}

function readOrderFileSafe(orderPath, readableRoots = []) {
  if (!orderPath || !path.isAbsolute(orderPath) || SECRET_PATH_RE.test(orderPath)) return null;
  try {
    const real = fs.realpathSync(orderPath);
    if (SECRET_PATH_RE.test(real)) return null;
    if (Array.isArray(readableRoots) && readableRoots.length) {
      const ok = readableRoots.some((r) => {
        try {
          const rr = fs.realpathSync(r);
          return real === rr || real.startsWith(rr.endsWith(path.sep) ? rr : rr + path.sep);
        } catch {
          return false;
        }
      });
      if (!ok) return null;
    }
    const st = fs.statSync(real);
    if (!st.isFile()) return null;
    const fd = fs.openSync(real, 'r');
    try {
      const buf = Buffer.alloc(Math.min(st.size, 16384));
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      return buf.toString('utf8', 0, n);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

export function extractOrderSignals({ text = '', title = '', orderKey = '', orderPath = '', files = [], readableRoots = [] } = {}) {
  const fromText = extractOrderKeyAndPath(text);
  const resolvedPath = orderPath || fromText.orderPath || null;
  const fileText = resolvedPath ? readOrderFileSafe(resolvedPath, readableRoots) : null;

  let resolvedKey = String(orderKey || '').trim().toLowerCase() || fromText.orderKey || null;
  if (!resolvedKey && resolvedPath) {
    resolvedKey = path.basename(resolvedPath, '.md').replace(/^ORDER[-_]/i, '').toLowerCase();
  }

  let resolvedTitle = String(title || '').trim();
  if (!resolvedTitle && fileText) {
    const lines = fileText.split(/\r?\n/).slice(0, 20);
    const titleField = lines.find((l) => /^title\s*:/i.test(l));
    const heading = lines.find((l) => /^#+\s+/.test(l));
    if (titleField) resolvedTitle = titleField.replace(/^title\s*:\s*/i, '').trim();
    else if (heading) resolvedTitle = heading.replace(/^#+\s+/, '').trim();
  }
  if (!resolvedTitle && text) {
    const first = String(text)
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:>+\s*|[-*•#]+\s*)/, '').replace(/@[A-Za-z0-9_.-]+/g, '').trim())
      .find(Boolean);
    resolvedTitle = (first || '').slice(0, 120);
  }
  if (!resolvedTitle) resolvedTitle = resolvedKey || 'Unnamed order';

  if (!resolvedKey) {
    const slug = resolvedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
    resolvedKey = slug || newOrderId();
  }

  const fileSet = new Set();
  for (const f of (Array.isArray(files) ? files : [])) {
    const n = normalizeTargetFile(f);
    if (n) fileSet.add(n);
  }
  for (const f of extractFileMentions(text)) fileSet.add(f);
  if (fileText) {
    for (const f of extractFileMentions(fileText)) fileSet.add(f);
  }

  const keywords = titleTokens([resolvedTitle, resolvedKey.replace(/[-_]+/g, ' ')].join(' '));
  return {
    orderKey: resolvedKey,
    title: resolvedTitle.slice(0, 160),
    orderPath: resolvedPath,
    files: [...fileSet],
    keywords,
  };
}

function orderView(store, r) {
  if (!r) return null;
  const seat = r.owner_seat_id ? store.seat(r.owner_seat_id) : null;
  return {
    id: r.id,
    orderKey: r.order_key,
    title: r.title,
    orderPath: r.order_path || null,
    ownerSeatId: r.owner_seat_id || null,
    ownerName: seat?.name || r.owner_name || 'Unknown',
    files: parseArr(r.files_json),
    keywords: parseArr(r.keywords_json),
    channelId: r.channel_id || null,
    messageId: r.message_id || null,
    status: r.status,
    closedAt: r.closed_at || null,
    closedBy: r.closed_by || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function checkOrderCollisions(store, input = {}, { readableRoots = [] } = {}) {
  ensureOrderClaims(store);
  const sig = extractOrderSignals({ ...input, readableRoots });
  const excludeKey = String(input.excludeOrderKey || '').trim().toLowerCase();
  const excludeSeatId = input.excludeSeatId || null;

  const incomingKeyMap = new Map();
  for (const f of sig.files) {
    for (const k of fileMatchKeys(f)) {
      if (!incomingKeyMap.has(k)) incomingKeyMap.set(k, f);
    }
  }
  const incomingToks = new Set(sig.keywords);

  const openRows = store.db.prepare("SELECT * FROM order_claims WHERE status = 'open' ORDER BY updated_at DESC LIMIT 200").all();
  const conflicts = [];
  for (const r of openRows) {
    if (excludeKey && r.order_key === excludeKey) continue;
    if (excludeSeatId && r.owner_seat_id === excludeSeatId) continue;

    const rFiles = parseArr(r.files_json);
    const overlapFiles = [];
    for (const rf of rFiles) {
      let matched = false;
      for (const k of fileMatchKeys(rf)) {
        if (incomingKeyMap.has(k)) { matched = true; break; }
      }
      if (matched && !overlapFiles.includes(rf)) overlapFiles.push(rf);
    }

    const sameKey = Boolean(sig.orderKey && r.order_key === sig.orderKey);
    const rToks = new Set(parseArr(r.keywords_json));
    const sharedToks = [...incomingToks].filter((t) => rToks.has(t));
    const minTokLen = Math.min(incomingToks.size, rToks.size);
    const nameOverlap = sameKey || (minTokLen >= 2 && sharedToks.length >= 2 && sharedToks.length / minTokLen >= 0.6);

    if (!overlapFiles.length && !nameOverlap) continue;
    const view = orderView(store, r);
    const reasons = [];
    if (sameKey) reasons.push('same order key');
    if (overlapFiles.length) reasons.push(`${overlapFiles.length} shared file${overlapFiles.length === 1 ? '' : 's'}`);
    if (!sameKey && nameOverlap) reasons.push(`matching topic (${sharedToks.slice(0, 4).join(', ')})`);

    conflicts.push({
      ...view,
      overlapFiles,
      sharedTokens: sharedToks,
      overlapReason: reasons.join(' + '),
    });
  }

  return {
    hasCollisions: conflicts.length > 0,
    conflicts,
    checked: {
      orderKey: sig.orderKey,
      title: sig.title,
      orderPath: sig.orderPath,
      files: sig.files,
    },
  };
}

export function registerOrderClaim(store, rawInput = {}, { viewer = null, readableRoots = [] } = {}) {
  ensureOrderClaims(store);
  const allowed = ['orderKey', 'key', 'name', 'title', 'orderPath', 'order', 'files', 'text', 'channelId', 'messageId', 'ownerSeatId', 'owner'];
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    throw new InputError(`The order claim must be a JSON object. Accepted fields: ${allowed.join(', ')}.`);
  }
  const bad = Object.keys(rawInput).filter((k) => !allowed.includes(k));
  if (bad.length) {
    throw new InputError(`The order claim does not accept: ${bad.join(', ')}. Accepted fields: ${allowed.join(', ')}.`);
  }
  const input = {
    ...rawInput,
    orderKey: rawInput.orderKey ?? rawInput.key,
    title: rawInput.title ?? rawInput.name,
    orderPath: rawInput.orderPath ?? rawInput.order,
  };
  const sig = extractOrderSignals({ ...input, readableRoots });
  const ownerSeatId = input.ownerSeatId || viewer?.seatId || null;
  const ownerSeat = ownerSeatId ? store.seat(ownerSeatId) : null;
  const ownerName = ownerSeat?.name || (viewer?.member?.name) || 'Owner';

  const collisions = checkOrderCollisions(store, {
    ...sig,
    excludeOrderKey: sig.orderKey,
    excludeSeatId: ownerSeatId,
  }, { readableRoots });

  const t = store.clock().toISOString();
  const claim = store.tx(() => {
    const existing = store.db.prepare('SELECT * FROM order_claims WHERE order_key = ?').get(sig.orderKey);
    if (existing) {
      const mergedFiles = [...new Set([...parseArr(existing.files_json), ...sig.files])];
      const mergedKw = [...new Set([...parseArr(existing.keywords_json), ...sig.keywords])].slice(0, 20);
      store.db.prepare(`
        UPDATE order_claims
        SET title = ?, order_path = COALESCE(?, order_path),
            owner_seat_id = COALESCE(?, owner_seat_id), owner_name = COALESCE(?, owner_name),
            files_json = ?, keywords_json = ?,
            channel_id = COALESCE(?, channel_id), message_id = COALESCE(?, message_id),
            status = 'open', closed_at = NULL, closed_by = NULL, updated_at = ?
        WHERE id = ?
      `).run(
        sig.title, sig.orderPath, ownerSeatId, ownerName,
        JSON.stringify(mergedFiles), JSON.stringify(mergedKw),
        input.channelId || null, input.messageId || null, t, existing.id,
      );
      store.touch();
      return orderView(store, store.db.prepare('SELECT * FROM order_claims WHERE id = ?').get(existing.id));
    }
    const id = newOrderId();
    store.db.prepare(`
      INSERT INTO order_claims (
        id, order_key, title, order_path, owner_seat_id, owner_name,
        files_json, keywords_json, channel_id, message_id, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
    `).run(
      id, sig.orderKey, sig.title, sig.orderPath, ownerSeatId, ownerName,
      JSON.stringify(sig.files), JSON.stringify(sig.keywords),
      input.channelId || null, input.messageId || null, t, t,
    );
    store.touch();
    return orderView(store, store.db.prepare('SELECT * FROM order_claims WHERE id = ?').get(id));
  });

  return { claim, hasCollisions: collisions.hasCollisions, conflicts: collisions.conflicts };
}

export function closeOrderClaim(store, idOrKey, { viewer = null } = {}) {
  ensureOrderClaims(store);
  const q = String(idOrKey || '').trim();
  if (!q) throw new InputError('Order id or key is required.');
  const row = store.db.prepare('SELECT * FROM order_claims WHERE id = ? OR lower(order_key) = lower(?)').get(q, q);
  if (!row) throw notFound('That order claim');
  const t = store.clock().toISOString();
  const by = viewer?.seatId ? (store.seat(viewer.seatId)?.name || viewer.seatId) : 'owner';
  store.tx(() => {
    store.db.prepare("UPDATE order_claims SET status = 'closed', closed_at = ?, closed_by = ?, updated_at = ? WHERE id = ?")
      .run(t, by, t, row.id);
    store.touch();
  });
  return { claim: orderView(store, store.db.prepare('SELECT * FROM order_claims WHERE id = ?').get(row.id)) };
}

export function listOrderClaims(store, { status = 'open', ownerSeatId = null, file = null, backfill = false, readableRoots = [] } = {}) {
  ensureOrderClaims(store);
  if (backfill || !store.orderClaimsBackfilled) {
    try { backfillOrderClaims(store, { readableRoots }); } catch {}
    store.orderClaimsBackfilled = true;
  }
  const rows = status === 'all'
    ? store.db.prepare('SELECT * FROM order_claims ORDER BY updated_at DESC LIMIT 200').all()
    : store.db.prepare('SELECT * FROM order_claims WHERE status = ? ORDER BY updated_at DESC LIMIT 200').all(status);
  let claims = rows.map((r) => orderView(store, r));
  if (ownerSeatId) claims = claims.filter((c) => c.ownerSeatId === ownerSeatId);
  if (file) {
    const norm = normalizeTargetFile(file);
    const keys = norm ? fileMatchKeys(norm) : new Set([String(file).toLowerCase()]);
    claims = claims.filter((c) => c.files.some((f) => [...fileMatchKeys(f)].some((k) => keys.has(k))));
  }
  return { orders: claims };
}

const ORDER_START_RE = /(?:\bORDER[-_][A-Za-z0-9][A-Za-z0-9._-]{1,64}(?:\.md)?\b|\b(?:order|fix)\s+(?:written|queued|started|launched|opened|claimed)\b|\b(?:ordered|ordering)\b[^\n]{0,80}\bas\s+`?\d{4}[A-Z][A-Za-z0-9_-]{1,18}`?\b|\bclaiming\s+(?:the\s+)?(?:fix|order)\b)/i;
const ORDER_CLOSE_RE = /(?:^|\n)\s*(?:@[A-Za-z0-9_.-]+\s+)*(?:\d{1,2}:\d{2}\s*(?:AM|PM)\s+)?(?:RESULT\b|SHIPPED\s*[:—–-]|DEPLOYED\s*[:—–-])/i;
const ORDER_NON_CLAIM_RE = /(?:\b(?:i\s+am\s+not\s+ordering|not\s+ordering|heads-up:\s+your|correction\s+to\s+my\s+last|quiet\s+\d+\s+min|tried\s+from\s+my\s+seat)\b|^contributor\s+job\s+)/i;

export function observeMessageForOrders(store, message, { readableRoots = [], onMessage = null, quiet = false } = {}) {
  if (!message || message.author !== 'assistant' || !message.speakerSeatId || message.kind !== 'message') return null;
  const txt = String(message.text || '').trim();
  if (!txt || /^\[Automatic\]\s+/i.test(txt) || /^\[Stopped by its app/i.test(txt) || ORDER_NON_CLAIM_RE.test(txt)) return null;
  ensureOrderClaims(store);

  const keyPath = extractOrderKeyAndPath(txt);

  if (ORDER_CLOSE_RE.test(txt) || /\b(?:is\s+closed|order\s+closed|closed\s+with\s+both\s+halves)\b/i.test(txt)) {
    if (keyPath.orderKey) {
      const existing = store.db.prepare("SELECT id FROM order_claims WHERE lower(order_key) = lower(?) AND status = 'open'").get(keyPath.orderKey);
      if (existing) {
        closeOrderClaim(store, existing.id, { viewer: { seatId: message.speakerSeatId } });
      }
    }
    return null;
  }

  if (!ORDER_START_RE.test(txt)) return null;
  const files = extractFileMentions(txt);
  if (!keyPath.orderKey && !keyPath.orderPath && !files.length) return null;

  const reg = registerOrderClaim(store, {
    text: txt,
    orderKey: keyPath.orderKey || undefined,
    orderPath: keyPath.orderPath || undefined,
    files,
    channelId: message.channelId,
    messageId: message.id,
    ownerSeatId: message.speakerSeatId,
  }, { viewer: { seatId: message.speakerSeatId }, readableRoots });

  if (!quiet && reg.hasCollisions) {
    const cid = 'order-collision:' + message.id;
    const summaryLines = reg.conflicts.slice(0, 3).map((c) => {
      const filePart = c.overlapFiles.length ? ` — shared files: ${c.overlapFiles.slice(0, 4).join(', ')}` : '';
      return `• ${c.orderKey} ("${c.title.slice(0, 64)}") owned by ${c.ownerName} (${c.overlapReason}${filePart})`;
    });
    const noteText = `Order overlap check: this order overlaps ${reg.conflicts.length} open order${reg.conflicts.length === 1 ? '' : 's'}:\n${summaryLines.join('\n')}\nCoordinate with the current owner before duplicating work.`;
    const t = store.clock().toISOString();
    const room = store.channel(message.channelId);
    const replyTo = room && room.kind !== 'direct' ? (message.replyTo || message.id) : null;
    let noteMsg = null;
    store.tx(() => {
      const exists = store.db.prepare('SELECT 1 FROM messages WHERE channel_id = ? AND client_id = ?').get(message.channelId, cid);
      if (!exists) {
        const mid = newId('msg');
        const ctx = JSON.stringify({ orderCollision: { version: 1, claimId: reg.claim.id, conflictIds: reg.conflicts.map((c) => c.id) } });
        store.db.prepare("INSERT INTO messages (id, channel_id, author, kind, text, reply_to, created_at, context, client_id) VALUES (?, ?, 'staffmor', 'note', ?, ?, ?, ?, ?)")
          .run(mid, message.channelId, noteText, replyTo, t, ctx, cid);
        store.touch();
        noteMsg = store.messageView(store.messageRow(mid));
      }
    });
    if (noteMsg) onMessage?.(message.channelId, noteMsg);
  }
  return reg;
}

export function backfillOrderClaims(store, { hours = 48, readableRoots = [] } = {}) {
  ensureOrderClaims(store);
  const floorIso = new Date(store.clock().getTime() - hours * 3600e3).toISOString();
  const msgs = store.db.prepare(`
    SELECT id, channel_id, reply_to, speaker_seat_id, text, created_at
    FROM messages
    WHERE author = 'assistant'
      AND kind = 'message'
      AND speaker_seat_id IS NOT NULL
      AND retracted_at IS NULL
      AND created_at >= ?
    ORDER BY seq DESC
    LIMIT 600
  `).all(floorIso).reverse();
  let tracked = 0;
  for (const m of msgs) {
    const res = observeMessageForOrders(store, {
      id: m.id,
      channelId: m.channel_id,
      replyTo: m.reply_to,
      author: 'assistant',
      kind: 'message',
      speakerSeatId: m.speaker_seat_id,
      text: m.text,
    }, { readableRoots, quiet: true });
    if (res?.claim) tracked++;
  }
  return { tracked };
}
