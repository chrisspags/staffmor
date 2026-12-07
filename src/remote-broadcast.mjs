import {ACTION_FORMAT,PAYLOAD_VERSION,retryKey} from './relay-payloads.mjs';
import {requireFeature} from './features.mjs';
export function applyRemoteBroadcast(store,{memberId,deviceId,actionId,payload,stillBound=()=>false}){
 try{
  const row=store.orgRow();requireFeature(row.plan,'assistant.bridge',row.activation,{used:store.seatUse().used,limit:row.enabled_seat_limit});
  const member=store.requireActiveMember(memberId);if(member.role!=='owner')throw Object.assign(Error('Only the owner can broadcast.'),{code:'NOT_ALLOWED'});
  const fields={resolve:['token'],send:['snapshotId','token','text','attachments','uploadChannelId'],status:['messageId']}[payload?.op];
  if(!fields||payload.format!==ACTION_FORMAT||payload.version!==PAYLOAD_VERSION||payload.type!=='broadcast'||Object.keys(payload).some(k=>!['format','version','type','op',...fields].includes(k)))throw Object.assign(Error('Use the original broadcast action.'),{code:'INVALID_INPUT'});
  return store.tx(()=>{
   if(!stillBound())throw Object.assign(Error('The original device is no longer bound.'),{code:'REVOKED'});
   const viewer={member},clientId=retryKey(deviceId,actionId);
   const {format,version,type,op,token,...rest}=payload;const input=op==='resolve'?{...rest,token}:rest;
   if(op==='send'&&token!==undefined){const original=store.db.prepare("SELECT result FROM priority_saves WHERE scope=? AND json_extract(result,'$.snapshotId')=?").get('staffmor.broadcast-audience.v1:'+member.id,input.snapshotId);if(!original||JSON.parse(original.result).token!==token)throw Object.assign(Error('The original audience token changed.'),{code:'INVALID_INPUT'});}
   const out=op==='resolve'?store.resolveBroadcast({...input,clientId},viewer):op==='send'?store.sendBroadcast({...input,clientId},viewer,{deviceId}):store.broadcastStatus(input.messageId,viewer);
   if(!stillBound())throw Object.assign(Error('The original device binding changed.'),{code:'REVOKED'});
   return {status:'applied',reply:{broadcast:out,...(op==='send'?{messageId:out.messageId,channelId:out.channelId,seq:out.message.seq,replayed:out.replayed}:{})}};
  });
 }catch(e){return {status:'rejected',reason:e.code||'BROADCAST_UNAVAILABLE',reply:{message:'This original broadcast action was not applied.'}};}
}
