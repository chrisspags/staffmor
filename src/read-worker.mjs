import { parentPort, workerData } from 'node:worker_threads';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { OrgStore, compileOnce } from './store.mjs';
import { groupChatView } from './team-groups.mjs';
import { teamHolds } from './team-holds.mjs';
import { pendingSetupRequests } from './setup-original-request.mjs';
import { startersFor } from './starters.mjs';

const delayMs = Math.max(0, Math.floor(Number(workerData && workerData.delayMs) || 0));
const stores = new Map();
let readCount = 0;

function storeFor(orgId, file) {
  let store = stores.get(orgId);
  if (store) return store;
  const db = new DatabaseSync(file, { readOnly: true });
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -4096; PRAGMA query_only = ON;');
  store = new OrgStore(compileOnce(db, 192), orgId, () => new Date(), { init: false, dataDir: path.dirname(path.dirname(file)) });
  store.files = null;
  stores.set(orgId, store);
  return store;
}

function labSlowRead(store, ms) {
  const until = performance.now() + ms;
  const q = store.db.prepare('SELECT sum(length(text)) AS s FROM messages');
  let rounds = 0;
  while (performance.now() < until) { q.get(); rounds++; }
  return { heldMs: ms, rounds };
}

function applyState(store, s) {
  if (!s) return;
  store.bootAt = s.bootAt;
  store.entitlement = s.entitlement;
  if (Number.isFinite(s.nowMs)) store.clock = () => new Date(s.nowMs);
  if (s.presence) store.presence = new Map(s.presence);
  if (s.activity) store.activity = new Map(s.activity);
  if (s.availability) store.availability = new Map(s.availability);
  if (s.conversationActivity) store.conversationActivity = new Map(s.conversationActivity);
  if (s.sessions) store.sessions = new Map(s.sessions);
  if (s.existingActorObservations) store.existingActorObservations = new Map(s.existingActorObservations);
  if (s.activityTurns) store.activityTurns = new Map(s.activityTurns);
  if (Number.isFinite(s.sessionGeneration)) store.sessionGeneration = s.sessionGeneration;
  if (Number.isFinite(s.liveRevision)) store.liveRevision = s.liveRevision;
  if (s.changeEpoch) store.changeEpoch = s.changeEpoch;
}

let gate = Promise.resolve();
if (delayMs) gate = new Promise((r) => setTimeout(r, delayMs));
gate.then(() => parentPort.postMessage({ type: 'ready' }));

parentPort.on('message', async (msg) => {
  await gate;
  const { id, orgId, file, method, args, state } = msg;
  if (msg.type === 'warm') {
    try {
      storeFor(orgId, file);
      parentPort.postMessage({ id, ok: true, warm: true, workerMs: 0 });
    } catch (e) {
      parentPort.postMessage({ id, ok: false, error: { message: String((e && e.message) || e), code: e && e.code, status: e && e.status } });
    }
    return;
  }
  const started = performance.now();
  try {
    const store = storeFor(orgId, file);
    applyState(store, state);
    const watch = new Map();
    store.db.watch = watch;
    let value;
    try {
      value = method === '__labSlowRead'
        ? labSlowRead(store, args[0])
        : method === 'groupChats'
          ? groupChatView(store)
          : method === 'teamHolds'
            ? teamHolds(store, args[0])
            : method === 'homeBundle'
              ? { ...store.homeView(), originalRequests: args[0]?.fromOwner ? pendingSetupRequests(store, store.ownerMember().id) : [], starters: startersFor(store.snapshot({ totals: false })) }
              : store[method](...args);
    } finally {
      if (store.db.watch === watch) store.db.watch = null;
      if (++readCount % 200 === 0) {
        try { store.db.exec('PRAGMA shrink_memory;'); } catch {}
      }
    }
    parentPort.postMessage({ id, ok: true, value: value === undefined ? null : value, watch: [...watch].map(([sql, w]) => [sql, { ms: w.ms, runs: w.runs }]), workerMs: performance.now() - started });
  } catch (e) {
    parentPort.postMessage({ id, ok: false, error: { message: String((e && e.message) || e), code: e && e.code, status: e && e.status } });
  }
});
