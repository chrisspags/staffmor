import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, normalize, sep } from 'node:path';
import { InputError } from './validate.mjs';

export const CONNECTOR_ADAPTERS = ['session-host', 'exec'];
export const CONNECTOR_SANDBOXES = ['workspace-write', 'read-only'];

export const CONNECTOR_SQL = `
CREATE TABLE IF NOT EXISTS seat_connectors (
  seat_id TEXT PRIMARY KEY REFERENCES seats(id),
  label TEXT NOT NULL,
  adapter TEXT NOT NULL CHECK (adapter IN ('session-host', 'exec')),
  command TEXT NOT NULL,
  workspace TEXT NOT NULL,
  sandbox TEXT NOT NULL DEFAULT 'workspace-write' CHECK (sandbox IN ('workspace-write', 'read-only')),
  approval TEXT NOT NULL DEFAULT 'decline' CHECK (approval IN ('decline')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`;

export function rewritePlatformCheck(db, from, to) {
  const row = db.prepare("SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = 'seats'").get();
  if (!row || row.sql.includes(to)) return 'already';
  if (!row.sql.includes(from) || typeof db.enableDefensive !== 'function') return 'unrecognised';
  db.exec('BEGIN IMMEDIATE');
  db.enableDefensive(false);
  try {
    const version = db.prepare('PRAGMA schema_version').get().schema_version;
    db.exec('PRAGMA writable_schema = ON');
    db.prepare("UPDATE sqlite_schema SET sql = ? WHERE type = 'table' AND name = 'seats'").run(row.sql.replace(from, to));
    db.exec('PRAGMA schema_version = ' + (version + 1));
    db.exec('PRAGMA writable_schema = OFF');
    db.exec('COMMIT');
    return 'changed';
  } catch (e) {
    try { db.exec('PRAGMA writable_schema = OFF'); } catch {}
    db.exec('ROLLBACK');
    throw e;
  } finally {
    db.enableDefensive(true);
  }
}

export const platformCheck = (ids) => 'CHECK (platform IN (' + ids.map((p) => "'" + p + "'").join(', ') + '))';
export const LEGACY_PLATFORMS = ['claude', 'chatgpt', 'unassigned'];

export function openConnectors(db, platformIds) {
  const r = rewritePlatformCheck(db, platformCheck(LEGACY_PLATFORMS), platformCheck(platformIds));
  if (r === 'unrecognised') console.error('[staffmor] connector seats: the seats table has a platform rule this build does not recognise; left as it was.');
  db.exec(CONNECTOR_SQL);
}

const BORROWED = /claude|anthropic|chatgpt|openai|codex|\bgpt/i;
const CONFUSABLE = Object.fromEntries([...
  'аaАaвbВbсcСcϲcϹcԁdԀdеeЕeёeЁeεeΕeɡgһhНhΗhіiІiїiιiΙiıiјjЈjϳjкkКkκkΚkӏlӀlмmМmΜmнhпnηnΝnоoОoοoΟoσoрpРpρpΡpԛqԚqѕsЅsтtТtτtΤtуyУyγyΥyυuхxХxχxΧxԝwԜwωwѵvνvαaΑaβbΒbζzΖzɑa',
].reduce((a, c, i, all) => (i % 2 ? a : [...a, [c, all[i + 1]]]), []));
const INVISIBLE = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u206a-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/gu;
export const skeleton = (v) => [...String(v).normalize('NFKC').normalize('NFD').replace(/\p{M}/gu, '').replace(INVISIBLE, '')]
  .map((c) => CONFUSABLE[c] || c).join('').toLowerCase().replace(/[il1|!]/g, 'l').replace(/0/g, 'o');
const FOLDED = ['claude', 'anthropic', 'chatgpt', 'openai', 'codex'].map(skeleton);
const borrowed = (label) => {
  const k = skeleton(label);
  return BORROWED.test(label) || FOLDED.some((w) => k.includes(w)) || /\bgpt/.test(k) || FOLDED.some((w) => k.replace(/[^a-z]/g, '').includes(w));
};
const connectorRoot = () => process.env.STAFFMOR_CONNECTOR_ROOT || null;
const within = (root, p) => p === root || p.startsWith(root.endsWith(sep) ? root : root + sep);
function realOf(p) {
  let head = p; const rest = [];
  while (!existsSync(head)) { const up = dirname(head); if (up === head) break; rest.unshift(basename(head)); head = up; }
  return join(realpathSync(head), ...rest);
}
function checkRoot(p) {
  const raw = connectorRoot();
  if (!raw) return;
  if (!isAbsolute(raw)) throw new InputError('This office’s connector root is not a full path, so no command-line agent can be given a folder until it is.', { code: 'CONNECTOR_ROOT_BAD' });
  const root = normalize(raw).replace(/\/+$/, '') || '/';
  if (!within(root, p)) throw new InputError('Choose a workspace folder inside ' + root + '.', { code: 'WORKSPACE_OUTSIDE_ROOT' });
  let realRoot, real;
  try { realRoot = realpathSync(root); real = realOf(p); } catch { throw new InputError('The connector root ' + root + ' cannot be read.', { code: 'CONNECTOR_ROOT_MISSING' }); }
  if (!within(realRoot, real)) throw new InputError('That workspace folder leads outside ' + root + ' (a link or alias).', { code: 'WORKSPACE_OUTSIDE_ROOT' });
}
const HOME = homedir();
const PRIVATE = ['Documents', 'Downloads', 'Desktop', 'Local Work'].map((d) => HOME + sep + d);

export function splitCommand(text) {
  if (/[|;&$`<>(){}*?~\\\n]/.test(text)) throw new InputError('The command is run without a shell: leave out | ; & $ ` < > ( ) { } * ? ~ and backslashes.');
  const words = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  for (let m; (m = re.exec(text)); ) words.push(m[1] ?? m[2] ?? m[3]);
  if (!words.length || !isAbsolute(words[0])) throw new InputError('The command starts with the program’s full path, like /usr/local/bin/my-agent.');
  return words;
}

export function checkWorkspace(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || path.length > 500) throw new InputError('The workspace folder is a full path, like /Volumes/Work/agent-name.');
  const p = normalize(path).replace(/\/+$/, '') || '/';
  if (p === '/' || p === HOME || HOME.startsWith(p + sep)) throw new InputError('Choose a folder for this agent’s work, not your whole home folder or disk.');
  if (PRIVATE.some((d) => p === d || p.startsWith(d + sep))) throw new InputError('Choose a work folder outside Documents, Downloads, Desktop and Local Work.');
  checkRoot(p);
  return p;
}

const text = (v, what, max) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new InputError(what + ' is required (up to ' + max + ' characters).');
  return v.trim();
};

export function connectorFields(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError('A command-line agent needs its provider, command and workspace folder.');
  const extra = Object.keys(input).filter((k) => !['label', 'adapter', 'command', 'workspace', 'sandbox'].includes(k));
  if (extra.length) throw new InputError('Unknown agent setting: ' + extra.join(', ') + '.');
  const label = text(input.label, 'The provider', 60);
  if (borrowed(label)) throw new InputError('Name the agent’s real maker. A command-line agent here is not Claude, ChatGPT or Codex.');
  const adapter = input.adapter ?? 'session-host';
  if (!CONNECTOR_ADAPTERS.includes(adapter)) throw new InputError('"Runs as" is a session host or one run per message.');
  const sandbox = input.sandbox ?? 'workspace-write';
  if (!CONNECTOR_SANDBOXES.includes(sandbox)) throw new InputError('The sandbox is workspace only or read only.');
  const command = text(input.command, 'The command', 500);
  splitCommand(command);
  return { label, adapter, command, workspace: checkWorkspace(input.workspace), sandbox };
}

export const connectorRow = (db, seatId) => db.prepare('SELECT * FROM seat_connectors WHERE seat_id = ?').get(seatId) || null;

export function connectorView(r, { full = false } = {}) {
  if (!r) return null;
  const v = { label: r.label, adapter: r.adapter, sandbox: r.sandbox, approval: r.approval };
  return full ? { ...v, command: r.command, argv: splitCommand(r.command), workspace: r.workspace, updatedAt: r.updated_at } : v;
}

export function saveConnector(db, seatId, c, at) {
  db.prepare(
    `INSERT INTO seat_connectors (seat_id, label, adapter, command, workspace, sandbox, approval, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'decline', ?, ?)
     ON CONFLICT(seat_id) DO UPDATE SET label = excluded.label, adapter = excluded.adapter, command = excluded.command, workspace = excluded.workspace, sandbox = excluded.sandbox, updated_at = excluded.updated_at`,
  ).run(seatId, c.label, c.adapter, c.command, c.workspace, c.sandbox, at, at);
}
