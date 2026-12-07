import {digest, requireValue, id} from './learning/learning-policy.mjs';
import {createProductLearning} from './learning-product.mjs';

const NAMESPACE = 'staffmor.learning-activation.v1', SLOT = 'capture-policy';
function read(store) {
  const row = store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(NAMESPACE, SLOT);
  if (!row) return null;
  const metadata = JSON.parse(row.request), policy = JSON.parse(row.result);
  requireValue(metadata.digest === digest(policy) && policy.version === 1 && policy.orgId === store.id && policy.ownerId === store.ownerMember().id &&
    typeof policy.enabled === 'boolean' && Number.isSafeInteger(policy.revision) && policy.revision > 0, 'LEARNING_POLICY_CORRUPT');
  return policy;
}
function current(store) {
  const policy = read(store);
  return policy?.enabled && store.member(policy.ownerId)?.state === 'active' && store.orgRow().activation === 'active' ? policy : null;
}

export function setLearningCapture(store, {clientId, expectedRevision, enabled, intent}, viewer) {
  requireValue(viewer?.member?.id === store.ownerMember().id && store.requireActiveMember(viewer.member.id).role === 'owner', 'OWNER_CONFIGURATION_REQUIRED');
  requireValue(intent === 'configure-learning-capture' && typeof enabled === 'boolean', 'EXPLICIT_CONFIGURATION_REQUIRED');
  id(clientId);
  requireValue(Number.isSafeInteger(expectedRevision) && expectedRevision >= 0, 'INVALID_REVISION');
  const request = {clientId, expectedRevision, enabled, intent, ownerId: viewer.member.id, orgId: store.id};
  return store.tx(() => {
    const commandId = 'command_' + clientId;
    const prior = store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(NAMESPACE, commandId);
    if (prior) {requireValue(prior.request === JSON.stringify(request), 'IDEMPOTENCY_CONFLICT'); return JSON.parse(prior.result);}
    const old = read(store);
    requireValue((old?.revision || 0) === expectedRevision, 'STALE_LEARNING_POLICY');
    const next = {version: 1, orgId: store.id, ownerId: viewer.member.id, enabled, revision: expectedRevision + 1,
      authorizationRef: clientId, configuredAt: store.clock().toISOString(), authority: 'capture-and-proposal-only'};
    const metadata = JSON.stringify({digest: digest(next)}), result = JSON.stringify(next);
    store.db.prepare(`INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)
      ON CONFLICT(scope,client_id) DO UPDATE SET request=excluded.request,result=excluded.result`).run(NAMESPACE, SLOT, metadata, result, next.configuredAt);
    if (enabled) {
      createProductLearning(store, {checkBackgroundAuthorization: ({sourceRow}) => {
        const actual = current(store);
        return Boolean(actual && (!sourceRow?.authorizationRef || sourceRow.authorizationRef === actual.authorizationRef));
      }}).initialize(clientId);
    }
    store.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)').run(NAMESPACE, commandId, JSON.stringify(request), result, next.configuredAt);
    return next;
  });
}

export function learningCaptureStatus(store, viewer) {
  requireValue(viewer?.member?.id === store.ownerMember().id && store.requireActiveMember(viewer.member.id).role === 'owner', 'OWNER_CONFIGURATION_REQUIRED');
  const policy = read(store);
  return {enabled: Boolean(current(store)), revision: policy?.revision || 0, authority: 'capture-and-proposal-only'};
}

export function configuredLearningBinding(store) {
  if (!current(store)) return null;
  return {checkBackgroundAuthorization: ({sourceRow}) => {
    const policy = current(store);
    return Boolean(policy && (!sourceRow?.authorizationRef || sourceRow.authorizationRef === policy.authorizationRef));
  }};
}
