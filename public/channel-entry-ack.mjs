import {notificationRows} from './notification-clear.mjs';
export function createChannelEntryAck({projection,load,save,newId,send,changed}) {
 const scopes=new Map(),flights=new Set();
 function records(scope){if(!scopes.has(scope)){const prior=load(scope)||[];scopes.set(scope,new Map(prior.filter(x=>x?.version===1&&x.scope===scope&&typeof x.clientId==='string'&&typeof x.channelId==='string'&&Number.isSafeInteger(x.throughSeq)&&x.throughSeq>=0&&Number.isSafeInteger(x.baseUnread)&&x.baseUnread>=0&&Number.isSafeInteger(x.baseRead)&&x.baseRead>=0).map(x=>[x.channelId,x])));}return scopes.get(scope);}
 function capture(scope,channel,chats){
  if(!scope||channel?.kind!=='room'||channel.conversation)return null;
  const map=records(scope);let r=map.get(channel.id);
  if(!r){const row=notificationRows(projection.project(scope,chats)).find(x=>x.channelId===channel.id);if(!row?.unread||!Number.isSafeInteger(row.throughSeq??row.lastSeq??row.last?.seq))return null;
   if(map.size>=64)throw Error('Some earlier notification acknowledgments still need to be checked.');
   r={version:1,scope,clientId:newId(),channelId:channel.id,throughSeq:row.throughSeq??row.lastSeq??row.last.seq,baseUnread:row.unread,baseRead:row.lastReadSeq??0};map.set(channel.id,r);
   try{if(save(scope,[...map.values()])!==true)throw Error('The original notification acknowledgment could not be saved.');}catch(e){map.delete(channel.id);throw e;}
  }
  if(!projection.restoreEntry(scope,r))return null;
  changed();return r;
 }
 async function dispatch(r){
  if(!r||flights.has(r.clientId))return;flights.add(r.clientId);
  try{
   if(save(r.scope,[...records(r.scope).values()])!==true)throw Error('The original notification acknowledgment could not be saved.');
   const reply=await send(r);
   if(reply?.version!==1||reply.clientId!==r.clientId||reply.channelId!==r.channelId||reply.throughSeq!==r.throughSeq||!Number.isSafeInteger(reply.lastReadSeq)||reply.lastReadSeq>reply.observedThroughSeq||!projection.receipt(r.scope,r.clientId,r.channelId,reply))throw Error('The original notification acknowledgment was not confirmed.');
   const map=records(r.scope);map.delete(r.channelId);try{if(save(r.scope,[...map.values()])!==true)map.set(r.channelId,r);}catch{map.set(r.channelId,r);}
   changed(null,{...r,receipt:reply});
  }catch(e){projection.fail(r.scope,r.clientId,r.channelId);changed('Couldn’t confirm this channel’s notifications. Counts have been reconciled; retry the original acknowledgment.',r);}
  finally{flights.delete(r.clientId);}
 }
 return{capture,dispatch,pending:(scope)=>[...records(scope).values()]};
}
