import {focusedTaskMessageWindow} from './task-message-window.mjs';
const id=(v,k)=>typeof v==='string'&&new RegExp('^'+k+'_[a-z2-7]{20}$').test(v);
export function checkedTaskRead(v,expected){
 if(!v||v.format!=='staffmor.task-read-boundary'||v.version!==1||!id(v.orgId,'org')||!id(v.memberId,'mem')||!id(v.conversationId,'chan')||!id(v.taskId,'msg')||!Number.isSafeInteger(v.lastReadSeq)||v.lastReadSeq<0||!Number.isSafeInteger(v.observedThroughSeq)||v.observedThroughSeq<v.lastReadSeq||!(v.countUnconfirmed===true&&v.unread===null&&v.firstUnread===null||Number.isSafeInteger(v.unread)&&v.unread>=0)||v.firstUnread!==null&&(!id(v.firstUnread?.messageId,'msg')||!Number.isSafeInteger(v.firstUnread?.seq)||v.firstUnread.seq<=v.lastReadSeq)||expected&&['orgId','memberId','conversationId','taskId'].some(k=>v[k]!==expected[k]))throw Error('The canonical task read receipt could not be verified.');
 return structuredClone(v);
}
export function createTaskReadFloor({read,scope,foreground,changed}){
 const receipts=new Map(),flights=new Map(),failures=new Map();
 const key=(s,b)=>JSON.stringify([s,b.orgId,b.memberId,b.conversationId,b.taskId]);
 function retain(k,b){if(b.countUnconfirmed===true)return;const old=receipts.get(k);if(!old||b.lastReadSeq>old.lastReadSeq||b.lastReadSeq===old.lastReadSeq&&b.observedThroughSeq>=old.observedThroughSeq)receipts.set(k,b);while(receipts.size>100)receipts.delete(receipts.keys().next().value);}
 function project(data){const s=scope();if(!s||!data)return data;for(const t of [...(data.items||[]),data.selectedTask].filter(Boolean)){
  if(!t.readBoundary)continue;const b=checkedTaskRead(t.readBoundary),k=key(s,b),old=receipts.get(k);
  if(old&&(old.lastReadSeq>b.lastReadSeq||old.lastReadSeq===b.lastReadSeq&&old.observedThroughSeq>b.observedThroughSeq)){
   t.readBoundary={...b,lastReadSeq:old.lastReadSeq,observedThroughSeq:Math.max(b.observedThroughSeq,old.observedThroughSeq),...(b.observedThroughSeq<=old.observedThroughSeq?{unread:old.unread,firstUnread:old.firstUnread,countUnconfirmed:false}:{unread:null,firstUnread:null,countUnconfirmed:true})};
  }
  else retain(k,b);
 }return data;}
 async function acknowledge(data,{retry=false,presentedIds=[]}={}){
  const s=scope(),f=foreground?.(),t=data?.selectedTask,b=t?.readBoundary;
   if(!s||!f||!b||!data.focus?.aggregateOfficeRetained||f.conversationId!==b.conversationId||f.taskId!==t.id||data.focus.sourceMessageId!==t.id)return;
   const window=focusedTaskMessageWindow(data,{conversationId:b.conversationId,selectedTaskId:t.id,sharedOffice:true});
   if(window.state!=='ready'||!window.messages.length||!Array.isArray(presentedIds)||!presentedIds.length||presentedIds.length>window.messages.length||new Set(presentedIds).size!==presentedIds.length||presentedIds.some(id=>!window.messages.some(m=>m.id===id)))return;
   const current=checkedTaskRead(b),k=key(s,current);retain(k,current);const floor=receipts.get(k)||{lastReadSeq:0};
   const seq=Math.max(...window.messages.filter(m=>presentedIds.includes(m.id)).map(m=>m.seq));if(seq>current.observedThroughSeq)return;
   if(floor.lastReadSeq>=seq&&!current.countUnconfirmed)return;
  if(flights.has(k))return flights.get(k).promise;if(failures.has(k)&&!retry)return;
   if(retry)failures.delete(k);
  const flight={promise:null};flights.set(k,flight);
  flight.promise=(async()=>{try{
   const reply=checkedTaskRead(await read({conversationId:b.conversationId,taskId:t.id,seq},current),current);
   if(reply.countUnconfirmed===true||reply.lastReadSeq<seq)throw Error('The task read boundary was not saved.');
   retain(k,reply);failures.delete(k);return reply;
  }catch(e){failures.set(k,e.message||'Your task read position could not be saved.');}
  finally{
   if(flights.get(k)===flight)flights.delete(k);
   changed?.();
  }})();return flight.promise;
 }
 return {project,acknowledge,error(data){const b=data?.selectedTask?.readBoundary;return b?failures.get(key(scope(),b))||null:null;},retry:(data,presentedIds)=>acknowledge(data,{retry:true,presentedIds})};
}
function verifiedRequestedTaskRead(value,input,expected){
 const reply=checkedTaskRead(value,expected||{...value,conversationId:input.conversationId,taskId:input.taskId});
 if(reply.countUnconfirmed===true||reply.lastReadSeq<input.seq)throw Error('The task read boundary was not saved.');
 return reply;
}
export function createNativeTaskRead({api,scope,path}){
 const pending=new Map();return async(input,expected)=>{const s=scope(),key=JSON.stringify([s,input.conversationId,input.taskId,input.seq]);if(!s)throw Error('Current member access is required.');let clientId=pending.get(key);if(!clientId){clientId='taskread_'+crypto.randomUUID();pending.set(key,clientId);}const route=path();const result=await api('POST',route+'/conversations/'+input.conversationId+'/tasks/'+input.taskId+'/read',{seq:input.seq,clientId});const checked=verifiedRequestedTaskRead(result,input,expected);pending.delete(key);return checked;};
}
export function createRelayTaskRead({transport,scope,allowed}){
 const pending=new Map();return async({conversationId,taskId,seq},expected)=>{
  const s=scope(),check=()=>{if(!s||scope()!==s||!allowed(conversationId))throw Error('Current conversation access is required to save this read position.');};check();const key=JSON.stringify([s,conversationId,taskId,seq]);
  let action=pending.get(key);if(!action){action=transport.prepare({format:'staffmor.device-action',version:1,type:'read',channelId:conversationId,taskId,seq,clientId:'taskread_'+crypto.randomUUID()});pending.set(key,action);}
  let result=await transport.retry(action);
  for(let n=0;n<20;n++){check();if(result?.status==='applied'){const checked=verifiedRequestedTaskRead(result.reply,{conversationId,taskId,seq},expected);transport.confirmAction?.(action,result);pending.delete(key);return checked;}if(result?.status==='rejected'){transport.confirmAction?.(action,result);pending.delete(key);throw Error(result.reply?.message||'This task read was refused.');}await new Promise(r=>setTimeout(r,500));check();result=await transport.actionStatus(action);}
  throw Error('The office has not confirmed this task read. Retry keeps its original request.');
 };
}
