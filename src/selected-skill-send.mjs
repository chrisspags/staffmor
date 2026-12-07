import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {InputError,obj,str,clientId as checkedClientId} from './validate.mjs';
import {LIMITS} from './contract.mjs';
import {loadDistributedGuidance} from './catalog/approved-profile-distribution.mjs';
import {loadSelectedSkillBundle} from './selected-skill-bundle.mjs';
const catalog=JSON.parse(fs.readFileSync(new URL('./catalog/runtime/catalog.json',import.meta.url)));
const refuse=(message,code='NOT_ALLOWED',status=403)=>{throw new InputError(message,{code,status});};
export async function selectedGuidesForOwnerSend(store,{memberId,ids,text,stillAuthorized=()=>true,loadGuide=loadDistributedGuidance}){
 const owner=()=>stillAuthorized()===true&&store.requireActiveMember(memberId).role==='owner';
 if(!owner())refuse('Only the current owner selects reviewed expertise for this original Send.');
 const bundle=await loadSelectedSkillBundle({ids,text,catalog,loadGuide,authorize:owner,orgId:store.id,referenceOnly:true});
 if(!owner())refuse('Original owner authorization changed.','REVOKED');
 return bundle;
}
export async function sendWithSelectedGuides(store,{memberId,input,deviceId=null,stillAuthorized=()=>true,loadGuide=loadDistributedGuidance}){
 obj(input,'Original selected-guide Send',['clientId','text','recipients','attachments','uploadChannelId','replyTo','about','conversationId','taskId','selectedSkillKeys'],['clientId','text','recipients','selectedSkillKeys']);
 checkedClientId(input.clientId,'Original Send retry key');
 const owner=()=>{if(stillAuthorized()!==true)refuse('The original owner connection changed.','REVOKED');const member=store.requireActiveMember(memberId);if(member.role!=='owner')refuse('Only the current owner selects this expertise.','OWNER_ONLY');return member;};
 owner();
 const scope='selected-guides:'+memberId;
 const request=JSON.stringify({...input,text:str(input.text,'Original message',{min:input.attachments?.length?0:1,max:LIMITS.message,multiline:true}),attachments:input.attachments||[],uploadChannelId:input.uploadChannelId??null,replyTo:input.replyTo??null,about:input.about??null,conversationId:input.conversationId??null,taskId:input.taskId??null,deviceId});
 const prior=()=>{
  const member=owner(),row=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(scope,input.clientId);if(!row)return null;
  if(row.request!==request)refuse('This original retry key names a different selected-guide message.','CLIENT_ID_REUSED',409);
  const saved=JSON.parse(row.result),message=store.messageRow(saved.messageId),channel=message&&store.channel(message.channel_id);
  if(!message||message.member_id!==member.id||message.author!=='owner'||!channel||!store.visible({member},channel))refuse('The original committed message is no longer accessible.','NOT_FOUND',404);
  const savedMessage=store.messageView(message),savedChannel=store.channelView(channel);
  if(savedMessage.taskId){
   const focus=store.conversationTasks({conversationId:savedMessage.channelId,selectedTaskId:savedMessage.taskId,viewer:{member}}).focus;
   savedChannel.participantIds=focus.participants.map(({kind,id})=>({kind,...(id?{id}:{})}));
  }
  return {message:savedMessage,channel:savedChannel,created:false,internal:false,replayed:true};
 };
 const committed=prior();if(committed)return committed;
 const selectedGuidance=await selectedGuidesForOwnerSend(store,{memberId,ids:input.selectedSkillKeys,text:input.text,stillAuthorized,loadGuide});owner();
 return store.tx(()=>{
  const raced=prior();if(raced)return raced;
  const {selectedSkillKeys,...original}=input;
  const out=store.postMentioned({...original,deviceId,viewer:{member:owner()},selectedGuidance});
  store.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)').run(scope,input.clientId,request,JSON.stringify({messageId:out.message.id}),store.clock().toISOString());
  return out;
 });
}
export async function applyRemoteSelectedSkillSend(store,{memberId,deviceId,actionId,payload,stillBound=()=>true,loadGuide=loadDistributedGuidance}){
 try{
  obj(payload,'Original selected-skill Send',['format','version','type','text','recipients','attachments','uploadChannelId','replyTo','conversationId','taskId','selectedSkillKeys'],['format','version','type','text','recipients','uploadChannelId','selectedSkillKeys']);
  if(payload.format!=='staffmor.device-action'||payload.version!==1||payload.type!=='mention-post'||typeof deviceId!=='string'||!deviceId||typeof actionId!=='string'||!actionId)refuse('Keep the original checked owner Send.','INVALID',422);
  const member=store.requireActiveMember(memberId);
  if(!stillBound()||member.role!=='owner'||!store.canSee(member,payload.uploadChannelId))refuse('The original owner device or upload context is unavailable.','REVOKED');
  const clientId='relay-'+createHash('sha256').update(deviceId+':'+actionId).digest('base64url').slice(0,43);
  const out=await sendWithSelectedGuides(store,{memberId,deviceId,stillAuthorized:stillBound,loadGuide,input:{clientId,text:payload.text,recipients:payload.recipients,attachments:payload.attachments||[],uploadChannelId:payload.uploadChannelId,replyTo:payload.replyTo||null,conversationId:payload.conversationId??null,taskId:payload.taskId??null,selectedSkillKeys:payload.selectedSkillKeys}});
  const selected=out.message.context?.selectedSkills;
  return {status:'applied',reply:{messageId:out.message.id,channelId:out.message.channelId,taskId:out.message.taskId,seq:out.message.seq,replayed:Boolean(out.replayed),recipients:out.message.recipients,participantIds:out.channel.participantIds,selectedSkills:selected.skills.map(s=>({key:s.key,profileHash:s.profileHash,commonHash:selected.commonHash}))}};
 }catch(e){return {status:'rejected',reason:e.code||'SELECTED_GUIDES_UNAVAILABLE',reply:{message:e.message||'Selected reviewed guides could not be loaded. The original draft is kept.'}};}
}
