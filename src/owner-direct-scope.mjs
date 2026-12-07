import {InputError, clientId as retryKey, obj} from './validate.mjs';

const scope = seatId => 'staffmor.owner-direct-scope.v1:' + seatId;
const denied = (code, message, status = 409) => new InputError(message, {code, status});
const fields = ['version','orgId','seatId','ownerMemberId','channelId','generation'];
export function sameDirectScope(a, b) {
  return Boolean(a && b && Object.keys(a).length === fields.length && Object.keys(b).length === fields.length &&
    a.version === 1 && Number.isSafeInteger(a.generation) && a.generation >= 0 && fields.every(k => a[k] === b[k]));
}

function read(store, seatId) {
  const row = store.db.prepare('SELECT result FROM priority_saves WHERE scope=? AND client_id=?').get(scope(seatId), 'policy');
  if (!row) return byDefault(store, seatId, 0);
  try {
    const p = JSON.parse(row.result);
    if (p.version !== 1 || p.orgId !== store.id || p.seatId !== seatId || !Number.isSafeInteger(p.generation) || p.generation < 1) throw Error();
    if (p.enabled === false && typeof p.reason === 'string' && Number.isFinite(Date.parse(p.at))) return byDefault(store, seatId, p.generation);
    if (typeof p.enabled !== 'boolean' || !p.ownerMemberId || !p.channelId || !Object.hasOwn(p,'sharedOnlyAt') ||
      !Object.hasOwn(p,'expiresAt') || p.grantedBy !== p.ownerMemberId || !Number.isFinite(Date.parse(p.at)) || (p.expiresAt !== null && !Number.isFinite(Date.parse(p.expiresAt)))) throw Error();
    return p;
  } catch { return null; }
}
function byDefault(store, seatId, generation) {
  const owner = store.ownerMember(), seat = store.db.prepare('SELECT shared_only_at FROM seats WHERE id=?').get(seatId);
  const dm = owner && store.db.prepare("SELECT id FROM channels WHERE kind='direct' AND seat_id=? AND member_id=?").get(seatId, owner.id);
  return {version:1, orgId:store.id, seatId, ownerMemberId:owner?.id ?? null, channelId:dm?.id ?? null, generation, enabled:true,
    sharedOnlyAt:seat?.shared_only_at ?? null, expiresAt:null, byDefault:true};
}
export function directScopeFor(store, seatId, channelId) {
  const p = read(store, seatId);
  if (!p?.enabled || p.channelId !== channelId) return null;
  const seat = store.db.prepare('SELECT enabled,shared_only,shared_only_at FROM seats WHERE id=?').get(seatId);
  const owner = store.member(p.ownerMemberId), c = store.channel(channelId);
  if (!seat?.enabled || seat.shared_only !== 1 || seat.shared_only_at !== p.sharedOnlyAt ||
    !owner || owner.role !== 'owner' || owner.state !== 'active' || owner.id !== store.ownerMember()?.id ||
    !c || c.kind !== 'direct' || c.seat_id !== seatId || c.member_id !== owner.id ||
    (p.expiresAt !== null && Date.parse(p.expiresAt) <= store.clock().getTime())) return null;
  return Object.fromEntries(fields.map(k => [k, p[k]]));
}
export function ownerDirectStatus(store, seatId) {
  store.requireSeat(seatId);
  const p = read(store, seatId);
  if (!p) return {state:'unavailable', generation:null, effective:false};
  const seat = store.db.prepare('SELECT enabled,shared_only FROM seats WHERE id=?').get(seatId), owner = store.ownerMember();
  const effective = p.channelId ? Boolean(directScopeFor(store, seatId, p.channelId))
    : Boolean(p.enabled && seat?.enabled && seat.shared_only === 1 && owner?.role === 'owner' && owner.state === 'active');
  return {...p, state:p.byDefault?'default':p.enabled?'recorded':'disabled', effective};
}
function explicitOwner(store, memberId) {
  if (!memberId) throw denied('NOT_ALLOWED','An authenticated current owner is required.',403);
  const member = store.requireActiveMember(memberId);
  if (member.role !== 'owner' || member.id !== store.ownerMember().id) throw denied('NOT_ALLOWED','Only the current owner can change this DM exception.',403);
  return member;
}
function save(store, p, key, request) {
  const result = JSON.stringify(p), ns = scope(p.seatId);
  store.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)').run(ns,key,request,result,p.at);
  store.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?) ON CONFLICT(scope,client_id) DO UPDATE SET request=excluded.request,result=excluded.result,created_at=excluded.created_at').run(ns,'policy',request,result,p.at);
  store.touch();
}
export function setOwnerDirectScope(store, {seatId,memberId,...input}) {
  obj(input,'The owner DM exception',['clientId','expectedGeneration','enabled','ownerMemberId','channelId','confirmOwnerDm','expiresAt'],['clientId','expectedGeneration','enabled']);
  retryKey(input.clientId,'The original request key');
  if (!Number.isSafeInteger(input.expectedGeneration) || input.expectedGeneration < 0 || typeof input.enabled !== 'boolean') throw denied('INVALID_INPUT','Use a current generation and an explicit enabled choice.',422);
  return store.tx(() => {
    const owner = explicitOwner(store,memberId);
    store.requireSeat(seatId);
    const p = read(store,seatId);
    if (!p) throw denied('OWNER_DIRECT_STATE_UNAVAILABLE','The saved DM policy is incomplete; reconcile its original record first.');
    const request = JSON.stringify([store.id,seatId,owner.id,input.expectedGeneration,input.enabled,input.ownerMemberId,input.channelId,input.confirmOwnerDm??false,input.expiresAt??null]);
    const previous = store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(scope(seatId),'action:'+input.clientId);
    if (previous) {
      if (previous.request !== request) throw denied('RETRY_CONFLICT','This request key belongs to another policy change.');
      return {receipt:JSON.parse(previous.result), replayed:true, current:ownerDirectStatus(store,seatId)};
    }
    if (p.generation !== input.expectedGeneration) throw denied('OWNER_DIRECT_GENERATION_CHANGED','The DM policy changed; inspect its current generation first.');
    if (p.generation === Number.MAX_SAFE_INTEGER) throw denied('OWNER_DIRECT_STATE_UNAVAILABLE','The original generation counter needs reconciliation.');
    const c = store.channel(input.channelId);
    if (input.ownerMemberId !== owner.id || !c || c.kind !== 'direct' || c.member_id !== owner.id || c.seat_id !== seatId) throw denied('OWNER_DIRECT_WRONG_SCOPE','Select the original current-owner DM for this exact seat.',422);
    const seat = store.db.prepare('SELECT enabled,shared_only,shared_only_at FROM seats WHERE id=?').get(seatId);
    const expiresAt = input.expiresAt ?? null;
    if (expiresAt !== null && (typeof expiresAt !== 'string' || !Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= store.clock().getTime())) throw denied('INVALID_INPUT','An expiry must be a future timestamp.',422);
    if (input.enabled && (input.confirmOwnerDm !== true || !seat.enabled || seat.shared_only !== 1)) throw denied('OWNER_DIRECT_NOT_CONFIRMED','An enabled shared-only seat and explicit owner-DM confirmation are required.',422);
    const next = {version:1,orgId:store.id,seatId,ownerMemberId:owner.id,channelId:c.id,generation:p.generation+1,enabled:input.enabled,
      sharedOnlyAt:seat.shared_only_at,expiresAt,grantedBy:owner.id,at:store.clock().toISOString()};
    save(store,next,'action:'+input.clientId,request);
    store.coordination?.dependenciesChanged();
    return {receipt:next,replayed:false,current:ownerDirectStatus(store,seatId)};
  });
}
export function invalidateOwnerDirectScope(store, seatId, reason) {
  const p = read(store,seatId);
  if (!p?.enabled) return;
  const next = {...p,enabled:false,generation:p.generation+1,reason,at:store.clock().toISOString()};
  save(store,next,'invalidate:'+next.generation,JSON.stringify({reason}));
}
export function assertDirectEffect(store, seatId, channelId, token) {
  const c = store.channel(channelId);
  if (!seatId || !store.sharedOnly(seatId) || c?.kind !== 'direct') return;
  const current = directScopeFor(store,seatId,channelId);
  if (!sameDirectScope(token,current)) throw denied('OWNER_DIRECT_EFFECT_REFUSED','The current owner-DM scope and generation are required for this original effect.',403);
}

export function admitDirectNotice(original, fresh) {
  if (!original || !fresh || original.id !== fresh.id || original.messageId !== fresh.messageId ||
    original.channel?.id !== fresh.channel?.id || original.to?.seatId !== fresh.to?.seatId || original.text !== fresh.text) return false;
  if (original.directScope || fresh.directScope) return sameDirectScope(original.directScope,fresh.directScope);
  return true;
}
