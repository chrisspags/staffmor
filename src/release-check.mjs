import fs from 'node:fs';
import path from 'node:path';
import { createHash, createPublicKey, verify } from 'node:crypto';

export const RELEASE_KEYS = Object.freeze({
  'staffmor-release-1': 'MCowBQYDK2VwAyEAGormGBkIdD1lMhhd0zhDZQyzeR09NEQPz+SK9kyWTgk=',
});
const ORIGIN = (process.env.STAFFMOR_RELEASE_URL || '').replace(/\/+$/, '');
export function releaseSource(env = process.env) {
  if (!env.STAFFMOR_RELEASES_URL) return { origin: ORIGIN, keys: RELEASE_KEYS };
  const u = new URL(env.STAFFMOR_RELEASES_URL);
  if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1') return { origin: ORIGIN, keys: RELEASE_KEYS };
  return { origin: u.origin, keys: { ...RELEASE_KEYS, ...(env.STAFFMOR_RELEASE_TEST_KEYS ? JSON.parse(env.STAFFMOR_RELEASE_TEST_KEYS) : {}) } };
}
export const NAME = /^staffmor-\d{1,4}\.\d{1,4}\.\d{1,4}-[0-9a-f]{12}$/;
export const RELEASE_RECEIPT = '.staffmor-release.json';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

export function releaseReceipt(packageRoot, files) {
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(packageRoot, 'release.json'), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  if (manifest.format !== 'staffmor.release' || !/^[0-9a-f]{64}$/.test(manifest.manifestSha256 || '') || !Array.isArray(manifest.files)) throw Error('The package release identity is unreadable.');
  const name = 'staffmor-' + manifest.version + '-' + manifest.manifestSha256.slice(0, 12);
  if (!NAME.test(name)) throw Error('The package release identity is unreadable.');
  const selected = new Set(files);
  const entries = manifest.files.filter(f => selected.has(f.path));
  if (entries.length !== selected.size || entries.some(f => !/^[0-9a-f]{64}$/.test(f.sha256 || '') || !Number.isSafeInteger(f.size) || f.size < 0)) throw Error('The package release receipt is incomplete.');
  return { format: 'staffmor.installed-release', version: 1, name, files: entries };
}

export function installedRelease(appRoot) {
  try {
    const receipt = JSON.parse(fs.readFileSync(path.join(appRoot, RELEASE_RECEIPT), 'utf8'));
    if (receipt.format !== 'staffmor.installed-release' || receipt.version !== 1 || !NAME.test(receipt.name || '') || !Array.isArray(receipt.files) || !receipt.files.length) return null;
    const paths = new Set();
    for (const file of receipt.files) {
      if (typeof file.path !== 'string' || path.isAbsolute(file.path) || file.path.split(/[\\/]/).some(p => !p || p === '.' || p === '..') || paths.has(file.path) || !/^[0-9a-f]{64}$/.test(file.sha256 || '')) return null;
      paths.add(file.path);
      const actual = fs.realpathSync(path.join(appRoot, file.path));
      if (!actual.startsWith(fs.realpathSync(appRoot) + path.sep)) return null;
      if (!fs.lstatSync(path.join(appRoot, file.path)).isFile()) return null;
      const bytes = fs.readFileSync(path.join(appRoot, file.path));
      if (bytes.length !== file.size || hash(bytes) !== file.sha256) return null;
    }
    return receipt.name;
  } catch { return null; }
}

export async function installedReleaseAsync(appRoot) {
  try {
    const receipt = JSON.parse(await fs.promises.readFile(path.join(appRoot, RELEASE_RECEIPT), 'utf8'));
    if (receipt.format !== 'staffmor.installed-release' || receipt.version !== 1 || !NAME.test(receipt.name || '') || !Array.isArray(receipt.files) || !receipt.files.length) return null;
    const paths = new Set();
    const root = await fs.promises.realpath(appRoot);
    for (const file of receipt.files) {
      if (typeof file.path !== 'string' || path.isAbsolute(file.path) || file.path.split(/[\\/]/).some(p => !p || p === '.' || p === '..') || paths.has(file.path) || !/^[0-9a-f]{64}$/.test(file.sha256 || '')) return null;
      paths.add(file.path);
      const actual = await fs.promises.realpath(path.join(appRoot, file.path));
      if (!actual.startsWith(root + path.sep)) return null;
      if (!(await fs.promises.lstat(path.join(appRoot, file.path))).isFile()) return null;
      const bytes = await fs.promises.readFile(path.join(appRoot, file.path));
      if (bytes.length !== file.size || hash(bytes) !== file.sha256) return null;
    }
    return receipt.name;
  } catch { return null; }
}

async function bytesAt(fetchImpl, origin, pathname, signal) {
  const url = origin + pathname;
  const response = await fetchImpl(url, { cache: 'no-store', redirect: 'error', signal });
  if (!response.ok) throw Error('The Staffmor release service did not answer.');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > 1024 * 1024) throw Error('The Staffmor release response is too large.');
  return buffer;
}
export function signedJson(bytes, envelopeBytes, keys) {
  const envelope = JSON.parse(envelopeBytes);
  if (envelope.v !== 1 || envelope.alg !== 'Ed25519' || !Object.hasOwn(keys, envelope.kid) || typeof envelope.sig !== 'string') throw Error('The release check was not signed by Staffmor.');
  const key = createPublicKey({ key: Buffer.from(keys[envelope.kid], 'base64'), format: 'der', type: 'spki' });
  const signature = Buffer.from(envelope.sig, 'base64');
  if (signature.length !== 64 || !verify(null, bytes, key, signature)) throw Error('The release check was not signed by Staffmor.');
  return JSON.parse(bytes);
}

export async function signedRelease({ fetchImpl = fetch, keys, origin, env = process.env, signal = AbortSignal.timeout(15000), keep = false } = {}) {
  const source = releaseSource(env);
  keys ??= source.keys;
  origin ??= source.origin;
  const signed = async pathname => {
    const [bytes, envelope] = await Promise.all([bytesAt(fetchImpl, origin, pathname, signal), bytesAt(fetchImpl, origin, pathname + '.sig', signal)]);
    return { value: signedJson(bytes, envelope, keys), bytes, envelope };
  };
  const pointer = (await signed('/releases/latest.json')).value;
  if (!NAME.test(pointer.name || '') || pointer.release !== '/releases/' + pointer.name + '/release.json') throw Error('The signed release list is incomplete.');
  const got = await signed(pointer.release);
  const meta = metadataProblem(got.value, pointer.name) ? null : got.value;
  if (!meta || pointer.version !== meta.version) throw Error('The signed release details are incomplete.');
  return { name: pointer.name, meta, ...(keep ? { metaBytes: got.bytes, metaEnvelope: got.envelope } : {}) };
}
export function metadataProblem(meta, name) {
  if (meta?.format !== 'staffmor.release-metadata' || name !== 'staffmor-' + meta.version + '-' + meta.id || !/^[0-9a-f]{64}$/.test(meta.manifestSha256 || '') || meta.id !== meta.manifestSha256.slice(0, 12) || meta.archive?.name !== name + '.tar.gz' || !/^[0-9a-f]{64}$/.test(meta.archive?.sha256 || '') || !(meta.archive?.size > 0 && meta.archive.size <= 100 * 1024 * 1024)) return 'incomplete';
  return null;
}

export async function checkRelease({ appRoot, fetchImpl = fetch, keys, origin, env = process.env, installed, signal = AbortSignal.timeout(15000) }) {
  const source = releaseSource(env);
  keys ??= source.keys;
  origin ??= source.origin;
  const signed = async pathname => {
    const [bytes, envelope] = await Promise.all([bytesAt(fetchImpl, origin, pathname, signal), bytesAt(fetchImpl, origin, pathname + '.sig', signal)]);
    return signedJson(bytes, envelope, keys);
  };
  const pointer = await signed('/releases/latest.json');
  if (!NAME.test(pointer.name || '') || pointer.release !== '/releases/' + pointer.name + '/release.json') throw Error('The signed release list is incomplete.');
  const meta = await signed(pointer.release);
  if (meta.format !== 'staffmor.release-metadata' || pointer.version !== meta.version || pointer.name !== 'staffmor-' + meta.version + '-' + meta.id || !/^[0-9a-f]{64}$/.test(meta.manifestSha256 || '') || meta.id !== meta.manifestSha256.slice(0, 12) || meta.archive?.name !== pointer.name + '.tar.gz' || !/^[0-9a-f]{64}$/.test(meta.archive?.sha256 || '') || !(meta.archive?.size > 0 && meta.archive.size <= 100 * 1024 * 1024)) throw Error('The signed release details are incomplete.');
  if (installed === undefined) installed = installedRelease(appRoot);
  return { state: installed ? (installed === pointer.name ? 'current' : 'available') : 'unknown', installed, latest: pointer.name };
}
