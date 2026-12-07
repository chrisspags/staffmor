import {checkedSelectedSkillBundle} from './selected-skill-bundle.mjs';
import {createHash} from 'node:crypto';
import {newId,isId} from './ids.mjs';
import {personalRoom,seatsOnRoomSide} from './work-personal-store.mjs';
import {InputError} from './validate.mjs';
import {directScopeFor,ownerDirectStatus} from './owner-direct-scope.mjs';
import {recipientDirectory,resolveMentionText} from '../public/mention-resolution.mjs';

export const MENTION_CONVERSATION_SQL=`
CREATE TABLE mention_conversations (
 channel_id TEXT PRIMARY KEY REFERENCES channels(id),
 participant_key TEXT NOT NULL UNIQUE,
 participants TEXT NOT NULL,
 title TEXT,
 created_at TEXT NOT NULL
);`;
const fail=(message,code='NOT_ALLOWED',status=403)=>{throw new InputError(message,{code,status});};
const key=p=>p.kind+':'+(p.id||'staffmor');
function readsConversation(store,seatId,conversationId){
 const c=conversationId&&isId('chan',conversationId)?store.channel(conversationId):null;
 return Boolean(c&&(c.kind==='room'&&c.conversation!==1&&!store.access().has(c.id)||directScopeFor(store,seatId,c.id)));
}
function whereToReach(store,s,viewer){
 const rooms=store.db.prepare("SELECT name FROM channels WHERE kind='room' AND conversation=0 AND id NOT IN(SELECT channel_id FROM channel_members) ORDER BY CASE name WHEN 'support' THEN 0 WHEN 'general' THEN 1 ELSE 2 END,position LIMIT 2").all().map(c=>'#'+c.name);
 const owner=Boolean(viewer)&&store.viewerOf(viewer).member?.id===store.ownerMember()?.id&&ownerDirectStatus(store,s.id).effective;
 return s.name+' reads only the office’s shared rooms. Reach '+s.name+' with @'+s.name+' in '+(rooms.join(' or ')||'a shared room')+(owner?', or in your DM with '+s.name:'')+'.';
}
export function mentionActor(store,viewer){
 const v=store.viewerOf(viewer);
 if(v.member){const m=store.requireActiveMember(v.member.id);return {kind:'member',id:m.id};}
 if(v.seatId){const s=store.enabledSeat(v.seatId);if(!s)fail('This agent is no longer enabled.');return {kind:'seat',id:s.id};}
 if(v.staffmor)return {kind:'staffmor'};
 fail('Use your own authenticated office identity.');
}
export function checkedMentionRecipients(store,recipients,{conversationId=null,taskId=null,viewer=null,taskPage=null,reuse=null}={}){
 if(!Array.isArray(recipients)||recipients.length>200)fail('Select up to two hundred actual recipients.','INVALID_RECIPIENTS',422);
 const page=taskId?(taskPage||store.conversationTasks({conversationId,selectedTaskId:taskId,viewer})):null;
 if(reuse)reuse.taskPage=page;
 const focus=page?page.focus:null;
 const publicTask=focus?.audience==='shared-office';
 const found=new Map();
 for(const r of recipients){
  if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!['kind','id'].includes(k)))fail('Select a current recipient from the office directory.','INVALID_RECIPIENTS',422);
  if(r.kind==='staffmor'&&r.id==null){found.set('staffmor:staffmor',{kind:'staffmor'});continue;}
  if(r.kind==='seat'&&isId('seat',r.id)){const s=store.enabledSeat(r.id);if(!s)fail('This agent cannot receive private conversation messages.','PRIVATE_CONVERSATION_UNAVAILABLE');if(store.sharedOnly(s.id)&&!publicTask&&!readsConversation(store,s.id,conversationId))fail(whereToReach(store,s,viewer),'PRIVATE_CONVERSATION_UNAVAILABLE');found.set(key(r),{kind:r.kind,id:s.id});continue;}
  if(r.kind==='member'&&isId('mem',r.id)){const m=store.requireActiveMember(r.id);found.set(key(r),{kind:r.kind,id:m.id});continue;}
  fail('Select a current recipient from this office.','INVALID_RECIPIENTS',422);
 }
 return [...found.values()].sort((a,b)=>key(a).localeCompare(key(b)));
}
export function resolveMentionConversation(store,{viewer,recipients,conversationId=null,taskId=null,taskPage=null}){
 const actor=mentionActor(store,viewer),selected=checkedMentionRecipients(store,recipients,{conversationId,taskId,viewer,taskPage});
 if(taskId!==null){
  if(!conversationId)fail('Open the original task conversation.','TASK_CONVERSATION_MISMATCH',409);
  const page=taskPage||store.conversationTasks({conversationId,selectedTaskId:taskId,viewer});
  const focus=page.focus,allowed=new Set((focus?.participants||[]).map(p=>key(p)));
  const room=focus?.audience==='shared-office'?store.channel(conversationId):null;
  const joins=room?selected.filter(p=>!allowed.has(key(p))&&store.visible(p.kind==='member'?{member:store.requireActiveMember(p.id)}:p.kind==='seat'?{seatId:p.id}:{staffmor:true},room)):[];
  if(!focus||!allowed.has(key(actor))||selected.some(p=>!allowed.has(key(p))&&!joins.includes(p)))fail('Choose an existing authorized participant in this task conversation.','CONVERSATION_RECIPIENT_MISMATCH',409);
  const parties=[...focus.participants,...joins].map(p=>({kind:p.kind,...(p.id?{id:p.id}:{})}));
  return {channel:{...store.channelView(store.channel(conversationId)),participantIds:parties},participants:parties,recipients:selected.length?selected:actor.kind==='member'?focus.participants.filter(p=>p.kind==='staffmor').map(()=>({kind:'staffmor'})):[],internal:false,created:false};
 }
 if(conversationId!==null){
  const channel=store.channel(conversationId);
  if(!isId('chan',conversationId)||!channel||!store.visible(viewer,channel))fail('The current conversation is unavailable.','NOT_FOUND',404);
  if(channel.kind==='room'&&channel.conversation!==1&&!store.access().has(channel.id)){
   if(selected.some(r=>!store.visible(r.kind==='member'?{member:store.requireActiveMember(r.id)}:r.kind==='seat'?{seatId:r.id}:{staffmor:true},channel)))fail('Choose a current recipient who can access this shared room.','CONVERSATION_RECIPIENT_MISMATCH',409);
   const participants=[...new Map([actor,...selected].map(p=>[key(p),p])).values()];
   return {channel:store.channelView(channel),participants,recipients:selected,internal:false,created:false};
  }
  const personal=channel.kind==='room'&&personalRoom(store,channel.id);
  if(!(channel.kind==='direct'||channel.conversation===1||personal))fail('The current conversation is unavailable.','NOT_FOUND',404);
  const view=store.channelView(channel);
  const participants=view.participantIds||(channel.kind==='direct'?[{kind:'member',id:channel.member_id},channel.seat_id?{kind:'seat',id:channel.seat_id}:{kind:'staffmor'}]:store.db.prepare('SELECT member_id,seat_id FROM channel_members WHERE channel_id=?').all(channel.id).map(r=>r.member_id?{kind:'member',id:r.member_id}:{kind:'seat',id:r.seat_id})).concat(personal&&!view.participantIds?[{kind:'staffmor'}]:[]);
  const allowed=new Set(participants.map(key));
  if(!allowed.has(key(actor))||selected.some(r=>!allowed.has(key(r))))fail('Choose an existing participant in this conversation. Adding someone needs a separate authorized invitation.','CONVERSATION_RECIPIENT_MISMATCH',409);
  return {channel:view,participants,recipients:selected.length?selected:participants.filter(r=>key(r)!==key(actor)),internal:false,created:false};
 }
 if(!selected.length&&actor.kind!=='member'){
  const room=store.db.prepare("SELECT * FROM channels WHERE kind='room' AND conversation=0 AND id NOT IN(SELECT channel_id FROM channel_members) ORDER BY CASE name WHEN 'general' THEN 0 ELSE 1 END,position").all().find(c=>store.visible(viewer,c));
  if(!room)fail('No original internal shared stream is available.','INTERNAL_STREAM_UNAVAILABLE',409);
  return {channel:store.channelView(room),participants:[actor],internal:true,created:false};
 }
 const ownerHome=actor.kind==='member'&&store.requireActiveMember(actor.id).role==='owner';
 const targets=ownerHome?[{kind:'staffmor'},...selected]:selected.length?selected:[{kind:'staffmor'}];
 if(actor.kind==='seat'&&store.sharedOnly(actor.id))fail('This original agent is restricted to the internal shared stream.','PRIVATE_CONVERSATION_UNAVAILABLE');
 const parties=[...new Map([actor,...targets].map(p=>[key(p),p])).values()].sort((a,b)=>key(a).localeCompare(key(b)));
 if(parties.length<2)fail('Choose someone other than yourself.','INVALID_RECIPIENTS',422);
 const identity=JSON.stringify(parties),digest=createHash('sha256').update(identity).digest('hex');
 return store.tx(()=>{
  let saved=store.db.prepare('SELECT * FROM mention_conversations WHERE participant_key=?').get(digest),channel,created=false;
  if(saved){
   if(saved.participants!==identity)fail('The original participant identity is inconsistent.','CONVERSATION_BINDING_CONFLICT',409);
   channel=store.channel(saved.channel_id);
   if(!channel||!store.visible(viewer,channel))fail('This original conversation is unavailable.');
   if(channel.kind!=='direct'){
    const actual=store.db.prepare('SELECT member_id,seat_id FROM channel_members WHERE channel_id=?').all(channel.id).map(r=>r.member_id?{kind:'member',id:r.member_id}:{kind:'seat',id:r.seat_id}).sort((a,b)=>key(a).localeCompare(key(b)));
    if(JSON.stringify(actual)!==JSON.stringify(parties.filter(p=>p.kind!=='staffmor')))fail('The original conversation membership changed.','CONVERSATION_BINDING_CONFLICT',409);
   }
  }else{
   const member=parties.find(p=>p.kind==='member'),assistant=parties.find(p=>p.kind==='seat'||p.kind==='staffmor');
   if(parties.length===2&&member&&assistant){
    const before=store.db.prepare(assistant.kind==='seat'?"SELECT id FROM channels WHERE kind='direct' AND member_id=? AND seat_id=?":"SELECT id FROM channels WHERE kind='direct' AND member_id=? AND seat_id IS NULL").get(...(assistant.kind==='seat'?[member.id,assistant.id]:[member.id]));
    channel=store.channel(store.openDirect({memberId:member.id,seatId:assistant.kind==='seat'?assistant.id:null}).channel.id);created=!before;
   }else{
    const id=newId('chan'),position=(store.db.prepare('SELECT max(position) p FROM channels').get().p||0)+1;
    store.db.prepare("INSERT INTO channels(id,name,purpose,position,created_at,kind,conversation) VALUES(?,?,?,?,?,'room',1)").run(id,'dm-'+digest.slice(0,32),'Private group conversation',position,store.clock().toISOString());
    const insert=store.db.prepare('INSERT INTO channel_members(channel_id,member_id,seat_id) VALUES(?,?,?)');
    for(const p of parties)if(p.kind!=='staffmor')insert.run(id,p.kind==='member'?p.id:null,p.kind==='seat'?p.id:null);
    channel=store.channel(id);created=true;
   }
   const title=parties.filter(p=>key(p)!==key(actor)).map(p=>p.kind==='staffmor'?'Staffmor':p.kind==='seat'?store.seat(p.id).name:store.requireActiveMember(p.id).name).join(', ');
   store.db.prepare('INSERT INTO mention_conversations(channel_id,participant_key,participants,title,created_at) VALUES(?,?,?,?,?)').run(channel.id,digest,identity,title,store.clock().toISOString());
   store.touch();
  }
  return {channel:store.channelView(channel),participants:parties,internal:false,created};
 });
}
export function mentionConversation(store,channelId){
 if(store&&store.heldReads){
  const map=store.heldRead('mention_conversations',()=>new Map(store.db.prepare('SELECT * FROM mention_conversations').all().map(r=>[r.channel_id,{...r,participants:JSON.parse(r.participants)}])));
  return map.get(channelId)||null;
 }
 const row=store.db.prepare('SELECT * FROM mention_conversations WHERE channel_id=?').get(channelId);
 return row?{...row,participants:JSON.parse(row.participants)}:null;
}
export function postMentioned(store,{viewer,recipients,clientId,text,attachments=[],uploadChannelId=null,via=null,deviceId=null,replyTo=null,answering=null,about=null,conversationId=null,taskId=null,selectedGuidance=null}){
 const actor=mentionActor(store,viewer);
 if(selectedGuidance!==null){if(actor.kind!=='member'||store.requireActiveMember(actor.id).role!=='owner')fail('Only the original owner selects reviewed expertise.','NOT_ALLOWED',403);selectedGuidance=checkedSelectedSkillBundle(selectedGuidance,{orgId:store.id});}
 const reuse={};
 const selected=checkedMentionRecipients(store,recipients,{conversationId,taskId,viewer,reuse});
 const taskPage=reuse.taskPage||null,taskFocus=taskPage?taskPage.focus:null;
 const rawSeats=store.db.prepare('SELECT id FROM seats WHERE enabled=1 ORDER BY position').all().map(({id})=>{const s=store.seat(id);return s?{...s,enabled:true,sharedOnly:store.sharedOnly(s.id)&&taskFocus?.audience!=='shared-office'&&!readsConversation(store,s.id,conversationId)}:null;}).filter(Boolean);
 const directory=recipientDirectory(seatsOnRoomSide(store,conversationId,rawSeats));
 const isOwnerActor=actor.kind==='member'&&store.requireActiveMember(actor.id).role==='owner';
 const addressed=resolveMentionText(text,[],directory,selected,{expandGroups:isOwnerActor});
 if(addressed.blocked)fail(addressed.message,addressed.code,422);
 if(addressed.tokens.length){
  const selectedKeys=new Set(selected.map(key));
  const addressedKeys=new Set(addressed.recipients.map(key));
  const staleClientGroupSubset=isOwnerActor&&addressed.expandedGroups.length>0&&[...selectedKeys].every(k=>addressedKeys.has(k));
  if(selected.length&&!staleClientGroupSubset&&JSON.stringify(selected)!==JSON.stringify(addressed.recipients))fail('The recipients changed. Choose the current recipients before sending.','RECIPIENT_MISMATCH',422);
  recipients=checkedMentionRecipients(store,addressed.recipients,{conversationId,taskId,viewer,taskPage});
 }else recipients=selected;
 if(actor.kind!=='member'&&!via)fail('Use the original agent delivery protocol.','AGENT_PROTOCOL_REQUIRED');
 if(actor.kind==='member'&&via)fail('A person cannot claim agent provenance.','WRONG_ACTOR');
 if(actor.kind!=='member'&&recipients.length&&store.orgRow().agent_delivery!=='tagged')fail('Agent-to-agent delivery is not enabled for this office.','AGENT_DELIVERY_UNAVAILABLE',409);
 if(actor.kind!=='member'&&attachments.length)fail('Agent uploads are unavailable in the current attachment port.');
 return store.tx(()=>{
  const destination=resolveMentionConversation(store,{viewer,recipients,conversationId,taskId,taskPage});
  if(uploadChannelId&&!store.visible(viewer,store.channel(uploadChannelId)))fail('The original upload conversation is unavailable.');
  const out=store.post({channelId:destination.channel.id,clientId,text,attachments,
   memberId:actor.kind==='member'?actor.id:null,via:actor.kind==='member'?null:via,
   speakerSeatId:actor.kind==='seat'?actor.id:null,viewer,
   resolvedRecipients:destination.internal?[]:destination.recipients||destination.participants.filter(p=>key(p)!==key(actor)),
   attachmentSourceChannelId:uploadChannelId,deviceId,replyTo,answering:typeof answering==='string'?answering:null,about,taskId,selectedGuidance,
  });
  return {...out,channel:destination.channel,created:destination.created,internal:destination.internal};
 });
}
