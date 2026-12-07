import { spawn } from 'node:child_process';
import readline from 'node:readline';

export function openAppServer({ command, args = [], env = process.env, cwd, onNotification = () => {}, onServerRequest = null, requestTimeoutMs = 20000 } = {}) {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], env, cwd });
  const pending = new Map();
  const serverRequests = new Set();
  let next = 1;
  let closed = false;
  let launchFailed = null;
  child.on('error', (e) => {
    closed = true;
    launchFailed = e;
    for (const p of pending.values()) p.reject(Object.assign(new Error('The app server could not start: ' + e.message), { code: 'LAUNCH_FAILED' }));
    pending.clear();
  });
  child.stdin.on('error', () => {});
  const send = (msg) => {
    if (!closed) child.stdin.write(JSON.stringify(msg) + '\n');
  };
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.id != null && !msg.method) {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.error) p.reject(Object.assign(new Error(msg.error.message || 'The app server refused the request.'), { code: msg.error.code, data: msg.error.data }));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method && msg.id != null) {
      serverRequests.add(String(msg.id));
      Promise.resolve(onServerRequest ? onServerRequest(msg) : null).then((result) =>
        send(result ? { id: msg.id, result } : { id: msg.id, error: { code: -32000, message: 'This client does not answer that request.' } }),
      ).finally(()=>serverRequests.delete(String(msg.id)));
      return;
    }
    if (msg.method) onNotification(msg);
  });
  child.on('exit', () => {
    closed = true;
    for (const p of pending.values()) p.reject(Object.assign(new Error('The app server closed before answering.'), { code: 'CLOSED', uncertain: !launchFailed }));
    pending.clear();
  });
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      if (closed) return reject(Object.assign(new Error(launchFailed ? 'The app server could not start: ' + launchFailed.message : 'The app server is not running.'), { code: launchFailed ? 'LAUNCH_FAILED' : 'CLOSED' }));
      const id = next++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Object.assign(new Error(method + ' got no answer.'), { code: 'TIMEOUT', uncertain: true }));
      }, requestTimeoutMs);
      pending.set(id, { resolve: (v) => (clearTimeout(timer), resolve(v)), reject: (e) => (clearTimeout(timer), reject(e)) });
      send({ id, method, params });
    });
  return {
    child,
    request,
    isClosed: () => closed,
    pendingCount: () => pending.size,
    observeTransport(){return {complete:true,threadDomain:'owned-client',closed,pid:child.pid||null,pendingRequests:[...pending.keys()].map(String),serverRequests:[...serverRequests]};},
    async initialize(clientInfo = { name: 'staffmor_connector', title: 'Staffmor', version: '0.1.0' }) {
      const r = await request('initialize', { clientInfo, capabilities: { experimentalApi: true } });
      send({ method: 'initialized' });
      return r;
    },
    close() {
      closed = true;
      child.kill();
    },
  };
}

const readThread = async (server, threadId) => (await server.request('thread/read', { threadId, includeTurns: true })).thread;

const runningTurn = (thread) => ((thread && thread.turns) || []).filter((t) => t.status === 'inProgress').at(-1) || null;
const landedIn = (thread, clientUserMessageId) => {
  for (const turn of (thread && thread.turns) || []) for (const item of turn.items || []) if (item.type === 'userMessage' && item.clientId === clientUserMessageId) return turn.id;
  return null;
};

function steerRefusal(e) {
  const info = e && e.data && typeof e.data === 'object' ? e.data.codexErrorInfo || e.data : null;
  if (info && typeof info === 'object' && info.activeTurnNotSteerable) return 'not-steerable';
  const m = String((e && e.message) || '');
  if (/cannot steer a (review|compact) turn/i.test(m)) return 'not-steerable';
  if (/no active turn to steer|expected active turn id/i.test(m)) return 'race';
  return null;
}

export async function deliverToThread(server, { threadId, text, clientUserMessageId, images = [], startOptions = {}, check = null, beforeSteer = null, beforeInput = null }) {
  if (typeof clientUserMessageId !== 'string' || !clientUserMessageId) throw new TypeError('deliverToThread needs a nonempty clientUserMessageId.');
  if(!Array.isArray(images)||images.length>4||images.some(p=>typeof p!=='string'||!p.startsWith('/')))throw new TypeError('Use verified private image paths.');
  const input = [{ type: 'text', text },...images.map(path=>({type:'localImage',path}))];
  let thread;
  try {
    thread = await readThread(server, threadId);
  } catch (e) {
    return { outcome: 'unavailable', error: e.message, ...(e.code != null ? { code: e.code } : {}), sendState: 'not-sent', stage: 'first-read' };
  }
  const refusedNow = check ? check(thread) : null;
  if (refusedNow) return { outcome: 'unavailable', error: refusedNow, sendState: 'not-sent', stage: 'check' };
  let raced = null;
  for (let attempt = 0; ; attempt++) {
    const status = (thread && thread.status) || {};
    const running = runningTurn(thread);
    let tried;
    try {
      if (status.type === 'active' && running) {
        tried = { kind: 'steer', turnId: running.id };
        if (beforeSteer) await beforeSteer({ threadId, turnId: running.id });
        if(beforeInput)beforeInput();
        const r = await server.request('turn/steer', { threadId, expectedTurnId: running.id, input, clientUserMessageId });
        return { outcome: 'steered', turnId: r.turnId, waitingOnApproval: (status.activeFlags || []).includes('waitingOnApproval'), sendState: 'landed', stage: 'steer', ...(raced ? { raced } : {}) };
      }
      if (status.type === 'idle' && thread.canAcceptDirectInput === true) {
        tried = { kind: 'start' };
        if(beforeInput)beforeInput();
        const r = await server.request('turn/start', { ...startOptions, threadId, input, clientUserMessageId });
        return { outcome: 'started', turnId: r.turn.id, sendState: 'landed', stage: 'start', ...(raced ? { raced } : {}) };
      }
      return { outcome: 'unavailable', status: status.type || null, sendState: 'not-sent', stage: 'not-accepting' };
    } catch (e) {
      const sent = { sendState: 'possibly-sent', stage: tried.kind };
      if (e.uncertain) return { outcome: 'uncertain', error: e.message, ...sent };
      let after;
      try {
        after = await readThread(server, threadId);
      } catch {
        return { outcome: 'uncertain', error: e.message, ...sent };
      }
      const landed = landedIn(after, clientUserMessageId);
      if (landed) return { outcome: 'reconciled', turnId: landed, error: e.message, sendState: 'landed', stage: tried.kind };
      const refusal = tried.kind === 'steer' ? steerRefusal(e) : null;
      const refusedAfter = check ? check(after) : null;
      if (refusedAfter) return refusal ? { outcome: 'unavailable', error: refusedAfter, sendState: 'not-sent', stage: tried.kind } : { outcome: 'uncertain', error: refusedAfter, ...sent };
      if (refusal === 'not-steerable') return { outcome: 'not-steerable', error: e.message, sendState: 'not-sent', stage: tried.kind };
      const now = runningTurn(after);
      const isRace = refusal === 'race' && (!now || now.id !== tried.turnId);
      if (!isRace) return { outcome: 'uncertain', error: e.message, ...sent };
      if (attempt >= 1) return { outcome: 'failed', error: e.message, sendState: 'not-sent', stage: tried.kind };
      raced = { refusal: e.message, endedTurnId: tried.turnId, reread: { status: (after && after.status && after.status.type) || null, runningTurnId: now ? now.id : null } };
      thread = after;
    }
  }
}

export async function findDelivered(server, { threadId, clientUserMessageId }) {
  if (typeof clientUserMessageId !== 'string' || !clientUserMessageId) throw new TypeError('findDelivered needs the nonempty clientUserMessageId the delivery was sent with.');
  const thread = await readThread(server, threadId);
  for (const turn of thread.turns || []) {
    for (const item of turn.items || []) if (item.type === 'userMessage' && item.clientId === clientUserMessageId) return { landed: true, turnId: turn.id };
  }
  return { landed: false };
}
