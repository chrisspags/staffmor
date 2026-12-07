import {ACTION_FORMAT,PAYLOAD_VERSION,retryKey} from './relay-payloads.mjs';
export async function applyRemoteAgentStream(store,{memberId,deviceId,actionId,payload,stillBound=()=>false},{controller=store.agentStreams}={}){
 const rejected=(reason,message)=>({status:'rejected',reason,reply:{message}});
 try{
  if(!stillBound())return rejected('REVOKED','The original device is no longer bound.');
  const m=store.requireActiveMember(memberId);
  if(m.role!=='owner')return rejected('NOT_ALLOWED','Only the owner can open native activity.');
  const allowed=payload?.op==='history-page'?['format','version','type','op','query','cursor','snapshot','limit']:['format','version','type','op','context','after','sessionId','turnId','generation','text'];
  if(!payload||payload.format!==ACTION_FORMAT||payload.version!==PAYLOAD_VERSION||payload.type!=='agent-stream'||!['read','steer','history-page'].includes(payload.op)||Object.keys(payload).some(k=>!allowed.includes(k)))return rejected('INVALID','Use the scoped original stream action.');
  let result;
  if(payload.op==='history-page'){const {format,version,type,op,...input}=payload;result=await controller.historyPage(memberId,input);}
  else if(payload.op==='read')result=await controller[payload.context?.history===true?'history':'read'](memberId,{context:payload.context,after:payload.after??0,limit:12});
  else result=await controller.steer(memberId,{context:payload.context,sessionId:payload.sessionId,turnId:payload.turnId,generation:payload.generation,text:payload.text,clientId:retryKey(deviceId,actionId)},stillBound);
  if(!stillBound()){return rejected('REVOKED','The device binding changed before the response.');}
  return {status:'applied',reply:{stream:result}};
 }catch(e){
  const refusal=typeof e?.status==='number'&&e.status<500&&typeof e.code==='string'&&e.code;
  return rejected(e?.code==='NOT_A_MEMBER'?'REVOKED':refusal?e.code:'INVALID','Native activity is unavailable for this original context.');
 }
}
