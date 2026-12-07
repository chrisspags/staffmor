import { Worker } from 'node:worker_threads';
import { InputError } from './validate.mjs';

export function readStateFor(store, method) {
  const base = { bootAt: store.bootAt, entitlement: store.entitlement || null, nowMs: store.clock ? store.clock().getTime() : Date.now() };
  if (method !== 'messages' && method !== 'overview' && method !== 'priorities') return base;
  return { ...base, presence: [...store.presence], activity: [...store.activity], availability: [...store.availability], conversationActivity: [...store.conversationActivity], sessions: [...store.sessions], existingActorObservations: [...store.existingActorObservations], activityTurns: [...store.activityTurns], sessionGeneration: store.sessionGeneration, liveRevision: store.liveRevision, changeEpoch: store.changeEpoch };
}

export function createReadPool({ orgFile, size = 2, workerUrl, delayMs = Number(process.env.STAFFMOR_LAB_WORKER_DELAY_MS) || 0 }) {
  const workers = [];
  let nextId = 1;
  let warned = false;
  let closing = false;
  const readyWaiters = [];
  const warmPromises = new Map();
  const warn = (why) => {
    if (warned) return;
    warned = true;
    console.error('[staffmor] read pool unavailable (' + why + '); reads run on the request thread until restart');
  };
  const poolDown = () => Object.assign(new Error('read pool unavailable'), { code: 'READ_POOL_DOWN' });

  function spawn() {
    const w = { worker: null, busy: false, pending: new Map(), dead: false, ready: false, warmed: new Set() };
    try {
      w.worker = new Worker(workerUrl, { type: 'module', workerData: { delayMs } });
    } catch (e) {
      w.dead = true;
      warn(e.message);
      return w;
    }
    w.worker.on('message', (msg) => {
      if (msg && msg.type === 'ready') {
        w.ready = true;
        if (workers.every((x) => x.dead || x.ready)) for (const r of readyWaiters.splice(0)) r();
        return;
      }
      const p = w.pending.get(msg.id);
      if (!p) return;
      w.pending.delete(msg.id);
      w.busy = w.pending.size > 0;
      if (msg.warm) w.warmed.add(p.orgId);
      if (msg.ok) p.resolve({ value: msg.value, watch: msg.watch || [], workerMs: msg.workerMs || 0 });
      else p.reject(Object.assign(new InputError(msg.error.message || 'That read failed.', { status: msg.error.status || 500, code: msg.error.code || 'READ_FAILED' }), { fromPool: true }));
    });
    const die = (why) => {
      if (w.dead) return;
      w.dead = true;
      if (!closing) warn(why);
      for (const p of w.pending.values()) p.reject(poolDown());
      w.pending.clear();
      if (workers.every((x) => x.dead || x.ready)) for (const r of readyWaiters.splice(0)) r();
    };
    w.worker.on('error', (e) => die(e.message));
    w.worker.on('exit', (code) => { if (code !== 0) die('worker exited ' + code); });
    return w;
  }

  for (let i = 0; i < size; i++) workers.push(spawn());

  const whenReady = () => (workers.every((w) => w.dead || w.ready)
    ? Promise.resolve()
    : new Promise((r) => readyWaiters.push(r)));

  function send(w, fields) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      w.pending.set(id, { resolve, reject, orgId: fields.orgId });
      w.busy = true;
      try {
        w.worker.postMessage({ id, ...fields });
      } catch (e) {
        w.pending.delete(id);
        reject(poolDown());
      }
    });
  }

  function warm(orgId) {
    if (warmPromises.has(orgId)) return warmPromises.get(orgId);
    const p = (async () => {
      await whenReady();
      const file = orgFile(orgId);
      let ok = false;
      await Promise.all(workers.map(async (w) => {
        if (w.dead || !w.ready || w.warmed.has(orgId)) { if (w.warmed.has(orgId)) ok = true; return; }
        try { await send(w, { type: 'warm', orgId, file }); ok = true; } catch {   }
      }));
      if (!ok) warmPromises.delete(orgId);
      return ok;
    })();
    warmPromises.set(orgId, p);
    return p;
  }

  return {
    hasWarmed(orgId) {
      return workers.some((w) => !w.dead && w.ready && w.warmed.has(orgId));
    },
    warm,
    async read(orgId, method, args, state = null, { wait = false } = {}) {
      const file = orgFile(orgId);
      if (!this.hasWarmed(orgId)) await warm(orgId);
      let best = null;
      for (const w of workers) {
        if (w.dead || !w.ready || !w.warmed.has(orgId)) continue;
        if (!best || w.pending.size < best.pending.size) best = w;
      }
      if (!best) throw poolDown();
      return send(best, { orgId, file, method, args, state });
    },
    async close() {
      closing = true;
      await Promise.all(workers.map(async (w) => {
        if (w.dead || !w.worker) return;
        try { await w.worker.terminate(); } catch {   }
      }));
    },
  };
}
