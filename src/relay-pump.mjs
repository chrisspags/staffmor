import {applyRemoteSelectedSkillSend} from './selected-skill-send.mjs';
import {applyRemoteCatalog} from './catalog-service.mjs';
import {applyRemoteBroadcast} from './remote-broadcast.mjs';
import { conversationAccessMode, localOnlyConversationTransport } from './conversation-access.mjs';
import {logoCacheAuthority} from './logo-cache.mjs';
import {publicMediaCapability} from './message-media.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { InputError } from './validate.mjs';
import { memberState, applyDeviceAction, withConversationFeed } from './relay-payloads.mjs';
import { applyRemoteAgentStream } from './remote-agent-stream.mjs';
import { applyRemotePairing } from './remote-pairing.mjs';
import { ServiceUnavailable } from './service.mjs';

export const RELAY_FILE = 'relay.json';
const ACTIVE_MS = 1000;
const RECENT_MS = 5000;
const IDLE_MS = 20000;
const IN_USE_FOR_MS = 2 * 60 * 1000;
const RECENT_FOR_MS = 30 * 60 * 1000;
const STATE_EVERY_MS = 5 * 60 * 1000;
const QUIET_FULL_CHECK_MS = 30 * 60 * 1000;
const QUIET_EXPECT_MS = QUIET_FULL_CHECK_MS + 2 * 60 * 1000;
const WATCHED_FOR_MS = 5 * 60 * 1000;
const NO_WAKE_MARK_RETRY_MS = 30 * 60 * 1000;
const OBSERVED_IN_USE_MS = 8 * 1000;
const OBSERVED_IDLE_MS = 15 * 1000;
const jitter = (ms) => Math.round(ms * (0.8 + Math.random() * 0.4));
const iso = (v) => new Date(typeof v === 'number' ? v : Date.parse(v)).toISOString();

const ACTION_FAULT = 'The office ran into an error applying this and could not confirm it. Look at the conversation before sending it again.';

export function relayPump({ dataDir, conversationMode = conversationAccessMode(dataDir), workspace, service, bearer, orgId, siteUrl = null, onboardingState = () => null, streamsFor=store=>store.agentStreams, now = () => Date.now(), schedule = defaultSchedule, unschedule = clearTimeout, log = () => {} }) {
  if (conversationMode === 'local-only') return localOnlyConversationTransport();
  if (conversationMode !== 'relay') throw new InputError('Unknown conversation transport mode.', { code: 'INVALID_CONVERSATION_ACCESS' });
  const file = path.join(dataDir, RELAY_FILE);
  const read = () => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return { pairings: [], devices: {}, revoked: [] };
      throw e;
    }
  };
  const write = (r) => {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(r, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  };
  const change = (fn) => {
    const r = read();
    const out = fn(r);
    write(r);
    return out;
  };
  const settle = (pairingId, fn) => change((r) => {
    const p = r.pairings.find((x) => x.pairingId === pairingId);
    if (p && p.state === 'waiting') fn(p, r);
  });
  let timer = null;
  let running = false;
  let again = false;
  let passes = Promise.resolve();
  let closed = false;
  let lastActivity = 0;
  let quiet = null;
  let lastAsked = 0;
  let noWakeMarkUntil = 0;
  let quietAsks = 0, fullChecks = 0;
  let lastError = null;
  let consecutiveFailures = 0;
  let backoffUntil = 0;
  let actionFaults = 0, lastActionFault = null;
  let snapshotPublication = null;
  const stateCache = new Map();
  const feedCache = new Map();
  const buildStats = { builds: 0, feedBuilds: 0, stampChecks: 0, stampMs: 0, stampErrors: 0, skips: 0 };
  let stampFault = null;
  const refusedResults = new Map();
  const plain = (v) => String(v ?? '').slice(0, 80).replace(/[^A-Za-z0-9_.:-]/g, '?');
  function noteRefusedResult(action, answer) {
    const id = plain(action.actionId);
    const seen = refusedResults.get(id);
    if (seen && now() - seen.at < 60000) {
      seen.more++;
      return;
    }
    refusedResults.delete(id);
    refusedResults.set(id, { at: now(), more: 0 });
    if (refusedResults.size > 200) refusedResults.delete(refusedResults.keys().next().value);
    const type = action.payload && typeof action.payload.type === 'string' && /^[a-z-]{1,20}$/.test(action.payload.type) ? action.payload.type : 'unknown';
    const status = answer && Number.isInteger(answer.status) ? String(answer.status) + (answer.code ? ' ' + plain(answer.code) : '') : 'no status';
    log('relay: the service refused the result of ' + type + ' action ' + id + ' from device ' + plain(action.deviceId) + ' (' + status + ')' + (seen && seen.more ? '; refused ' + seen.more + ' more times since the last note' : ''));
  }

  const store = () => workspace.get(orgId());
  const token = () => {
    const t = bearer();
    if (!t) throw new InputError('Activate this office first: people join through your Staffmor account.', { status: 409, code: 'NOT_ACTIVATED' });
    return t;
  };
  const parseRetryAfterMs = (headers) => {
    const raw = headers && typeof headers.get === 'function' ? headers.get('retry-after') : headers?.['retry-after'];
    if (!raw) return 0;
    const secs = Number(raw);
    if (Number.isFinite(secs) && secs > 0) return Math.round(secs * 1000);
    const ts = Date.parse(String(raw));
    return Number.isFinite(ts) ? Math.max(0, ts - now()) : 0;
  };
  const check = (r, what) => {
    if (r.status >= 500 || r.status === 429) {
      throw new ServiceUnavailable('The Staffmor service is busy or unavailable (' + what + ').', {
        status: r.status,
        code: r.code || (r.status === 429 ? 'RATE_LIMITED' : 'SERVICE_UNAVAILABLE'),
        retryAfterMs: parseRetryAfterMs(r.headers),
      });
    }
    if (r.status >= 400) throw new InputError('Staffmor refused ' + what + ': ' + ((r.body && r.body.error && r.body.error.message) || r.status) + '.', { status: 502, code: r.code || 'SERVICE_REFUSED' });
    return r.body;
  };

  async function pair({ memberId, kind }) {
    const s = store();
    const m = s.member(memberId);
    if (!m) throw new InputError('That person is not part of this organization.', { status: 404, code: 'NOT_FOUND' });
    if (kind === 'invite' && m.state !== 'invited') throw new InputError(m.name + ' is not waiting to join. Invite them first, or add a device once they have joined.', { code: 'NOT_INVITED' });
    if (kind === 'device' && m.state !== 'active') throw new InputError('Only someone who has joined can add a device.', { code: 'NOT_ACTIVE' });
    const label = kind === 'invite' ? 'Invitation for ' + m.name : 'Device for ' + m.name;
    const out = check(await service.createPairing(token(), { memberId: m.id, kind, label: label.slice(0, 80) }), 'the code');
    const replaced = change((r) => {
      const old = r.pairings.filter((x) => x.memberId === m.id && x.kind === kind && x.state === 'waiting');
      for (const p of old) p.state = 'replaced';
      r.pairings.push({ pairingId: out.pairingId, memberId: m.id, kind, expiresAt: iso(out.expiresAt), state: 'waiting', createdAt: new Date(now()).toISOString() });
      return old.map((p) => p.pairingId);
    });
    for (const id of replaced) await service.deletePairing(token(), id).catch(() => {});
    wake();
    return { pairingId: out.pairingId, code: out.code, expiresAt: iso(out.expiresAt), kind, link: siteUrl ? siteUrl + '/office/#pair=' + out.code.replace('-', '') : null };
  }

  async function ownerPair({clientId, ...payload}) {
    const s = store(), t = token(), owner = s.ownerMember();
    return applyRemotePairing(s, {memberId:owner.id,deviceId:'local-owner-browser',actionId:clientId,payload:{format:'staffmor.device-action',version:1,type:'pair',...payload}}, {
      pair, now,
      cancelPair: async id => { settle(id,p=>p.state='refused');await service.deletePairing(t,id); },
      pairingState: id => read().pairings.find(p=>p.pairingId===id),
      stillBound: () => orgId()===s.id&&bearer()===t,
    });
  }

  async function pass() {
    if (closed) return;
    const t = bearer();
    if (!t || !orgId()) return;
    const s = store();
    const originalOwner=s.ownerMember();let emailOwnerBound=false;
    if(service.ownerContext && originalOwner?.state==='active' && originalOwner.role==='owner' && originalOwner.principal){
      try {
        const manifestFile=path.join(path.dirname(dataDir),'staffmor.json');
        if(fs.existsSync(manifestFile)){
          const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
          const fingerprint=createHash('sha256').update(JSON.stringify([s.id,manifest.workspaceId,originalOwner.id,originalOwner.principal,t])).digest('hex');
          if(manifest.orgId===s.id){
            emailOwnerBound=read().emailOwnerBinding===fingerprint;
            if(!emailOwnerBound){const bound=await service.ownerContext(t,{orgId:s.id,workspaceId:manifest.workspaceId,memberId:originalOwner.id,ownerPrincipal:originalOwner.principal});if(bound.status===200&&bound.body?.bound===true&&bearer()===t&&orgId()===s.id){change(r=>r.emailOwnerBinding=fingerprint);emailOwnerBound=true;}}
          }
        }
      } catch { log('relay: owner email restoration is unavailable; existing device routes are preserved'); }
    }
    for (const p of read().pairings.filter((x) => x.state === 'waiting')) {
      if (Date.parse(p.expiresAt) <= now()) {
        settle(p.pairingId, (q) => (q.state = 'expired'));
        continue;
      }
      const g = await service.getPairing(t, p.pairingId);
      if (g.status === 404 || (g.body && g.body.state === 'expired')) {
        settle(p.pairingId, (q) => (q.state = 'expired'));
        continue;
      }
      if (g.status !== 200 || !g.body || g.body.state !== 'claimed' || !g.body.device) continue;
      const d = g.body.device;
      if (d.memberId && d.memberId !== p.memberId) {
        settle(p.pairingId, (q) => (q.state = 'refused'));
        log('relay: a claimed device named another member; not confirmed');
        continue;
      }
      if (read().pairings.find((x) => x.pairingId === p.pairingId)?.state !== 'waiting') continue;
      if (p.kind === 'invite') {
        try {
          s.acceptInvitation(p.memberId);
        } catch (e) {
          settle(p.pairingId, (q) => (q.state = 'refused'));
          await service.deleteDevice(t, d.deviceId).catch(() => {});
          log('relay: invitation no longer open: ' + e.message);
          continue;
        }
      }
      settle(p.pairingId, (q, r) => {
        q.state = 'confirmed';
        q.deviceId = d.deviceId;
        r.revoked = r.revoked.filter((x) => x !== q.memberId);
        r.devices[d.deviceId] = { memberId: q.memberId, name: d.name || 'Device', seq: 0, sentHash: null, sentAt: 0, pairedAt: new Date(now()).toISOString() };
      });
      lastActivity = now();
    }
    for (const d of Object.values(read().devices)) {
      const m = s.member(d.memberId);
      if (m && m.state === 'active') continue;
      const del = read().revoked.includes(d.memberId) ? null : await service.deleteMemberDevices(t, d.memberId);
      change((r) => {
        if (del && (del.status === 204 || del.status === 404) && !r.revoked.includes(d.memberId)) r.revoked.push(d.memberId);
        if (r.revoked.includes(d.memberId)) for (const [id, x] of Object.entries(r.devices)) if (x.memberId === d.memberId) delete r.devices[id];
      });
    }
    if (!emailOwnerBound && !Object.keys(read().devices).length && !read().pairings.some((x) => x.state === 'waiting')) return;
    let quietCheck = null;
    if (typeof service.wakeMark === 'function' && now() >= noWakeMarkUntil && now() - lastActivity >= RECENT_FOR_MS && now() - lastAsked >= WATCHED_FOR_MS && !read().pairings.some((x) => x.state === 'waiting')) {
      let w = null;
      try { w = await service.wakeMark(t); } catch { w = null; }
      const mark = w && w.status === 200 && w.body && (typeof w.body.mark === 'string' || w.body.mark === null) ? { value: w.body.mark } : null;
      if (!mark) noWakeMarkUntil = now() + NO_WAKE_MARK_RETRY_MS;
      if (mark && quiet && mark.value === quiet.value && now() - quiet.at < QUIET_FULL_CHECK_MS) { quietAsks += 1; return; }
      if (mark && (!quiet || mark.value === quiet.value)) quietCheck = mark;
      else if (mark && quiet) { lastAsked = now(); log('relay: a device asked for this office; checking for work'); }
    }
    const wasQuiet = quiet !== null;
    quiet = null;
    fullChecks += 1;
    const inbox = await service.inbox(t, quietCheck ? QUIET_EXPECT_MS : nextInterval());
    if (inbox.status === 429 || inbox.status >= 500) check(inbox, 'checking device actions');
    if (inbox.status === 200 && inbox.body) {
      const listed = new Map((inbox.body.devices || []).map((d) => [d.deviceId, d.memberId]));
      change((r) => {
        for (const id of Object.keys(r.devices)) if (!listed.has(id)) delete r.devices[id];
        const owner=s.ownerMember();if(bearer()===t&&orgId()===s.id&&owner?.state==='active'&&owner.role==='owner'&&owner.id===originalOwner.id&&owner.principal===originalOwner.principal){for(const d of inbox.body.devices||[]){if(d.ownerEmailAuthorized===true&&d.memberId===owner.id&&!r.devices[d.deviceId])r.devices[d.deviceId]={memberId:owner.id,name:d.name||'Owner device',seq:0,sentHash:null,sentAt:0,pairedAt:new Date(now()).toISOString()};}}

      });
      const answer = async (a, result) => {
        const posted = await service.postResult(t, a.deviceId, a.actionId, { status: result.status, reason: result.reason || null, reply: result.reply ?? null });
        if (!(posted && posted.status >= 200 && posted.status < 300)) noteRefusedResult(a, posted);
      };
      let reads = [];
      const answerReads = async () => {
        const batch = reads;
        reads = [];
        for (let i = 0; i < batch.length; i += 4) {
          const settled = await Promise.allSettled(batch.slice(i, i + 4).map((send) => send()));
          const failed = settled.find((x) => x.status === 'rejected');
          if (failed) throw failed.reason;
        }
      };
      for (const a of inbox.body.actions || []) {
        const isRead = Boolean(a.payload && (a.payload.type==='fetch'||a.payload.type==='catalog'&&['directory','search','browse'].includes(a.payload.op)||a.payload.type==='agent-stream'&&['read','history-page'].includes(a.payload.op)));
        if (!isRead) await answerReads();
        const known = read().devices[a.deviceId];
        let result;
        try {
        result = !known || listed.get(a.deviceId) !== known.memberId || a.memberId !== known.memberId
          ? { status: 'rejected', reason: 'REVOKED' }
          : a.payload?.type === 'mention-post' && a.payload.selectedSkillKeys
            ? await applyRemoteSelectedSkillSend(s,{memberId:known.memberId,deviceId:a.deviceId,actionId:a.actionId,payload:a.payload,stillBound:()=>orgId()===s.id&&bearer()===t&&read().devices[a.deviceId]?.memberId===known.memberId&&listed.get(a.deviceId)===known.memberId})
          : a.payload?.type === 'catalog'
            ? await applyRemoteCatalog(s,{memberId:known.memberId,deviceId:a.deviceId,payload:a.payload,stillBound:()=>orgId()===s.id&&bearer()===t&&read().devices[a.deviceId]?.memberId===known.memberId&&listed.get(a.deviceId)===known.memberId})
          : a.payload?.type === 'broadcast'
            ? applyRemoteBroadcast(s,{memberId:known.memberId,deviceId:a.deviceId,actionId:a.actionId,payload:a.payload,stillBound:()=>orgId()===s.id&&bearer()===t&&read().devices[a.deviceId]?.memberId===known.memberId&&listed.get(a.deviceId)===known.memberId})
          : a.payload?.type === 'agent-stream'
            ? await applyRemoteAgentStream(s,{memberId:known.memberId,deviceId:a.deviceId,actionId:a.actionId,payload:a.payload,stillBound:()=>orgId()===s.id&&bearer()===t&&read().devices[a.deviceId]?.memberId===known.memberId&&listed.get(a.deviceId)===known.memberId},{controller:streamsFor(s)})
          : a.payload?.type === 'pair'
            ? await applyRemotePairing(s, { memberId: known.memberId, deviceId: a.deviceId, actionId: a.actionId, payload: a.payload }, {
              pair,
              cancelPair: async id => { settle(id, p => p.state='refused');await service.deletePairing(t,id); },
              pairingState: id => read().pairings.find(p => p.pairingId === id),
              stillBound: () => orgId() === s.id && bearer() === t && read().devices[a.deviceId]?.memberId === known.memberId && listed.get(a.deviceId) === known.memberId,
              now,
            })
            : await applyDeviceAction(s, { memberId: known.memberId, deviceId: a.deviceId, actionId: a.actionId, payload: a.payload, stillBound:()=>orgId()===s.id&&bearer()===t&&read().devices[a.deviceId]?.memberId===known.memberId&&listed.get(a.deviceId)===known.memberId });
        } catch (e) {
          if (e instanceof ServiceUnavailable || closed) throw e;
          actionFaults += 1;
          lastActionFault = { actionId: a.actionId, deviceId: a.deviceId, type: typeof a.payload?.type === 'string' ? a.payload.type.slice(0, 40) : null, at: new Date(now()).toISOString() };
          log('relay: action ' + a.actionId + ' (' + (lastActionFault.type || 'unknown') + ') could not be applied: ' + (e && e.message ? e.message : String(e)));
          result = { status: 'rejected', reason: 'INVALID', reply: { message: ACTION_FAULT, code: 'OFFICE_ERROR' } };
        }
        if(a.payload?.type==='catalog'&&a.payload.op==='create'&&result.reply?.catalog?.state==='SEAT_AND_DM_ACCEPTED')s.ensureKeys(path.join(dataDir,'access',s.id));
        if (result.status === 'applied' && a.payload.type === 'fetch' && !a.payload.what && typeof a.payload.follow === 'boolean') {
          change(r => {
            const current = r.devices[a.deviceId];
            if (!current || current.memberId !== known.memberId) return;
            if (a.payload.follow) current.followChannelId = a.payload.channelId;
            else if (current.followChannelId === a.payload.channelId) delete current.followChannelId;
          });
        }
        if (isRead) reads.push(() => answer(a, result));
        else await answer(a, result);
        lastActivity = now();
      }
      await answerReads();
      if (inbox.body.activeDevices > 0) lastActivity = now();
      if (quietCheck && now() - lastActivity >= RECENT_FOR_MS) {
        quiet = { value: quietCheck.value, at: now() };
        if (!wasQuiet) log('relay: no device used for half an hour; asking only for the wake mark until one asks');
      }
    }
    const out = {};
    const deviceEntries = Object.entries(read().devices);
    let stamp = null, stampDevices = null, stampOnboarding = null;
    if (deviceEntries.length) {
      try {
        stampOnboarding = onboardingState(s);
        stampDevices = status();
        const stampT0 = performance.now();
        stamp = computeStateStamp(s, { devices: stampDevices, onboarding: stampOnboarding });
        buildStats.stampChecks += 1;
        buildStats.stampMs += performance.now() - stampT0;
      } catch (e) {
        stamp = null; buildStats.stampErrors += 1;
        const fault = String((e && e.message) || e).slice(0, 160);
        if (stampFault !== fault) { stampFault = fault; log('relay: the state stamp could not be made, so every view is built as before: ' + fault); }
      }
      if (stamp !== null) stampFault = null;
    }
    const consider = (deviceId, d, state, hash, observed) => {
      const renewAfter=state.home?.appearance?.logo?STATE_EVERY_MS-60*1000:STATE_EVERY_MS;
      const age = now() - d.sentAt;
      const observedDue = now() - lastActivity < IN_USE_FOR_MS ? age >= OBSERVED_IN_USE_MS : observed !== d.sentObserved && age >= OBSERVED_IDLE_MS;
      if (hash === d.sentHash && age < renewAfter && !observedDue) return;
      const payload = { ...state, access: { ...state.access, syncedAt: new Date(now()).toISOString() } };
      const bytes = Buffer.byteLength(JSON.stringify(payload));
      if (bytes > 96 * 1024) {
        snapshotPublication = {version:1,attemptedAt:new Date(now()).toISOString(),state:'capacity-blocked',httpStatus:null,deviceCount:1,acceptedCount:0,payloadBatchBytes:null,requestBodyBytes:null,maxPayloadBytes:bytes,maxAttemptedSeq:null,acceptedAt:null,code:'SNAPSHOT_CAPACITY',snapshots:[{deviceId,seq:null,accepted:false,...snapshotCapacityEvidence(payload)}]};
        const sectionBytes = Object.fromEntries(['needsYou','inProgress','finished','conversations','team','drafts','home','conversationFeed'].map(k => [k, Buffer.byteLength(JSON.stringify(payload[k] ?? null))]));
        const homeBytes = Object.fromEntries(['inbox','priorities','order','connectedApps','onboarding','composer','logoCacheAuthority'].map(k => [k, Buffer.byteLength(JSON.stringify(payload.home?.[k] ?? null))]));
        const inboxBytes = Object.fromEntries(['pending','history','historyCounts'].map(k => [k, Buffer.byteLength(JSON.stringify(payload.home?.inbox?.[k] ?? null))]));
        throw new InputError(`The current device snapshot is ${bytes}/98304 bytes. Section bytes: ${JSON.stringify(sectionBytes)}; Home bytes: ${JSON.stringify(homeBytes)}; Inbox bytes: ${JSON.stringify(inboxBytes)}. Original pairing and last confirmed state are kept; no snapshot was sent.`, {status:502,code:'SNAPSHOT_CAPACITY'});
      }
      out[deviceId] = { seq: Math.max(d.seq + 1, now()), payload, hash, observed };
    };
    const built = new Map();
    const seenState = new Set(), seenFeed = new Set();
    for (const [deviceId, d] of deviceEntries) {
      const followed = read().devices[deviceId]?.followChannelId;
      const cacheKey = followed ? d.memberId + '|' + followed : d.memberId;
      (followed ? seenFeed : seenState).add(cacheKey);
      const cached = followed ? feedCache.get(cacheKey) : stateCache.get(cacheKey);
      const age = now() - d.sentAt;
      const timeDue = !d.sentHash || age >= (now() - lastActivity < IN_USE_FOR_MS ? OBSERVED_IN_USE_MS : OBSERVED_IDLE_MS);
      if (cached && stamp !== null && cached.stamp === stamp && !timeDue && cached.hash === d.sentHash && s.member(d.memberId)?.state === 'active') { buildStats.skips += 1; continue; }
      if (!built.has(d.memberId)) {
        try {
          const state = memberState(s, d.memberId, { devices: stampDevices || status(), onboarding: stampOnboarding });
          buildStats.builds += 1;
          const one = { state, hash: viewHash(state), observed: observedHash(state) };
          if (stamp !== null) { stateCache.set(d.memberId, { stamp, hash: one.hash }); seenState.add(d.memberId); }
          built.set(d.memberId, one);
        } catch {
          stateCache.delete(d.memberId);
          built.set(d.memberId, null);
        }
      }
      const one = built.get(d.memberId);
      if (!one) continue;
      const decorated = { ...one.state, home:{...one.state.home,logoCacheAuthority:logoCacheAuthority(s,{memberId:d.memberId,deviceId,devices:(stampDevices || status()).devices,now:now()})} };
      const state = withConversationFeed(s, d.memberId, decorated, followed);
      const hash = followed ? viewHash(state) : one.hash;
      const observed = followed ? observedHash(state) : one.observed;
      if (followed) { buildStats.feedBuilds += 1; if (stamp !== null) feedCache.set(cacheKey, { stamp, hash }); }
      consider(deviceId, d, state, hash, observed);
    }
    for (const k of [...stateCache.keys()]) if (!seenState.has(k)) stateCache.delete(k);
    for (const k of [...feedCache.keys()]) if (!seenFeed.has(k)) feedCache.delete(k);
    if (Object.keys(out).length) {
      const states = Object.fromEntries(Object.entries(out).map(([id, v]) => [id, { seq: v.seq, payload: v.payload }]));
      const receipt = {version:1,attemptedAt:new Date(now()).toISOString(),state:'sending',httpStatus:null,deviceCount:Object.keys(states).length,acceptedCount:0,payloadBatchBytes:Buffer.byteLength(JSON.stringify(states)),requestBodyBytes:Buffer.byteLength(JSON.stringify({devices:states})),maxPayloadBytes:Math.max(...Object.values(states).map(v=>Buffer.byteLength(JSON.stringify(v.payload)))),maxAttemptedSeq:Math.max(...Object.values(states).map(v=>v.seq)),acceptedAt:null,code:null,snapshots:Object.entries(states).map(([deviceId,v])=>({deviceId,seq:v.seq,accepted:false,...snapshotCapacityEvidence(v.payload)}))};
      snapshotPublication = receipt;
      let put;
      try { put = await service.putState(t, states); }
      catch {
        snapshotPublication = {...receipt,state:'uncertain',code:'SNAPSHOT_TRANSPORT_UNCERTAIN'};
        throw new ServiceUnavailable('The current device snapshot could not be confirmed. The original pairing and last confirmed state are kept.');
      }
      const httpStatus = Number.isInteger(put?.status) ? put.status : null;
      if (httpStatus !== 200) {
        snapshotPublication = {...receipt,state:'refused',httpStatus,code:put?.code || 'SNAPSHOT_PUBLISH_REFUSED'};
        if (httpStatus === 429 || (httpStatus !== null && httpStatus >= 500)) {
          throw new ServiceUnavailable('The Staffmor service is busy or unavailable (publishing device snapshot).', {
            status: httpStatus,
            code: put?.code || (httpStatus === 429 ? 'RATE_LIMITED' : 'SERVICE_UNAVAILABLE'),
            retryAfterMs: parseRetryAfterMs(put?.headers),
          });
        }
        throw new InputError('The service did not accept this office’s current device snapshot'+(httpStatus===null?'':' (HTTP '+httpStatus+')')+'. The original pairing and last confirmed state are kept.', {status:502,code:'SNAPSHOT_PUBLISH_REFUSED'});
      }
      if (!Array.isArray(put?.body?.stored) || put.body.stored.length > 200 || put.body.stored.some(id=>typeof id!=='string')) {
        snapshotPublication = {...receipt,state:'unverified',httpStatus,code:'SNAPSHOT_ACK_UNVERIFIED'};
        throw new InputError('The service response did not confirm which current device snapshots were stored. Original pairing and receipts are kept.', {status:502,code:'SNAPSHOT_ACK_UNVERIFIED'});
      }
      {
        const stored = new Set(put.body.stored);
        const acceptedCount = Object.keys(out).filter(id=>stored.has(id)).length;
        change((r) => {
          for (const id of Object.keys(out)) {
            const d = r.devices[id];
            if (!d) continue;
            Object.assign(d, stored.has(id) ? { seq: out[id].seq, sentHash: out[id].hash, sentObserved: out[id].observed, sentAt: now() } : { seq: out[id].seq });
          }
        });
        snapshotPublication = {...receipt,state:acceptedCount===receipt.deviceCount?'accepted':acceptedCount?'partial':'unaccepted',httpStatus,acceptedCount,acceptedAt:acceptedCount?new Date(now()).toISOString():null,code:acceptedCount===receipt.deviceCount?null:'SNAPSHOT_NOT_ACCEPTED',snapshots:receipt.snapshots.map(v=>({...v,accepted:stored.has(v.deviceId)}))};
        if (acceptedCount !== receipt.deviceCount) throw new InputError('The service has not accepted all current device snapshots. Existing sequence reconciliation will retry; pairing and last confirmed snapshots are kept.', {status:502,code:'SNAPSHOT_NOT_ACCEPTED'});
      }
    }
  }
  function tick() {
    const run = passes.then(pass);
    passes = run.catch(() => {});
    return run;
  }

  const nextInterval = () => { const quiet = now() - lastActivity; return quiet < IN_USE_FOR_MS ? ACTIVE_MS : quiet < RECENT_FOR_MS ? RECENT_MS : IDLE_MS; };
  const plan = (ms) => {
    if (closed) return;
    if (timer) unschedule(timer);
    timer = schedule(loop, ms);
  };
  const failureBackoffMs = (err) => {
    consecutiveFailures++;
    const retryAfter = err && Number.isFinite(err.retryAfterMs) && err.retryAfterMs > 0 ? err.retryAfterMs : 0;
    const isCap = err && (err.code === 'OFFICE_MONTHLY_CAP' || err.status === 429);
    const maxCapMs = 60 * 60 * 1000;
    if (retryAfter > 0) {
      const waitMs = Math.min(maxCapMs, Math.max(5000, retryAfter));
      if (isCap) backoffUntil = now() + waitMs;
      return waitMs;
    }
    const expMs = Math.min(15 * 60 * 1000, 5000 * Math.pow(2, Math.min(consecutiveFailures - 1, 8)));
    if (isCap) backoffUntil = now() + expMs;
    return jitter(expMs);
  };
  async function loop() {
    timer = null;
    if (closed) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    let nextWaitMs = null;
    try {
      await tick();
      lastError = null;
      consecutiveFailures = 0;
      backoffUntil = 0;
    } catch (e) {
      lastError = e.message;
      log('relay: ' + e.message);
      nextWaitMs = failureBackoffMs(e);
    }
    running = false;
    if (nextWaitMs !== null) {
      again = false;
      plan(nextWaitMs);
    } else if (again) {
      again = false;
      plan(50);
    } else plan(jitter(nextInterval()));
  }
  function wake() {
    if (closed) return;
    if (backoffUntil > now()) return;
    if (running) again = true;
    else plan(50);
  }

  function status() {
    const r = read();
    return {
      available: Boolean(bearer()),
      lastError,
      snapshotPublication,
      pairings: r.pairings.filter((p) => p.state === 'waiting' && Date.parse(p.expiresAt) > now()).map((p) => ({ pairingId: p.pairingId, memberId: p.memberId, kind: p.kind, expiresAt: p.expiresAt })),
      devices: Object.entries(r.devices).map(([deviceId, d]) => ({ deviceId, memberId: d.memberId, name: d.name, pairedAt: d.pairedAt })),
    };
  }
  async function disconnect(deviceId) {
    if (!read().devices[deviceId]) throw new InputError('That device was not found.', { status: 404, code: 'NOT_FOUND' });
    const del = await service.deleteDevice(token(), deviceId);
    if (del.status !== 204 && del.status !== 404) check(del, 'disconnecting the device');
    change((r) => {
      delete r.devices[deviceId];
    });
    return status();
  }

  plan(1000);
  return {
    pair,
    ownerPair,
    tick,
    wake,
    status,
    disconnect,
    actionFaults: () => ({ count: actionFaults, last: lastActionFault }),
    quietState: () => ({ quiet: quiet !== null, since: quiet ? quiet.at : null, quietAsks, fullChecks }),
    stateStats: () => ({ ...buildStats }),
    close() {
      closed = true;
      if (timer) unschedule(timer);
    },
  };
}

export function stateStampParts(store, { devices = null, onboarding = null } = {}) {
  const nowIso = store.clock().toISOString();
  const agents = {};
  const activity = store.activityView();
  for (const [id, a] of Object.entries(activity.seats)) {
    agents[id] = [a.state || null, a.label || null, a.stale ?? null, a.provider || null, store.connectionView(id === 'staffmor' ? null : id).state];
  }
  return {
    epoch: store.changeEpoch,
    data: store.db.prepare('SELECT total_changes() AS n').get().n + ':' + store.db.prepare('PRAGMA data_version').get().data_version,
    live: store.liveRevision,
    agents,
    claims: store.db.prepare('SELECT message_id, lease_until FROM claims WHERE ended_at IS NULL ORDER BY message_id').all()
      .map((c) => [c.message_id, c.lease_until > nowIso ? 1 : 0]),
    snoozes: store.db.prepare('SELECT member_id, message_id FROM member_attention WHERE snoozed_until > ? ORDER BY member_id, message_id').all(nowIso)
      .map((r) => [r.member_id, r.message_id]),
    presence: [...store.presence].sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([id, p]) => [id, p.via ?? null, p.reachable ? 1 : 0, store.connectionView(id === 'staffmor' ? null : id).state]),
    work: [...store.conversationActivity.keys()].sort()
      .map((id) => { const a = store.conversationActivityFor(id); return a ? [id, a.turnId, a.state, a.stale, store.conversationActivity.get(id)?.noticeId ?? null] : [id]; }),
    invites: store.db.prepare("SELECT id FROM members WHERE state = 'invited' AND invite_expires_at > ? ORDER BY id").all(nowIso)
      .map((r) => r.id),
    license: (store.entitlement && store.entitlement.license && store.entitlement.license.validUntil) || null,
    media: publicMediaCapability(store),
    onboarding: onboarding ?? null,
    devices: devices ? { available: Boolean(devices.available), lastError: devices.lastError || null, list: (devices.devices || []).map((d) => [d.deviceId, d.memberId, d.name, d.pairedAt]) } : null,
  };
}
export function computeStateStamp(store, extras = {}) {
  return createHash('sha256').update(JSON.stringify(stateStampParts(store, extras))).digest('hex');
}

function viewHash(payload) {
  const view = { ...payload, access: { ...payload.access, syncedAt: null }, home:{...payload.home,logoCacheAuthority:null} };
  return createHash('sha256').update(JSON.stringify(view, (key, value) => (key === 'observedAt' ? undefined : value))).digest('hex');
}
function observedHash(payload) {
  const times = [];
  const collect = (value) => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') for (const [key, v] of Object.entries(value)) { if (key === 'observedAt') times.push(v); else collect(v); }
  };
  collect([payload.staffmor, payload.team, payload.home?.connectedApps]);
  return createHash('sha256').update(JSON.stringify(times)).digest('hex');
}

export function snapshotCapacityEvidence(payload) {
  const serialized=JSON.stringify(payload), bytes=Buffer.byteLength(serialized), limitBytes=96*1024;
  const digest=value=>createHash('sha256').update(value).digest('hex');
  const size=value=>Buffer.byteLength(JSON.stringify(value??null));
  const grown=JSON.parse(serialized), probes=[];
  const largest=(groups)=>groups.flatMap(([name,rows])=>Array.isArray(rows)&&rows.length?
    [{name,rows,row:rows.reduce((a,b)=>size(a)>=size(b)?a:b)}]:[]).sort((a,b)=>size(b.row)-size(a.row))[0];
  const work=largest([['needsYou',grown.needsYou],['inProgress',grown.inProgress],['finished',grown.finished]]);
  const inbox=largest([['home.inbox.pending',grown.home?.inbox?.pending],['home.inbox.history',grown.home?.inbox?.history]]);
  for(const source of [work,inbox].filter(Boolean)) {
    const originalRow=JSON.stringify(source.row);
    for(let n=0;n<5;n++) source.rows.push(JSON.parse(originalRow));
    probes.push({collection:source.name,sourceRowSha256:digest(originalRow),addedRows:5});
  }
  const growthJson=JSON.stringify(grown), growthBytes=Buffer.byteLength(growthJson);
  return {limitBytes,payloadBytes:bytes,inboxBytes:size(payload.home?.inbox),headroomBytes:limitBytes-bytes,
    payloadSha256:digest(serialized),syncedAt:payload.access?.syncedAt??null,
    sectionBytes:Object.fromEntries(['needsYou','inProgress','finished','conversations','team','drafts','home','conversationFeed'].map(k=>[k,size(payload[k])])),
    inboxSectionBytes:Object.fromEntries(['pending','history','historyCounts'].map(k=>[k,size(payload.home?.inbox?.[k])])),
    growth:{basis:'exact-current-complete-device-payload',method:'five-additional-copies-of-largest-current-work-and-inbox-preview',
      scope:'serialized capacity only; duplicates are probe input, never delivered or persisted',probes,
      available:probes.length>0,payloadBytes:growthBytes,addedBytes:growthBytes-bytes,headroomBytes:limitBytes-growthBytes,
      fits:probes.length>0?growthBytes<=limitBytes:null,payloadSha256:digest(growthJson),
      originalUnchanged:JSON.stringify(payload)===serialized}};
}

function defaultSchedule(fn, ms) {
  const t = setTimeout(() => {
    Promise.resolve(fn()).catch((e) => console.error('Staffmor relay: ' + e.message));
  }, ms);
  t.unref?.();
  return t;
}
