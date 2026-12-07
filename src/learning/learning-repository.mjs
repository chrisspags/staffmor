import { LearningError, requireValue } from './learning-policy.mjs';

export const emptyLearningState = () => ({ format: 1, revision: 0, evidence: {}, candidates: {}, evaluations: {}, versions: {},
  active: {}, commands: {}, retrievals: {}, applications: {}, audit: [] });

export class LearningRepository {
  constructor({ load, compareAndSave }) {
    requireValue(typeof load === 'function' && typeof compareAndSave === 'function', 'DURABLE_STORE_REQUIRED');
    this.load = load; this.compareAndSave = compareAndSave; this.tail = Promise.resolve();
  }
  async snapshot(access) {
    requireValue(typeof access?.fence === 'string' && access.fence.length > 0, 'NOT_AUTHORIZED');
    const original = await this.load(access), state = original ?? emptyLearningState();
    requireValue(state.format === 1 && Number.isSafeInteger(state.revision) && state.revision >= 0 &&
      ['evidence', 'candidates', 'evaluations', 'versions', 'active', 'commands', 'retrievals', 'applications'].every(k => state[k] && typeof state[k] === 'object' && !Array.isArray(state[k])) && Array.isArray(state.audit), 'INVALID_LEARNING_STATE');
    return { expected: original ? state.revision : null, state: structuredClone(state) };
  }
  async read(access, callback) { return structuredClone(callback((await this.snapshot(access)).state)); }
  transact(access, callback) {
    const run = this.tail.then(async () => {
      const { expected, state } = await this.snapshot(access), before = JSON.stringify(state);
      const result = callback(state);
      if (typeof result?.then === 'function') throw new LearningError('ASYNC_TRANSACTION');
      if (JSON.stringify(state) !== before) {
        state.revision++;
        requireValue(await this.compareAndSave(expected, state, access) === true, 'COMMIT_NOT_CONFIRMED');
      }
      return structuredClone(result);
    });
    this.tail = run.catch(() => {}); return run;
  }
}
