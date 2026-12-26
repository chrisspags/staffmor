#!/usr/bin/env node
import { codexStepProjector, stepPoster } from './thought-steps.mjs';
import { prepareNoticeProviderInput } from '../src/prepare-notice-provider-input.mjs';
import { createExecBinaryWatcher, isBridgeIdleForRecycle, RECYCLE_EXIT_CODE } from './exec-binary-watch.mjs';
const execBinaryWatcher = createExecBinaryWatcher();
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ownedContextReadPort } from './owned-context-client.mjs';
import { StaffmorCodex, DEFAULT_CODEX } from './codex-owned.mjs';
import { sendRecoverySettings, holdPossiblySent, readDue, afterRead, escalationLine } from './send-recovery.mjs';
import { retainTurnEvent, scopedTurnReports } from '../src/conversation-activity.mjs';
import { prepareNoticeImages } from '../src/notice-media.mjs';
import {noticePageCursor, deliveryNotice } from '../src/notice-envelope.mjs';
import {taskNoticeAdmitted} from '../src/task-execution-stop.mjs';
import { DatabaseSync } from 'node:sqlite';
import {originalSetupRequestRecords} from '../src/setup-original-request.mjs';
import {admitDirectNotice} from '../src/owner-direct-scope.mjs';
import { observeOnboarding } from '../src/onboarding.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const configFile = value('--config');
if (!configFile) {
  console.error('Usage: node tools/notice-bridge.mjs --config bridge.json [--check | --once]');
  process.exit(1);
}
const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
const ownedOnly = config.mode === 'owned-only';
if (config.mode && !['owned-only', 'relay'].includes(config.mode)) throw new Error('Unsupported connector mode.');
if (ownedOnly && (!config.owned || !Number.isSafeInteger(config.startAfterSeq) || config.startAfterSeq < 0 || config.relay)) throw new Error('Owned-only mode requires its registry and exact first-connect notice fence, without a relay.');
const SEND_RECOVERY = sendRecoverySettings(config);
let resolveClaude, sendClaude, resolveCodex, sendCodex;
let relaySeats = [], readSupportProxy = null, proxyPayload = null;
if (!ownedOnly) {
  ({ resolveClaude, sendClaude } = await import(path.join(config.relay, 'agent-delivery.mjs')));
  ({ resolveCodex, sendCodex } = await import(path.join(config.relay, 'codex-delivery.mjs')));
  ({ seats: relaySeats } = await import(path.join(config.relay, 'store.mjs')));
  const proxyModule = path.join(config.relay, 'support-proxy.mjs');
  ({ readSupportProxy = null, proxyPayload = null } = fs.existsSync(proxyModule) ? await import(proxyModule) : {});
}
const WORKSPACE_DATA = ownedOnly ? null : config.workspaceData || path.join(config.relay, '..', '.workspace-data');
const PROXY_TITLE = 'Forward contributor notifications';
const API = config.office + '/api/orgs/' + config.orgId;
const FIRST_RUN_MS = 12 * 3600 * 1000;
const REPORT_EVERY_MS = 15 * 1000;
const RETRY_MS = Number(config.retryMs ?? 30000);
const RETRY_MAX_MS = 10 * 60 * 1000;
const OWNER = config.owner || 'the owner';
const owned = config.owned ? new StaffmorCodex({ registry: config.owned, codex: config.codexApp || DEFAULT_CODEX, requestTimeoutMs: Number(config.codexTimeoutMs ?? 30000), log: (...m) => log(...m), ...(ownedOnly?{contextRead:(seat,request)=>ownedContextReadPort({office:config.office,orgId:config.orgId,access:config.access})(seat,request)}:{}) }) : null;
const clip = (t, n) => (String(t).length > n ? String(t).slice(0, n - 1) + '…' : String(t));

const log = (...m) => console.log(new Date().toISOString(), ...m);
const ACCESS = config.access || null;
const keyFile = (name) => (ACCESS ? path.join(ACCESS, name + '.header') : null);
const authHeader = () => {
  if (!ACCESS) return {};
  const m = /^Authorization: (Bearer \S+)\s*$/.exec(fs.readFileSync(keyFile('connector'), 'utf8'));
  if (!m) throw new Error('the connector key file is unreadable: ' + keyFile('connector'));
  return { authorization: m[1] };
};
const call = async (method, p, body) => {
  const r = await fetch(API + p, { method, headers: { ...authHeader(), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(method + ' ' + p + ' → ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r.json();
};

if(flag('--context-packet')) {
 if(!ownedOnly||!owned)throw new Error('Protected packets require the original Staffmor-owned connection.');
 const seat=value('--context-packet'),requests=args.flatMap((arg,i)=>arg==='--source'?[args[i+1]]:[]).map(raw=>{const [channelId,messageId,...extra]=String(raw).split(':');if(extra.length)throw new Error('Use exact channel:message sources.');return {orgId:config.orgId,channelId,messageId,subject:'original:'+messageId};});
 const packet=await owned.protectedPacket(seat,{workId:value('--work',null),requests,receiptIds:args.flatMap((arg,i)=>arg==='--receipt'?[args[i+1]]:[])});
 console.log(JSON.stringify(packet,null,2));process.exit(0);
}

function loadState() {
  let text;
  try {
    text = fs.readFileSync(config.state, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  const state = JSON.parse(text);
  for (const d of Object.values(state.deliveries)) {
    if (d.status === 'sending') {
      d.status = 'uncertain';
      if (d.transport === 'codex-staffmor') holdPossiblySent(d, { stage: 'restart', why: 'interrupted mid-send' });
      log('UNCERTAIN', d.noticeId, 'to', d.to, '(interrupted mid-send; not sent again; check ' + (d.transport === 'codex-proxy' ? 'the forwarding proxy task' : 'the agent session') + ')');
    }
  }
  return state;
}
// An empty page can still advance the cursor or persist recovery and turn
// updates. Only reuse an identical snapshot written by this process.
let lastPoll;
function fileStamp(file) {
  try {
    const s = fs.lstatSync(file, { bigint: true });
    const privateMode = process.platform === 'win32' || (s.mode & 0o777n) === 0o600n;
    if (s.isFile() && s.nlink === 1n && s.ino !== 0n && privateMode) return s;
  } catch { /* Fall through to the ordinary write on missing or uncertain state. */ }
}
function sameFile(a, b) {
  return a && b && a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs;
}
function saveState(state, poll = false) {
  const json = JSON.stringify(state, null, 2);
  if (poll && lastPoll?.json === json) {
    const current = fileStamp(config.state);
    if (sameFile(current, lastPoll.stamp) && current.ctimeNs === lastPoll.stamp.ctimeNs) return;
  }
  lastPoll = undefined;
  fs.mkdirSync(path.dirname(config.state), { recursive: true });
  const tmp = config.state + '.tmp';
  fs.writeFileSync(tmp, json, { mode: 0o600 });
  const staged = poll && fileStamp(tmp);
  fs.renameSync(tmp, config.state);
  if (staged) {
    const stamp = fileStamp(config.state);
    if (sameFile(staged, stamp)) lastPoll = { json, stamp };
  }
}
const stableId = (key) => {
  const h = createHash('sha256').update(key).digest('hex');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32);
};

const relayByName = new Map(relaySeats.filter((s) => s.provider !== 'Human').map((s) => [s.name, s]));
function target(to, n = null) {
  const key = to.staffmor ? 'staffmor' : to.seatId || null;
  const own = owned && key ? owned.sessionFor(key) : null;
  if (own) return { kind: 'codex-staffmor', via: 'codex', seat: key, resolved: { threadId: own.threadId, sessionId: own.threadId } };
  if (ownedOnly) throw new Error('No supported owned session for ' + to.name + '; nothing was sent.');
  if (to.staffmor) {
    const s = config.staffmor;
    const seat = { id: 'staffmor', name: s.name, provider: 'Codex', deliveryHost: s.deliveryHost };
    return { kind: 'codex', via: 'codex', resolved: resolveCodex(seat, { sessionId: s.codex }) };
  }
  const seat = relayByName.get(to.name);
  if (!seat) throw new Error('no workspace seat named ' + to.name);
  if (seat.provider === 'Claude') return { kind: 'claude', via: 'claude-code', resolved: resolveClaude(seat.id) };
  if (seat.provider === 'Codex') {
    const proxy = seat.deliveryHost && seat.deliveryHost !== 'local' && readSupportProxy ? readSupportProxy(WORKSPACE_DATA, seat.id) : null;
    if (proxy) return proxyTarget(seat, proxy, n);
    return { kind: 'codex', via: 'codex', resolved: resolveCodex(seat, { sessionId: (config.codex || {})[seat.id] }) };
  }
  throw new Error('no delivery for ' + to.name);
}
function proxyTarget(seat, proxy, n) {
  const shared = (c) => Boolean(c) && c.kind === 'room' && !c.private && !c.conversation && c.seatIds == null;
  if (n && !shared(n.channel)) throw new Error(seat.name + ' is reached only in shared rooms; a one-to-one conversation or private room is not forwarded');
  if (n && (n.kind !== 'message' || n.work)) throw new Error(seat.name + ' is reached only through its forwarding-only proxy, which carries messages, not jobs or handoffs');
  if (n && !(Date.parse(n.sentAt) >= Date.parse(proxy.enabledFrom))) throw new Error('sent before ' + seat.name + '\'s forwarding-only proxy was enabled; not forwarded');
  const local = { id: seat.id, name: PROXY_TITLE, provider: 'Codex', deliveryHost: 'local' };
  return { kind: 'codex-proxy', via: 'codex', resolved: resolveCodex(local, { sessionId: proxy.relayTaskId }), proxy };
}
const send = (t, text, id) => (t.kind === 'claude' ? sendClaude(t.resolved, text, { priority: 'next', id }) : sendCodex(t.resolved, text));

function noticeHead(n, preparedText = null) {
  return [preparedText ?? deliveryNotice(n, { owner: config.owner, office: config.office, orgId: config.orgId })];
}
const officeLink = (n) => config.office + '/#/org/' + config.orgId + '/channel/' + n.channel.id + '/' + n.messageId;

function proxyText(n, proxy, preparedText = null) {
  const owner = n.from.kind === 'person' && n.from.owner;
  const original = { id: n.id, room: n.channel.id, text: noticeHead(n,preparedText).join('\n'), actor: owner ? config.owner || n.from.name : n.from.name, authority: owner ? 'owner' : 'peer', timestamp: n.sentAt };
  return JSON.stringify({ ...proxyPayload(original, null, proxy), relayEventId: 'office:' + n.id, sourceUrl: officeLink(n) });
}

async function preparedNotice(n){
 return prepareNoticeProviderInput({notice:n,orgId:config.orgId,owner:config.owner,office:config.office,
  refreshNotice:async messageId=>(await call('GET','/notices?messageId='+encodeURIComponent(messageId)+'&limit=500')).notices.find(x=>x.id===n.id),
  read:(id,args)=>call('GET','/notices/'+encodeURIComponent(n.id)+'/selected-guides/'+encodeURIComponent(id)+'?'+new URLSearchParams({messageId:n.messageId,...args}).toString())});
}

let reportedAt = 0;
async function report() {
  if (Date.now() - reportedAt < REPORT_EVERY_MS) return;
  const snap = await call('GET', '');
  lastSeats = snap.seats;
  if (owned) { await warmOwned(snap.seats); await archiveOwned(snap.seats); }
  const byVia = { 'claude-code': { reachable: [], unreachable: [] }, codex: { reachable: [], unreachable: [] } };
  const sessions = [],observations=[];
  for (const s of [...snap.seats.filter((x) => x.enabled), { id: 'staffmor', name: 'Staffmor', staffmor: true }]) {
    try {
      const t = target(s.staffmor ? { staffmor: true } : { name: s.name, seatId: s.id });
      if (t.kind === 'claude') byVia[t.via].reachable.push(s.id);
      if (t.kind === 'codex-staffmor') {
        const observation=await owned.observe(t.seat);
        if(observation){observations.push(observation);byVia.codex.reachable.push(s.id);}
      }
      if (ACCESS && t.kind !== 'codex-proxy' && t.resolved && t.resolved.sessionId) sessions.push({ seatId: s.id, provider: t.kind === 'claude' ? 'claude' : 'codex', sessionId: String(t.resolved.sessionId) });
    } catch {
    }
  }
  let first = true;
  for (const [via, r] of Object.entries(byVia)) {
    if (!r.reachable.length && !r.unreachable.length && !sessions.length) continue;
    await call('POST', '/connector', { via, ...r, ...(first ? { sessions } : {}),...(via==='codex'?{observations}:{}) });
    first = false;
  }
  reportedAt = Date.now();
}

const OUTCOME_MEANING = {
  'accepted-active': 'accepted into the turn the agent was working on; reading not confirmed',
  started: 'started new work in the agent\'s session; reading not confirmed',
};
let lastSeats = null;
async function deliverOwned(state, d, t, wait) {
  if (t.seat !== 'staffmor' && lastSeats && !lastSeats.some((s) => s.id === t.seat && s.enabled)) {
    Object.assign(d, { status: 'not-allowed', error: 'That agent is no longer part of the office; nothing was sent.' });
    log('NOT SENT', d.noticeId, 'to', d.to + ': the agent is no longer part of the office');
    return;
  }
  let prepared;try{prepared=await preparedNotice(d.notice);d.selectedGuidePreparation=prepared.receipt;}catch(e){return wait(e,'selected-guides');}
  Object.assign(d, { status: 'sending', via: 'codex', sentAt: Date.now(), transport: t.kind, seat: t.seat, threadId: t.resolved.threadId });
  saveState(state);
  let out;
  try {
    const images=await prepareNoticeImages(d.notice,{cache:path.join(path.dirname(config.state),'media-cache'),
      get:async id=>{
        const r=await fetch(config.office.replace(/\/$/,'')+'/api/orgs/'+encodeURIComponent(config.orgId)+'/attachments/'+encodeURIComponent(id),{headers:authHeader(),signal:AbortSignal.timeout(10000)});
        if(!r.ok)throw new Error('The original attached image could not be read.');
        return Buffer.from(await r.arrayBuffer());
      }});
    await prepared.assertCurrent();
    out = await owned.deliver(t.seat, { text: (d.originalContinuation?'The owner explicitly selected this one saved request to continue after setup. Keep its original message ID and reply in that same conversation; no other preconnection work is authorized.\n\n':'')+prepared.text, images, clientUserMessageId: d.transportId });
  } catch (e) {
    return wait(e, 'transport');
  }
  if (out.outcome === 'steered' || out.outcome === 'started' || out.outcome === 'reconciled') {
    let outcome = out.outcome === 'steered' ? 'accepted-active' : 'started';
    if (out.outcome === 'reconciled') {
      try {
        outcome = (await owned.find(t.seat, d.transportId)).outcome || outcome;
      } catch {
      }
    }
    Object.assign(d, { status: 'delivered-unconfirmed', at: new Date().toISOString(), transport: t.kind, outcome, turn: { threadId: out.threadId, turnId: out.turnId }, receipt: { status: out.outcome, transportId: d.transportId, meaning: OUTCOME_MEANING[outcome], ...(out.raced ? { raced: out.raced } : {}) } });
    saveState(state);
    log('delivered', d.noticeId, 'to', d.to, 'into its Staffmor session (' + out.outcome + (out.raced ? ', after a race: the turn it aimed at had ended' : '') + ')', out.turnId);
    try {
      await call('POST', '/notices/ack', { ids: [d.noticeId], ...(d.directScope?{directScope:d.directScope}:{}), via: 'codex', outcome });
      d.status = 'delivered';
      d.notice = null;
    } catch (e) {
      log('CONFIRM LATER', d.noticeId, e.message);
    }
    return;
  }
  if (out.outcome === 'uncertain') {
    Object.assign(d, { status: 'uncertain', transport: t.kind, error: out.error || 'not confirmed', threadId: out.threadId });
    holdPossiblySent(d, { stage: out.stage || null, why: d.error });
    log('UNCERTAIN', d.noticeId, 'to', d.to + ':', d.error, '(not sent again; reconciled by its id)');
    try {
      await call('POST', '/notices/ack', { ids: [d.noticeId], ...(d.directScope?{directScope:d.directScope}:{}), via: 'codex', outcome: 'uncertain' });
      d.uncertainReported = true;
    } catch (e) {
      log('CONFIRM LATER', d.noticeId, e.message);
    }
    return;
  }
  const why = out.outcome === 'not-steerable' ? 'the agent is in a review or compaction turn; it goes when that ends' : out.outcome === 'failed' ? 'the session refused it twice' : 'the session is not taking input' + (out.error ? ' (' + out.error + ')' : out.status ? ' (' + out.status + ')' : '');
  wait(new Error(why), 'transport');
}

async function watchOwned(state) {
  for (const d of Object.values(state.deliveries)) {
    if (d.transport !== 'codex-staffmor') continue;
    if (d.status === 'uncertain' && !d.uncertainReported) {
      try {
        await call('POST', '/notices/ack', { ids: [d.noticeId], ...(d.directScope?{directScope:d.directScope}:{}), via: 'codex', outcome: 'uncertain' });
        d.uncertainReported = true;
      } catch (e) {
        log('CONFIRM LATER', d.noticeId, e.message);
      }
    }
    if (d.status === 'uncertain' && d.recovery) {
      if (!readDue(d)) continue;
      const session = owned.sessions().find((x) => x.threadId === d.threadId);
      if (session && state.ownedArchived && state.ownedArchived[session.seat]?.threadId === d.threadId) continue;
      let result;
      try { result = session ? await owned.find(session.seat, d.transportId) : { error: 'no Staffmor session holds thread ' + d.threadId + ' now' }; }
      catch (e) { result = { error: e.message }; }
      const act = afterRead(d, result, { settings: SEND_RECOVERY, canResend: Boolean(session) && !session.contextJournal });
      if (act === 'delivered') {
        Object.assign(d, { status: 'delivered-unconfirmed', outcome: result.outcome, reconciledAt: new Date().toISOString(), turn: { threadId: d.threadId, turnId: result.turnId }, receipt: { status: 'reconciled', transportId: d.transportId, meaning: OUTCOME_MEANING[result.outcome] } });
        log('RECONCILED', d.noticeId, 'is in the session (' + result.outcome + ')', result.turnId);
        saveState(state);
        try {
          await call('POST', '/notices/ack', { ids: [d.noticeId], ...(d.directScope?{directScope:d.directScope}:{}), via: 'codex', outcome: result.outcome });
          d.status = 'delivered';
          d.notice = null;
        } catch (e) {
          log('CONFIRM LATER', d.noticeId, e.message);
        }
      } else if (act === 'resend') {
        Object.assign(d, { status: 'waiting', waitFor: 'transport', nextTryAt: Date.now(), error: 'Not sent: a full read of the session has no message with its id ' + d.transportId + '; sent again once with the same id.' });
        delete d.uncertainReported;
        log('NOT SENT', d.noticeId, 'to', d.to + ': its id is not in the session; sending it again once, with the same id');
      } else if (act === 'escalate') {
        log('ESCALATE', escalationLine(d));
      }
      saveState(state);
      continue;
    }
    if (d.status === 'uncertain' && d.threadId && !d.reconciledAt && (!d.checkedAt || Date.now() - d.checkedAt > 30000)) {
      d.checkedAt = Date.now();
      try {
        const session = owned.sessions().find((x) => x.threadId === d.threadId);
        const found = session ? await owned.find(session.seat, d.transportId) : { landed: false };
        if (found.landed) {
          Object.assign(d, { status: 'delivered-unconfirmed', outcome: found.outcome, reconciledAt: new Date().toISOString(), turn: { threadId: d.threadId, turnId: found.turnId } });
          log('RECONCILED', d.noticeId, 'is in the session (' + found.outcome + ')', found.turnId);
          await call('POST', '/notices/ack', { ids: [d.noticeId], ...(d.directScope?{directScope:d.directScope}:{}), via: 'codex', outcome: found.outcome });
          d.status = 'delivered';
          d.notice = null;
        }
      } catch (e) {
        log('could not check', d.noticeId + ':', e.message);
      }
      saveState(state);
      continue;
    }
    if (!d.turn || d.turnEnd || (d.status !== 'delivered' && d.status !== 'delivered-unconfirmed')) continue;
    const known = owned.turns.get(d.turn.turnId);
    if (!known && d.turnCheckedAt && Date.now() - d.turnCheckedAt < 30000) continue;
    let r;
    try {
      r = await owned.turnResult(d.turn.threadId, d.turn.turnId);
    } catch {
      d.turnCheckedAt = Date.now();
      continue;
    }
    d.turnCheckedAt = Date.now();
    if (!r || r.status === 'inProgress') continue;
    d.turnEnd = { status: r.status, at: new Date().toISOString(), error: r.error && r.error.message ? clip(r.error.message, 500) : null };
    if (r.status === 'failed') {
      d.declined = { reason: d.turnEnd.error || 'The agent’s app stopped this turn.', reported: false };
      log('REFUSED', d.noticeId, 'to', d.to + ': the agent’s app failed the turn it was in:', d.declined.reason);
    }
    saveState(state);
  }
  for (const d of Object.values(state.deliveries)) {
    if (!d.declined || d.declined.reported) continue;
    try {
      await call('POST', '/notices/ack', { ids: [d.noticeId], ...(d.directScope?{directScope:d.directScope}:{}), via: 'codex', outcome: 'declined', reason: d.declined.reason });
      d.declined.reported = true;
      saveState(state);
    } catch (e) {
      log('CONFIRM LATER', d.noticeId, e.message);
    }
  }
}

async function flushConversationActivity(state) {
  for(const {event,noticeIds} of scopedTurnReports(state.conversationEvents || {}, state.deliveries)) {
    try {
      const out=await call('POST','/activity',{provider:'codex',sessionId:event.threadId,turnId:event.turnId,noticeIds,event:event.event,at:event.at});
      if(Number.isInteger(out.scoped)||['ended-turn','older','other-turn'].includes(out.reason)) { event.reported.push(...noticeIds); saveState(state); }
    } catch(e) { log('conversation activity not reported:',e.message); }
  }
}

const activityPending = new Set();
const projectCodexSteps = codexStepProjector();
const postSteps = stepPoster({ call, before:()=>flushActivity(), log });
const flushActivity = (ms = 3000) => Promise.race([Promise.allSettled([...activityPending]), new Promise((r) => setTimeout(r, ms))]);
const state = flag('--check')?null:loadState() || { cursor: ownedOnly ? config.startAfterSeq : 0, firstRunAfter: ownedOnly ? null : Date.now() - FIRST_RUN_MS, deliveries: {} };
if (owned) {
  owned.onEvent((m) => {
    const p = m.params || {};
    if (state && retainTurnEvent(state.conversationEvents ||= {}, m, new Date().toISOString())) saveState(state);
    const event =
      m.method === 'staffmor/approval-unavailable' ? 'ApprovalUnavailable'
      : m.method === 'turn/started' ? 'UserPromptSubmit'
      : m.method === 'turn/completed' ? (p.turn && p.turn.status === 'interrupted' ? 'Interrupt' : 'Stop')
      : m.method === 'thread/status/changed' && p.status && (p.status.activeFlags || []).includes('waitingOnApproval') ? 'ApprovalWait'
      : null;
    if (p.threadId && ACCESS) { const seatId=owned.sessions().find(x=>x.threadId===p.threadId)?.seat; if(seatId)void postSteps(projectCodexSteps(m,{orgId:config.orgId,seatId})); }
    if (!event || !p.threadId || !ACCESS) return;
    const turnId=p.turn?.id||p.turnId;
    const sent = call('POST', '/activity', { provider: 'codex', sessionId: p.threadId, ...(turnId?{turnId}:{}), event, at: new Date().toISOString() })
      .catch((e) => log('activity not reported:', e.message))
      .finally(() => activityPending.delete(sent));
    activityPending.add(sent);
  });
}

let warmError = null;
async function warmOwned(seats) {
  for (const x of owned.sessions()) {
    if (x.seat !== 'staffmor' && !seats.some((s) => s.id === x.seat && s.enabled)) continue;
    if (owned.loaded.has(x.threadId)) continue;
    try {
      await owned.load(x.seat, { unarchive: true });
      log('READY  Staffmor session for', x.name, x.threadId);
      warmError = null;
      if (state && state.ownedArchived && state.ownedArchived[x.seat]) { delete state.ownedArchived[x.seat]; saveState(state); }
    } catch (e) {
      if (warmError !== e.message) log('Staffmor session for', x.name, 'not loaded:', e.message);
      warmError = e.message;
    }
  }
}

const archiveErrors = new Map();
async function archiveOwned(seats) {
  if (!state) return;
  for (const x of owned.sessions()) {
    if (x.seat === 'staffmor') continue;
    const seat = (seats || []).find((s) => s && s.id === x.seat);
    if (!seat || seat.enabled !== false) continue;
    const done = state.ownedArchived && state.ownedArchived[x.seat];
    if (done && done.threadId === x.threadId) continue;
    const stopped = state.ownedStops && state.ownedStops[x.seat];
    if (x.stop && !(stopped && stopped.threadId === x.threadId && stopped.requestedAt === x.stop.requestedAt)) continue;
    if (Object.values(state.deliveries || {}).some((d) => d && d.threadId === x.threadId && d.status === 'sending')) continue;
    try {
      const r = await owned.archiveSeat(x.seat);
      state.ownedArchived = { ...(state.ownedArchived || {}), [x.seat]: { threadId: x.threadId, at: new Date().toISOString() } };
      saveState(state);
      archiveErrors.delete(x.seat);
      log('ARCHIVED', x.name, x.threadId + ':', r.already ? 'its session was already archived in ChatGPT' : 'its seat is archived in Staffmor, so its session is archived in ChatGPT and its lock let go');
    } catch (e) {
      if (archiveErrors.get(x.seat) !== e.message) log('NOT ARCHIVED', x.name, x.threadId + ':', e.message);
      archiveErrors.set(x.seat, e.message);
    }
  }
}

async function stopOwned(state) {
  for (const x of owned.sessions()) {
    if (!x.stop) continue;
    const done = state.ownedStops && state.ownedStops[x.seat];
    if (done && done.threadId === x.threadId && done.requestedAt === x.stop.requestedAt) continue;
    try {
      const r = await owned.stopSeat(x.seat);
      state.ownedStops = { ...(state.ownedStops || {}), [x.seat]: { threadId: x.threadId, requestedAt: x.stop.requestedAt, interruptedTurnId: r.interruptedTurnId, confirmedAt: new Date().toISOString() } };
      saveState(state);
      log('STOPPED', x.name, x.threadId + ':', r.interruptedTurnId ? 'its running turn ' + r.interruptedTurnId + ' was interrupted and has ended;' : 'no turn was running;', 'nothing more is sent to it');
    } catch (e) {
      log('NOT STOPPED', x.name, x.threadId + ':', e.message);
    }
  }
}

async function pass(state) {
  await report();
  if(ownedOnly && config.originalRequest && !state.deliveries[config.originalRequest.noticeId]) {
    const original=config.originalRequest;
    const page=await call('GET','/notices?messageId='+encodeURIComponent(original.messageId)+'&limit=100');
    const n=page.notices.find(x=>x.id===original.noticeId&&x.messageId===original.messageId&&x.seq===original.noticeSeq&&x.channel.id===original.channelId&&x.to.staffmor&&x.from.owner&&x.text===original.text);
    if(!n)throw Error('The selected original request is unavailable; continuation held.');
    const status=n.acked?'confirmed-elsewhere':n.replied?'already-answered':n.claim?.active||n.deliveryState!=='waiting-for-assistant'?'picked-up-elsewhere':'pending';
    state.deliveries[n.id]={noticeId:n.id,to:n.to.name,status,tries:0,transportId:stableId(n.id),notice:status==='pending'?n:null,originalContinuation:true};
    saveState(state);
  }
  let page;
  do {
    page = await call('GET', '/notices?since=' + state.cursor + '&limit=100');
    const nextCursor = noticePageCursor(page, state.cursor);
    for (const n of page.notices) {
      state.cursor = n.seq;
      if (state.deliveries[n.id]) continue;
      const old = state.firstRunAfter && Date.parse(n.sentAt) < state.firstRunAfter;
      const status = n.acked ? 'confirmed-elsewhere' : n.replied ? 'already-answered' : old ? 'skipped-old' : 'pending';
      state.deliveries[n.id] = { noticeId: n.id, to: n.to.name, status, tries: 0, transportId: stableId(n.id), ...(n.directScope?{directScope:n.directScope}:{}), notice: status === 'pending' ? n : null };
    }
    state.cursor = nextCursor;
    saveState(state, true);
  } while (page.hasMore ?? page.notices.length === 100);
  for (const d of Object.values(state.deliveries)) {
    if (d.status === 'delivered-unconfirmed') {
      try {
        await call('POST', '/notices/ack', { ids: [d.noticeId], ...(d.directScope?{directScope:d.directScope}:{}), via: d.via, ...(d.outcome ? { outcome: d.outcome } : {}) });
        d.status = 'delivered';
        d.notice = null;
        saveState(state);
      } catch (e) {
        log('CONFIRM LATER', d.noticeId, e.message);
      }
      continue;
    }
    if (d.status === 'failed' || d.status === 'retry') d.status = 'waiting';
    if (d.status !== 'pending' && d.status !== 'waiting') continue;
    if (d.status === 'waiting' && d.waitFor === 'transport' && d.nextTryAt && Date.now() < d.nextTryAt) continue;
    const wait = (e, waitFor) => {
      d.tries = (d.tries || 0) + 1;
      const changed = d.error !== e.message;
      Object.assign(d, { status: 'waiting', waitFor, error: e.message, nextTryAt: waitFor === 'transport' ? Date.now() + Math.min(RETRY_MS * 2 ** (d.tries - 1), RETRY_MAX_MS) : null });
      if (changed || d.tries === 1) log('WAITING', d.noticeId, 'for', d.to + ':', e.message, '(not sent; tried again later)');
    };
    if(d.originalContinuation){
      const db=new DatabaseSync(path.join(config.onboarding.dir,'data','orgs',config.orgId+'.sqlite'),{readOnly:true});
      try{if(JSON.stringify(originalSetupRequestRecords(db,config.orgId,config.originalRequest.messageId,{ownerId:config.originalRequest.ownerId}))!==JSON.stringify(config.originalRequest))throw Error('The original request permission or receipt changed; continuation held.');}finally{db.close();}
      const fresh=await call('GET','/notices?messageId='+encodeURIComponent(d.notice.messageId)+'&limit=100');
      const n=fresh.notices.find(x=>x.id===d.noticeId);
      if(!n||n.acked||n.replied||n.claim?.active||n.deliveryState!=='waiting-for-assistant'){
        d.status='picked-up-elsewhere';d.notice=null;saveState(state);continue;
      }
      if(n.text!==config.originalRequest.text||n.channel.id!==config.originalRequest.channelId||!n.to.staffmor||!n.from.owner)throw Error('The original request context changed; continuation held.');
    }
    if(d.notice?.broadcast){
      const fresh=await call('GET','/notices?messageId='+encodeURIComponent(d.notice.messageId)+'&limit=500');
      const n=fresh.notices.find(x=>x.id===d.noticeId&&x.broadcast?.snapshotId===d.notice.broadcast.snapshotId);
      if(!n||n.acked||n.replied){d.status=n?'picked-up-elsewhere':'revoked';saveState(state);continue;}
      if(n.text!==d.notice.text||n.channel.id!==d.notice.channel.id)throw Error('The original broadcast changed; delivery held.');
    }
    let t;
    try {
      if(d.notice?.to?.seatId||d.notice?.itemId) {
        const current=await call('GET','/notices?messageId='+encodeURIComponent(d.notice.messageId)+'&limit=100');
        const fresh=current.notices.find(n=>n.id===d.noticeId);
        if(!taskNoticeAdmitted(d.notice,fresh)) throw Error('This exact task is stopped or its fresh notice is unavailable; no provider send.');
        if(d.notice?.to?.seatId&&!admitDirectNotice(d.notice,fresh)) throw Error('The original recipient scope or permission generation changed; delivery held for reconciliation.');
      }
      t = target(d.notice.to, d.notice);
    } catch (e) {
      wait(e, 'agent');
      saveState(state);
      continue;
    }
    if (t.kind === 'codex-staffmor') {
      await deliverOwned(state, d, t, wait);
      saveState(state);
      continue;
    }
    let prepared;try{prepared=await preparedNotice(d.notice);d.selectedGuidePreparation=prepared.receipt;}catch(e){wait(e,'selected-guides');saveState(state);continue;}
    d.status = 'sending';
    d.via = t.via;
    d.transport = t.kind;
    if (t.proxy) Object.assign(d, { proxyTaskId: t.proxy.relayTaskId, parentThreadId: t.proxy.parentThreadId });
    saveState(state);
    try{await prepared.assertCurrent();}catch(e){wait(e,'selected-guides');saveState(state);continue;}
    try {
      const receipt = await send(t, t.proxy ? proxyText(d.notice, t.proxy, prepared.text) : prepared.text, d.transportId);
      const meaning = t.proxy ? 'Queued to forwarding-only proxy; parent read is not yet confirmed' : receipt.meaning;
      Object.assign(d, { status: 'delivered-unconfirmed', at: new Date().toISOString(), transport: t.kind, receipt: { status: receipt.status, transportId: receipt.transportId, meaning } });
      saveState(state);
      log('delivered', d.noticeId, 'to', d.to, 'via', t.kind, receipt.transportId);
      await call('POST', '/notices/ack', { ids: [d.noticeId], ...(d.directScope?{directScope:d.directScope}:{}), via: t.via });
      d.status = 'delivered';
      d.notice = null;
    } catch (e) {
      if (d.status === 'delivered-unconfirmed') {
        log('CONFIRM LATER', d.noticeId, e.message);
      } else {
        if (/ENOENT|ECONNREFUSED|unavailable|Inbox connection failed|no unique live session/i.test(e.message)) wait(e, 'transport');
        else {
          Object.assign(d, { status: 'uncertain', error: e.message });
          log('UNCERTAIN', d.noticeId, 'to', d.to + ':', e.message);
        }
      }
    }
    saveState(state);
  }
  if (owned) {
    await watchOwned(state);
    await flushConversationActivity(state);
    await stopOwned(state);
    if (ownedOnly && config.onboarding) {
      const turnResults = new Map();
      for (const d of Object.values(state.deliveries)) {
        if (d.seat === 'staffmor' && d.turn && d.status === 'delivered') turnResults.set(d.turn.turnId, await owned.turnResult(d.turn.threadId, d.turn.turnId));
      }
      const { dir, workspaceId, orgId } = config.onboarding;
      if (orgId !== config.orgId) throw new Error('Onboarding office identity changed.');
      const db = new DatabaseSync(path.join(dir, 'data', 'orgs', orgId + '.sqlite'), { readOnly: true });
      try { observeOnboarding({ dir, manifest: { workspaceId, orgId }, store: { db }, turnResults }); }
      finally { db.close(); }
    }
  }
}

if (flag('--check')) {
  if (owned) for (const x of owned.sessions()) console.log('OWNED  ' + x.name.padEnd(18) + 'codex-staffmor ' + x.threadId + ' (' + x.seat + ')' + (x.stop ? ' STOP ASKED ' + x.stop.requestedAt : ''));
  for (const name of ownedOnly ? [] : [...relayByName.keys(), 'Staffmor']) {
    try {
      const t = target(name === 'Staffmor' ? { staffmor: true } : { name });
      console.log('READY  ' + name.padEnd(18) + t.kind + ' ' + (t.resolved.sessionId || '') + (t.proxy ? ' (forwarding only: messages, to the fixed durable parent)' : ''));
    } catch (e) {
      console.log('NOT    ' + name.padEnd(18) + e.message);
    }
  }
  process.exit(0);
}
if (ownedOnly && state.cursor < config.startAfterSeq) throw new Error('The saved connector cursor predates its first-connect fence; nothing was sent.');
if (flag('--once')) {
  await pass(state);
  await flushActivity();
  if (owned) owned.close();
  process.exit(0);
}
const every = Number(value('--interval', '3000'));
let stopRequested = false;
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    if (stopRequested) return;
    stopRequested = true;
    await flushActivity();
    if (owned) owned.close();
    process.exit(0);
  });
}
let execDriftLoggedKey = null;
let execRecycleWaitLog = { key: null, at: 0 };
function activeOwnedCodexTurns() {
  const out = [];
  for (const [threadId, st] of owned?.threadState || []) {
    if (st && (st.activeTurnId || st.status === 'active')) out.push({ threadId, turnId: st.activeTurnId || null });
  }
  return out;
}
async function maybeRecycleOnExecBinaryDrift() {
  if (stopRequested) return;
  const drift = execBinaryWatcher.check();
  if (!drift.drifted) { execDriftLoggedKey = null; return; }
  const logKey = `${drift.reason}:${drift.oldIno}->${drift.newIno}:${drift.ready}`;
  if (execDriftLoggedKey !== logKey) {
    execDriftLoggedKey = logKey;
    log(
      'EXEC BINARY DRIFT:',
      drift.path,
      drift.reason,
      `(boot ino=${drift.oldIno} -> current ino=${drift.newIno ?? 'none'}, ready=${drift.ready});`,
      drift.ready ? 'will recycle cleanly on 0 active turns so macOS TCC attribution stays valid' : 'waiting for executable replacement'
    );
  }
  if (!drift.shouldRecycle) return;
  const idle = isBridgeIdleForRecycle({
    codex: activeOwnedCodexTurns(),
    activityPendingSize: activityPending.size,
    inFlightLedger: Object.values(state.deliveries).filter((d) => ['sending', 'delivered-unconfirmed'].includes(d.status)).length,
  });
  if (!idle.idle) {
    const busyKey = idle.busy.join(', ');
    if (execRecycleWaitLog.key !== busyKey || Date.now() - execRecycleWaitLog.at >= 60000) {
      execRecycleWaitLog = { key: busyKey, at: Date.now() };
      log('EXEC BINARY RECYCLE WAITING: active work (' + busyKey + ')');
    }
    return;
  }
  stopRequested = true;
  await flushActivity();
  if (owned) owned.close();
  log('EXEC BINARY RECYCLE: exiting', RECYCLE_EXIT_CODE, 'so supervisor respawns on live Node binary (ino ' + drift.oldIno + ' -> ' + drift.newIno + ')');
  process.exit(RECYCLE_EXIT_CODE);
}
log('notice connector watching', config.office, config.orgId);
for (;;) {
  try {
    await pass(state);
  } catch (e) {
    log('office not reachable:', e.message);
  }
  await new Promise((r) => setTimeout(r, every));
  await maybeRecycleOnExecBinaryDrift();
}
