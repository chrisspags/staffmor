export const notificationRows = chats => chats ? [ ...(chats.pinned||[]), ...(chats.others||[]), ...(chats.team||[]), ...(chats.staffmor?[chats.staffmor]:[]), ...(chats.team||[]).flatMap(x=>x.conversations||[]), ...(chats.pinned||[]).flatMap(x=>x.conversations||[]), ...Object.values(chats.agentConversations||{}).flat(), ...(chats.notifications?.version===1?chats.notifications.channels||[]:[]) ].sort((a,b)=>(b.lastReadSeq||0)-(a.lastReadSeq||0)||(b.throughSeq??b.lastSeq??b.last?.seq??0)-(a.throughSeq??a.lastSeq??a.last?.seq??0)) : [];
const newest = row => row.throughSeq ?? row.lastSeq ?? row.last?.seq ?? 0;
export function createNotificationClearProjection() {
 const scopes=new Map();
 const failures=new Map();
 const entries=scope=>scopes.get(scope)||new Map();
 function recoveryPending(scope,chats){
  const map=failures.get(scope);if(!map)return false;
  for(const row of notificationRows(chats)){
   const cut=map.get(row.channelId);
   if(cut&&Number.isSafeInteger(row.lastReadSeq)&&row.lastReadSeq>=cut.through)map.delete(row.channelId);
  }
  return map.size>0;
 }
 function begin(scope,operationId,chats){
  if(!scope)return [];
  const map=entries(scope),requests=[];
  for(const row of notificationRows(project(scope,chats))){
   const seq=newest(row);
   if(!row.channelId||!row.unread||!Number.isSafeInteger(seq)||seq<1||requests.some(x=>x.channelId===row.channelId)||map.get(row.channelId)?.pending)continue;
   const raw=notificationRows(chats).find(x=>x.channelId===row.channelId);
   const e={operationId,channelId:row.channelId,through:seq,baseUnread:raw.unread,baseRead:raw.lastReadSeq,pending:true,receipt:null,after:null,previous:map.get(row.channelId)||null};
   map.set(row.channelId,e);requests.push({channelId:row.channelId,seq});
  }
  scopes.set(scope,map);return requests;
 }
 function restoreEntry(scope,r){
  if(!scope||!r||typeof r.clientId!=='string'||typeof r.channelId!=='string'||!Number.isSafeInteger(r.throughSeq)||r.throughSeq<0||!Number.isSafeInteger(r.baseUnread)||r.baseUnread<0||!Number.isSafeInteger(r.baseRead)||r.baseRead<0)return false;
  const map=entries(scope),old=map.get(r.channelId);
  if(old?.operationId===r.clientId)return true;
  if(old?.pending)return false;
  map.set(r.channelId,{operationId:r.clientId,channelId:r.channelId,through:r.throughSeq,baseUnread:r.baseUnread,baseRead:r.baseRead,pending:true,receipt:null,after:null,previous:old||null});scopes.set(scope,map);return true;
 }
 function receipt(scope,operationId,channelId,value){
  const e=entries(scope).get(channelId);
  if(!e||e.operationId!==operationId)return false;
  if(value?.channelId!==channelId||!Number.isSafeInteger(value.lastReadSeq)||value.lastReadSeq<e.through||!Number.isSafeInteger(value.observedThroughSeq)||value.observedThroughSeq<e.through||!Number.isSafeInteger(value.unread)||value.unread<0)throw Error('The notification read was not confirmed.');
  e.pending=false;e.receipt={...value};delete e.previous;
  const failure=failures.get(scope)?.get(channelId);
  if(failure&&value.lastReadSeq>=failure.through)failures.get(scope).delete(channelId);
  return true;
 }
 function fail(scope,operationId,channelId){
  const map=entries(scope),e=map.get(channelId);
  if(!e||e.operationId!==operationId)return false;
  let failed=failures.get(scope);if(!failed)failures.set(scope,failed=new Map());
  failed.set(channelId,{through:e.through,operationId});
  if(e.previous)map.set(channelId,e.previous);else map.delete(channelId);return true;
 }
 function observe(scope,operationId,channelId,data){
  const e=entries(scope).get(channelId),a=data?.arrivals,b=data?.readBoundary;
  if(!e||e.operationId!==operationId||a?.version!==1||a.sinceSeq!==Math.max(e.through,e.receipt?.lastReadSeq||0)||!Number.isSafeInteger(a.throughSeq)||a.throughSeq<e.through||!Number.isSafeInteger(a.count)||a.count<0)return false;
  if(e.after&&e.after.throughSeq>a.throughSeq)return false;
  e.after={...a};
  if(b?.channelId===channelId&&b.lastReadSeq>=e.through&&(!e.receipt||b.lastReadSeq>=e.receipt.lastReadSeq&&b.observedThroughSeq>=e.receipt.observedThroughSeq))e.receipt={...b};
  return true;
 }
 function count(e,row){
  const seq=newest(row),fence=Math.max(e.through,e.receipt?.lastReadSeq||0);
  if(e.receipt&&e.receipt.observedThroughSeq>seq&&(!Number.isSafeInteger(row.lastReadSeq)||row.lastReadSeq<=e.receipt.lastReadSeq))return e.receipt.unread;
  if(Number.isSafeInteger(row.lastReadSeq)&&row.lastReadSeq>=fence)return row.unread;
  if(seq<=fence)return 0;
  if(e.receipt&&seq<=e.receipt.observedThroughSeq)return e.receipt.unread;
  if(e.after&&e.after.sinceSeq===fence&&seq<=e.after.throughSeq)return e.after.count;
  if(fence===e.through&&Number.isSafeInteger(e.baseRead)&&row.lastReadSeq===e.baseRead)return Math.max(0,row.unread-e.baseUnread);
  return e.after?.count??e.receipt?.unread??0;
 }
 function project(scope,chats){
  const map=entries(scope);if(!chats||!map.size)return chats;
  function copy(x){if(Array.isArray(x))return x.map(copy);if(!x||typeof x!=='object')return x;
   const v=Object.fromEntries(Object.entries(x).map(([k,y])=>[k,copy(y)])),e=map.get(x.channelId);
   if(e&&Number.isSafeInteger(x.unread)){v.unread=count(e,x);if(typeof v.reason==='string'&&/^\d+ unread$/.test(v.reason))v.reason=v.unread?v.unread+' unread':null;}return v;}
  return copy(chats);
 }
 function metadataNeeded(scope,chats){
  const map=entries(scope),out=[];
  for(const row of notificationRows(chats)){
   const e=map.get(row.channelId),seq=newest(row),fence=e?Math.max(e.through,e.receipt?.lastReadSeq||0):0;if(!e||seq<=fence||row.lastReadSeq>=fence||fence===e.through&&Number.isSafeInteger(e.baseRead)&&row.lastReadSeq===e.baseRead||e.after?.sinceSeq===fence&&e.after.throughSeq>=seq||e.receipt?.observedThroughSeq>=seq||out.some(x=>x.channelId===row.channelId))continue;
   out.push({channelId:row.channelId,operationId:e.operationId,through:fence,observed:seq});
  }return out;
 }
 return {begin,restoreEntry,receipt,fail,observe,project,metadataNeeded,recoveryPending,pending:scope=>[...entries(scope).values()].some(e=>e.pending)};
}
