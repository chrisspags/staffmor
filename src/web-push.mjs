import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const VAPID_FILE = 'push-vapid.json';
const DEFAULT_SUBJECT = () => process.env.STAFFMOR_PUSH_SUBJECT || 'mailto:notifications@staffmor.app';
const MAX_PAYLOAD_BYTES = 3500;
const PUSH_TIMEOUT_MS = 10_000;

function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

export function ensureVapidKeys(dataDir) {
  const dir = path.resolve(dataDir);
  const file = path.join(dir, VAPID_FILE);
  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed?.publicKey && parsed?.privateJwk && parsed?.subject) {
        return {
          publicKey: parsed.publicKey,
          privateJwk: parsed.privateJwk,
          subject: parsed.subject,
          privateKey: crypto.createPrivateKey({ key: parsed.privateJwk, format: 'jwk' }),
        };
      }
    } catch {   }
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pubJwk = publicKey.export({ format: 'jwk' });
  const privateJwk = privateKey.export({ format: 'jwk' });
  const rawPub = Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(pubJwk.x, 'base64url'),
    Buffer.from(pubJwk.y, 'base64url'),
  ]);
  const record = {
    version: 1,
    publicKey: rawPub.toString('base64url'),
    privateJwk,
    subject: DEFAULT_SUBJECT(),
    createdAt: new Date().toISOString(),
  };
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  return {
    publicKey: record.publicKey,
    privateJwk: record.privateJwk,
    subject: record.subject,
    privateKey,
  };
}

export function vapidAuthHeader(endpoint, keys, { nowSec = Math.floor(Date.now() / 1000), ttlSec = 12 * 3600 } = {}) {
  const u = new URL(endpoint);
  const header = Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })).toString('base64url');
  const claims = Buffer.from(JSON.stringify({
    aud: u.origin,
    exp: nowSec + ttlSec,
    sub: keys.subject || DEFAULT_SUBJECT(),
  })).toString('base64url');
  const signingInput = header + '.' + claims;
  const sig = crypto.sign('sha256', Buffer.from(signingInput), {
    key: keys.privateKey,
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url');
  return 'vapid t=' + signingInput + '.' + sig + ', k=' + keys.publicKey;
}

export function encryptWebPushPayload(subscription, payload) {
  const p256dh = Buffer.from(String(subscription?.keys?.p256dh || ''), 'base64url');
  const auth = Buffer.from(String(subscription?.keys?.auth || ''), 'base64url');
  if (p256dh.length !== 65 || p256dh[0] !== 0x04) {
    throw Object.assign(new Error('Invalid push subscription p256dh key.'), { status: 422, code: 'INVALID_INPUT' });
  }
  if (auth.length !== 16) {
    throw Object.assign(new Error('Invalid push subscription auth secret.'), { status: 422, code: 'INVALID_INPUT' });
  }
  const plaintext = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ''), 'utf8');
  if (plaintext.length > MAX_PAYLOAD_BYTES) {
    throw Object.assign(new Error('Push payload exceeds 3500 byte limit.'), { status: 422, code: 'INVALID_INPUT' });
  }

  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(p256dh);
  const salt = crypto.randomBytes(16);

  const prkKey = hmacSha256(auth, ecdhSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), p256dh, asPublic, Buffer.from([1])]);
  const ikm = hmacSha256(prkKey, keyInfo);

  const prk = hmacSha256(salt, ikm);
  const cek = hmacSha256(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmacSha256(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0', 'utf8'), Buffer.from([1])])).subarray(0, 12);

  const padded = Buffer.concat([plaintext, Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([cipher.update(padded), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(16 + 4 + 1 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header[20] = asPublic.length;
  asPublic.copy(header, 21);

  return Buffer.concat([header, encrypted]);
}

export function ensurePushTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      member_id TEXT NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      label TEXT,
      created_at TEXT NOT NULL,
      last_used_at TEXT
    );
  `);
}

export function validatePushSubscription(input) {
  if (!input || typeof input !== 'object') {
    throw Object.assign(new Error('Push subscription must be a JSON object.'), { status: 422, code: 'INVALID_INPUT' });
  }
  const endpoint = String(input.endpoint || '').trim();
  let u;
  try { u = new URL(endpoint); } catch {
    throw Object.assign(new Error('Push subscription endpoint must be a valid URL.'), { status: 422, code: 'INVALID_INPUT' });
  }
  const allowHttp = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  if (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) {
    throw Object.assign(new Error('Push subscription endpoint must use https://.'), { status: 422, code: 'INVALID_INPUT' });
  }
  const keys = input.keys && typeof input.keys === 'object' ? input.keys : {};
  const p256dh = String(keys.p256dh || '').trim();
  const auth = String(keys.auth || '').trim();
  const pBuf = Buffer.from(p256dh, 'base64url');
  const aBuf = Buffer.from(auth, 'base64url');
  if (pBuf.length !== 65 || pBuf[0] !== 0x04 || aBuf.length !== 16) {
    throw Object.assign(new Error('Push subscription keys (p256dh, auth) are invalid.'), { status: 422, code: 'INVALID_INPUT' });
  }
  const label = typeof input.label === 'string' ? input.label.trim().slice(0, 80) : null;
  return { endpoint: u.toString(), keys: { p256dh: pBuf.toString('base64url'), auth: aBuf.toString('base64url') }, label };
}

export function listPushSubscriptions(store) {
  ensurePushTables(store.db);
  return store.db.prepare(
    'SELECT endpoint, member_id AS memberId, p256dh, auth, label, created_at AS createdAt, last_used_at AS lastUsedAt FROM push_subscriptions ORDER BY created_at DESC',
  ).all().map((r) => ({
    endpoint: r.endpoint,
    memberId: r.memberId,
    keys: { p256dh: r.p256dh, auth: r.auth },
    label: r.label || null,
    createdAt: r.createdAt,
    lastUsedAt: r.lastUsedAt || null,
  }));
}

export function upsertPushSubscription(store, memberId, input) {
  ensurePushTables(store.db);
  const sub = validatePushSubscription(input);
  const now = store.clock().toISOString();
  store.db.prepare(
    `INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, label, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(endpoint) DO UPDATE SET
       member_id = excluded.member_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       label = COALESCE(excluded.label, push_subscriptions.label)`,
  ).run(sub.endpoint, String(memberId || ''), sub.keys.p256dh, sub.keys.auth, sub.label, now);
  return { endpoint: sub.endpoint, label: sub.label, subscribed: true };
}

export function removePushSubscription(store, endpoint) {
  ensurePushTables(store.db);
  const target = String(endpoint || '').trim();
  if (!target) return { removed: 0 };
  const changes = store.db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(target).changes;
  return { removed: changes };
}

export function formatForYouPushPayload(orgId, item) {
  const speaker = item?.speaker || item?.by || 'Staffmor';
  const rawText = String(item?.text || '').replace(/\s+/g, ' ').trim();
  const title = item?.kind === 'alert'
    ? `${speaker} flagged an alert`
    : `${speaker} needs your decision`;
  const body = rawText.length > 220 ? rawText.slice(0, 217) + '…' : (rawText || 'Open For You to review.');
  return {
    title,
    body,
    tag: 'staffmor-foryou-' + (item?.id || Date.now()),
    url: `/#/o/${orgId}`,
    itemId: item?.id || null,
    kind: item?.kind || 'ask',
  };
}

export function createWebPushManager({ dataDir, fetchImpl = globalThis.fetch, log = () => {} } = {}) {
  let cachedKeys = null;
  const getKeys = () => {
    if (!cachedKeys) cachedKeys = ensureVapidKeys(dataDir);
    return cachedKeys;
  };

  async function sendOne(sub, payloadObj, { ttl = 86400, urgency = 'high' } = {}) {
    if (typeof fetchImpl !== 'function') return { ok: false, status: 0, error: 'fetch unavailable' };
    const keys = getKeys();
    let json = JSON.stringify(payloadObj);
    if (Buffer.byteLength(json, 'utf8') > MAX_PAYLOAD_BYTES) {
      json = JSON.stringify({
        title: String(payloadObj?.title || 'Staffmor').slice(0, 120),
        body: String(payloadObj?.body || '').slice(0, 220),
        url: payloadObj?.url || '/',
        tag: payloadObj?.tag || 'staffmor',
      });
    }
    const body = encryptWebPushPayload(sub, Buffer.from(json, 'utf8'));
    const authHeader = vapidAuthHeader(sub.endpoint, keys);
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), PUSH_TIMEOUT_MS) : null;
    timer?.unref?.();
    try {
      const res = await fetchImpl(sub.endpoint, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: String(ttl),
          Urgency: urgency,
          'Content-Length': String(body.length),
        },
        body,
        ...(ctl ? { signal: ctl.signal } : {}),
      });
      return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410 };
    } catch (e) {
      return { ok: false, status: 0, error: e?.message || 'push delivery failed' };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function notifyOwner(store, payloadObj) {
    let subs;
    try { subs = listPushSubscriptions(store); } catch { return { sent: 0, failed: 0, removed: 0 }; }
    if (!subs.length) return { sent: 0, failed: 0, removed: 0 };
    let sent = 0, failed = 0, removed = 0;
    const now = store.clock().toISOString();
    await Promise.all(subs.map(async (sub) => {
      const r = await sendOne(sub, payloadObj);
      if (r.ok) {
        sent++;
        try { store.db.prepare('UPDATE push_subscriptions SET last_used_at = ? WHERE endpoint = ?').run(now, sub.endpoint); } catch {}
      } else {
        failed++;
        if (r.gone) {
          removed++;
          try { removePushSubscription(store, sub.endpoint); } catch {}
        } else {
          log('web push failed (' + (r.status || r.error || 'unknown') + ')');
        }
      }
    }));
    return { sent, failed, removed };
  }

  return {
    publicKey: () => getKeys().publicKey,
    status: (store) => {
      const subs = listPushSubscriptions(store);
      return {
        supported: true,
        publicKey: getKeys().publicKey,
        count: subs.length,
        subscriptions: subs.map((s) => ({ endpoint: s.endpoint, label: s.label, createdAt: s.createdAt, lastUsedAt: s.lastUsedAt })),
      };
    },
    subscribe: (store, memberId, input) => upsertPushSubscription(store, memberId, input),
    unsubscribe: (store, endpoint) => removePushSubscription(store, endpoint),
    sendOne,
    notifyOwner,
    notifyForYouItem: (store, item) => notifyOwner(store, formatForYouPushPayload(store.id, item)),
  };
}
