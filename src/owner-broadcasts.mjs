import {createHash,randomUUID} from 'node:crypto';
import {InputError,obj,str,clientId as checkClientId} from './validate.mjs';
import {seatGroupFamily} from '../public/mention-resolution.mjs';
const TOKENS=new Set(['allagents','allclaude','allgpt','allgoogle','all']);
const AUDIENCE='staffmor.broadcast-audience.v1',SEND='staffmor.broadcast-original.v1';
const fail=(message,code='BROADCAST_UNAVAILABLE',status=409)=>{throw new InputError(message,{code,status});};
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
function owner(s,viewer){
 if(!viewer)fail('Use the authenticated office owner.','NOT_ALLOWED',403);
 const v=s.viewerOf(viewer);if(!v.member)fail('Only the owner can broadcast.','NOT_ALLOWED',403);
 const m=s.requireActiveMember(v.member.id);if(m.role!=='owner')fail('Only the owner can broadcast.','NOT_ALLOWED',403);return m;
}
export function verifiedBroadcastFamily(s,seatId){
 const found=new Set(),now=s.clock().getTime();
 const seat=s.seat(seatId);
 const isGoogleConnector=Boolean(seat&&seat.platform==='connector'&&/^google$/i.test(String(seat.connector?.label||'').trim()));
 for(const [key,v]of s.sessions){if(v.seatId!==seatId||!Number.isFinite(v.at)||now-v.at>600000||v.at>now)continue;
  const p=key.slice(0,key.indexOf(':'));if(p==='claude')found.add('claude');if(p==='codex')found.add('gpt');if(p==='connector'&&isGoogleConnector)found.add('google');}
 if(isGoogleConnector&&!found.size&&s.antigravityActivity){
  const ag=s.antigravityActivity.readSeat(seatId,now);
  if(ag&&!ag.stale)found.add('google');
 }
 if(found.size===1)return [...found][0];
 if(found.size>1)return null;
 return seatGroupFamily(seat);
}
function stored(s,scope,key){const r=s.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(scope,key);return r?{request:r.request,result:JSON.parse(r.result)}:null;}
function save(s,scope,key,request,result){s.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)').run(scope,key,request,JSON.stringify(result),s.clock().toISOString());}
function sharedRoom(s,viewer){
 const c=s.db.prepare("SELECT * FROM channels WHERE kind='room' AND conversation=0 AND id NOT IN(SELECT channel_id FROM channel_members) ORDER BY CASE name WHEN 'general' THEN 0 ELSE 1 END,position,id").all().find(c=>s.visible(viewer,c));
 if(!c)fail('No existing authorized shared stream is available.');return c;
}
export function resolveBroadcast(s,input,viewer){
 const m=owner(s,viewer);obj(input,'The audience',['clientId','token'],['clientId','token']);checkClientId(input.clientId,'The original audience request');
 if(!TOKENS.has(input.token))fail('Select a supported broadcast audience.','INVALID_INPUT',422);
 return s.tx(()=>{
  const scope=AUDIENCE+':'+m.id,key=input.clientId,request=digest(input),prior=stored(s,scope,key);
  if(prior){if(prior.request!==request)fail('This audience key belongs to another request.');return prior.result;}
  if(s.db.prepare('SELECT count(*) n FROM priority_saves WHERE scope=?').get(scope).n>=2000)fail('Audience storage is full. Existing originals are retained.');
  const room=sharedRoom(s,viewer),recipients=[];
  for(const seat of s.db.prepare('SELECT id,name FROM seats WHERE enabled=1 ORDER BY position,id').all()){
   const family=verifiedBroadcastFamily(s,seat.id);
   if(!s.visible({seatId:seat.id},room))continue;
   if(input.token==='allclaude'&&family!=='claude'||input.token==='allgpt'&&family!=='gpt'||input.token==='allgoogle'&&family!=='google')continue;
   recipients.push({kind:'agent',id:seat.id,name:seat.name,enabled:true,archived:false,verifiedProviderFamily:family});
  }
  if(input.token==='all')for(const member of s.db.prepare("SELECT * FROM members WHERE state='active' ORDER BY id").all())if(s.canSee(member,room))recipients.push({kind:'human',id:member.id,name:member.name,enabled:true,archived:false,verifiedProviderFamily:null,sender:member.id===m.id});
  if(recipients.length>2000)fail('This audience exceeds the bounded broadcast capability.');
  const result={orgId:s.id,ownerMemberId:m.id,token:input.token,snapshotId:'audience-'+randomUUID(),resolvedAt:s.clock().toISOString(),count:recipients.length,recipients,channelId:room.id};
  if(Buffer.byteLength(JSON.stringify(result))>44000)fail('This audience needs a paged review that is not available yet. Nothing was sent.','AUDIENCE_LIMIT');
  save(s,scope,key,request,result);return result;
 });
}
function audienceRecord(s,ownerId,id){
 const row=s.db.prepare('SELECT result FROM priority_saves WHERE scope=? AND json_extract(result,\'$.snapshotId\')=?').get(AUDIENCE+':'+ownerId,id);
 if(!row)fail('The original audience is unavailable.');const a=JSON.parse(row.result);
 if(a.orgId!==s.id||a.ownerMemberId!==ownerId)fail('This audience belongs to another office.','NOT_ALLOWED',403);return a;
}
function eligible(s,a,r){
 try{const m=s.requireActiveMember(a.ownerMemberId);if(m.role!=='owner')return false;const c=s.channel(a.channelId);if(!c||!s.canSee(m,c))return false;
  if(r.kind==='human'){const person=s.requireActiveMember(r.id);return s.canSee(person,c);}
  const seat=s.enabledSeat(r.id);if(!seat||!s.visible({seatId:r.id},c))return false;
  return a.token==='allgpt'?verifiedBroadcastFamily(s,r.id)==='gpt':a.token==='allclaude'?verifiedBroadcastFamily(s,r.id)==='claude':a.token==='allgoogle'?verifiedBroadcastFamily(s,r.id)==='google':true;
 }catch{return false;}
}
export function sendBroadcast(s,input,viewer,{deviceId=null}={}){
 const m=owner(s,viewer);obj(input,'The broadcast',['clientId','snapshotId','text','attachments','uploadChannelId'],['clientId','snapshotId','text']);checkClientId(input.clientId,'The original send key');str(input.snapshotId,'The original audience',{min:1,max:200});
 return s.tx(()=>{
  const scope=SEND+':'+m.id,request=digest(input),prior=stored(s,scope,input.clientId);
  if(prior){if(prior.request!==request)fail('This send key belongs to another original broadcast.');return {...broadcastStatus(s,prior.result.messageId,viewer),replayed:true};}
  const a=audienceRecord(s,m.id,input.snapshotId);
  if(s.clock().getTime()-Date.parse(a.resolvedAt)>600000)fail('Review a fresh audience before first Send.','AUDIENCE_EXPIRED');
  if(!a.count)fail('There are no eligible recipients.');
  if(a.recipients.some(r=>!eligible(s,a,r)))fail('An original recipient is no longer eligible. Review a new audience.','AUDIENCE_CHANGED');
  const recipients=a.recipients.map(r=>({kind:r.kind==='agent'?'seat':'member',id:r.id}));
  const out=s.post({channelId:a.channelId,clientId:input.clientId,text:input.text,attachments:input.attachments||[],attachmentSourceChannelId:input.uploadChannelId||null,deviceId,memberId:m.id,viewer,resolvedRecipients:recipients});
  const original=s.messageRow(out.message.id),context={...(original.context?JSON.parse(original.context):{}),broadcast:{version:1,snapshotId:a.snapshotId,token:a.token,ownerMemberId:m.id,channelId:a.channelId,resolvedAt:a.resolvedAt}};
  s.db.prepare('UPDATE messages SET context=? WHERE id=?').run(JSON.stringify(context),original.id);
  save(s,scope,input.clientId,request,{messageId:original.id,snapshotId:a.snapshotId});
  return {...broadcastStatus(s,original.id,viewer),replayed:false};
 });
}
export function broadcastNoticeAllowed(s,message,seatId){
 const b=message.context?JSON.parse(message.context).broadcast:null;if(!b)return true;
 try{const a=audienceRecord(s,b.ownerMemberId,b.snapshotId),r=a.recipients.find(r=>r.kind==='agent'&&r.id===seatId);return Boolean(r&&eligible(s,a,r));}catch{return false;}
}
export function findBroadcast(s,clientId,viewer){
 const m=owner(s,viewer);checkClientId(clientId,'The original send key');const prior=stored(s,SEND+':'+m.id,clientId);return prior?broadcastStatus(s,prior.result.messageId,viewer):{message:null};
}
export function broadcastStatus(s,messageId,viewer){
 const m=owner(s,viewer),row=s.messageRow(messageId),b=row?.context?JSON.parse(row.context).broadcast:null;
 if(!b||b.ownerMemberId!==m.id||!s.canSee(m,s.channel(row.channel_id)))fail('This original broadcast is unavailable.','NOT_ALLOWED',403);
 const a=audienceRecord(s,m.id,b.snapshotId),receipts=a.recipients.map(r=>{
  const permitted=eligible(s,a,r);
  if(r.kind==='human'){
   const read=s.db.prepare('SELECT last_read_seq FROM channel_reads WHERE member_id=? AND channel_id=?').get(r.id,row.channel_id);
   return {...r,state:read?.last_read_seq>=row.seq?'acknowledged':!permitted?'revoked':'saved',receipt:{kind:'original-channel-read',through:read?.last_read_seq||0},eligible:permitted};
  }
  const n=s.db.prepare('SELECT n.*,o.delivery,o.delivered_at,o.read_at,o.uncertain_at,o.declined_at FROM notices n LEFT JOIN notice_outcomes o ON o.notice_id=n.id WHERE n.message_id=? AND n.seat_id=?').get(row.id,r.id);
  const state=n?.read_at?'acknowledged':n?.delivery?'delivered':n?.uncertain_at?'uncertain':n?.declined_at?'declined':!permitted?'revoked':n?.acked_at?'delivered':n?'queued':'unavailable';
  return {...r,state,eligible:permitted,receipt:n?{noticeId:n.id,delivery:n.delivery||null,deliveredAt:n.delivered_at||n.acked_at||null,acknowledgedAt:n.read_at||null,uncertainAt:n.uncertain_at||null}:null};
 });
 const result={orgId:s.id,messageId:row.id,message:s.messageView(row),channelId:row.channel_id,snapshotId:b.snapshotId,token:b.token,state:'saved',receipts,paused:false,modelRead:false};
 if(Buffer.byteLength(JSON.stringify(result))>90000)fail('This original receipt needs paged review. It was not resubmitted.','BROADCAST_RECEIPT_LIMIT');return result;
}
