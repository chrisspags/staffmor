import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { planById } from './contract.mjs';
import { verifyLicense, ISSUER_KEYS } from './license.mjs';

export const PREVIEW_PLAN = 'starter';
export const LICENSE_FILE = 'license.json';

function readJson(file) {
  try {
    return { value: JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch (e) {
    return e.code === 'ENOENT' ? { missing: true } : { error: e.message };
  }
}

function recordedOwner(dataDir, orgId) {
  const file = path.join(dataDir, 'orgs', orgId + '.sqlite');
  if (!/^org_[a-z2-7]{20}$/.test(orgId) || !fs.existsSync(file)) return { exists: false, principal: null };
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const row = db.prepare("SELECT principal FROM members WHERE role = 'owner'").get();
    return { exists: true, principal: row ? row.principal : null };
  } catch {
    return { exists: true, principal: null };
  } finally {
    db.close();
  }
}

const summary = (l) => ({ licenseId: l.licenseId, mode: l.mode, offer: l.offer ?? null, plan: l.plan, priceKey: l.priceKey, seatLimit: l.seatLimit, ownerPrincipal: l.ownerPrincipal, validUntil: l.validUntil, orgId: l.orgId, workspaceId: l.workspaceId });

export function entitlementResolver(dataDir, { env = process.env, keys = ISSUER_KEYS, now = () => new Date(), workspaceId = null } = {}) {
  const dev = env.STAFFMOR_DEV === '1';
  const acceptTest = env.STAFFMOR_ACCEPT_TEST_LICENSES === '1';
  let declared = null;
  if (dev) {
    if (env.STAFFMOR_PLAN) declared = { plan: planById(env.STAFFMOR_PLAN).id, from: 'STAFFMOR_PLAN' };
    else {
      const f = readJson(path.join(dataDir, 'entitlement.json'));
      if (f.value && typeof f.value.plan === 'string') declared = { plan: planById(f.value.plan).id, from: 'entitlement.json' };
    }
  }
  const warnings = [];
  if (!dev && (env.STAFFMOR_PLAN || fs.existsSync(path.join(dataDir, 'entitlement.json')))) {
    warnings.push('A declared plan (STAFFMOR_PLAN or entitlement.json) was ignored: plans come from a signed license. Set STAFFMOR_DEV=1 only for development.');
  }
  const preview = (problem = null) => ({ activation: 'preview', plan: PREVIEW_PLAN, source: 'preview (not activated)', licensed: false, license: null, problem });
  const resolve = (orgId = null, { ownerPrincipal = null } = {}) => {
    if (declared) return { activation: 'development', plan: declared.plan, source: 'development declaration (' + declared.from + '), not a paid entitlement', licensed: false, license: null, problem: null, dev: true };
    const file = readJson(path.join(dataDir, LICENSE_FILE));
    if (file.missing) return preview();
    if (file.error) return preview('the license file could not be read');
    const v = verifyLicense(file.value, { keys, acceptTest, orgId: orgId ?? '', workspaceId, ownerPrincipal, now: now() });
    if (v.ok) {
      const l = v.license;
      return { activation: l.mode === 'test' ? 'sandbox' : 'active', plan: l.plan, source: 'license ' + l.licenseId + (l.mode === 'test' ? ' (sandbox)' : ''), licensed: true, license: summary(l), problem: null };
    }
    if (v.expired) {
      const l = v.license;
      return { activation: 'lapsed', plan: l.plan, source: 'license ' + l.licenseId + ' (ended)', licensed: false, license: summary(l), problem: 'the paid period ended on ' + l.validUntil };
    }
    if (v.reason === 'it covers a different organization in this workspace') return preview(/^org_[a-z2-7]{20}$/.test(orgId || '') ? 'the license covers another organization in this workspace' : null);
    return preview('license not accepted: ' + v.reason);
  };
  const check = (file) => {
    const v = verifyLicense(file, { keys, acceptTest, workspaceId, now: now() });
    if (!v.ok) return v;
    const owner = recordedOwner(dataDir, v.license.orgId);
    if (!owner.exists) return { ok: false, reason: 'it covers an organization that is not in this workspace' };
    if (owner.principal && owner.principal !== v.license.ownerPrincipal) return { ok: false, reason: 'this license belongs to a different account' };
    return v;
  };
  const install = (file) => {
    const v = check(file);
    if (!v.ok) return v;
    const target = path.join(dataDir, LICENSE_FILE);
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = target + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(file, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, target);
    return v;
  };
  return { resolve, check, install, warnings, dev, acceptTest };
}
