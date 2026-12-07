import {BROADCAST_LABELS} from './broadcast-audience-view.mjs';
import {publicHandleTokens} from './mention-resolution.mjs';
export function broadcastDraft(text, entries=[], options=null) {
 const raw=String(text||'');
 const selected=entries.filter(e=>Number.isSafeInteger(e?.start)&&Number.isSafeInteger(e?.end)&&raw.slice(e.start,e.end)===e.token&&e.recipient);
 const groups=selected.filter(e=>e.recipient.kind==='broadcast');
 const scanned=publicHandleTokens(raw);
 const dismissed=typeof options?.dismissed==='string'?options.dismissed:null;
 const typedGroups=[];
 if(!scanned.blocked&&scanned.tokens.length){
  for(const t of scanned.tokens){
   if(!Object.hasOwn(BROADCAST_LABELS,t.handle))continue;
   if(t.handle==='all'&&t.end===raw.length)continue;
   if(dismissed&&dismissed===t.handle)continue;
   if(!typedGroups.includes(t.handle))typedGroups.push(t.handle);
  }
 }
 if(options?.allowCombined){
  const allGroupIds=[...new Set([...groups.map(e=>e.recipient.id),...typedGroups])];
  if(allGroupIds.length>1||(allGroupIds.length===1&&options.hasOtherRecipients))return null;
 }
 if(groups.length){
  const e=groups[0],r=e.recipient;
  if(groups.length!==1||!Object.hasOwn(BROADCAST_LABELS,r.id)||e.token!=='@'+r.id||typeof r.requestId!=='string'||!/^[A-Za-z0-9:_-]{1,64}$/.test(r.requestId))return {blocked:true,reason:'Choose one broadcast audience per message.'};
  return {token:r.id,requestId:r.requestId};
 }
 if(!options?.allowTyped)return null;
 if(!typedGroups.length)return null;
 if(typedGroups.length>1)return {blocked:true,reason:'Choose one broadcast audience per message.'};
 const token=typedGroups[0];
 const base=typeof options.requestId==='string'&&/^[A-Za-z0-9:_-]{1,48}$/.test(options.requestId)?options.requestId:'draft';
 return {token,requestId:base+'-bc-'+token,typed:true};
}
export function appendBroadcastMention(entries,entry,requestId) {
 return entry.recipient?.kind==='broadcast'
  ? [...entries.filter(e=>e.recipient?.kind!=='broadcast'),{...entry,recipient:{kind:'broadcast',id:entry.recipient.id,requestId}}]
  : [...entries,entry];
}
export function withoutBroadcastMentions(entries=[]) {return entries.filter(e=>e.recipient?.kind!=='broadcast');}
export function broadcastSendReceipt(message,input,{memberId,clientId}) {
 return Boolean(message?.id&&message.memberId===memberId&&message.author==='owner'&&message.clientId===clientId&&message.context?.broadcast?.snapshotId===input.snapshotId&&message.context?.broadcast?.token===input.token);
}
export function broadcastReceiptLabel(job) {
 if(job?.payload?.type!=='broadcast'||job.payload.op!=='send')return null;
 if(job.status==='rejected')return 'Broadcast not saved · original text kept';
 if(job.failure||job.status==='unconfirmed')return 'Broadcast not confirmed · check the original Send';
 if(job.status!=='applied')return 'Broadcast waiting for the office · delivery not confirmed';
 const receipts=job.reply?.broadcast?.receipts;
 if(!Array.isArray(receipts))return 'Broadcast saved · delivery not confirmed';
 const counts=new Map();for(const r of receipts)counts.set(r.state,(counts.get(r.state)||0)+1);
 return 'Broadcast saved · '+[...counts].map(([state,count])=>count+' '+({queued:'queued',delivered:'delivered',acknowledged:'acknowledged',uncertain:'delivery uncertain',declined:'declined',revoked:'access revoked',saved:'saved for human readers',unavailable:'delivery unavailable'}[state]||'delivery unconfirmed')).join(', ');
}
