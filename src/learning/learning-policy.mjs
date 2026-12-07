import { createHash } from 'node:crypto';

export const NAMESPACE = 'staffmor.reviewed-lessons.v1';
export class LearningError extends Error {
  constructor(code) { super(code); this.name = 'LearningError'; this.code = code; }
}
export function requireValue(value, code) { if (!value) throw new LearningError(code); }
export function id(value) {
  requireValue(typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value), 'INVALID_ID');
  return value;
}
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  requireValue(value === null || ['string', 'boolean'].includes(typeof value) || typeof value === 'number' && Number.isFinite(value), 'INVALID_VALUE');
  return JSON.stringify(value);
}
export function digest(value) { return createHash('sha256').update(canonical(value)).digest('hex'); }
export function sha(value) { requireValue(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value), 'INVALID_DIGEST'); return value; }
export function scope(input) {
  requireValue(input && ['team', 'private'].includes(input.kind), 'INVALID_SCOPE');
  const result = { orgId: id(input.orgId), kind: input.kind };
  if (input.kind === 'team') result.teamId = id(input.teamId);
  else result.ownerId = id(input.ownerId);
  return result;
}
export const scopeKey = input => digest(scope(input));
export function sameScope(a, b) { return scopeKey(a) === scopeKey(b); }
export function exactKeys(object, allowed) { requireValue(object && typeof object === 'object' && !Array.isArray(object) && Object.keys(object).every(k => allowed.includes(k)), 'UNSUPPORTED_FIELD'); }
export function strings(values, maximum = 12) {
  requireValue(Array.isArray(values) && values.length > 0 && values.length <= maximum, 'INVALID_LIST');
  const result = values.map(id).sort(); requireValue(new Set(result).size === result.length, 'DUPLICATE_LIST_ITEM');
  return result;
}
export function content(input) {
  exactKeys(input, ['when', 'do', 'avoid', 'check', 'limitation']);
  const result = {};
  for (const key of ['when', 'do', 'avoid', 'check', 'limitation']) {
    requireValue(typeof input[key] === 'string' && input[key].trim().length > 0 && input[key].length <= 1200, 'INVALID_CONTENT');
    result[key] = input[key].trim();
  }
  return result;
}
export function currentAccess(receipt, actorId, selectedScope, operation) {
  requireValue(receipt?.actorId === actorId && receipt.scopeDigest === scopeKey(selectedScope) && receipt.operation === operation &&
    typeof receipt.fence === 'string' && receipt.fence.length > 0, 'NOT_AUTHORIZED');
  return receipt;
}
export function scoped(row, selectedScope) {
  requireValue(row && sameScope(row.scope, selectedScope), 'NOT_FOUND'); return row;
}
export function meaningfulEvidence(evidence, selectedScope) {
  requireValue(evidence && sameScope(evidence.scope, selectedScope), 'FOREIGN_EVIDENCE');
  requireValue(['completed-work', 'explicit-correction'].includes(evidence.kind) && evidence.meaningful === true &&
    evidence.completed === true && evidence.sanitized === true && evidence.sourceVerified === true, 'EVIDENCE_NOT_VERIFIED');
  id(evidence.id); id(evidence.taskId); id(evidence.workId); id(evidence.sourceId); id(evidence.versionId); sha(evidence.artifactDigest);
  requireValue(Number.isSafeInteger(evidence.observedAt) && evidence.observedAt > 0, 'INVALID_EVIDENCE_TIME');
  requireValue(['codex', 'claude', 'human', 'artifact'].includes(evidence.provider), 'UNSUPPORTED_PROVIDER');
  return { id: evidence.id, scope: scope(selectedScope), kind: evidence.kind, taskId: evidence.taskId, workId: evidence.workId, sourceId: evidence.sourceId,
    versionId: evidence.versionId, artifactDigest: evidence.artifactDigest, observedAt: evidence.observedAt, provider: evidence.provider };
}
