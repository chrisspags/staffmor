import { requireValue, id, scope, digest } from './learning-policy.mjs';
import { normalizeAssessment, proposalFor } from './learning-closeout.mjs';

export const CHECKPOINT_NAMESPACE = 'staffmor.completion-learning.v1';
export const HELD_SOURCE_CODES = Object.freeze(['UNSUPPORTED_FIELD', 'INVALID_CLOSEOUT', 'SOURCE_CLOSEOUT_INVALID',
  'PRIVATE_TO_TEAM_REFUSED', 'PRIVATE_SCOPE_BINDING_REQUIRED']);
const checkpoint = (value, orgId) => {
  requireValue(value?.namespace === CHECKPOINT_NAMESPACE && value.orgId === orgId &&
    Number.isSafeInteger(value.floor) && value.floor >= 0 && Number.isSafeInteger(value.after) && value.after >= value.floor &&
    Number.isSafeInteger(value.revision) && value.revision >= 0, 'CHECKPOINT_NOT_READY');
  return structuredClone(value);
};
const safeCode = error => typeof error?.code === 'string' && /^[A-Z_]{1,80}$/.test(error.code) ? error.code : 'LEARNING_HELD';

export class CompletionLearningConsumer {
  constructor({ core, loadCheckpoint, readPage, resolveCompletion, compareAndSaveCheckpoint,
    holdAndSaveCheckpoint, loadHeldOriginal, completeHeldOriginal }) {
    requireValue(typeof core?.capture === 'function' && typeof core?.propose === 'function', 'LEARNING_CORE_REQUIRED');
    for (const port of [loadCheckpoint, readPage, resolveCompletion, compareAndSaveCheckpoint]) requireValue(typeof port === 'function', 'MISSING_HOST_PORT');
    for (const port of [holdAndSaveCheckpoint, loadHeldOriginal, completeHeldOriginal]) requireValue(port === undefined || typeof port === 'function', 'INVALID_HOST_PORT');
    Object.assign(this, { core, loadCheckpoint, readPage, resolveCompletion, compareAndSaveCheckpoint,
      holdAndSaveCheckpoint, loadHeldOriginal, completeHeldOriginal });
    this.running = false;
  }
  async prepare(row, orgId) {
    requireValue(['nonterminal', 'terminal', 'invalid-closeout'].includes(row.disposition), 'SOURCE_NOT_VERIFIED');
    if (row.disposition === 'nonterminal') return {capture: false};
    if (row.disposition === 'invalid-closeout') return {hold: 'SOURCE_CLOSEOUT_INVALID'};
    requireValue(['done', 'failed'].includes(row.state), 'NONTERMINAL_SOURCE');
    try {
      const resolved = await this.resolveCompletion(structuredClone(row));
      requireValue(resolved?.referenceId === row.reportId && resolved.context?.actorId === row.actorId &&
        scope(resolved.context.scope).orgId === orgId && typeof resolved.meaningful === 'boolean', 'SOURCE_BINDING_MISMATCH');
      if (Object.hasOwn(row, 'assessment')) requireValue(Object.hasOwn(resolved, 'assessment') &&
        (row.assessment === undefined ? resolved.assessment === undefined : resolved.assessment !== undefined && digest(row.assessment) === digest(resolved.assessment)), 'ASSESSMENT_CHANGED');
      const lesson = normalizeAssessment(resolved.assessment);
      if (!resolved.meaningful) requireValue(lesson === undefined || lesson === null, 'MEANINGFUL_ASSESSMENT_REQUIRED');
      return {capture: resolved.meaningful, resolved, lesson};
    } catch (error) {
      if (HELD_SOURCE_CODES.includes(error?.code)) return {hold: error.code};
      throw error;
    }
  }
  async capturePrepared(row, prepared, counts) {
    if (!prepared.capture) return;
    await this.core.capture(prepared.resolved.context, row.reportId);
    counts.captured++;
    if (prepared.lesson !== undefined && prepared.lesson !== null) {
      await this.core.propose(prepared.resolved.context, proposalFor(prepared.lesson, row.reportId, prepared.resolved.classification));
      counts.proposed++;
    }
  }
  async drain(orgId, { signal } = {}) {
    if (this.running) return { state: 'busy', promotion: false };
    this.running = true;
    let original = null, processed = 0, held = 0;
    const counts = {captured: 0, proposed: 0};
    try {
      id(orgId);
      original = checkpoint(await this.loadCheckpoint(orgId), orgId);
      if (signal?.aborted) return { state: 'paused', processed, ...counts, held, promotion: false };
      const rows = await this.readPage({ orgId, after: original.after, limit: 8 });
      requireValue(Array.isArray(rows) && rows.length <= 8, 'INVALID_BATCH');
      for (const row of rows) {
        if (signal?.aborted) return { state: 'paused', processed, ...counts, held, promotion: false };
        requireValue(row.orgId === orgId && Number.isSafeInteger(row.seq) && row.seq > original.after, 'FOREIGN_OR_STALE_SOURCE');
        id(row.reportId); id(row.channelId);
        const prepared = await this.prepare(row, orgId);
        const next = { ...original, after: row.seq, revision: original.revision + 1 };
        if (prepared.hold) {
          requireValue(typeof this.holdAndSaveCheckpoint === 'function', prepared.hold);
          requireValue(await this.holdAndSaveCheckpoint(original, next, row, prepared.hold) === true, 'HELD_CHECKPOINT_NOT_CONFIRMED');
          held++;
        } else {
          await this.capturePrepared(row, prepared, counts);
          requireValue(await this.compareAndSaveCheckpoint(original, next, row) === true, 'CHECKPOINT_NOT_CONFIRMED');
        }
        original = next;
        processed++;
      }
      return { state: 'drained', after: original.after, processed, ...counts, held, promotion: false };
    } catch (error) {
      return { state: 'held', code: safeCode(error), after: original?.after ?? null, processed, ...counts, held, promotion: false };
    } finally { this.running = false; }
  }
  async retryHeldOriginal(orgId, reportId, {signal} = {}) {
    if (this.running) return {state: 'busy', promotion: false};
    this.running = true;
    const counts = {captured: 0, proposed: 0};
    try {
      id(orgId); id(reportId);
      requireValue(typeof this.loadHeldOriginal === 'function' && typeof this.completeHeldOriginal === 'function', 'MISSING_HOST_PORT');
      const original = await this.loadHeldOriginal(orgId, reportId);
      if (original.receipt.state === 'resolved') return {state: 'resolved', ...counts, promotion: false};
      if (signal?.aborted) return {state: 'paused', ...counts, promotion: false};
      const prepared = await this.prepare(original.sourceRow, orgId);
      if (prepared.hold) return {state: 'held', code: prepared.hold, ...counts, promotion: false};
      if (prepared.capture) {
        const selected = scope(prepared.resolved.context.scope), privacy = original.receipt.privacy;
        requireValue(privacy.kind === 'team' ? selected.kind === 'team' : selected.kind === 'private' &&
          (!privacy.ownerId || selected.ownerId === privacy.ownerId), 'HELD_PRIVATE_SCOPE_REFUSED');
      }
      await this.capturePrepared(original.sourceRow, prepared, counts);
      requireValue(await this.completeHeldOriginal(original.receipt, original.sourceRow) === true, 'HELD_RESOLUTION_NOT_CONFIRMED');
      return {state: 'resolved', ...counts, promotion: false};
    } catch (error) {
      return {state: 'held', code: safeCode(error), ...counts, promotion: false};
    } finally { this.running = false; }
  }
}
