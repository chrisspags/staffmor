import { NAMESPACE, LearningError, requireValue, id, sha, scope, scopeKey, sameScope, digest, canonical, content, strings,
  scoped, meaningfulEvidence, currentAccess, exactKeys } from './learning-policy.mjs';
import { checkedContract, assessEvaluation } from './learning-evaluation.mjs';

const copy = value => structuredClone(value);
const key = (s, value) => JSON.stringify([scopeKey(s), value]);
const candidateView = c => ({ id: c.id, digest: c.digest, state: c.state });
function checkedVersion(row, selectedScope) {
  const version = scoped(row, selectedScope), { digest: expected, ...body } = version;
  requireValue(version.approved === true && digest(body) === expected, 'VERSION_INTEGRITY_FAILURE');
  return version;
}

export class LearningCore {
  constructor({ repository, verifyAccess, readEvidence, verifyContent, readEvaluationContract, readEvaluation,
    readApproval, readTask, readApplication, clock = Date.now }) {
    requireValue(repository && typeof repository.read === 'function' && typeof repository.transact === 'function', 'DURABLE_STORE_REQUIRED');
    for (const port of [verifyAccess, readEvidence, verifyContent, readEvaluationContract, readEvaluation, readApproval, readTask, readApplication])
      requireValue(typeof port === 'function', 'MISSING_VERIFIED_PORT');
    Object.assign(this, { repository, verifyAccess, readEvidence, verifyContent, readEvaluationContract, readEvaluation, readApproval, readTask, readApplication, clock });
  }
  async access(input, operation) {
    const selected = { actorId: id(input?.actorId), scope: scope(input?.scope) };
    const access = currentAccess(await this.verifyAccess(selected, operation), selected.actorId, selected.scope, operation);
    return { ...selected, access };
  }
  audit(state, type, actor, target, detail = {}) {
    state.audit.push({ id: digest([type, scopeKey(actor.scope), target]), namespace: NAMESPACE, type, scope: actor.scope,
      actorId: actor.actorId, target, at: this.clock(), ...detail });
  }
  async capture(input, referenceId) {
    const actor = await this.access(input, 'capture'); id(referenceId);
    const e = meaningfulEvidence(await this.readEvidence(actor, referenceId), actor.scope);
    requireValue(e.id === referenceId && e.observedAt <= this.clock(), 'EVIDENCE_BINDING_MISMATCH');
    const frozen = { ...e, digest: digest(e) }, k = key(actor.scope, e.id);
    return this.repository.transact(actor.access, state => {
      const old = state.evidence[k];
      if (old) { requireValue(old.digest === frozen.digest, 'IDEMPOTENCY_CONFLICT'); return { id: old.id, digest: old.digest, duplicate: true }; }
      state.evidence[k] = frozen; this.audit(state, 'captured', actor, e.id);
      return { id: e.id, digest: frozen.digest, duplicate: false };
    });
  }
  async propose(input, proposal) {
    const actor = await this.access(input, 'propose');
    exactKeys(proposal, ['lessonKey', 'polarity', 'evidenceIds', 'taskKinds', 'requirements', 'content']); id(proposal.lessonKey);
    requireValue(['procedure', 'avoid'].includes(proposal.polarity), 'INVALID_POLARITY');
    const evidenceIds = strings(proposal.evidenceIds, 8), taskKinds = strings(proposal.taskKinds), requirements = proposal.requirements?.length ? strings(proposal.requirements) : [];
    const evidence = await this.repository.read(actor.access, state => evidenceIds.map(e => scoped(state.evidence[key(actor.scope, e)], actor.scope)));
    const semantic = { namespace: NAMESPACE, scope: actor.scope, lessonKey: proposal.lessonKey, polarity: proposal.polarity,
      evidence: evidence.map(e => ({ id: e.id, digest: e.digest })), taskKinds, requirements, content: content(proposal.content), authority: 'supplemental-advice-only' };
    const candidateDigest = digest(semantic), proof = await this.verifyContent(actor, semantic);
    requireValue(proof?.safe === true && proof.scopeDigest === scopeKey(actor.scope) && proof.candidateDigest === candidateDigest, 'CONTENT_NOT_VERIFIED');
    const candidateId = digest([scopeKey(actor.scope), proposal.lessonKey, evidenceIds]);
    return this.repository.transact(actor.access, state => {
      for (const e of evidence) requireValue(state.evidence[key(actor.scope, e.id)]?.digest === e.digest, 'EVIDENCE_CHANGED');
      const k = key(actor.scope, candidateId), old = state.candidates[k];
      if (old) { requireValue(old.digest === candidateDigest, 'IDEMPOTENCY_CONFLICT'); return { ...candidateView(old), duplicate: true }; }
      const candidate = { ...semantic, id: candidateId, digest: candidateDigest, evidenceIds, authorId: actor.actorId, state: 'proposed', createdAt: this.clock() };
      state.candidates[k] = candidate; this.audit(state, 'proposed', actor, candidateId);
      return { ...candidateView(candidate), duplicate: false };
    });
  }
  async inspectCandidate(input, candidateId) {
    const actor = await this.access(input, 'inspect'); id(candidateId);
    return this.repository.read(actor.access, state => scoped(state.candidates[key(actor.scope, candidateId)], actor.scope));
  }
  async evaluate(input, candidateId, contractId, receiptId) {
    const actor = await this.access(input, 'evaluate'); id(candidateId); id(contractId); id(receiptId);
    const candidate = await this.repository.read(actor.access, state => scoped(state.candidates[key(actor.scope, candidateId)], actor.scope));
    requireValue(candidate.authorId !== actor.actorId, 'NOT_INDEPENDENT');
    const contract = checkedContract(await this.readEvaluationContract(actor, contractId), actor.scope);
    requireValue(contract.id === contractId, 'CONTRACT_BINDING_MISMATCH');
    const evidence = await this.repository.read(actor.access, state => candidate.evidenceIds.map(e => scoped(state.evidence[key(actor.scope, e)], actor.scope)));
    const receipt = assessEvaluation(await this.readEvaluation(actor, receiptId), contract, candidate, actor.actorId, evidence, this.clock());
    requireValue(receipt.id === receiptId, 'EVALUATION_BINDING_MISMATCH');
    const record = { ...receipt, digest: digest(receipt) };
    return this.repository.transact(actor.access, state => {
      const k = key(actor.scope, receipt.id), old = state.evaluations[k];
      if (old) { requireValue(old.digest === record.digest, 'IDEMPOTENCY_CONFLICT'); return { id: old.id, digest: old.digest, verdict: old.verdict, duplicate: true }; }
      const current = scoped(state.candidates[key(actor.scope, candidateId)], actor.scope);
      requireValue(current.digest === candidate.digest && ['proposed', 'held', 'evaluated'].includes(current.state), 'CANDIDATE_CLOSED');
      state.evaluations[k] = record; current.state = receipt.verdict === 'passed' ? 'evaluated' : receipt.verdict;
      current.evaluationId = receipt.id; this.audit(state, 'evaluated', actor, receipt.id, { candidateId, verdict: receipt.verdict });
      return { id: receipt.id, digest: record.digest, verdict: receipt.verdict, duplicate: false };
    });
  }
  promotionIntent(actor, state, request) {
    id(request.commandId); id(request.candidateId); id(request.evaluationId);
    requireValue(request.expectedActiveVersionId === null || typeof request.expectedActiveVersionId === 'string', 'EXPECTED_VERSION_REQUIRED');
    if (request.expectedActiveVersionId !== null) id(request.expectedActiveVersionId);
    const c = scoped(state.candidates[key(actor.scope, request.candidateId)], actor.scope);
    const e = scoped(state.evaluations[key(actor.scope, request.evaluationId)], actor.scope);
    requireValue(e.candidateDigest === c.digest && e.verdict === 'passed' && c.evaluationId === e.id && ['evaluated', 'promoted'].includes(c.state), 'EVALUATION_NOT_PASSED');
    const versionId = digest([c.digest, e.digest, request.commandId]);
    return { kind: 'promote', scope: actor.scope, actorId: actor.actorId, commandId: request.commandId,
      lessonKey: c.lessonKey, candidateId: c.id, candidateDigest: c.digest, evaluationId: e.id, evaluationDigest: e.digest,
      expectedActiveVersionId: request.expectedActiveVersionId, versionId };
  }
  rollbackIntent(actor, state, request) {
    id(request.commandId); id(request.lessonKey);
    requireValue(request.expectedActiveVersionId === null || typeof request.expectedActiveVersionId === 'string', 'EXPECTED_VERSION_REQUIRED');
    if (request.expectedActiveVersionId !== null) id(request.expectedActiveVersionId);
    requireValue(request.targetVersionId === null || typeof request.targetVersionId === 'string', 'TARGET_VERSION_REQUIRED');
    if (request.targetVersionId !== null) {
      id(request.targetVersionId);
      const v = checkedVersion(state.versions[key(actor.scope, request.targetVersionId)], actor.scope);
      requireValue(v.lessonKey === request.lessonKey && v.approved === true, 'INVALID_ROLLBACK_TARGET');
    }
    return { kind: 'rollback', scope: actor.scope, actorId: actor.actorId, commandId: request.commandId,
      lessonKey: request.lessonKey, expectedActiveVersionId: request.expectedActiveVersionId, versionId: request.targetVersionId };
  }
  async preview(input, kind, request) {
    const actor = await this.access(input, 'inspect');
    return this.repository.read(actor.access, state => {
      const intent = kind === 'promote' ? this.promotionIntent(actor, state, request) : kind === 'rollback' ? this.rollbackIntent(actor, state, request) : null;
      requireValue(intent, 'INVALID_ACTION');
      requireValue((state.active[key(actor.scope, intent.lessonKey)]?.versionId ?? null) === intent.expectedActiveVersionId, 'STALE_ACTIVE_VERSION');
      return { intent, actionDigest: digest(intent) };
    });
  }
  async changeVersion(input, kind, request, approvalId) {
    const actor = await this.access(input, kind); id(approvalId);
    const intent = await this.repository.read(actor.access, state => kind === 'promote' ? this.promotionIntent(actor, state, request) : this.rollbackIntent(actor, state, request));
    const actionDigest = digest(intent), commandKey = key(actor.scope, intent.commandId);
    const old = await this.repository.read(actor.access, state => state.commands[commandKey] ?? null);
    if (old) { requireValue(old.actionDigest === actionDigest, 'IDEMPOTENCY_CONFLICT'); return { ...old.receipt, replayed: true }; }
    const approval = await this.readApproval(actor, approvalId);
    requireValue(approval?.id === approvalId && approval.ownerAuthorized === true && typeof approval.fence === 'string' && approval.fence.length > 0 && approval.scopeDigest === scopeKey(actor.scope) &&
      approval.actionDigest === actionDigest && Number.isSafeInteger(approval.expiresAt) && approval.expiresAt >= this.clock(), 'EXACT_OWNER_APPROVAL_REQUIRED');
    id(approval.ownerId);
    const access = { ...actor.access, approvalFence: approval.fence, approvalId, actionDigest };
    return this.repository.transact(access, state => {
      const prior = state.commands[commandKey];
      if (prior) { requireValue(prior.actionDigest === actionDigest, 'IDEMPOTENCY_CONFLICT'); return { ...prior.receipt, replayed: true }; }
      const freshIntent = kind === 'promote' ? this.promotionIntent(actor, state, request) : this.rollbackIntent(actor, state, request);
      requireValue(digest(freshIntent) === actionDigest, 'ACTION_CHANGED');
      requireValue(approval.expiresAt >= this.clock(), 'EXACT_OWNER_APPROVAL_REQUIRED');
      const slot = key(actor.scope, intent.lessonKey), current = state.active[slot];
      requireValue((current?.versionId ?? null) === intent.expectedActiveVersionId, 'STALE_ACTIVE_VERSION');
      if (kind === 'promote') {
        const c = state.candidates[key(actor.scope, intent.candidateId)];
        requireValue(c.state === 'evaluated', 'CANDIDATE_ALREADY_PROMOTED');
        const version = { id: intent.versionId, namespace: NAMESPACE, scope: actor.scope,
          lessonKey: c.lessonKey, polarity: c.polarity, content: copy(c.content), taskKinds: c.taskKinds, requirements: c.requirements,
          candidateId: c.id, candidateDigest: c.digest, evaluationId: intent.evaluationId, evaluationDigest: intent.evaluationDigest,
          approved: true, authority: 'supplemental-advice-only', approvalId, ownerId: approval.ownerId, createdAt: this.clock() };
        state.versions[key(actor.scope, intent.versionId)] = { ...version, digest: digest(version) };
        c.state = 'promoted';
      }
      const generation = (current?.generation ?? 0) + 1;
      const versionDigest = intent.versionId === null ? null : checkedVersion(state.versions[key(actor.scope, intent.versionId)], actor.scope).digest;
      state.active[slot] = { scope: actor.scope, lessonKey: intent.lessonKey, versionId: intent.versionId, versionDigest, generation };
      const receipt = { commandId: intent.commandId, kind, versionId: intent.versionId, versionDigest, generation, historical: true };
      state.commands[commandKey] = { actionDigest, receipt };
      this.audit(state, kind, actor, intent.commandId, { versionId: intent.versionId, previousVersionId: intent.expectedActiveVersionId, generation, approvalId, actionDigest });
      return { ...receipt, replayed: false };
    });
  }
  promote(input, request, approvalId) { return this.changeVersion(input, 'promote', request, approvalId); }
  rollback(input, request, approvalId) { return this.changeVersion(input, 'rollback', request, approvalId); }
  async retrieve(input, taskId) {
    const actor = await this.access(input, 'retrieve'); id(taskId);
    const task = await this.readTask(actor, taskId);
    requireValue(task?.id === taskId && sameScope(task.scope, actor.scope) && task.sourceVerified === true && task.current === true, 'TASK_NOT_VERIFIED');
    requireValue(typeof task.fence === 'string' && task.fence.length > 0, 'TASK_NOT_VERIFIED');
    id(task.workId); id(task.kind); sha(task.revisionDigest);
    const capabilities = new Set(task.capabilities?.map(id) ?? []);
    return this.repository.transact({ ...actor.access, taskFence: task.fence, taskId, workId: task.workId, taskRevisionDigest: task.revisionDigest }, state => {
      const versions = Object.values(state.active).filter(s => sameScope(s.scope, actor.scope) && s.versionId !== null)
        .map(s => { const v = checkedVersion(state.versions[key(actor.scope, s.versionId)], actor.scope); requireValue(v.digest === s.versionDigest, 'VERSION_INTEGRITY_FAILURE'); return v; })
        .filter(v => v.approved === true && v.taskKinds.includes(task.kind) && v.requirements.every(r => capabilities.has(r)))
        .sort((a, b) => a.id.localeCompare(b.id));
      if (versions.length === 0) return { namespace: NAMESPACE, versions: [], retrievalId: null };
      const retrievalId = digest([scopeKey(actor.scope), actor.actorId, taskId, task.workId, task.revisionDigest, versions.map(v => v.id)]);
      if (!state.retrievals[key(actor.scope, retrievalId)]) {
        state.retrievals[key(actor.scope, retrievalId)] = { id: retrievalId, scope: actor.scope, actorId: actor.actorId, taskId,
          workId: task.workId, taskRevisionDigest: task.revisionDigest, versions: versions.map(v => ({ id: v.id, digest: v.digest })), createdAt: this.clock() };
        this.audit(state, 'retrieved', actor, retrievalId, { taskId, workId: task.workId, versionIds: versions.map(v => v.id) });
      }
      return { namespace: NAMESPACE, authority: 'supplemental-advice-only', ownerInstructionsTakePrecedence: true, retrievalId,
        versions: versions.map(v => ({ id: v.id, digest: v.digest, lessonKey: v.lessonKey, polarity: v.polarity, content: copy(v.content) })) };
    });
  }
  async recordApplication(input, retrievalId, referenceId) {
    const actor = await this.access(input, 'application'); id(retrievalId); id(referenceId);
    const retrieval = await this.repository.read(actor.access, state => scoped(state.retrievals[key(actor.scope, retrievalId)], actor.scope));
    requireValue(retrieval.actorId === actor.actorId, 'FOREIGN_RETRIEVAL');
    const r = await this.readApplication(actor, referenceId);
    requireValue(r?.id === referenceId && sameScope(r.scope, actor.scope) && r.sourceVerified === true && r.completed === true && r.didApply === true &&
      r.taskId === retrieval.taskId && r.workId === retrieval.workId && r.taskRevisionDigest === retrieval.taskRevisionDigest &&
      Number.isSafeInteger(r.observedAt) && r.observedAt >= retrieval.createdAt && r.observedAt <= this.clock(), 'APPLICATION_NOT_VERIFIED');
    sha(r.artifactDigest); id(r.sourceId);
    requireValue(Array.isArray(r.versions) && r.versions.length > 0 && new Set(r.versions.map(v => v.id)).size === r.versions.length &&
      r.versions.every(v => retrieval.versions.some(old => old.id === v.id && old.digest === v.digest)), 'APPLICATION_VERSION_MISMATCH');
    const record = { id: referenceId, scope: actor.scope, retrievalId, actorId: actor.actorId, taskId: r.taskId, workId: r.workId,
      taskRevisionDigest: r.taskRevisionDigest, versions: r.versions.map(v => ({ id: id(v.id), digest: sha(v.digest) })), sourceId: r.sourceId, artifactDigest: r.artifactDigest, observedAt: r.observedAt };
    return this.repository.transact(actor.access, state => {
      const k = key(actor.scope, referenceId), old = state.applications[k];
      if (old) { requireValue(canonical(old) === canonical(record), 'IDEMPOTENCY_CONFLICT'); return { id: old.id, duplicate: true }; }
      state.applications[k] = record; this.audit(state, 'applied-outcome', actor, referenceId, { retrievalId, taskId: r.taskId });
      return { id: record.id, duplicate: false };
    });
  }
}
