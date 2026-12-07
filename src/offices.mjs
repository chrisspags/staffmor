import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FIRST_PORT = 4870;
export const LAST_PORT = 4999;
const FORMAT = 'staffmor.offices';

export function staffmorHome(env = process.env) {
  return env.STAFFMOR_HOME ? path.resolve(env.STAFFMOR_HOME) : path.join(os.homedir(), '.staffmor');
}

const registryFile = (env) => path.join(staffmorHome(env), 'offices.json');

export function readOffices(env = process.env) {
  try {
    const j = JSON.parse(fs.readFileSync(registryFile(env), 'utf8'));
    if (j && j.format === FORMAT && j.version === 1 && j.offices && typeof j.offices === 'object') return j.offices;
  } catch {
  }
  return {};
}

function holdsWorkspace(dir, workspaceId) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'staffmor.json'), 'utf8')).workspaceId === workspaceId;
  } catch {
    return false;
  }
}

export function reservedPorts(workspaceId, env = process.env) {
  const out = new Set();
  for (const [id, o] of Object.entries(readOffices(env))) {
    if (id !== workspaceId && o && Number.isInteger(o.port) && typeof o.dir === 'string' && holdsWorkspace(o.dir, id)) out.add(o.port);
  }
  return out;
}

export function recordOffice({ workspaceId, dir, port }, env = process.env) {
  const offices = readOffices(env);
  offices[workspaceId] = { port, dir, updatedAt: new Date().toISOString() };
  const file = registryFile(env);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ format: FORMAT, version: 1, offices }, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export class PortTaken extends Error {
  constructor(message, details) {
    super(message);
    this.code = 'PORT_TAKEN';
    this.details = details;
  }
}

export async function whoIsAt(port) {
  const base = 'http://127.0.0.1:' + port;
  let health;
  try {
    const r = await fetch(base + '/api/health', { signal: AbortSignal.timeout(800) });
    health = await r.json().catch(() => null);
  } catch (e) {
    const refused = e && e.cause && e.cause.code === 'ECONNREFUSED';
    return { kind: refused ? 'nothing' : 'program' };
  }
  if (!health || health.app !== 'staffmor') return { kind: 'program' };
  let dir = null;
  try {
    const meta = await (await fetch(base + '/api/meta', { signal: AbortSignal.timeout(800) })).json();
    dir = (meta && meta.workspace && meta.workspace.dir) || null;
  } catch {
  }
  return { kind: 'staffmor', workspaceId: health.workspaceId ?? null, dir };
}
