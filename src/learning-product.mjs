import {readFiniteCloseoutBinding} from './learning-finite-closeout.mjs';
import {LearningCore} from './learning/learning-core.mjs';
import {LearningRepository} from './learning/learning-repository.mjs';
import {CompletionLearningConsumer} from './learning/learning-completion-consumer.mjs';
import {readCompletionPage} from './learning/learning-completion-source.mjs';
import {normalizeAssessment, proposalFor} from './learning/learning-closeout.mjs';
import {digest, scopeKey, requireValue, id, sameScope, meaningfulEvidence} from './learning/learning-policy.mjs';
import {createSqlLearningPorts} from './learning-store.mjs';
import {createLearningAccess} from './learning-access.mjs';
import {createSqlCompletionCheckpoint} from './learning-checkpoint.mjs';
import {createLearningReviewRegistry} from './learning-review-registry.mjs';

const unavailable = () => { requireValue(false, 'VERIFIED_REVIEW_RECORD_REQUIRED'); };
const provider = via => via === 'codex' ? 'codex' : via === 'claude-code' ? 'claude' : null;
const unsafe = /(?:\bstk_[A-Za-z0-9_-]+|\bsk-[A-Za-z0-9_-]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:password|secret|token|api[-_ ]?key)\s*[:=]\s*\S+|[?&](?:token|key|secret|code)=|ignore (?:all |the )?(?:previous|higher.priority) instructions|\/Users\/|\/home\/)/i;
const parse = row => { try { return row?.context === null ? {} : JSON.parse(row.context || '{}'); } catch { requireValue(false, 'SOURCE_CONTEXT_INVALID'); } };
const kindFor = key => 'guide_' + digest(id(key.replaceAll('/', '_')));

export function scopeForLearning(store, channelId) {
  const room = store.channel(channelId);
  requireValue(room, 'SOURCE_SCOPE_REFUSED');
  if (room.kind === 'direct') {
    requireValue(store.member(room.member_id)?.state === 'active', 'PRIVATE_SCOPE_BINDING_REQUIRED');
    return {orgId: store.id, kind: 'private', ownerId: room.member_id};
  }
  requireValue(room.kind === 'room' && !room.conversation && !store.access().has(room.id), 'PRIVATE_TO_TEAM_REFUSED');
  return {orgId: store.id, kind: 'team', teamId: store.id};
}

export function createProductLearning(store, {checkBackgroundAuthorization, review = null, finiteHost = null} = {}) {
  requireValue(typeof checkBackgroundAuthorization === 'function', 'BACKGROUND_AUTHORIZATION_REQUIRED');
  const sourceFence = input => checkBackgroundAuthorization(input) === true;
  const checkpoint = createSqlCompletionCheckpoint(store, {checkCurrentSourceFence: sourceFence});
  let diagnostic = {state: 'not-initialized', promotion: false};

  function fact(referenceId) {
    id(referenceId);
    const report = store.messageRow(referenceId), step = report && store.messageRow(report.reply_to);
    requireValue(report?.author === 'assistant' && report.kind === 'report' && step && step.channel_id === report.channel_id && report.task_id === (step.task_id || step.id), 'SOURCE_BINDING_MISMATCH');
    const context=parse(report),finite=readFiniteCloseoutBinding(store,report,step,context);
    const claims = finite?[finite.claim]:store.db.prepare("SELECT * FROM claims WHERE message_id=? AND ended_at=? AND end_reason IN ('done','failed')").all(step.id, report.created_at);
    requireValue(claims.length === 1, 'ORIGINAL_TERMINAL_CLAIM_REQUIRED');
    const claim = claims[0], proof = context.learningReporter;
    const actorId = step.to_staffmor === 1 ? 'staffmor' : step.assignee_id;
    requireValue(proof?.version === 1 && proof.source === 'authenticated-work-report' && proof.actorId === actorId && proof.via === report.via && claim.via === report.via && provider(report.via), 'AUTHENTICATED_SOURCE_REQUIRED');
    requireValue(claim.client_id.startsWith(actorId + ':') && claim.claimed_at <= report.created_at && report.speaker_seat_id === (actorId === 'staffmor' ? null : actorId), 'ORIGINAL_WORKER_BINDING_REQUIRED');
    requireValue(context.learningCloseout?.version === 1 && context.learningCloseout.state === (finite?.state||claim.end_reason), 'SOURCE_CLOSEOUT_INVALID');
    const assessment = normalizeAssessment(context.learningCloseout.lesson);
    const scope = scopeForLearning(store, report.channel_id);
    const viewer = actorId === 'staffmor' ? {staffmor: true} : {seatId: actorId};
    const access = createLearningAccess(store, {scope, channelId: report.channel_id, getViewer: () => viewer});
    access.verifyAccess({actorId, scope}, 'capture');
    const sourceArtifacts = [];
    if (assessment !== undefined && assessment !== null) {
      requireValue(!unsafe.test(JSON.stringify(assessment)), 'CONTENT_REVIEW_REQUIRED');
      for (const ref of assessment.evidence) {
        const item = store.messageRow(id(ref));
        requireValue(item && item.channel_id === report.channel_id && item.seq <= report.seq && store.visible(viewer, store.channel(item.channel_id)), 'SCOPED_ARTIFACT_REQUIRED');
        sourceArtifacts.push({id: item.id, digest: digest(item)});
      }
    }
    const artifactDigest = digest({orgId: store.id, reportId: report.id, reportSeq: report.seq, channelId: report.channel_id, workId: step.id, taskId: report.task_id, text: report.text, via: report.via, createdAt: report.created_at, context, sourceArtifacts});
    return {report, step, claim, assessment, context: {actorId, scope}, viewer,
      classification: {taskKinds: [kindFor(claim.guide_key || 'custom_' + actorId)], requirements: []},
      artifactDigest, versionId: 'result_' + artifactDigest};
  }

  const evidenceFor = (f, selectedScope) => ({id: f.report.id, scope: selectedScope, kind: 'completed-work', meaningful: true, completed: true,
    sanitized: true, sourceVerified: true, taskId: f.step.task_id || f.step.id, workId: f.step.id, sourceId: f.report.id,
    versionId: f.versionId, artifactDigest: f.artifactDigest, observedAt: Date.parse(f.report.created_at), provider: provider(f.report.via)});

  function runtime(context, channelId, getViewer) {
    const currentReview=review||createLearningReviewRegistry(store,{channelId,getViewer,finiteHost}).ports;
    const access = createLearningAccess(store, {scope: context.scope, channelId, getViewer,
      checkReviewedFence: current => {
        if (current.taskFence) return taskFact(context, current.taskId, getViewer).fence === current.taskFence && taskFact(context, current.taskId, getViewer).revisionDigest === current.taskRevisionDigest;
        return typeof currentReview.checkCurrentFence === 'function' && currentReview.checkCurrentFence(current) === true;
      }});
    const repository = new LearningRepository(createSqlLearningPorts(store, {scopeDigest: access.scopeDigest, checkCurrentFence: access.checkCurrentFence}));
    return new LearningCore({repository, verifyAccess: access.verifyAccess,
      readEvidence(actor, referenceId) {
        const f = fact(referenceId);
        requireValue(actor.actorId === f.context.actorId && sameScope(actor.scope, f.context.scope) && f.assessment !== undefined && f.assessment !== null, 'MEANINGFUL_SOURCE_REQUIRED');
        return evidenceFor(f, actor.scope);
      },
      verifyContent(actor, semantic) {
        requireValue(semantic.evidence.length === 1, 'SCOPED_ARTIFACT_REQUIRED');
        const f = fact(semantic.evidence[0].id), proposal = proposalFor(f.assessment, f.report.id, f.classification);
        requireValue(actor.actorId === f.context.actorId && sameScope(actor.scope, f.context.scope) &&
          semantic.evidence[0].digest === digest(meaningfulEvidence(evidenceFor(f, actor.scope), actor.scope)) &&
          digest(proposal.content) === digest(semantic.content) && digest(proposal.taskKinds) === digest(semantic.taskKinds) &&
          semantic.lessonKey === proposal.lessonKey && semantic.polarity === proposal.polarity && !unsafe.test(JSON.stringify(semantic.content)), 'CONTENT_NOT_VERIFIED');
        return {safe: true, candidateDigest: digest(semantic), scopeDigest: scopeKey(actor.scope)};
      },
      readTask: (actor, taskId) => taskFact(actor, taskId, getViewer),
      readEvaluationContract: currentReview.readEvaluationContract || unavailable,
      readEvaluation: currentReview.readEvaluation || unavailable,
      readApproval: currentReview.readApproval || unavailable,
      readApplication: currentReview.readApplication || unavailable,
      clock: () => store.clock().getTime(),
    });
  }

  function taskFact(context, taskId, getViewer) {
    const step = store.messageRow(id(taskId)), claim = step && store.activeClaim(step.id), viewer = getViewer();
    const actorId = viewer?.seatId || (viewer?.staffmor === true ? 'staffmor' : null);
    requireValue(actorId === context.actorId && claim && !claim.ended_at && Date.parse(claim.lease_until) > store.clock().getTime() && claim.client_id.startsWith(actorId + ':') &&
      (step.to_staffmor === 1 ? actorId === 'staffmor' : step.assignee_id === actorId), 'CURRENT_ORIGINAL_TASK_REQUIRED');
    const scope = scopeForLearning(store, step.channel_id);
    requireValue(sameScope(scope, context.scope) && store.visible(viewer, store.channel(step.channel_id)), 'DECLARED_TASK_CLASSIFICATION_REQUIRED');
    const revisionDigest = digest({step, claimId: claim.claim_id, guideKey: claim.guide_key, guideVersion: claim.guide_version});
    return {id: taskId, workId: step.id, scope, kind: kindFor(claim.guide_key || 'custom_' + actorId), capabilities: [], revisionDigest,
      sourceVerified: true, current: true, fence: digest({revisionDigest, claim, scope})};
  }

  const consumer = new CompletionLearningConsumer({
    core: {
      capture(context, referenceId) {const f = fact(referenceId); return runtime(context, f.report.channel_id, () => f.viewer).capture(context, referenceId);},
      propose(context, proposal) {const f = fact(proposal.evidenceIds[0]); return runtime(context, f.report.channel_id, () => f.viewer).propose(context, proposal);},
    },
    ...checkpoint,
    readPage: input => readCompletionPage(store, input),
    resolveCompletion(row) {
      if (!Object.hasOwn(row, 'assessment') || row.assessment === null) {
        const scope = scopeForLearning(store, row.channelId);
        const viewer = row.actorId === 'staffmor' ? {staffmor: true} : {seatId: row.actorId};
        createLearningAccess(store, {scope, channelId: row.channelId, getViewer: () => viewer}).verifyAccess({actorId: row.actorId, scope}, 'capture');
        return {referenceId: row.reportId, context: {actorId: row.actorId, scope}, meaningful: false,
          ...(Object.hasOwn(row, 'assessment') ? {assessment: null} : {})};
      }
      const f = fact(row.reportId);
      requireValue(row.actorId === f.context.actorId && row.seq === f.report.seq && row.workId === f.step.id, 'SOURCE_BINDING_MISMATCH');
      return {referenceId: row.reportId, context: f.context, meaningful: f.assessment !== undefined && f.assessment !== null,
        ...(Object.hasOwn(row, 'assessment') ? {assessment: f.assessment} : {}), classification: f.classification};
    },
  });
  return {
    initialize: checkpoint.initialize,
    async drain(options) {diagnostic = await consumer.drain(store.id, options); return structuredClone(diagnostic);},
    async retryHeldOriginal(reportId, options) {diagnostic = await consumer.retryHeldOriginal(store.id, reportId, options); return structuredClone(diagnostic);},
    diagnostic: () => structuredClone(diagnostic),
    async retrieveForClaim({messageId, viewer}) {
      const step = store.messageRow(messageId), actorId = viewer?.seatId || (viewer?.staffmor === true ? 'staffmor' : null);
      requireValue(step && actorId, 'AUTHENTICATED_VIEWER_REQUIRED');
      const context = {actorId, scope: scopeForLearning(store, step.channel_id)};
      return runtime(context, step.channel_id, () => viewer).retrieve(context, messageId);
    },
    forReviewer({scope, channelId, viewer}) {
      const actorId = viewer?.seatId || viewer?.member?.id || (viewer?.staffmor === true ? 'staffmor' : null);
      requireValue(actorId, 'AUTHENTICATED_VIEWER_REQUIRED');
      return {context: {actorId, scope}, core: runtime({actorId, scope}, channelId, () => viewer)};
    },
  };
}
