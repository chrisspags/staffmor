import { InputError, obj, str } from './validate.mjs';
import { LIMITS } from './contract.mjs';
import { requireFeature } from './features.mjs';
import { isId } from './ids.mjs';
import { ACTION_FORMAT, PAYLOAD_VERSION, retryKey } from './relay-payloads.mjs';
const reject = (reason, message, memberId = null) => ({status:'rejected',reason,reply:{message,...(memberId ? {memberId}: {})}});
export async function applyRemotePairing(store, {memberId,deviceId,actionId,payload}, {pair,cancelPair,pairingState,stillBound,now = () => Date.now()}) {
 let owner,request,key;
 try {
  owner=store.requireActiveMember(memberId);
  if(typeof deviceId!=='string'||!deviceId||deviceId.length>80||typeof actionId!=='string'||actionId.length<8||actionId.length>64) throw new InputError('Keep the original bounded device/action identity.');
  if(owner.role!=='owner'||!stillBound()) return reject('NOT_ALLOWED','Only the current owner’s bound device can create a code.');
  obj(payload,'The pairing action',['format','version','type','kind','memberId','name','contact'],['format','version','type','kind']);
  if(payload.format!==ACTION_FORMAT||payload.version!==PAYLOAD_VERSION||payload.type!=='pair'||!['device','invite'].includes(payload.kind)) throw new InputError('Choose device or invite in the current pairing format.');
  const row=store.orgRow();
  requireFeature(row.plan,'devices.pair',row.activation,{used:store.seatUse().used,limit:row.enabled_seat_limit});
  request={kind:payload.kind};
  if(payload.kind==='device') {
   if(payload.name!==undefined||payload.contact!==undefined||(payload.memberId!==undefined&&payload.memberId!==owner.id)) return reject('NOT_ALLOWED','Add a device only for your own owner membership.');
   request.memberId=owner.id;
  } else {
   requireFeature(row.plan,'members.invite',row.activation,{used:store.seatUse().used,limit:row.enabled_seat_limit});
   if(payload.memberId!==undefined) {
    if(!isId('mem',payload.memberId)||payload.name!==undefined||payload.contact!==undefined) return reject('NOT_ALLOWED','Choose an existing open invitation.');
    request.memberId=payload.memberId;
   } else {
    request.name=str(payload.name,'The name',{min:1,max:LIMITS.seatName});
    request.contact=payload.contact===undefined||payload.contact===null?'':str(payload.contact,'The contact',{max:120});
   }
  }
  key=retryKey(deviceId,actionId);
 } catch(e) { return reject(e.code==='NOT_A_MEMBER'?'REVOKED':'INVALID',e.message); }
 const scope='remote-pair:'+owner.id, serialized=JSON.stringify(request);
 const previous=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(scope,key);
 const replay=(saved)=>{
  const result=JSON.parse(saved.result);
  if(saved.request!==serialized) return reject('ACTION_ID_REUSED','This original action has different pairing details.');
  const member=store.member(result.memberId);
  if(!member||!['active','invited'].includes(member.state)||(request.kind==='device'&&(member.id!==owner.id||member.state!=='active')))
   return reject('REVOKED','The original membership is no longer available.',result.memberId);
  if(result.state!=='ready') return reject('PAIR_UNCERTAIN','The original code request could not be confirmed. Check the original result; a new code requires an explicit new request.',result.memberId);
  const state=pairingState(result.pairing.pairingId);
  if(state?.state==='confirmed'&&member.state==='active') return {status:'applied',reply:{pairing:{...result.pairing,code:null,link:null,state:'confirmed'},memberId:result.memberId,replayed:true}};
  if(!state||state.state!=='waiting'||(request.kind==='invite'&&member.state!=='invited')||Date.parse(result.pairing.expiresAt)<=now()) return reject('PAIR_ENDED','This original code is no longer open. Create a new code only if you intend to replace it.',result.memberId);
  return {status:'applied',reply:{pairing:result.pairing,memberId:result.memberId,replayed:true}};
 };
 if(previous) return replay(previous);
 if(request.kind==='invite'&&request.memberId&&store.member(request.memberId)?.state!=='invited')
  return reject('NOT_ALLOWED','Choose an existing open invitation.');
 let target;
 try {
  target=store.tx(()=>{
   const member=request.memberId?store.member(request.memberId):store.inviteMember({name:request.name,contact:request.contact});
   if(!member) throw new InputError('That membership is no longer available.');
   store.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)').run(scope,key,serialized,JSON.stringify({state:'pending',memberId:member.id}),new Date(now()).toISOString());
   return member;
  });
 } catch(e) { return reject('INVALID',e.message); }
 let pairing;
 try { pairing=await pair({memberId:target.id,kind:request.kind}); }
 catch { return reject('PAIR_UNCERTAIN','The original code request could not be confirmed. The reservation is retained; check this original action before explicitly requesting another code.',target.id); }
 const member=store.member(target.id),liveOwner=store.member(owner.id);
 if(!stillBound()||liveOwner?.state!=='active'||liveOwner.role!=='owner'||member?.state!==(request.kind==='device'?'active':'invited')) {
  await cancelPair(pairing.pairingId).catch(()=>{});
  return reject('REVOKED','The owner/device or invitation changed while the code was being requested.',target.id);
 }
 store.db.prepare('UPDATE priority_saves SET result=? WHERE scope=? AND client_id=?').run(JSON.stringify({state:'ready',memberId:target.id,pairing}),scope,key);
 return {status:'applied',reply:{pairing,memberId:target.id,replayed:false}};
}
