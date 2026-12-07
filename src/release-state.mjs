import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { InputError, obj, str, notFound } from './validate.mjs';

const refuse = (status, code, message) => new InputError(message, { status, code });
const newReleaseId = () => 'rel_' + randomBytes(10).toString('hex');

export const RELEASE_STAGES = new Set(['staged', 'approve-open', 'approved', 'live', 'superseded', 'rolled-back']);
const META_DISCUSSION_RE = /\b(?:tested\s+live\s+on|verified\s+live\s+on|tried\s+from\s+my\s+seat|re-checked\s+from\s+my\s+seat|all\s+6\s+of|all\s+4\s+gaps|one\s+small\s+thing|two\s+small\s+things)\b/i;
const SECRET_PATH_RE = /(\.header$|\.key$|\.pem$|oauth|credential|secret|token|\.env$|\/access\/|auth)/i;

export const RELEASE_STATE_SQL = `
CREATE TABLE IF NOT EXISTS release_states (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  product TEXT,
  stage TEXT NOT NULL DEFAULT 'staged',
  staged_build TEXT,
  live_build TEXT,
  live_url TEXT,
  build_id_url TEXT,
  build_id_file TEXT,
  owner_item_id TEXT,
  owner_seat_id TEXT,
  artifact_path TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS release_states_updated ON release_states(updated_at DESC);
`;

export function ensureReleaseStates(store) {
  if (store.releaseStatesReady) return;
  store.db.exec(RELEASE_STATE_SQL);
  store.releaseStatesReady = true;
}

const normName = (s) => String(s || '').trim().replace(/\s+/g, '-');
const lowerKey = (s) => normName(s).toLowerCase();

function validateReleaseFields(input, allowed, required = []) {
  const hint = allowed.join(', ');
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InputError(`The release state must be a JSON object. Accepted fields: ${hint}.`);
  }
  const set = new Set(allowed);
  const bad = Object.keys(input).filter((k) => !set.has(k));
  if (bad.length) {
    throw new InputError(`The release state does not accept: ${bad.join(', ')}. Accepted fields: ${hint}.`);
  }
  const missing = required.filter((k) => input[k] === undefined || input[k] === null || input[k] === '');
  if (missing.length) {
    throw new InputError(`The release state is missing required field(s): ${missing.join(', ')}. Accepted fields: ${hint}.`);
  }
  return input;
}

const probeCache = new Map();
const PROBE_TTL_MS = 15000;

async function probeBuildStamp({ buildIdUrl = null, buildIdFile = null, fetchFn = globalThis.fetch } = {}) {
  const key = (buildIdFile || '') + '|' + (buildIdUrl || '');
  if (!key || key === '|') return null;
  const cached = probeCache.get(key);
  if (cached && Date.now() - cached.at < PROBE_TTL_MS) return cached.value;

  let value = null;
  if (buildIdFile && !SECRET_PATH_RE.test(buildIdFile)) {
    try {
      const raw = fs.readFileSync(buildIdFile, 'utf8').trim();
      if (raw) value = raw.split(/\r?\n/)[0].trim().slice(0, 160);
    } catch {}
  }
  if (!value && buildIdUrl && /^https?:\/\//i.test(buildIdUrl) && typeof fetchFn === 'function') {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 2000);
    timer.unref?.();
    try {
      const ua = process.env.STAFFMOR_PROBE_UA || 'Staffmor/1.0';
      const res = await fetchFn(buildIdUrl, { signal: ac.signal, headers: { Accept: 'text/plain, application/json', 'User-Agent': ua, 'Cache-Control': 'no-cache' } });
      if (res && res.ok) {
        const txt = (await res.text()).trim();
        if (txt) {
          try {
            const j = JSON.parse(txt);
            value = String(j.id || j.buildId || j.build || j.version || j.sha || j.commit || txt).trim().slice(0, 160);
          } catch {
            value = txt.split(/\r?\n/)[0].trim().slice(0, 160);
          }
        }
      }
    } catch {} finally {
      clearTimeout(timer);
    }
  }
  probeCache.set(key, { at: Date.now(), value });
  if (probeCache.size > 100) probeCache.delete(probeCache.keys().next().value);
  return value;
}

function searchTermsForRelease(name, product = null) {
  const out = new Set();
  const clean = String(name || '').trim().toLowerCase();
  if (clean.length >= 3) out.add(clean);
  const spaced = clean.replace(/[-_]+/g, ' ');
  if (spaced.length >= 3) out.add(spaced);
  const verMatch = clean.match(/\bv\d+\.\d+(?:\.\d+)?(?:-[a-z0-9]+)?\b/i);
  if (verMatch) out.add(verMatch[0].toLowerCase());
  const hexMatch = clean.match(/\b([0-9a-f]{7,12})\b/i);
  if (hexMatch && /[a-f]/i.test(hexMatch[1]) && /\d/.test(hexMatch[1])) out.add(hexMatch[1].toLowerCase());
  if (product) {
    const p = String(product).trim().toLowerCase();
    if (verMatch && p) out.add(`${p} ${verMatch[0].toLowerCase()}`);
  }
  return [...out];
}

function findMatchingOwnerItem(store, row) {
  try {
    if (row.owner_item_id) {
      const exact = store.db.prepare('SELECT * FROM owner_items WHERE id = ?').get(row.owner_item_id);
      if (exact) return exact;
    }
    const terms = searchTermsForRelease(row.name, row.product);
    if (!terms.length) return null;
    const recent = store.db.prepare(`
      SELECT * FROM owner_items
      WHERE kind = 'ask' AND is_check = 0
      ORDER BY CASE WHEN cleared_at IS NULL THEN 0 ELSE 1 END, created_at DESC
      LIMIT 80
    `).all();
    for (const oi of recent) {
      const low = String(oi.text || '').toLowerCase();
      if (terms.some((t) => low.includes(t))) return oi;
    }
  } catch {}
  return null;
}

function findMatchingLiveMessage(store, row) {
  try {
    const terms = searchTermsForRelease(row.name, row.product);
    if (!terms.length) return null;
    const msgs = store.db.prepare(`
      SELECT id, channel_id, speaker_seat_id, text, created_at
      FROM messages
      WHERE author = 'assistant' AND retracted_at IS NULL
        AND (lower(text) LIKE '%went live%' OR lower(text) LIKE '%now live%' OR lower(text) LIKE 'shipped:%' OR lower(text) LIKE 'result:%' OR lower(text) LIKE '%is live (%')
      ORDER BY seq DESC
      LIMIT 80
    `).all();
    for (const m of msgs) {
      const txt = String(m.text || '');
      if (META_DISCUSSION_RE.test(txt)) continue;
      const low = txt.toLowerCase();
      if (!terms.some((t) => low.includes(t))) continue;
      if (!/\b(?:went\s+live|now\s+live|is\s+live\s*\(|deployed\s+to\s+prod|shipped\s*:)/i.test(txt)) continue;
      const dep = txt.match(/\b(?:match|deploy|build|commit|sha)\s+([0-9a-f]{7,16})\b/i);
      const rb = txt.match(/\brollback\s+([0-9a-f]{7,16})\b/i);
      return {
        messageId: m.id,
        at: m.created_at,
        liveBuild: dep ? dep[1] : null,
        rollbackBuild: rb ? rb[1] : null,
      };
    }
  } catch {}
  return null;
}

function compareSemverNames(aName, bName) {
  const va = semverTuple(aName), vb = semverTuple(bName);
  if (!va || !vb) return 0;
  for (let i = 0; i < 3; i++) {
    if (va[i] !== vb[i]) return va[i] - vb[i];
  }
  return 0;
}

function findNewerLiveForProduct(store, row) {
  const product = String(row.product || '').trim().toLowerCase();
  if (!product) return null;
  try {
    const peers = store.db.prepare(
      "SELECT id, name, stage, live_build, created_at, updated_at FROM release_states WHERE lower(product) = ? AND stage IN ('live', 'superseded') AND lower(name) != lower(?)"
    ).all(product, row.name);
    let newest = null;
    for (const p of peers) {
      const cmp = compareSemverNames(p.name, row.name);
      const isNewer = cmp > 0 || (cmp === 0 && (Date.parse(p.created_at || '') || 0) > (Date.parse(row.created_at || '') || 0));
      if (!isNewer) continue;
      if (!newest) { newest = p; continue; }
      const cmpBest = compareSemverNames(p.name, newest.name);
      if (cmpBest > 0 || (cmpBest === 0 && (Date.parse(p.created_at || '') || 0) > (Date.parse(newest.created_at || '') || 0))) {
        newest = p;
      }
    }
    return newest;
  } catch {
    return null;
  }
}

function supersedeOlderLiveForProduct(store, product, liveName, t) {
  if (!product || !liveName) return 0;
  try {
    const peers = store.db.prepare(
      "SELECT id, name, created_at FROM release_states WHERE lower(product) = lower(?) AND stage = 'live' AND lower(name) != lower(?)"
    ).all(product, liveName);
    let count = 0;
    for (const p of peers) {
      const cmp = compareSemverNames(liveName, p.name);
      if (cmp > 0 || (cmp === 0 && (Date.parse(t) || 0) >= (Date.parse(p.created_at || '') || 0))) {
        store.db.prepare("UPDATE release_states SET stage = 'superseded', updated_at = CASE WHEN ? > updated_at THEN ? ELSE updated_at END WHERE id = ?")
          .run(t, t, p.id);
        count++;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

function configuredProbeFor(product) {
  if (!product) return null;
  const raw = process.env.STAFFMOR_RELEASE_PROBES;
  if (!raw) return null;
  try {
    const map = JSON.parse(raw);
    const hit = map && typeof map === 'object' ? (map[String(product).toLowerCase()] || map[String(product)]) : null;
    return hit && typeof hit === 'object' ? hit : null;
  } catch {
    return null;
  }
}

async function hydrateRelease(store, row, { probeLive = false, fetchFn } = {}) {
  const oi = findMatchingOwnerItem(store, row);
  const liveMsg = findMatchingLiveMessage(store, row);
  const cfgProbe = configuredProbeFor(row.product || (String(row.name || '').split('-')[0] || ''));
  const buildIdUrl = row.build_id_url || cfgProbe?.buildIdUrl || null;
  const buildIdFile = row.build_id_file || cfgProbe?.buildIdFile || null;
  const liveStamp = probeLive ? await probeBuildStamp({ buildIdUrl, buildIdFile, fetchFn }) : null;

  const approveStatus = oi
    ? (!oi.cleared_at
        ? 'open'
        : oi.cleared_by === 'owner-approve'
          ? 'approved'
          : oi.cleared_by === 'owner-revise'
            ? 'revise'
            : oi.cleared_by === 'owner-deny'
              ? 'denied'
              : 'cleared')
    : 'none';

  const approveOpen = approveStatus === 'open';
  const newerLive = findNewerLiveForProduct(store, row);
  const stampMatchesSelf = Boolean(liveStamp && String(row.name || '').toLowerCase().includes(String(liveStamp).toLowerCase()));

  let derivedStage = row.stage || 'staged';
  if (approveOpen) {
    derivedStage = 'approve-open';
  } else if (derivedStage === 'superseded' || (derivedStage === 'live' && newerLive)) {
    derivedStage = 'superseded';
  } else if (derivedStage === 'live' || (row.staged_build && liveStamp && liveStamp.includes(row.staged_build))) {
    derivedStage = newerLive ? 'superseded' : 'live';
  } else if (approveStatus === 'approved' && derivedStage !== 'live' && derivedStage !== 'superseded' && derivedStage !== 'rolled-back') {
    derivedStage = 'approved';
  }

  const effectiveLiveBuild = row.live_build || liveMsg?.liveBuild || (derivedStage === 'live' && stampMatchesSelf ? liveStamp : null) || null;

  const ownerSeat = row.owner_seat_id ? store.seat(row.owner_seat_id) : null;
  const askSpeaker = oi?.speaker_seat_id ? store.seat(oi.speaker_seat_id) : null;

  return {
    id: row.id,
    name: row.name,
    product: row.product || null,
    stage: derivedStage,
    recordedStage: row.stage,
    ...(derivedStage === 'superseded' && newerLive ? { supersededBy: newerLive.name } : {}),
    stagedBuild: row.staged_build || null,
    liveBuild: effectiveLiveBuild,
    liveStamp: liveStamp || null,
    liveUrl: row.live_url || cfgProbe?.liveUrl || null,
    buildIdUrl,
    buildIdFile,
    artifactPath: row.artifact_path || null,
    notes: row.notes || null,
    ownerSeatId: row.owner_seat_id || oi?.speaker_seat_id || null,
    ownerName: ownerSeat?.name || askSpeaker?.name || null,
    approveOpen,
    approveStatus,
    canRestage: !approveOpen,
    rule4Status: approveOpen ? 'HOLD_APPROVE_OPEN' : 'CLEAR',
    rule4Message: approveOpen
      ? `Approve card ${oi.id} is open — do NOT restage until owner decides (Rule 4).`
      : 'No open Approve card — safe to stage or update.',
    ownerItem: oi
      ? {
          id: oi.id,
          status: approveStatus,
          speakerSeatId: oi.speaker_seat_id || null,
          speakerName: askSpeaker?.name || null,
          createdAt: oi.created_at,
          clearedAt: oi.cleared_at || null,
          clearedBy: oi.cleared_by || null,
          preview: String(oi.text || '').split('\n')[0].slice(0, 140),
        }
      : null,
    liveReceipt: liveMsg || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getReleaseState(store, name, { probeLive = false, fetchFn } = {}) {
  ensureReleaseStates(store);
  const raw = normName(name);
  if (!raw) throw new InputError('Release name is required.');
  const row = store.db.prepare('SELECT * FROM release_states WHERE lower(name) = lower(?) OR id = ?').get(raw, raw);
  if (row) return { release: await hydrateRelease(store, row, { probeLive, fetchFn }), synthetic: false };

  const t = store.clock().toISOString();
  const virtualRow = {
    id: null,
    name: raw,
    product: null,
    stage: 'staged',
    staged_build: null,
    live_build: null,
    live_url: null,
    build_id_url: null,
    build_id_file: null,
    owner_item_id: null,
    owner_seat_id: null,
    artifact_path: null,
    notes: null,
    created_at: t,
    updated_at: t,
  };
  const hydrated = await hydrateRelease(store, virtualRow, { probeLive, fetchFn });
  if (!hydrated.ownerItem && !hydrated.liveReceipt) {
    return { release: { ...hydrated, stage: 'unknown', known: false }, synthetic: true };
  }
  return { release: { ...hydrated, known: true }, synthetic: true };
}

function releaseSortStamp(h) {
  const ts = [
    Date.parse(h.ownerItem?.clearedAt || '') || 0,
    Date.parse(h.ownerItem?.createdAt || '') || 0,
    Date.parse(h.liveReceipt?.at || '') || 0,
    Date.parse(h.createdAt || '') || 0,
  ];
  const best = Math.max(...ts);
  return best || (Date.parse(h.updatedAt || '') || 0);
}

function semverTuple(name) {
  const m = String(name || '').match(/v(\d+)(?:\.(\d+))?(?:\.(\d+))?/i);
  if (!m) return null;
  return [Number(m[1]) || 0, Number(m[2]) || 0, Number(m[3]) || 0];
}

export async function listReleaseStates(store, { product = null, stage = null, name = null, probeLive = false, refresh = false, fetchFn } = {}) {
  ensureReleaseStates(store);
  if (refresh || !store.releaseStatesBackfilled) {
    try { backfillReleaseStates(store); } catch {}
    store.releaseStatesBackfilled = true;
  }
  if (name) {
    const one = await getReleaseState(store, name, { probeLive, fetchFn });
    return { releases: [one.release], release: one.release };
  }
  const rows = store.db.prepare('SELECT * FROM release_states ORDER BY updated_at DESC LIMIT 100').all();
  const items = [];
  for (const r of rows) {
    if (product && String(r.product || '').toLowerCase() !== String(product).toLowerCase()) continue;
    const h = await hydrateRelease(store, r, { probeLive, fetchFn });
    if (stage && h.stage !== stage) continue;
    items.push(h);
  }
  const stageRank = { 'approve-open': 0, live: 1, approved: 2, staged: 3, superseded: 4, 'rolled-back': 5, unknown: 6 };
  items.sort((a, b) => {
    const ra = stageRank[a.stage] ?? 9, rb = stageRank[b.stage] ?? 9;
    if (ra !== rb) return ra - rb;
    if (a.product && a.product === b.product) {
      const vc = compareSemverNames(b.name, a.name);
      if (vc !== 0) return vc;
    }
    const dt = releaseSortStamp(b) - releaseSortStamp(a);
    if (dt !== 0) return dt;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
  return { releases: items };
}

export async function upsertReleaseState(store, input = {}, { viewer = null, fetchFn } = {}) {
  ensureReleaseStates(store);
  validateReleaseFields(input, [
    'name', 'product', 'stage', 'stagedBuild', 'liveBuild', 'liveUrl',
    'buildIdUrl', 'buildIdFile', 'ownerItemId', 'ownerSeatId', 'artifactPath', 'notes', 'forceRestage',
    'pipelineId', 'pipelineIds', 'pipelineName', 'pipelineNames', 'commitSha', 'defaultOff', 'liveVerified', 'servedArtifact',
  ], ['name']);

  const name = normName(str(input.name, 'Release name', { min: 2, max: 100 }));
  const stage = input.stage != null ? String(input.stage).trim().toLowerCase() : null;
  if (stage && !RELEASE_STAGES.has(stage)) {
    throw new InputError('stage must be one of: ' + [...RELEASE_STAGES].join(', '));
  }
  if (input.buildIdFile && SECRET_PATH_RE.test(String(input.buildIdFile))) {
    throw refuse(403, 'SECRET_PATH_REFUSED', 'buildIdFile cannot point to an auth or secret file.');
  }

  const existing = store.db.prepare('SELECT * FROM release_states WHERE lower(name) = lower(?)').get(name);
  if (existing) {
    const curHydrated = await hydrateRelease(store, existing, { probeLive: false, fetchFn });
    const changingStaged = (input.stagedBuild !== undefined && input.stagedBuild !== existing.staged_build)
      || (input.artifactPath !== undefined && input.artifactPath !== existing.artifact_path)
      || (stage === 'staged' && curHydrated.approveOpen);
    if (curHydrated.approveOpen && changingStaged && input.forceRestage !== true) {
      throw refuse(409, 'APPROVE_OPEN', `Rule 4 block: Approve card ${curHydrated.ownerItem.id} is still open for ${name}. Do not restage until owner decides (or pass forceRestage: true).`);
    }
  }

  const t = store.clock().toISOString();
  const seatId = input.ownerSeatId || viewer?.seatId || existing?.owner_seat_id || null;
  const saved = store.tx(() => {
    if (existing) {
      store.db.prepare(`
        UPDATE release_states
        SET product = COALESCE(?, product),
            stage = COALESCE(?, stage),
            staged_build = COALESCE(?, staged_build),
            live_build = COALESCE(?, live_build),
            live_url = COALESCE(?, live_url),
            build_id_url = COALESCE(?, build_id_url),
            build_id_file = COALESCE(?, build_id_file),
            owner_item_id = COALESCE(?, owner_item_id),
            owner_seat_id = COALESCE(?, owner_seat_id),
            artifact_path = COALESCE(?, artifact_path),
            notes = COALESCE(?, notes),
            updated_at = ?
        WHERE id = ?
      `).run(
        input.product ?? null,
        stage,
        input.stagedBuild ?? null,
        input.liveBuild ?? null,
        input.liveUrl ?? null,
        input.buildIdUrl ?? null,
        input.buildIdFile ?? null,
        input.ownerItemId ?? null,
        seatId,
        input.artifactPath ?? null,
        input.notes ?? null,
        t,
        existing.id,
      );
      if (stage === 'live') supersedeOlderLiveForProduct(store, input.product ?? existing.product, name, t);
      store.touch();
      return store.db.prepare('SELECT * FROM release_states WHERE id = ?').get(existing.id);
    }
    const id = newReleaseId();
    store.db.prepare(`
      INSERT INTO release_states (
        id, name, product, stage, staged_build, live_build, live_url,
        build_id_url, build_id_file, owner_item_id, owner_seat_id, artifact_path, notes,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, name, input.product ?? null, stage || 'staged',
      input.stagedBuild ?? null, input.liveBuild ?? null, input.liveUrl ?? null,
      input.buildIdUrl ?? null, input.buildIdFile ?? null,
      input.ownerItemId ?? null, seatId, input.artifactPath ?? null, input.notes ?? null,
      t, t,
    );
    if (stage === 'live') supersedeOlderLiveForProduct(store, input.product ?? null, name, t);
    store.touch();
    return store.db.prepare('SELECT * FROM release_states WHERE id = ?').get(id);
  });

  return { release: await hydrateRelease(store, saved, { probeLive: false, fetchFn }), created: !existing };
}

export function extractAllReleaseTags(text) {
  const s = String(text || '');
  const out = [];
  const seen = new Set();
  const push = (rawName, product = null) => {
    const name = normName(rawName).toLowerCase();
    if (!name || name.length < 3 || seen.has(name)) return;
    seen.add(name);
    out.push({ name, product: product ? String(product).toLowerCase() : null });
  };

  const PROD_STOP = new Set([
    'version', 'build', 'build-id', 'release', 'commit', 'deploy', 'from', 'with', 'into', 'this', 'that', 'the', 'and', 'for',
    'live', 'ship', 'ships', 'shipped', 'read', 'reads', 'serves', 'serving', 'uses', 'using', 'shows', 'showing', 'page', 'stamp',
    'matches', 'matched', 'tested', 'checked', 'replaces', 'replaced', 'promotes', 'promoted', 'carries', 'stays', 'keep', 'keeps',
    'if', 'or', 'once', 'before', 'after', 'when', 'since', 'while', 'until', 'then', 'now', 'only', 'not', 'still', 'by', 'on', 'at', 'to', 'as', 'is', 'was', 'has', 'of', 'in',
  ]);
  const prodVerRe = /\b([A-Za-z][A-Za-z0-9_-]{1,18})([- ]+)(v\d+\.\d+(?:\.\d+)?)\b/g;
  let m;
  while ((m = prodVerRe.exec(s)) !== null) {
    const rawProd = m[1];
    const sep = m[2];
    const ver = m[3].toLowerCase();
    const prod = rawProd.toLowerCase();
    if (PROD_STOP.has(prod)) continue;
    const isHyphen = sep.includes('-');
    const isProperOrAcronym = /^[A-Z]/.test(rawProd);
    if (!isHyphen && !isProperOrAcronym) continue;
    push(`${prod}-${ver}`, prod);
  }

  const packRe = /\b([a-z][a-z0-9_-]{2,20}-\d+\.\d+\.\d+-[0-9a-f]{6,16})\b/gi;
  while ((m = packRe.exec(s)) !== null) {
    const prod = m[1].split('-')[0].toLowerCase();
    push(m[1], prod);
  }

  if (!out.length) {
    const explicit = s.match(/\b(?:release|pack|cut)\s*[:=#]?\s*([A-Za-z][A-Za-z0-9._-]{2,64})\b/i);
    if (explicit && /\d/.test(explicit[1])) push(explicit[1]);
  }
  return out;
}

export function extractReleaseTag(text) {
  const all = extractAllReleaseTags(text);
  return all.length ? all[0].name : null;
}

function resolveOwnerItemByPrefix(store, prefix) {
  if (!prefix) return null;
  try {
    return store.db.prepare('SELECT id FROM owner_items WHERE id = ? OR id LIKE ? ORDER BY created_at DESC LIMIT 1')
      .get(prefix, prefix + '%')?.id || null;
  } catch {
    return null;
  }
}

function extractBuildSha(text) {
  const s = String(text || '');
  const matchGit = s.match(/\b(?:match|committed\s+as\s+[^,]+,)\s+([0-9a-f]{7,16})\b/i);
  if (matchGit && /\d/.test(matchGit[1])) return matchGit[1];
  const dep = s.match(/\b(?:deploy|build|commit|sha)\s+([0-9a-f]{7,16})\b/i);
  if (dep && /\d/.test(dep[1])) return dep[1];
  return null;
}

export function syncReleaseFromOwnerAsk(store, item) {
  if (!item || !item.id || !item.text) return null;
  ensureReleaseStates(store);
  const tags = extractAllReleaseTags(item.text);
  if (!tags.length) return null;
  const isReleaseLike = /\b(?:release|deploy|ship|sign|promote|live|go\s+live|stage|staged|build|pack|cut)\b/i.test(item.text);
  if (!isReleaseLike) return null;
  const buildSha = extractBuildSha(item.text);
  const t = item.createdAt || store.clock().toISOString();
  const stage = !item.clearedAt
    ? 'approve-open'
    : item.clearedBy === 'owner-approve'
      ? 'approved'
      : 'staged';
  let firstId = null;
  for (const { name: tag, product } of tags) {
    const existing = store.db.prepare('SELECT * FROM release_states WHERE lower(name) = lower(?)').get(tag);
    if (existing) {
      const nextStage = existing.stage === 'live' && stage !== 'approve-open' ? 'live' : stage;
      store.db.prepare(`
        UPDATE release_states
        SET product = COALESCE(?, product),
            stage = ?, owner_item_id = ?, staged_build = COALESCE(?, staged_build),
            owner_seat_id = COALESCE(?, owner_seat_id), updated_at = CASE WHEN ? > updated_at THEN ? ELSE updated_at END
        WHERE id = ?
      `).run(product, nextStage, item.id, buildSha, item.speakerSeatId || null, t, t, existing.id);
      if (!firstId) firstId = existing.id;
    } else {
      const id = newReleaseId();
      store.db.prepare(`
        INSERT INTO release_states (
          id, name, product, stage, staged_build, owner_item_id, owner_seat_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, tag, product, stage, buildSha, item.id, item.speakerSeatId || null, t, t);
      if (!firstId) firstId = id;
    }
  }
  return firstId;
}

export function syncReleaseFromOwnerDecision(store, item, decision) {
  if (!item || !item.id) return 0;
  ensureReleaseStates(store);
  const t = store.clock().toISOString();
  const nextStage = decision === 'approve' ? 'approved' : 'staged';
  const changed = store.db.prepare(`
    UPDATE release_states
    SET stage = CASE WHEN stage = 'live' THEN 'live' ELSE ? END, updated_at = ?
    WHERE owner_item_id = ?
  `).run(nextStage, t, item.id).changes;
  return changed;
}

export function syncReleaseFromMessage(store, message) {
  if (!message || message.author !== 'assistant' || !message.text) return null;
  const txt = String(message.text || '');
  if (META_DISCUSSION_RE.test(txt)) return null;
  const isLive = /\b(?:went\s+live|now\s+live|is\s+live\s*(?:\(|at\b|on\b|\.|!|$)|deployed\s+to\s+prod|rolled\s+back)\b/i.test(txt);
  const isStaged = !isLive && /\b(?:built\s+and\s+committed\s+as|staged\s+(?:as|for|release))\b/i.test(txt);
  if (!isLive && !isStaged) return null;
  const tags = extractAllReleaseTags(txt);
  if (!tags.length) return null;
  ensureReleaseStates(store);
  const rolledBack = /\brolled\s+back\b/i.test(txt);
  const buildSha = extractBuildSha(txt);
  const oitRef = (txt.match(/\b(oit_[a-f0-9]{6,24})\b/i) || [])[1] || null;
  const ownerItemId = oitRef ? resolveOwnerItemByPrefix(store, oitRef) : null;
  const t = message.createdAt || message.created_at || store.clock().toISOString();
  const stage = rolledBack ? 'rolled-back' : isLive ? 'live' : 'staged';
  let firstId = null;

  for (const { name: tag, product } of tags) {
    const existing = store.db.prepare('SELECT * FROM release_states WHERE lower(name) = lower(?)').get(tag);
    if (existing) {
      const nextStage = existing.stage === 'live' && stage === 'staged' ? 'live' : stage;
      store.db.prepare(`
        UPDATE release_states
        SET product = COALESCE(?, product),
            stage = ?,
            staged_build = CASE WHEN ? = 'staged' THEN COALESCE(?, staged_build) ELSE staged_build END,
            live_build = CASE WHEN ? IN ('live', 'rolled-back') THEN COALESCE(?, live_build) ELSE live_build END,
            owner_item_id = COALESCE(?, owner_item_id),
            owner_seat_id = COALESCE(?, owner_seat_id),
            updated_at = CASE WHEN ? > updated_at THEN ? ELSE updated_at END
        WHERE id = ?
      `).run(
        product, nextStage,
        stage, buildSha,
        stage, buildSha,
        ownerItemId, message.speakerSeatId || message.speaker_seat_id || null,
        t, t, existing.id,
      );
      if (nextStage === 'live') supersedeOlderLiveForProduct(store, product || existing.product, tag, t);
      if (!firstId) firstId = existing.id;
    } else {
      const id = newReleaseId();
      store.db.prepare(`
        INSERT INTO release_states (
          id, name, product, stage, staged_build, live_build, owner_item_id, owner_seat_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, tag, product, stage,
        stage === 'staged' ? buildSha : null,
        stage !== 'staged' ? buildSha : null,
        ownerItemId, message.speakerSeatId || message.speaker_seat_id || null,
        t, t,
      );
      if (stage === 'live') supersedeOlderLiveForProduct(store, product, tag, t);
      if (!firstId) firstId = id;
    }
  }
  return firstId;
}

export function backfillReleaseStates(store, { days = 14 } = {}) {
  ensureReleaseStates(store);
  const nowMs = store.clock().getTime();
  const floorIso = new Date(nowMs - days * 24 * 3600e3).toISOString();
  let synced = 0;

  const items = store.db.prepare(`
    SELECT id, text, speaker_seat_id, created_at, cleared_at, cleared_by
    FROM owner_items
    WHERE kind = 'ask' AND is_check = 0 AND created_at >= ?
    ORDER BY created_at DESC
    LIMIT 200
  `).all(floorIso).reverse();
  for (const oi of items) {
    const id = syncReleaseFromOwnerAsk(store, {
      id: oi.id,
      text: oi.text,
      speakerSeatId: oi.speaker_seat_id,
      createdAt: oi.created_at,
      clearedAt: oi.cleared_at,
      clearedBy: oi.cleared_by,
    });
    if (id) synced++;
  }

  const msgs = store.db.prepare(`
    SELECT id, speaker_seat_id, text, created_at
    FROM messages
    WHERE author = 'assistant' AND retracted_at IS NULL AND created_at >= ?
      AND (
        lower(text) LIKE '%went live%'
        OR lower(text) LIKE '%now live%'
        OR lower(text) LIKE '%is live%'
        OR lower(text) LIKE '%built and committed as%'
        OR lower(text) LIKE '%rolled back%'
      )
    ORDER BY seq DESC
    LIMIT 300
  `).all(floorIso).reverse();
  for (const m of msgs) {
    const id = syncReleaseFromMessage(store, {
      id: m.id,
      author: 'assistant',
      speakerSeatId: m.speaker_seat_id,
      text: m.text,
      createdAt: m.created_at,
    });
    if (id) synced++;
  }
  return { synced };
}
