import { InputError, obj } from './validate.mjs';

export const SPEED_SQL = `CREATE TABLE IF NOT EXISTS speed_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch INTEGER NOT NULL,
  at TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('paint','answer','call','nav')),
  ms INTEGER NOT NULL,
  route TEXT,
  woke INTEGER NOT NULL,
  net TEXT NOT NULL,
  remote INTEGER NOT NULL,
  fresh INTEGER,
  connect_ms INTEGER,
  nav_json TEXT
)`;
export function ensureSpeedSchema(db) {
  const old = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='speed_samples'").get();
  if (!old) { db.exec(SPEED_SQL); return; }
  const cols = new Set(db.prepare('PRAGMA table_info(speed_samples)').all().map(r => r.name));
  if (cols.has('nav_json') && /'nav'/.test(old.sql)) return;
  const extra = db.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='speed_samples' AND type IN ('index','trigger') AND sql IS NOT NULL").all();
  const seq = db.prepare("SELECT seq FROM sqlite_sequence WHERE name='speed_samples'").get()?.seq || 0;
  const names = ['id','batch','at','kind','ms','route','woke','net','remote','fresh','connect_ms','nav_json'];
  db.exec('SAVEPOINT speed_nav_migration');
  try {
    db.exec(SPEED_SQL.replace('IF NOT EXISTS speed_samples', 'speed_samples_nav_new'));
    db.exec('INSERT INTO speed_samples_nav_new (' + names.join(',') + ') SELECT ' + names.map(n => cols.has(n) ? n : 'NULL').join(',') + ' FROM speed_samples');
    db.exec('DROP TABLE speed_samples');
    db.exec('ALTER TABLE speed_samples_nav_new RENAME TO speed_samples');
    for (const row of extra) db.exec(row.sql);
    if (db.prepare("SELECT seq FROM sqlite_sequence WHERE name='speed_samples'").get())
      db.prepare("UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name='speed_samples'").run(seq);
    else if (seq) db.prepare("INSERT INTO sqlite_sequence(name,seq) VALUES('speed_samples',?)").run(seq);
    db.exec('RELEASE speed_nav_migration');
  } catch (e) {
    db.exec('ROLLBACK TO speed_nav_migration'); db.exec('RELEASE speed_nav_migration'); throw e;
  }
}
export const SPEED_KEEP = 500, SPEED_BATCHES_PER_MINUTE = 10, SPEED_SAMPLES_MAX = 200;
export const SPEED_KEEP_MS = 24 * 3600 * 1000, SPEED_ROWS_CEILING = 20000;
const MAX_MS = 600000, MAX_AGO_S = 3600;
export const SPEED_NETS = ['wifi', 'cellular', 'ethernet', 'bluetooth', 'wimax', 'other', 'none', 'unknown', 'slow-2g', '2g', '3g', '4g'];
const KINDS = ['paint', 'answer', 'call', 'nav'];

const bad = (message) => new InputError(message);
const whole = (v, where, max) => {
  if (!Number.isInteger(v) || v < 0 || v > max) throw bad(where + ' must be a whole number from 0 to ' + max + '.');
  return v;
};
const flag = (v, where) => {
  if (v !== 0 && v !== 1) throw bad(where + ' must be 0 or 1.');
  return v;
};

export const NAV_MS = ['redirect','dns','connect','tls','requestToFirstByte','response','domContentLoaded','load','firstContentfulPaint','workerStart'];
const NAV_KEYS = [...NAV_MS, 'transferSize','nextHopProtocol','serviceWorkerControlled'];
function readNav(input, where) {
  obj(input, where + ' nav', NAV_KEYS, NAV_KEYS);
  const nav = {};
  for (const k of NAV_MS) nav[k] = input[k] === null ? null : whole(input[k], where + ' nav.' + k, MAX_MS);
  nav.transferSize = input.transferSize === null ? null : whole(input.transferSize, where + ' nav.transferSize', 1099511627776);
  if (input.nextHopProtocol !== null && (typeof input.nextHopProtocol !== 'string' || !/^[a-zA-Z0-9.\/-]{0,32}$/.test(input.nextHopProtocol))) throw bad(where + ' nav.nextHopProtocol is not a protocol name.');
  nav.nextHopProtocol = input.nextHopProtocol;
  nav.serviceWorkerControlled = flag(input.serviceWorkerControlled, where + ' nav.serviceWorkerControlled');
  return nav;
}

export function readSpeedBatch(input, { routeOf }) {
  obj(input, 'Speed batch', ['net', 'samples'], ['net', 'samples']);
  if (!SPEED_NETS.includes(input.net)) throw bad('Speed batch has a connection type Staffmor does not keep.');
  if (!Array.isArray(input.samples) || !input.samples.length || input.samples.length > SPEED_SAMPLES_MAX) throw bad('Speed batch needs 1 to ' + SPEED_SAMPLES_MAX + ' samples.');
  return {
    net: input.net,
    samples: input.samples.map((s, i) => {
      const where = 'Speed sample ' + (i + 1);
      obj(s, where, ['kind', 'ms', 'route', 'woke', 'fresh', 'connectMs', 'ago', 'nav'], ['kind', 'ms', 'woke', 'ago']);
      if (!KINDS.includes(s.kind)) throw bad(where + ' has a kind Staffmor does not keep.');
      let route = null;
      if (s.kind === 'call') {
        if (typeof s.route !== 'string' || s.route.length > 120) throw bad(where + ' needs its route.');
        const m = /^(GET|POST|PUT|PATCH|DELETE|HEAD) (\/[^\s?#]*)$/.exec(s.route);
        route = (m && routeOf(m[1], m[2])) || 'other';
      } else if (Object.hasOwn(s, 'route')) throw bad(where + ': only a request carries a route.');
      if (s.kind !== 'nav' && Object.hasOwn(s, 'nav')) throw bad(where + ': only navigation carries phases.');
      const nav = s.kind === 'nav' ? readNav(s.nav, where) : null;
      if (nav && (Object.hasOwn(s,'fresh') || Object.hasOwn(s,'connectMs'))) throw bad(where + ': navigation uses its own connection phases.');
      return {
        ...(nav ? { nav } : {}),
        kind: s.kind,
        ms: whole(s.ms, where + ' ms', MAX_MS),
        route,
        woke: flag(s.woke, where + ' woke'),
        fresh: Object.hasOwn(s, 'fresh') ? flag(s.fresh, where + ' fresh') : null,
        connectMs: Object.hasOwn(s, 'connectMs') ? whole(s.connectMs, where + ' connectMs', MAX_MS) : null,
        ago: whole(s.ago, where + ' ago', MAX_AGO_S),
      };
    }),
  };
}

const recent = new Map();
export function speedRateCheck(orgId, nowMs = Date.now()) {
  const times = (recent.get(orgId) || []).filter((t) => nowMs - t < 60000);
  if (times.length >= SPEED_BATCHES_PER_MINUTE) {
    recent.set(orgId, times);
    throw new InputError('More than ' + SPEED_BATCHES_PER_MINUTE + ' speed batches in a minute. The page sends one a minute.', { status: 429, code: 'SPEED_BUSY' });
  }
  times.push(nowMs);
  recent.set(orgId, times);
}

export function addSpeedBatch(store, batch, { remote }) {
  const db = store.db, now = store.clock(), at = (ago) => new Date(now.getTime() - ago * 1000).toISOString();
  const id = (db.prepare('SELECT max(batch) AS n FROM speed_samples').get().n || 0) + 1;
  const put = db.prepare('INSERT INTO speed_samples (batch, at, kind, ms, route, woke, net, remote, fresh, connect_ms, nav_json) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  store.tx(() => {
    for (const s of batch.samples) put.run(id, at(s.ago), s.kind, s.ms, s.route, s.woke, batch.net, remote ? 1 : 0, s.fresh, s.connectMs, s.nav ? JSON.stringify(s.nav) : null);
    db.prepare('DELETE FROM speed_samples WHERE at < ?').run(new Date(now.getTime() - SPEED_KEEP_MS).toISOString());
    db.prepare('DELETE FROM speed_samples WHERE id <= (SELECT id FROM speed_samples ORDER BY id DESC LIMIT 1 OFFSET ?)').run(SPEED_ROWS_CEILING);
  });
  for (const s of batch.samples.filter(s => s.kind === 'nav')) console.error('[staffmor] speed nav: batch ' + id + ' ' + JSON.stringify({ ...s.nav, phaseUnit: 'ms', transferSizeUnit: 'bytes', net: batch.net, remote: remote ? 1 : 0 }));
  const n = (k) => batch.samples.filter((s) => s.kind === k);
  const worst = (rows) => rows.reduce((a, s) => Math.max(a, s.ms), 0);
  console.error('[staffmor] speed: batch ' + id + ' ' + batch.samples.length + ' samples (paint ' + n('paint').length + ', answer ' + n('answer').length + ', call ' + n('call').length + '), slowest answer ' + worst(n('answer')) + ' ms, slowest call ' + worst(n('call')) + ' ms, woke ' + batch.samples.filter((s) => s.woke).length + ', fresh connections ' + batch.samples.filter((s) => s.fresh === 1).length + ', ' + batch.net + (remote ? ', relayed' : ', this computer'));
  return { batch: id, kept: batch.samples.length };
}

export function speedSamples(store, { limit = SPEED_KEEP } = {}) {
  const rows = store.db.prepare('SELECT id, batch, at, kind, ms, route, woke, net, remote, fresh, connect_ms AS connectMs, nav_json FROM speed_samples ORDER BY id DESC LIMIT ?').all(limit);
  return { rows: rows.reverse().map(({nav_json, ...row}) => row.kind === 'nav' ? {...row, nav: JSON.parse(nav_json)} : row), keep: SPEED_KEEP };
}
