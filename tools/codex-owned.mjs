#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { openAppServer, deliverToThread } from './codex-app-server.mjs';
import { createExecBinaryWatcher } from './exec-binary-watch.mjs';
import { CONVERSATION_GUIDANCE_VERSION, conversationGuidanceItem } from '../src/conversation-guidance.mjs';
import {readRegistry,writeRegistry} from './owned-registry.mjs';
import {OwnedContextRuntime,invalidateOwnedJournal} from './owned-context-runtime.mjs';
import {contextDigest} from '../src/owned-context-authority.mjs';
export {readRegistry} from './owned-registry.mjs';

export const DEFAULT_CODEX = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';
export const NAME_PREFIX = 'Staffmor · ';
export const isStaffmorName = (name) => typeof name === 'string' && name.startsWith(NAME_PREFIX);
const NOT_OWNED = 'That session is not named as a Staffmor session; nothing was sent.';
const STOPPED = 'That seat\'s Staffmor session is stopped; nothing was sent.';
const isArchivedRefusal = (e, threadId) => Boolean(e && typeof e.message === 'string' && e.message.includes(threadId) && /\bis archived\b/.test(e.message));
const isArchivedPath = (file) => typeof file === 'string' && file.split(path.sep).includes('archived_sessions');
export const isClosedServerError = (e) => Boolean(e && (e.code === 'CLOSED' || /the app server (closed before answering|is not running)/i.test(String(e.message || ''))));
const SEAT = /^(seat_[a-z2-7]{20}|staffmor)$/;

async function interruptAndWait(server, threadId, turnId, timeoutMs = 30000) {
  await server.request('turn/interrupt', { threadId, turnId });
  const end = Date.now() + timeoutMs;
  for (;;) {
    const { thread } = await server.request('thread/read', { threadId, includeTurns: true });
    const still = (thread.turns || []).some((t) => t.id === turnId && t.status === 'inProgress') || (thread.status && thread.status.type) === 'active';
    if (!still) return;
    if (Date.now() > end) throw new Error('the interrupted turn did not end in time');
    await new Promise((r) => setTimeout(r, 100));
  }
}

export async function createSession({ registry, seat, name, cwd, codex = DEFAULT_CODEX, sandbox = 'workspace-write', network = false, instructions = null, writableRoots = [], server: given = null, open = openAppServer }) {
  if (!SEAT.test(String(seat))) throw new Error('--seat must be the office seat id (seat_…) or "staffmor".');
  if (!name || String(name).length > 80) throw new Error('--name must be the agent\'s name (80 characters at most).');
  if (!['workspace-write', 'read-only'].includes(sandbox)) throw new Error('--sandbox must be workspace-write or read-only.');
  if (!cwd || !fs.statSync(cwd).isDirectory()) throw new Error('--cwd must be the agent\'s working folder.');
  const roots = checkWritableRoots(writableRoots, sandbox);
  const reg = readRegistry(registry);
  if (reg.sessions[seat]) throw new Error('That seat already has a Staffmor session (' + reg.sessions[seat].threadId + '). Remove it from the registry first to make a new one.');
  if (reg.creations?.[seat]) throw Object.assign(new Error('This seat has an unfinished session-creation receipt. Check its original thread before creating another; nothing was started.'), { code: 'CREATION_HELD' });
  const attempt = { id: randomUUID(), seat, name, cwd: path.resolve(cwd), sandbox, network: Boolean(network), writableRoots: roots, status: 'pending', phase: 'start', threadId: null, startedAt: new Date().toISOString() };
  const saveAttempt = (patch) => {
    Object.assign(attempt, patch);
    const current = readRegistry(registry);
    current.creations = { ...(current.creations || {}), [seat]: attempt };
    writeRegistry(registry, current);
  };
  saveAttempt({});
  let server;
  try {
    server = given || open({ command: codex, args: ['app-server'], cwd });
    if (!given) await server.initialize({ name: 'staffmor_connector', title: 'Staffmor', version: '0.1.0' });
    const { thread } = await server.request('thread/start', {
      cwd: path.resolve(cwd), approvalPolicy: 'never', sandbox, serviceName: 'staffmor',
      ...(instructions ? { developerInstructions: fs.readFileSync(instructions, 'utf8') } : {}),
    });
    if (!thread?.id) throw Object.assign(new Error('The provider did not return the new thread identity.'), { uncertain: true });
    saveAttempt({ threadId: thread.id, phase: 'name' });
    await server.request('thread/name/set', { threadId: thread.id, name: NAME_PREFIX + name });
    saveAttempt({ phase: 'save' });
    await server.request('thread/inject_items', { threadId: thread.id, items: [setupNote(name), conversationGuidanceItem()] });
    saveAttempt({ phase: 'verify' });
    if (!given) server.close();
    const check = open({ command: codex, args: ['app-server'], cwd });
    try {
      await check.initialize({ name: 'staffmor_connector', title: 'Staffmor', version: '0.1.0' });
      const found = await check.request('thread/resume', { threadId: thread.id, excludeTurns: true });
      if (found?.thread?.id !== thread.id || found.thread.name !== NAME_PREFIX + name) throw new Error('The new saved session did not retain its exact Staffmor identity.');
    } finally { check.close(); }
    const policy = sandbox === 'workspace-write' ? { type: 'workspaceWrite', networkAccess: Boolean(network), ...(roots.length ? { writableRoots: roots } : {}) } : { type: 'readOnly', networkAccess: Boolean(network) };
    const entry = { conversationGuidanceVersion: CONVERSATION_GUIDANCE_VERSION, threadId: thread.id, name, cwd: path.resolve(cwd), sandbox, network: Boolean(network), writableRoots: roots, policy, createdAt: new Date().toISOString() };
    const current = readRegistry(registry);
    if (current.sessions[seat]) throw new Error('Another writer registered this seat during creation; held for readback.');
    current.sessions[seat] = entry;
    delete current.creations[seat];
    writeRegistry(registry, current);
    return entry;
  } catch (error) {
    const notStarted = !attempt.threadId && !error.uncertain && (error.code === 'LAUNCH_FAILED' || (typeof error.code === 'number' && attempt.phase === 'start'));
    if (notStarted) {
      const current = readRegistry(registry); delete current.creations[seat]; writeRegistry(registry, current);
    } else saveAttempt({ status: 'uncertain', errorCode: String(error.code || 'UNKNOWN'), observedAt: new Date().toISOString() });
    throw error;
  } finally { if (!given) server?.close(); }
}

function setupNote(name) {
  return { type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'Staffmor made this session for ' + name + '. Messages from the office arrive here; answer them in the office.' }] };
}

function checkWritableRoots(list, sandbox) {
  const roots = [];
  for (const dir of list || []) {
    if (sandbox !== 'workspace-write') throw new Error('--writable-root needs --sandbox workspace-write.');
    if (typeof dir !== 'string' || !path.isAbsolute(dir)) throw new Error('--writable-root must be a full path: ' + dir);
    const full = path.resolve(dir);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) throw new Error('--writable-root must be an existing folder: ' + full);
    if (full === path.parse(full).root || full === os.homedir()) throw new Error('--writable-root ' + full + ' is the whole disk or home folder; name the folders the agent writes to.');
    if (!roots.includes(full)) roots.push(full);
  }
  return roots;
}

export function requestStop(registry, seat) {
  const reg = readRegistry(registry);
  const s = reg.sessions[seat];
  if (!s) throw new Error('That seat has no Staffmor session in this registry.');
  if (!s.stop) {
    s.stop = { requestedAt: new Date().toISOString() };
    invalidateOwnedJournal(s);
    writeRegistry(registry, reg);
  }
  return s;
}
export function stopConfirmed(stateFile, seat, entry) {
  let st;
  try {
    st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {
    return null;
  }
  const c = st && st.ownedStops ? st.ownedStops[seat] : null;
  return c && entry && entry.stop && c.threadId === entry.threadId && c.requestedAt === entry.stop.requestedAt ? c : null;
}
export function removeSession(registry, seat, stateFile) {
  const reg = readRegistry(registry);
  const s = reg.sessions[seat];
  if (!s) throw new Error('That seat has no Staffmor session in this registry.');
  if (!stopConfirmed(stateFile, seat, s)) throw new Error('Stop it first (codex-owned.mjs stop): the connector has not confirmed that this session is stopped.');
  if(s.contextJournal)throw Object.assign(new Error('Keep the original context journal and session identity. Complete process/effect reconciliation and supported replacement are unavailable; context replacement remains disabled.'),{code:'OWNED_CONTEXT_REPLACEMENT_DISABLED'});
  delete reg.sessions[seat];
  writeRegistry(registry, reg);
  return s;
}

export class StaffmorCodex {
  constructor({
    registry,
    codex = DEFAULT_CODEX,
    log = () => {},
    requestTimeoutMs = 30000,
    open = openAppServer,
    contextStore = null,
    contextRead = null,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    watchBinary = true,
    binaryCheckMs = 30000,
    binaryConfirmChecks = 2,
    binaryMinConfirmMs = 5000,
    binaryStatFn = undefined,
    binaryIsExecutableFn = undefined,
    binaryNow = Date.now,
    maxServerRebinds = 1,
  } = {}) {
    this.registryFile = registry;
    this.contextRead = contextRead;
    this.contextRuntime = contextStore ? new OwnedContextRuntime({registry,store:contextStore}) : null;
    this.contextBindings = new Map(Object.entries(registry?readRegistry(registry).sessions:{}).filter(([,s])=>s.contextJournal).map(([seat,s])=>[seat,{threadId:s.threadId,generation:s.contextJournal.generation}]));
    this.codex = codex;
    this.log = log;
    this.requestTimeoutMs = requestTimeoutMs;
    this.open = open;
    this.sleep = sleep;
    this.server = null;
    this.ready = null;
    this.loaded = new Set();
    this.guidanceFlights = new Map();
    this.turns = new Map();
    this.threadState = new Map();
    this.listeners = new Set();
    this.inFlight = 0;
    this.watchBinary = watchBinary;
    this.binaryCheckMs = binaryCheckMs;
    this.binaryConfirmChecks = binaryConfirmChecks;
    this.binaryMinConfirmMs = binaryMinConfirmMs;
    this.binaryStatFn = binaryStatFn;
    this.binaryIsExecutableFn = binaryIsExecutableFn;
    this.binaryNow = binaryNow;
    this.maxServerRebinds = maxServerRebinds;
    this.codexWatcher = null;
    this.binaryWatchTimer = null;
    this.pendingBinaryRecycle = false;
    this.binaryDriftLogged = false;
  }

  hasActiveTurn() {
    return [...this.threadState.values()].some((st) => st && st.activeTurnId);
  }
  isServerBusy() {
    if (!this.server) return false;
    if (this.inFlight > 0 || this.guidanceFlights.size > 0) return true;
    if (this.hasActiveTurn()) return true;
    if ((this.server.pendingCount?.() || 0) > 0) return true;
    return false;
  }
  async withInFlight(fn) {
    this.inFlight++;
    try {
      return await fn();
    } finally {
      this.inFlight = Math.max(0, this.inFlight - 1);
      this.maybeRecycleOnIdle();
    }
  }
  stopBinaryWatch() {
    if (this.binaryWatchTimer) { clearInterval(this.binaryWatchTimer); this.binaryWatchTimer = null; }
  }
  startBinaryWatch() {
    if (!this.watchBinary || !this.codexWatcher || !this.codexWatcher.boot) return;
    if (this.binaryWatchTimer || !(this.binaryCheckMs > 0)) return;
    this.binaryWatchTimer = setInterval(() => {
      try { this.checkBinaryDrift(); } catch {}
    }, this.binaryCheckMs);
    if (this.binaryWatchTimer.unref) this.binaryWatchTimer.unref();
  }
  checkBinaryDrift() {
    if (!this.watchBinary || !this.server || !this.codexWatcher) return { drifted: false, recycled: false };
    const st = this.codexWatcher.check();
    if (!st.shouldRecycle) {
      if (st.drifted && !this.binaryDriftLogged) {
        this.binaryDriftLogged = true;
        this.log('CODEX_BINARY_DRIFT', this.codex, 'changed on disk (' + st.reason + '); waiting for stable replacement');
      }
      return { ...st, recycled: false };
    }
    this.pendingBinaryRecycle = true;
    if (this.isServerBusy()) {
      if (!this.binaryDriftLogged) {
        this.binaryDriftLogged = true;
        this.log('CODEX_BINARY_DRIFT', this.codex, 'replaced on disk; deferring app-server recycle until active turns finish');
      }
      return { ...st, recycled: false, deferred: true };
    }
    this.log('CODEX_BINARY_RECYCLE', this.codex, 'replaced on disk; recycling idle Codex app-server so seats rebind on next delivery');
    this.close();
    return { ...st, recycled: true };
  }
  maybeRecycleOnIdle() {
    if (!this.server || this.isServerBusy()) return;
    if (this.pendingBinaryRecycle) {
      this.log('CODEX_BINARY_RECYCLE', this.codex, 'active turns finished; recycling Codex app-server onto live binary');
      this.close();
      return;
    }
    this.checkBinaryDrift();
  }
  resetDeadServer(server) {
    if (!server || this.server !== server) return false;
    this.stopBinaryWatch();
    this.server = null;
    this.ready = null;
    this.codexWatcher = null;
    this.pendingBinaryRecycle = false;
    this.binaryDriftLogged = false;
    this.loaded.clear();
    this.forgetLive();
    return true;
  }

  sessionFor(seat) {
    if (!this.registryFile) return null;
    const s = readRegistry(this.registryFile).sessions[seat];
    return s && typeof s.threadId === 'string' && s.threadId ? s : null;
  }
  sessions() {
    return this.registryFile ? Object.entries(readRegistry(this.registryFile).sessions).map(([seat, s]) => ({ seat, ...s })) : [];
  }
  onServerRequest(fn){this.serverRequestListeners??=new Set();this.serverRequestListeners.add(fn);return()=>this.serverRequestListeners.delete(fn);}
  onEvent(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  async start() {
    if (this.server && this.server.isClosed?.()) {
      this.resetDeadServer(this.server);
    }
    if (this.server && !this.isServerBusy()) {
      this.checkBinaryDrift();
    }
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const watcher = this.watchBinary
        ? createExecBinaryWatcher({
            execPath: this.codex,
            ...(this.binaryStatFn ? { statFn: this.binaryStatFn } : {}),
            ...(this.binaryIsExecutableFn ? { isExecutableFn: this.binaryIsExecutableFn } : {}),
            now: this.binaryNow,
            confirmChecks: this.binaryConfirmChecks,
            minConfirmMs: this.binaryMinConfirmMs,
          })
        : null;
      const server = this.open({
        command: this.codex,
        args: ['app-server'],
        requestTimeoutMs: this.requestTimeoutMs,
        onNotification: (m) => this.notice(m),
        onServerRequest: m => {this.unavailableApproval(m);return null;},
      });
      const onGone = () => {
        if (this.server === server) {
          this.resetDeadServer(server);
          this.log('the Codex app server stopped; it starts again on the next delivery');
        }
      };
      server.child.on('exit', onGone);
      server.child.on('error', onGone);
      this.server = server;
      this.codexWatcher = watcher;
      this.pendingBinaryRecycle = false;
      this.binaryDriftLogged = false;
      this.startBinaryWatch();
      await server.initialize({ name: 'staffmor_connector', title: 'Staffmor', version: '0.1.0' });
      return server;
    })();
    try {
      return await this.ready;
    } catch (e) {
      this.stopBinaryWatch();
      this.ready = null;
      this.server = null;
      this.codexWatcher = null;
      throw e;
    }
  }

  unavailableApproval(m) {
    if(!['item/commandExecution/requestApproval','item/fileChange/requestApproval'].includes(m?.method))return;
    const p=m.params,threadId=p?.threadId,turnId=p?.turnId;
    if(typeof threadId!=='string'||typeof turnId!=='string'||this.threadState.get(threadId)?.activeTurnId!==turnId)return;
    const safe={method:m.method,params:{threadId,turnId}};for(const f of this.serverRequestListeners||[])try{f(safe);}catch{};
    this.notice({method:'staffmor/approval-unavailable',params:{threadId,turnId}});
  }

  notice(m) {
    const p = m.params || {};
    if (m.method === 'turn/started' && p.turn) {
      this.turns.set(p.turn.id, { threadId: p.threadId, status: 'inProgress', error: null, at: Date.now() });
      this.threadState.set(p.threadId, { ...(this.threadState.get(p.threadId) || {}), activeTurnId: p.turn.id, status: 'active' });
    }
    if (m.method === 'turn/completed' && p.turn) {
      this.turns.set(p.turn.id, { threadId: p.threadId, status: p.turn.status, error: p.turn.error || null, at: Date.now() });
      const st = this.threadState.get(p.threadId) || {};
      if (st.activeTurnId === p.turn.id) this.threadState.set(p.threadId, { ...st, activeTurnId: null, status: 'idle', waitingOnApproval: false });
      this.maybeRecycleOnIdle();
    }
    if (m.method === 'thread/status/changed' && p.threadId && p.status) {
      const flags = p.status.activeFlags || [];
      this.threadState.set(p.threadId, { ...(this.threadState.get(p.threadId) || {}), status: p.status.type, waitingOnApproval: flags.includes('waitingOnApproval') });
    }
    if(m.method==='thread/status/changed'&&p.status?.activeFlags?.includes('waitingOnApproval')&&!p.turnId){const current=this.threadState.get(p.threadId)?.activeTurnId;if(current)m={method:m.method,params:{threadId:p.threadId,turnId:current,status:p.status}};}
    for (const fn of this.listeners) {
      try {
        fn(m);
      } catch {
      }
    }
  }

  async load(seat, { unarchive = false, serverRetry = 0 } = {}) {
    const s = this.sessionFor(seat);
    if (!s) throw Object.assign(new Error('This seat has no Staffmor session; nothing was sent.'), { code: 'NOT_OWNED' });
    if (!this.isServerBusy()) this.checkBinaryDrift();
    return this.withInFlight(async () => {
    const server = await this.start();
    if (!this.loaded.has(s.threadId)) {
      let r;
      try {
        r = await server.request('thread/resume', { threadId: s.threadId, excludeTurns: true });
      } catch (e) {
        if (isClosedServerError(e) && serverRetry < this.maxServerRebinds) {
          this.log('CODEX_REBIND', s.name, s.threadId + ': app-server closed during load; rebinding on a fresh app-server');
          this.resetDeadServer(server);
          await this.sleep(200);
          return await this.load(seat, { unarchive, serverRetry: serverRetry + 1 });
        }
        if (!unarchive || !isArchivedRefusal(e, s.threadId)) throw e;
        const { thread } = await server.request('thread/read', { threadId: s.threadId, includeTurns: false });
        if (!thread || thread.id !== s.threadId || !isStaffmorName(thread.name)) throw Object.assign(new Error(NOT_OWNED), { code: 'NOT_OWNED' });
        await server.request('thread/unarchive', { threadId: s.threadId });
        this.log('UNARCHIVED', s.name, s.threadId + ': its seat is in the office again, so its session is back in ChatGPT');
        r = await server.request('thread/resume', { threadId: s.threadId, excludeTurns: true });
      }
      if (!isStaffmorName(r && r.thread ? r.thread.name : null)) throw Object.assign(new Error(NOT_OWNED), { code: 'NOT_OWNED' });
      this.loaded.add(s.threadId);
      const type = r.thread && r.thread.status ? r.thread.status.type : null;
      if (type === 'idle' || type === 'active') this.notice({ method: 'staffmor/sessionLoaded', params: { threadId: s.threadId, status: type } });
    }
    if(!s.stop&&s.conversationGuidanceVersion!==CONVERSATION_GUIDANCE_VERSION){
      let flight=this.guidanceFlights.get(s.threadId);
      if(!flight){
        flight=(async()=>{
          const latest=this.sessionFor(seat);
          if(!latest||latest.threadId!==s.threadId||latest.stop)throw Object.assign(new Error(STOPPED),{code:'NOT_OWNED'});
          if(latest.conversationGuidanceVersion===CONVERSATION_GUIDANCE_VERSION)return;
          if(latest.conversationGuidanceApplication?.version===CONVERSATION_GUIDANCE_VERSION&&['pending','uncertain','refused'].includes(latest.conversationGuidanceApplication.state))return;
          const current=await server.request('thread/read',{threadId:s.threadId,includeTurns:false});
          if(!isStaffmorName(current?.thread?.name))throw Object.assign(new Error(NOT_OWNED),{code:'NOT_OWNED'});
          const prepared=readRegistry(this.registryFile),target=prepared.sessions[seat];
          if(!target||target.threadId!==s.threadId||target.stop)throw Object.assign(new Error(STOPPED),{code:'NOT_OWNED'});
          const attempt={version:CONVERSATION_GUIDANCE_VERSION,threadId:s.threadId,state:'pending',startedAt:new Date().toISOString()};
          target.conversationGuidanceApplication=attempt;writeRegistry(this.registryFile,prepared);
          try{await server.request('thread/inject_items',{threadId:s.threadId,items:[conversationGuidanceItem()]});}
          catch(error){
            const failed=readRegistry(this.registryFile),entry=failed.sessions[seat];
            if(entry?.threadId===s.threadId&&entry.conversationGuidanceApplication?.startedAt===attempt.startedAt){
              entry.conversationGuidanceApplication={...attempt,state:error.uncertain||['TIMEOUT','CLOSED'].includes(error.code)?'uncertain':'refused',errorCode:String(error.code||'UNKNOWN'),observedAt:new Date().toISOString()};writeRegistry(this.registryFile,failed);
            }
            throw error;
          }
          const reg=readRegistry(this.registryFile),entry=reg.sessions[seat];
          if(!entry||entry.threadId!==s.threadId||entry.stop)throw Object.assign(new Error(STOPPED),{code:'NOT_OWNED'});
          entry.conversationGuidanceVersion=CONVERSATION_GUIDANCE_VERSION;
          entry.conversationGuidanceApplication={...attempt,state:'applied',appliedAt:new Date().toISOString()};
          writeRegistry(this.registryFile,reg);
        })();
        this.guidanceFlights.set(s.threadId,flight);
      }
      try{await flight;}finally{if(this.guidanceFlights.get(s.threadId)===flight)this.guidanceFlights.delete(s.threadId);}
    }

    return { server, session: s };
    });
  }

  async observe(seat, { serverRetry = 0 } = {}) {
    const original=this.sessionFor(seat);
    if(!original||original.stop)return null;
    return this.withInFlight(async () => {
      const {server,session}=await this.load(seat);
      let res;
      try {
        res = await server.request('thread/read',{threadId:session.threadId,includeTurns:true});
      } catch (e) {
        if (isClosedServerError(e) && serverRetry < this.maxServerRebinds) {
          this.resetDeadServer(server);
          await this.sleep(200);
          return await this.observe(seat, { serverRetry: serverRetry + 1 });
        }
        throw e;
      }
      const {thread}=res;
      if(thread?.id!==original.threadId||!isStaffmorName(thread.name)||this.sessionFor(seat)?.threadId!==original.threadId)throw new Error('The current provider observation did not match its registered task.');
      const running=(thread.turns||[]).filter(t=>t.status==='inProgress');
      const state=thread.status?.type==='active'&&running.length?'active':thread.status?.type==='idle'&&!running.length&&thread.canAcceptDirectInput===true?'available':null;
      return state?{seatId:seat,provider:'codex',sessionId:thread.id,source:'thread-read',state,observedAt:new Date().toISOString(),...(state==='active'?{turnId:running.at(-1).id}:{acceptsDirectInput:true})}:null;
    });
  }

  async protectedPacket(seat,request={}) {
    const original=this.sessionFor(seat);
    if(!original||original.stop)throw Object.assign(new Error('Use the original registered owned session.'),{code:'OWNED_CONTEXT_UNBOUND'});
    const result=this.contextRuntime?await this.contextRuntime.protectedPacket(seat,request):this.contextRead?await this.contextRead(seat,request):null;
    if(!result||result.schema!=='staffmor.owned-protected-packet'||result.agentId!==seat||result.originalThreadId!==original.threadId||result.orgId!==result.protectedState?.scope.orgId||result.continuation?.enabled!==false||result.continuation?.eligible!==false||this.sessionFor(seat)?.threadId!==original.threadId)throw Object.assign(new Error('The current protected packet did not match its original runtime.'),{code:'OWNED_CONTEXT_UNBOUND'});
    return result;
  }
  async contextCheckpoint(seat) {
    if(!this.contextRuntime||!this.server)throw Object.assign(new Error('Bind the current OrgStore and already-observed owned runtime.'),{code:'OWNED_RUNTIME_NOT_OBSERVED'});
    const session=this.sessionFor(seat);
    if(!session||session.stop||!this.loaded.has(session.threadId))throw Object.assign(new Error('The original owned session is not currently loaded.'),{code:'OWNED_RUNTIME_NOT_OBSERVED'});
    const {thread}=await this.server.request('thread/read',{threadId:session.threadId,includeTurns:true});
    return this.contextRuntime.snapshot(seat,{thread,transport:this.server.observeTransport?.()});
  }

  async deliver(seat, input) {
    const s=this.sessionFor(seat);
    if(!s?.contextJournal)return this.deliverOriginal(seat,input);
    if(!this.contextRuntime)throw Object.assign(new Error('This journal requires its actual OrgStore binding.'),{code:'OWNED_AUTHORITY_UNAVAILABLE'});
    const binding=this.contextBindings.get(seat);
    if(!binding||binding.threadId!==s.threadId)throw Object.assign(new Error('This runtime has no original ownership-generation binding; reconnect through the owning operator.'),{code:'OWNED_WRITER_UNBOUND'});
    const a=this.contextRuntime.authority(seat,s.threadId);
    const admitted=this.contextRuntime.admit({seat,threadId:binding.threadId,generation:binding.generation,authorityVersion:a.version,actionId:input.clientUserMessageId,payload:input});
    if(!admitted.send)return admitted.receipt.state==='confirmed'?{...admitted.receipt.result,ownedInputReplayed:true}:{outcome:'uncertain',error:'The exact original owned input must be reconciled; nothing new was sent.',originalReceipt:admitted.receipt};
    const receipt=admitted.receipt;
    try{
      const out=await this.deliverOriginal(seat,input,()=>{
        const latest=this.sessionFor(seat),fresh=this.contextRuntime.authority(seat,s.threadId);
        if(latest?.contextJournal?.generation!==receipt.generation||fresh.version!==receipt.authorityVersion)throw Object.assign(new Error('The original owned input no longer has current generation/authority.'),{code:'OWNED_STALE_GENERATION'});
      });
      const state=['started','steered','reconciled'].includes(out.outcome)?'confirmed':['unavailable','not-steerable','failed'].includes(out.outcome)?'refused':'uncertain';
      this.contextRuntime.settle({seat,threadId:s.threadId,actionId:input.clientUserMessageId,digest:receipt.digest,state,result:out});return out;
    }catch(error){
      this.contextRuntime.settle({seat,threadId:s.threadId,actionId:input.clientUserMessageId,digest:receipt.digest,state:'uncertain',result:{code:String(error.code||'UNKNOWN')}});throw error;
    }
  }

  async deliverOriginal(seat, { text, clientUserMessageId, images = [] }, beforeInput = null, { serverRetry = 0 } = {}) {
    const marked = this.sessionFor(seat);
    if (marked && marked.stop) return { outcome: 'unavailable', error: STOPPED, threadId: marked.threadId };
    if (!this.isServerBusy()) this.checkBinaryDrift();
    return this.withInFlight(async () => {
      const { server, session } = await this.load(seat);
      const beforeSteer = process.env.STAFFMOR_PROOF_FAULT === 'interrupt-before-steer' ? ({ threadId, turnId }) => interruptAndWait(server, threadId, turnId) : null;
      const out = await deliverToThread(server, { threadId: session.threadId, text, images, clientUserMessageId, startOptions: session.policy ? { sandboxPolicy: session.policy } : {}, check: (thread) => (isStaffmorName(thread && thread.name) ? null : NOT_OWNED), beforeSteer, beforeInput });
      if (out && out.outcome === 'unavailable' && out.sendState === 'not-sent' && out.stage === 'first-read' && isClosedServerError({ code: out.code, message: out.error }) && serverRetry < this.maxServerRebinds) {
        this.log('CODEX_REBIND', session.name || seat, session.threadId + ': app-server closed before send; rebinding on a fresh app-server');
        this.resetDeadServer(server);
        await this.sleep(200);
        return await this.deliverOriginal(seat, { text, clientUserMessageId, images }, beforeInput, { serverRetry: serverRetry + 1 });
      }
      return { ...out, threadId: session.threadId };
    });
  }

  async stopSeat(seat) {
    return this.withInFlight(async () => {
      const { server, session } = await this.load(seat);
      const fresh = async () => {
        const { thread } = await server.request('thread/read', { threadId: session.threadId, includeTurns: true });
        if (!thread || thread.id !== session.threadId) throw new Error('not confirmed: the session read back as another one; nothing was interrupted');
        if (!isStaffmorName(thread.name)) throw new Error('not confirmed: that session is not named as a Staffmor session now; nothing was interrupted');
        return thread;
      };
      const running = ((await fresh()).turns || []).filter((t) => t.status === 'inProgress').at(-1) || null;
      if (running) await interruptAndWait(server, session.threadId, running.id);
      const now = await fresh();
      const type = now.status && now.status.type;
      const still = (now.turns || []).filter((t) => t.status === 'inProgress');
      if (type !== 'idle' || still.length) throw new Error('not confirmed: the session reads ' + (type || 'with no status') + (still.length ? ', with turn ' + still.at(-1).id + ' running' : '') + '; it is not known to be stopped');
      return { threadId: session.threadId, interruptedTurnId: running ? running.id : null };
    });
  }

  async archiveSeat(seat) {
    const s = this.sessionFor(seat);
    if (!s) throw Object.assign(new Error('This seat has no Staffmor session; nothing was archived.'), { code: 'NOT_OWNED' });
    return this.withInFlight(async () => {
      const server = await this.start();
      const { thread } = await server.request('thread/read', { threadId: s.threadId, includeTurns: false });
      if (!thread || thread.id !== s.threadId) throw new Error('the session read back as another one; nothing was archived');
      if (!isStaffmorName(thread.name)) throw Object.assign(new Error('that session is not named as a Staffmor session; nothing was archived'), { code: 'NOT_OWNED' });
      if (isArchivedPath(thread.path)) { this.unload(s.threadId); return { threadId: s.threadId, already: true }; }
      const type = thread.status && thread.status.type, live = this.threadState.get(s.threadId);
      if ((type !== 'idle' && type !== 'notLoaded') || (live && live.activeTurnId)) throw new Error('the session reads ' + (type || 'with no status') + (live && live.activeTurnId ? ', with turn ' + live.activeTurnId + ' running' : '') + '; it is archived once it is idle');
      await server.request('thread/archive', { threadId: s.threadId });
      this.unload(s.threadId);
      return { threadId: s.threadId, already: false };
    });
  }
  unload(threadId) {
    this.loaded.delete(threadId);
    this.threadState.delete(threadId);
    this.maybeRecycleOnIdle();
  }

  async find(seat, clientUserMessageId, { serverRetry = 0 } = {}) {
    if (typeof clientUserMessageId !== 'string' || !clientUserMessageId) throw new TypeError('find needs the id the message was sent with.');
    if (!this.isServerBusy()) this.checkBinaryDrift();
    return this.withInFlight(async () => {
      const { server, session } = await this.load(seat);
      let r;
      try {
        r = await server.request('thread/read', { threadId: session.threadId, includeTurns: true });
      } catch (e) {
        if (isClosedServerError(e) && serverRetry < this.maxServerRebinds) {
          this.resetDeadServer(server);
          await this.sleep(200);
          return await this.find(seat, clientUserMessageId, { serverRetry: serverRetry + 1 });
        }
        throw e;
      }
      for (const turn of (r.thread && r.thread.turns) || []) {
        const inputs = (turn.items || []).filter((i) => i.type === 'userMessage');
        const at = inputs.findIndex((i) => i.clientId === clientUserMessageId);
        if (at >= 0) {
          if(this.contextRuntime&&this.sessionFor(seat)?.contextJournal?.effects?.[clientUserMessageId]?.state==='uncertain')this.contextRuntime.reconcileRead(seat,r.thread,clientUserMessageId);
          return { landed: true, turnId: turn.id, outcome: at === 0 ? 'started' : 'accepted-active' };
        }
      }
      return { landed: false };
    });
  }

  finiteEvidenceCapability(orgId) {
    if(this.contextRuntime?.store.id!==orgId)return {version:1,available:false};
    for(const {seat} of this.sessions())try{this.originalFiniteSession(seat);return {version:1,available:true};}catch{}
    return {version:1,available:false};
  }
  originalFiniteSession(seat) {
    const s=this.sessionFor(seat),j=s?.contextJournal,b=this.contextBindings.get(seat);
    const need=(ok,code)=>{if(!ok)throw Object.assign(new Error(code),{code});};
    need(this.contextRuntime&&s&&!s.stop&&j?.version===1&&!j.revoked&&j.orgId===this.contextRuntime.store.id&&j.threadId===s.threadId&&Number.isSafeInteger(j.generation)&&j.generation>0&&j.continuationEnabled===false,'FINITE_OWNED_SESSION_REQUIRED');
    need(b?.threadId===s.threadId&&b.generation===j.generation,'OWNED_STALE_GENERATION');
    this.contextRuntime.authority(seat,s.threadId);
    return {seatId:seat,threadId:s.threadId,generation:j.generation,
      sessionDigest:contextDigest({seatId:seat,threadId:s.threadId,name:s.name,cwd:s.cwd,policy:s.policy,generation:j.generation})};
  }

  async readOriginalFiniteTurn(seat,actionId) {
    const need=(ok,code)=>{if(!ok)throw Object.assign(new Error(code),{code});};
    const binding=this.originalFiniteSession(seat),s=this.sessionFor(seat),receipt=s.contextJournal.effects?.[actionId];
    need(this.server&&this.loaded.has(binding.threadId),'FINITE_OWNED_RUNTIME_NOT_OBSERVED');
    need(receipt?.actionId===actionId&&receipt.threadId===binding.threadId&&receipt.generation===binding.generation&&receipt.state==='confirmed'&&!receipt.hasImages&&receipt.result?.turnId,'FINITE_ORIGINAL_INPUT_RECEIPT_REQUIRED');
    const {thread}=await this.server.request('thread/read',{threadId:binding.threadId,includeTurns:true});
    need(thread?.id===binding.threadId&&thread.name===NAME_PREFIX+s.name&&Array.isArray(thread.turns),'FINITE_NATIVE_SESSION_MISMATCH');
    const turn=thread.turns.find(t=>t.id===receipt.result.turnId);
    need(turn?.status==='completed'&&Array.isArray(turn.items),'FINITE_NATIVE_TURN_INCOMPLETE');
    const input=turn.items.filter(i=>i.type==='userMessage'&&i.clientId===actionId);
    need(input.length===1&&input[0].content?.length===1&&['text','inputText','input_text'].includes(input[0].content[0].type)&&typeof input[0].content[0].text==='string','FINITE_NATIVE_INPUT_REQUIRED');
    const text=input[0].content[0].text;
    need(contextDigest(text)===receipt.inputTextDigest&&Buffer.byteLength(text)<=256*1024,'FINITE_NATIVE_INPUT_MISMATCH');
    need(turn.items.some(i=>i.type==='agentMessage'&&typeof i.text==='string'&&i.text.length>0)&&Buffer.byteLength(JSON.stringify(turn.items))<=512*1024,'FINITE_NATIVE_OUTPUT_REQUIRED');
    const after=this.originalFiniteSession(seat),current=this.sessionFor(seat).contextJournal.effects?.[actionId];
    need(contextDigest(after)===contextDigest(binding)&&contextDigest(current)===contextDigest(receipt),'FINITE_NATIVE_SESSION_CHANGED');
    return {source:'supported-owning-runtime-original-turn-v1',...binding,turnId:turn.id,inputClientId:actionId,
      inputText:text,inputTextDigest:contextDigest(text),items:structuredClone(turn.items),itemsDigest:contextDigest(turn.items),observedAt:Date.now()};
  }

  async onboardingTurnResults(deliveries) {
    const results = new Map();
    const snapshots = new Map();
    for (const d of Object.values(deliveries)) {
      if (d.seat !== 'staffmor' || !d.turn || d.status !== 'delivered') continue;
      const { threadId, turnId } = d.turn;
      results.set(turnId, await this.turnResult(threadId, turnId, { snapshots }));
    }
    return results;
  }

  async turnResult(threadId, turnId, { serverRetry = 0, snapshots } = {}) {
    const seen = this.turns.get(turnId);
    if (seen && seen.threadId !== threadId) throw new Error('The recorded turn belongs to another thread.');
    if (seen && seen.status !== 'inProgress') return { threadId, status: seen.status, error: seen.error };
    if (seen) return { threadId, status: 'inProgress', error: null };
    // A live notification wins over the current poll's readback. Rebinds
    // invalidate previous snapshots even if we revisit the same thread.
    const snapshot = snapshots?.get(threadId);
    if (snapshot && snapshot.server === this.server && !this.server.isClosed?.()) {
      return snapshot.results.get(turnId) ?? null;
    }
    if (!this.isServerBusy()) this.checkBinaryDrift();
    return this.withInFlight(async () => {
      const server = await this.start();
      let r;
      try {
        r = await server.request('thread/read', { threadId, includeTurns: true });
      } catch (e) {
        if (isClosedServerError(e) && serverRetry < this.maxServerRebinds) {
          this.resetDeadServer(server);
          await this.sleep(200);
          return await this.turnResult(threadId, turnId, { serverRetry: serverRetry + 1, snapshots });
        }
        throw e;
      }
      if (r.thread?.id !== threadId) throw new Error('The turn readback returned another thread.');
      const turns = r.thread.turns || [];
      // For malformed replies preserve find's short circuit: a null entry
      // only fails a lookup if it occurs before the requested turn.
      if (snapshots && Array.isArray(turns) && !turns.includes(null) && !turns.includes(undefined)) {
        // Keep only result fields, never the full thread and its messages.
        const results = new Map();
        for (const t of turns) {
          if (!results.has(t.id)) results.set(t.id, { threadId, status: t.status, error: t.error || null });
        }
        snapshots.set(threadId, { server, results });
        if (this.turns.has(turnId)) return this.turnResult(threadId, turnId);
        return results.get(turnId) ?? null;
      }
      const t = turns.find((x) => x.id === turnId);
      return t ? { threadId, status: t.status, error: t.error || null } : null;
    });
  }

  forgetLive() {
    for (const [id, t] of this.turns) if (t.status === 'inProgress') this.turns.delete(id);
    this.threadState.clear();
  }

  close() {
    this.stopBinaryWatch();
    const srv = this.server;
    this.server = null;
    this.ready = null;
    this.codexWatcher = null;
    this.pendingBinaryRecycle = false;
    this.binaryDriftLogged = false;
    this.loaded.clear();
    this.forgetLive();
    if (srv) srv.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = process.argv.slice(2);
  const value = (n, d = null) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  const cmd = args[0];
  try {
    if (cmd === 'create') {
      const entry = await createSession({
        registry: value('--registry'),
        seat: value('--seat'),
        name: value('--name'),
        cwd: value('--cwd'),
        codex: value('--codex', DEFAULT_CODEX),
        sandbox: value('--sandbox', 'workspace-write'),
        network: args.includes('--network'),
        instructions: value('--instructions'),
        writableRoots: args.flatMap((a, i) => (a === '--writable-root' ? [args[i + 1]] : [])),
      });
      console.log(JSON.stringify(entry, null, 2));
    } else if (cmd === 'list') {
      console.log(JSON.stringify(readRegistry(value('--registry')), null, 2));
    } else if (cmd === 'stop') {
      const [registry, seat, stateFile] = [value('--registry'), value('--seat'), value('--state')];
      if (!registry || !seat || !stateFile) throw new Error('stop needs --registry, --seat and --state (the connector\'s state file).');
      const entry = requestStop(registry, seat);
      const end = Date.now() + Number(value('--timeout', '120')) * 1000;
      let done = stopConfirmed(stateFile, seat, entry);
      while (!done && Date.now() < end) {
        await new Promise((r) => setTimeout(r, 500));
        done = stopConfirmed(stateFile, seat, entry);
      }
      if (!done) {
        console.error('Stop asked for, not confirmed yet: the connector has not stopped ' + entry.name + '\'s session (is it running?). Do not bring back the old route.');
        process.exit(2);
      }
      console.log(JSON.stringify({ seat, name: entry.name, ...done }, null, 2));
    } else if (cmd === 'remove') {
      const [registry, seat, stateFile] = [value('--registry'), value('--seat'), value('--state')];
      if (!registry || !seat || !stateFile) throw new Error('remove needs --registry, --seat and --state (the connector\'s state file).');
      const entry = removeSession(registry, seat, stateFile);
      console.log(JSON.stringify({ removed: seat, name: entry.name, threadId: entry.threadId, note: 'The saved session itself is kept; archive or delete it in Codex if you want.' }, null, 2));
    } else {
      console.error('Usage: node tools/codex-owned.mjs create --registry FILE --seat SEAT_ID --name NAME --cwd DIR [--codex BIN] [--sandbox workspace-write|read-only] [--network] [--instructions FILE] [--writable-root DIR]...\n       node tools/codex-owned.mjs list --registry FILE\n       node tools/codex-owned.mjs stop --registry FILE --seat SEAT_ID --state CONNECTOR_STATE [--timeout SECONDS]\n       node tools/codex-owned.mjs remove --registry FILE --seat SEAT_ID --state CONNECTOR_STATE');
      process.exit(1);
    }
  } catch (e) {
    console.error('Operation was not confirmed: ' + e.message);
    process.exit(1);
  }
}
