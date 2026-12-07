import { createPublicKey, verify } from 'node:crypto';
import { PLANS } from './contract.mjs';

export const LICENSE_FORMAT = 'staffmor.license';

export const ISSUER_KEYS = Object.freeze({
  live: Object.freeze({
    'staffmor-live-20261001-1': '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEArwOxqnBuIrYTQPtHiyZGaaCqFtocZ6irMJPTD0knGcs=\n-----END PUBLIC KEY-----\n',
  }),
  test: Object.freeze({
    'staffmor-test-20260930-1': '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAXKDiO9j15Nju0rVD2C/rtkCXHSRWttCK7jWAUSnzamU=\n-----END PUBLIC KEY-----\n',
  }),
});

export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

const PAYLOAD_KEYS = new Set(['format', 'version', 'licenseId', 'mode', 'offer', 'plan', 'priceKey', 'seatBasis', 'seatLimit', 'ownerPrincipal', 'orgId', 'workspaceId', 'issuedAt', 'validUntil']);
const PRINCIPAL = /^prn_[A-Za-z0-9_-]{16,64}$/;
const SKEW_MS = 5 * 60 * 1000;

export function verifyLicense(file, { keys = ISSUER_KEYS, acceptTest = false, orgId = null, workspaceId = null, ownerPrincipal = null, now = new Date() } = {}) {
  const fail = (reason) => ({ ok: false, reason });
  if (!file || typeof file !== 'object' || Array.isArray(file)) return fail('not a license file');
  const { license, kid, signature } = file;
  if (Object.keys(file).some((k) => !['license', 'kid', 'signature'].includes(k))) return fail('unexpected fields in the license file');
  if (!license || typeof license !== 'object' || Array.isArray(license)) return fail('no license in the file');
  if (Object.keys(license).some((k) => !PAYLOAD_KEYS.has(k))) return fail('unexpected fields in the license');
  if (license.format !== LICENSE_FORMAT) return fail('not a Staffmor license');
  if (license.version === 1) return fail('this license is from an earlier Staffmor offer; get your current license from your Staffmor account');
  if (license.version !== 2) return fail('not a Staffmor license this version understands');
  if (license.mode !== 'live' && license.mode !== 'test') return fail('unknown license mode');
  if (license.mode === 'test' && !acceptTest) return fail('a sandbox (test) license cannot grant a plan here');
  const pem = typeof kid === 'string' && Object.hasOwn(keys[license.mode] || {}, kid) ? keys[license.mode][kid] : null;
  if (!pem) return fail('signed by an unknown issuer key');
  if (typeof signature !== 'string') return fail('missing signature');
  let valid = false;
  try {
    valid = verify(null, Buffer.from(canonical(license)), createPublicKey(pem), Buffer.from(signature, 'base64'));
  } catch {
    valid = false;
  }
  if (!valid) return fail('the signature does not match');
  if (!Object.hasOwn(PLANS, license.plan)) return fail('unknown plan');
  if (typeof license.licenseId !== 'string' || !license.licenseId) return fail('missing license id');
  if (typeof license.priceKey !== 'string' || !/^(starter|team|organization)\d+$/.test(license.priceKey) || !license.priceKey.startsWith(license.plan)) {
    return fail('the price does not match the plan');
  }
  if (license.seatBasis !== 'humans-and-agents') return fail('unknown seat basis');
  if (license.seatLimit !== PLANS[license.plan].enabledSeatLimit) return fail('the seat limit does not match the plan');
  if (typeof license.ownerPrincipal !== 'string' || !PRINCIPAL.test(license.ownerPrincipal)) return fail('missing or malformed owner');
  if (license.offer != null && (typeof license.offer !== 'string' || license.offer.length > 80)) return fail('malformed offer');
  const issued = Date.parse(license.issuedAt);
  const until = Date.parse(license.validUntil);
  if (!Number.isFinite(issued) || !Number.isFinite(until) || until <= issued) return fail('invalid dates');
  if (issued - SKEW_MS > now.getTime()) return fail('issued in the future');
  if (typeof license.orgId !== 'string' || !license.orgId || typeof license.workspaceId !== 'string' || !license.workspaceId) return fail('not bound to one organization and one workspace');
  if (license.workspaceId !== workspaceId) return fail('bound to a different workspace');
  if (orgId != null && license.orgId !== orgId) return fail('it covers a different organization in this workspace');
  if (ownerPrincipal != null && license.ownerPrincipal !== ownerPrincipal) return fail('this license belongs to a different account');
  if (until < now.getTime()) return { ok: false, reason: 'expired on ' + license.validUntil, expired: true, license };
  return { ok: true, license };
}
