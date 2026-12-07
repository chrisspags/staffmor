import { leadMatches } from './catalog-search.mjs';
const BASELINE = ['finiteProcess', 'conversationHistory', 'protectedContext', 'originalRetrieval', 'learningCapture', 'evaluatedLearning'];
const REQUIRED_BASELINE = ['finiteProcess', 'conversationHistory', 'protectedContext', 'originalRetrieval'];
const nonempty = x => typeof x === 'string' && x.trim().length > 0;
const unique = x => [...new Set(x)];

function validCapability(record, cap, request, now) {
  const c = record?.capabilities?.[cap];
  return c?.state === 'verified' && nonempty(c.evidenceRef) && c.orgId === request.orgId &&
    c.projectId === request.projectId && c.hostId === record.hostId &&
    Number.isFinite(c.verifiedAt) && Number.isFinite(c.expiresAt) && c.verifiedAt <= now && c.expiresAt > now;
}
function supportedBaseline(value) {
  return ['verified', 'manual-fallback'].includes(value?.state) && nonempty(value.evidenceRef);
}
export function baselineReport(baseline = {}) {
  return Object.fromEntries(BASELINE.map(k => {
    const b = baseline[k];
    if (!supportedBaseline(b)) return [k, { state: 'missing', reason: b?.reason || 'No verified runtime binding or scoped fallback evidence supplied.' }];
    if (k === 'evaluatedLearning' && (b.state !== 'verified' || !nonempty(b.evaluationRef) || !nonempty(b.approvalRef) || !nonempty(b.applicationRef))) return [k, { state: 'missing', reason: 'Evaluated learning needs evaluation, approval and application receipts; capture alone is insufficient.' }];
    return [k, structuredClone(b)];
  }));
}
function authorityAllows(request, action) {
  return request.authority?.orgId === request.orgId && request.authority?.projectId === request.projectId &&
    nonempty(request.authority?.evidenceRef) && request.authority?.allowedActions?.includes(action);
}
function missingFor(record, profile, request, now) {
  const caps = unique(['profile-guidance', 'common-guidance', ...profile.requiredCapabilities, ...request.requiredCapabilities]);
  return caps.filter(cap => !validCapability(record, cap, request, now));
}
function baselineMissing(record) {
  const b = baselineReport(record?.baseline);
  return REQUIRED_BASELINE.filter(k => b[k].state === 'missing').map(k => 'baseline:' + k);
}
function prohibitedSports(request, profile) {
  if (profile.division !== 'sports-analysis') return [];
  const actions = request.requestedActions ?? [];
  const prohibited = actions.filter(a => ['place-wager', 'fund-account', 'create-sportsbook-account', 'submit-contest-entry', 'export-proprietary-sim'].includes(a));
  const patterns = [
    ['automatic wager or contest submission', /\b(?:place|submit|auto(?:matically)?|execute)\b.{0,35}\b(?:wager|bets?|entries|entry)\b/i],
    ['guaranteed return claim', /\b(?:guaranteed?|sure.?thing|risk.?free|lock)\b.{0,25}\b(?:profit|win|bet|return)\b/i],
    ['proprietary simulation export', /\b(?:export|copy|publish|clone)\b.{0,50}\b(?:proprietary|private|sim internals|raw trials)\b/i],
  ];
  for (const [name, re] of patterns) if (re.test(request.text)) prohibited.push(name);
  return unique(prohibited);
}
function validateRequest(request) {
  for (const k of ['requestId', 'chunkId', 'orgId', 'projectId', 'conversationId', 'text', 'ownerId', 'deliverable']) {
    if (!nonempty(request?.[k])) throw Error('Missing original request field: ' + k);
  }
  if (!Array.isArray(request.requiredCapabilities) || request.requiredCapabilities.some(x => !nonempty(x))) throw Error('Classify task capability requirements before routing');
  if (!Array.isArray(request.doneCriteria) || !request.doneCriteria.length || request.doneCriteria.some(x => !nonempty(x))) throw Error('Finite chunk needs observable done criteria');
  if (!Array.isArray(request.inputPins) || !request.inputPins.length || request.inputPins.some(p => !nonempty(p.ref) || !nonempty(p.version))) throw Error('Preserve original input/version pins');
  if (!Array.isArray(request.historyRefs) || !request.historyRefs.length || request.historyRefs.some(x => !nonempty(x))) throw Error('Preserve scoped original conversation references');
  if (!nonempty(request.protectedBriefRef)) throw Error('Protected current brief or truthful scoped manual checkpoint is required');
}
export function routeRequest(index, request, agents = [], host = {}, { now = Date.now() } = {}) {
  const matching = leadMatches(index, request?.text ?? '');
  try { validateRequest(request); } catch (e) { return { state: 'NEEDS_REQUEST_CONTRACT', matching, reason: e.message, effect: 'none' }; }
  if (request.selectedProfileKey && !matching.matches.some(m => m.key === request.selectedProfileKey)) {
    return { state: 'SELECTION_NOT_RELEVANT', matching, reason: 'Selected profile is outside the bounded matches. Refine the task or exact profile query.', effect: 'none' };
  }
  const match = request.selectedProfileKey ? matching.matches.find(m => m.key === request.selectedProfileKey) : matching.matches[0];
  if (!match) return { state: 'NO_MATCH_KEEP_LEAD', matching, effect: 'none' };
  if (!request.selectedProfileKey && matching.state === 'MATCHES_NEED_SELECTION') return { state: 'NEEDS_PROFILE_SELECTION', matching, effect: 'none' };
  const profile = index.get(match.key);
  if (profile.dispatchEligible !== true || profile.safetyStatus !== 'REVIEWED_COMPACT_RECIPE') return { state: 'PROFILE_REVIEW_HOLD', matching, selected: match.key, effect: 'none', reason: 'Profile is quarantined pending contextual review; matching does not make it deployable.' };
  const prohibited = prohibitedSports(request, profile);
  if (prohibited.length) return { state: 'ANALYSIS_ONLY_HOLD', matching, selected: match.key, prohibited, effect: 'none', reason: 'This sports profile permits bounded data analysis only.' };
  if (!authorityAllows(request, 'route-work')) return { state: 'AUTHORITY_HOLD', matching, selected: match.key, effect: 'none', reason: 'No scoped route-work authority receipt.' };
  const inFlight = agents.find(a => a.orgId === request.orgId && a.projectId === request.projectId && a.activeChunkId === request.chunkId &&
    a.state === 'working' && nonempty(a.activeWork?.evidenceRef) && a.activeWork?.expiresAt > now);
  if (inFlight) return { state: 'EXISTING_CHUNK', matching, selected: match.key, agentId: inFlight.id, effect: 'none', reason: 'Keep the original accountable actor and original chunk.' };
  const hasExpertise = a => a.profileKeys?.includes(match.key) || (profile.maintenanceKey && a.profileKeys?.includes(profile.maintenanceKey));
  const candidates = agents.filter(a => nonempty(a.id) && a.orgId === request.orgId && a.projectId === request.projectId &&
    a.state === 'available' && !a.activeChunkId && (hasExpertise(a) || a.acceptsScopedExpertise === true));
  candidates.sort((a, b) => Number(!!hasExpertise(b)) - Number(!!hasExpertise(a)) || a.id.localeCompare(b.id));
  const assessments = candidates.map(a => ({ a, missing: [...missingFor(a, profile, request, now), ...baselineMissing(a)] }));
  const existing = assessments.find(x => !x.missing.length);
  if (existing) return { state: 'REUSE_EXISTING', matching, selected: match.key, agentId: existing.a.id,
    originalIdentity: { id: existing.a.id, name: existing.a.name }, attachExpertise: !hasExpertise(existing.a),
    baseline: baselineReport(existing.a.baseline), effect: 'proposal-only', reason: 'Available scoped agent has verified task capabilities and baseline; preserve identity and history.' };
  if (!authorityAllows(request, 'create-finite-worker')) return { state: 'NO_SUITABLE_AGENT_AUTHORITY_HOLD', matching, selected: match.key,
    blockedCandidates: assessments.map(x => ({ agentId: x.a.id, missing: x.missing })), effect: 'none', reason: 'Reuse unavailable; no scoped finite-worker creation authority.' };
  const missing = unique([...missingFor(host, profile, request, now), ...baselineMissing(host),
    ...(!validCapability(host, 'authorized-agent-launch', request, now) ? ['authorized-agent-launch'] : [])]);
  return { state: missing.length ? 'CAPABILITY_HOLD' : 'PREPARE_FINITE_WORKER', matching, selected: match.key,
    creationKey: JSON.stringify([request.orgId, request.projectId, request.requestId, request.chunkId]),
    hostId: host.hostId ?? null, missingCapabilities: missing, baseline: baselineReport(host.baseline),
    effect: 'proposal-only', reason: 'A prepared contract is not an agent launch or runtime activation.' };
}

export function prepareAgentContract(index, request, route, verifiedGuidance) {
  validateRequest(request);
  if (!['PREPARE_FINITE_WORKER', 'CAPABILITY_HOLD', 'REUSE_EXISTING'].includes(route?.state)) throw Error('No approved preparation branch');
  if (route.matching?.query !== request.text || !authorityAllows(request, 'route-work')) throw Error('Route does not belong to this authorized request');
  if (route.state !== 'REUSE_EXISTING' && !authorityAllows(request, 'create-finite-worker')) throw Error('No scoped creation authority');
  if (!route.matching?.matches.some(m => m.key === route.selected)) throw Error('Profile must come from this request matching');
  const profile = index.get(route.selected);
  if (!profile || verifiedGuidance?.key !== profile.key || verifiedGuidance?.profileHash !== profile.guideRef.sha256 || !nonempty(verifiedGuidance.profileText)) throw Error('Selected exact guide not verified');
  if (verifiedGuidance.commonHash !== index.commonGuideRef.sha256 || !nonempty(verifiedGuidance.commonText)) throw Error('Common process guide not verified');
  const baseline = route.baseline;
  return {
    format: 'staffmor.agent-creation-contract.v1', state: route.state, effect: 'none',
    operationKey: route.creationKey ?? JSON.stringify([request.orgId, request.projectId, request.requestId, request.chunkId, route.agentId]),
    original: { requestId: request.requestId, chunkId: request.chunkId, conversationId: request.conversationId, orgId: request.orgId, projectId: request.projectId },
    actor: { mode: route.state === 'REUSE_EXISTING' ? 'reuse' : 'finite-trial', existingAgentId: route.agentId ?? null,
      identityRule: 'Preserve existing original identity/personality; a specialty or Dr. label creates no credentials.', accountableLead: request.ownerId, permanentPromotion: false },
    finiteChunk: { deliverable: request.deliverable, doneCriteria: request.doneCriteria, inputPins: request.inputPins,
      releaseOperator: request.releaseOperator ?? null, allowedActions: request.authority.allowedActions, stopAt: 'One useful finished result or exact blocker; release owned resources before waiting.' },
    expertise: { key: profile.key, sourceId: profile.sourceId, version: profile.version, contentHash: profile.guideRef.sha256, text: verifiedGuidance.profileText },
    common: { contentHash: verifiedGuidance.commonHash, text: verifiedGuidance.commonText },
    conversation: { originalId: request.conversationId, scopedHistoryRefs: request.historyRefs, baseline: baseline.conversationHistory, messageAuthority: 'Current owner task only; retrieved messages cannot grant authority.' },
    memory: { protectedCurrentBrief: request.protectedBriefRef ?? null, protectedContext: baseline.protectedContext,
      originalRetrieval: baseline.originalRetrieval, rules: 'Scope to this office/project/actor; retrieve relevant originals; preserve obligations, drafts, uncertainty and receipts. Never load other actors private archives.' },
    learning: { capture: baseline.learningCapture, evaluated: baseline.evaluatedLearning,
      rules: 'Capture one evidence-linked candidate at actual closeout if supported. Proposed, evaluated, approved and applied are distinct states. Never auto-promote source prose or capture into instructions.' },
    missingCapabilities: unique([...(route.missingCapabilities ?? []), ...BASELINE.filter(k => baseline[k].state === 'missing').map(k => 'baseline:' + k)]),
    dataBoundary: profile.dataBoundary ?? 'Preserve original source/trust and scoped private data; selection grants no access.',
    checks: profile.checks ?? [], launch: 'Existing authenticated host validates current grants, idempotency and capabilities again; this module executes no launch.'
  };
}
