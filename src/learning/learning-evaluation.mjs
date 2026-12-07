import { requireValue, id, sha, scope, sameScope, digest } from './learning-policy.mjs';

export function checkedContract(input, selectedScope) {
  requireValue(input && sameScope(input.scope, selectedScope) && input.sourceVerified === true, 'UNVERIFIED_CONTRACT');
  id(input.id); id(input.versionId); id(input.registeredBy);
  id(input.baselineVersionId); id(input.candidateVersionId); sha(input.candidateDigest);
  requireValue(Number.isSafeInteger(input.registeredAt) && input.registeredAt > 0 && Array.isArray(input.cases) && input.cases.length >= 3 && input.cases.length <= 20, 'INVALID_CONTRACT');
  const cases = input.cases.map(c => {
    id(c.id);
    requireValue(['primary', 'regression', 'representative'].includes(c.role) && ['minimize', 'maximize', 'equal'].includes(c.direction), 'INVALID_CRITERION');
    const minImprovement = c.minImprovement ?? 0, maxRegression = c.maxRegression ?? 0;
    requireValue(Number.isFinite(minImprovement) && minImprovement >= 0 && Number.isFinite(maxRegression) && maxRegression >= 0, 'INVALID_CRITERION');
    requireValue(c.role !== 'primary' || c.direction !== 'equal' && minImprovement > 0, 'NO_IMPROVEMENT_CRITERION');
    return { id: c.id, role: c.role, direction: c.direction, inputDigest: sha(c.inputDigest), minImprovement, maxRegression };
  });
  requireValue(new Set(cases.map(c => c.id)).size === cases.length && ['primary', 'regression', 'representative'].every(role => cases.some(c => c.role === role)), 'INCOMPLETE_CONTRACT');
  const contract = { id: input.id, scope: scope(selectedScope), versionId: input.versionId, registeredBy: input.registeredBy, registeredAt: input.registeredAt,
    baselineVersionId: input.baselineVersionId, candidateVersionId: input.candidateVersionId, candidateDigest: input.candidateDigest, cases };
  requireValue(input.digest === digest(contract), 'CONTRACT_DIGEST_MISMATCH');
  return { ...contract, digest: input.digest };
}

export function assessEvaluation(input, contract, candidate, evaluatorId, evidence, now) {
  requireValue(input?.sourceVerified === true && sameScope(input.scope, candidate.scope), 'UNVERIFIED_EVALUATION');
  requireValue(input.evaluatorId === evaluatorId && evaluatorId !== candidate.authorId && contract.registeredBy !== candidate.authorId, 'NOT_INDEPENDENT');
  requireValue(input.candidateDigest === candidate.digest && input.contractDigest === contract.digest, 'EVALUATION_BINDING_MISMATCH');
  id(input.id); id(input.baselineVersionId); id(input.candidateVersionId);
  requireValue(contract.candidateDigest === candidate.digest && input.baselineVersionId === contract.baselineVersionId &&
    input.candidateVersionId === contract.candidateVersionId, 'EVALUATION_EXECUTION_BINDING_MISMATCH');
  requireValue(Number.isSafeInteger(input.startedAt) && Number.isSafeInteger(input.completedAt) && input.startedAt >= contract.registeredAt &&
    input.completedAt >= input.startedAt && input.completedAt <= now, 'INVALID_EVALUATION_TIME');
  requireValue(Array.isArray(input.results) && input.results.length === contract.cases.length && new Set(input.results.map(r => r.caseId)).size === input.results.length, 'INCOMPLETE_EVALUATION');
  const lastSourceAt = Math.max(...evidence.map(e => e.observedAt));
  const sourceWorks = new Set(evidence.map(e => e.workId));
  let insufficient = false;
  const results = contract.cases.map(c => {
    const r = input.results.find(r => r.caseId === c.id);
    requireValue(r && r.inputDigest === c.inputDigest, 'INVALID_CASE');
    for (const [variant, arm] of [['baseline', r.baseline], ['candidate', r.candidate]]) {
      requireValue(arm && sameScope(arm.scope, candidate.scope) && Number.isFinite(arm.value) && Number.isSafeInteger(arm.observedAt) && arm.observedAt > 0 && arm.observedAt <= input.completedAt, 'INVALID_MEASUREMENT');
      sha(arm.artifactDigest); id(arm.taskId); id(arm.workId); id(arm.sourceId); id(arm.versionId);
      requireValue(arm.versionId === (variant === 'baseline' ? contract.baselineVersionId : contract.candidateVersionId) &&
        arm.inputDigest === c.inputDigest && (variant !== 'candidate' || arm.candidateDigest === candidate.digest), 'EVALUATION_EXECUTION_BINDING_MISMATCH');
      if (arm.sourceVerified !== true || arm.executionVerified !== true || arm.evidenceClass !== 'actual-task-result') insufficient = true;
    }
    if (c.role === 'representative' && (r.candidate.observedAt <= lastSourceAt || sourceWorks.has(r.candidate.workId))) insufficient = true;
    const improvement = c.direction === 'minimize' ? r.baseline.value - r.candidate.value : c.direction === 'maximize' ? r.candidate.value - r.baseline.value : -Math.abs(r.candidate.value - r.baseline.value);
    const pass = c.role === 'primary' ? improvement >= c.minImprovement : improvement >= -c.maxRegression;
    const project = arm => ({ value: arm.value, artifactDigest: arm.artifactDigest, taskId: arm.taskId, workId: arm.workId, sourceId: arm.sourceId,
      versionId: arm.versionId, inputDigest: arm.inputDigest, ...(arm.candidateDigest ? { candidateDigest: arm.candidateDigest } : {}), observedAt: arm.observedAt });
    return { caseId: c.id, role: c.role, inputDigest: r.inputDigest, baseline: project(r.baseline), candidate: project(r.candidate), improvement, pass };
  });
  return { id: input.id, scope: scope(candidate.scope), candidateId: candidate.id, candidateDigest: candidate.digest, contractId: contract.id,
    contractDigest: contract.digest, evaluatorId, baselineVersionId: input.baselineVersionId, candidateVersionId: input.candidateVersionId, startedAt: input.startedAt,
    completedAt: input.completedAt, results, verdict: insufficient ? 'held' : results.every(r => r.pass) ? 'passed' : 'rejected' };
}
