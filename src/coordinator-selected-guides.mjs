import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {InputError,obj,clientId as checkedClientId} from './validate.mjs';
import {isId} from './ids.mjs';
import {requireFeature} from './features.mjs';
import {checkedConversationTask} from './conversation-tasks.mjs';
import {loadSelectedSkillBundle,checkedSelectedSkillBundle,selectedSkillIds,skillInstruction} from './selected-skill-bundle.mjs';
import {loadDistributedGuidance} from './catalog/approved-profile-distribution.mjs';
const catalog=JSON.parse(fs.readFileSync(new URL('./catalog/runtime/catalog.json',import.meta.url)));
const scope='coordinator-selected-guides.v1',hash=x=>createHash('sha256').update(x).digest('hex');
export const COORDINATOR_GUIDE_ROUTE=/^\/api\/orgs\/([^/]+)\/coordinator\/selected-guides$/;
const fail=(message,code='COORDINATOR_ONLY',status=403)=>{throw new InputError(message,{code,status});};
function coordinator(viewer){return viewer?.staffmor===true&&!viewer.seatId&&!viewer.member&&!viewer.connector&&!viewer.local;}
export async function attachCoordinatorGuides(store,{input,viewerOf,loadGuide=loadDistributedGuidance}){
 const authorize=()=>typeof viewerOf==='function'&&coordinator(viewerOf());
 const check=()=>{if(!authorize())fail('Use this office’s authenticated Staffmor identity.');
  const row=store.orgRow();requireFeature(row.plan,'work.assign',row.activation,{used:store.seatUse().used,limit:row.enabled_seat_limit});return viewerOf();};
 check();obj(input,'Coordinator task guidance',['clientId','conversationId','taskId','recipientSeatIds','selectedSkillKeys'],['clientId','conversationId','taskId','recipientSeatIds','selectedSkillKeys']);
 checkedClientId(input.clientId,'Original coordinator guidance retry key');
 if(!isId('chan',input.conversationId)||!isId('msg',input.taskId)||!Array.isArray(input.recipientSeatIds)||!input.recipientSeatIds.length||input.recipientSeatIds.length>12||new Set(input.recipientSeatIds).size!==input.recipientSeatIds.length||input.recipientSeatIds.some(id=>!isId('seat',id)))fail('Choose current task participants.','INVALID_INPUT',422);
 const recipients=[...input.recipientSeatIds].sort(),ids=selectedSkillIds(input.selectedSkillKeys),clientId='coord-guides-'+createHash('sha256').update(input.clientId).digest('base64url'),request=JSON.stringify({conversationId:input.conversationId,taskId:input.taskId,recipientSeatIds:recipients,selectedSkillKeys:ids});
 const task=()=>{const viewer=check(),root=checkedConversationTask(store,input.conversationId,input.taskId,viewer);if(root.id!==input.taskId)fail('Keep the canonical task identity.','TASK_CONVERSATION_MISMATCH',409);
  const focus=store.conversationTasks({conversationId:input.conversationId,selectedTaskId:root.id,viewer}).focus,allowed=new Set((focus?.participants||[]).filter(p=>p.kind==='seat').map(p=>p.id));
  if(!focus||!focus.participants.some(p=>p.kind==='staffmor')||recipients.some(id=>!allowed.has(id)||!store.enabledSeat(id)||!store.visible({seatId:id},store.channel(input.conversationId))))fail('Select only this task’s existing participants.','CONVERSATION_RECIPIENT_MISMATCH',403);
  return viewer;};
 const prior=()=>{task();const row=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(scope,clientId);if(!row)return null;if(row.request!==request)fail('The original retry key names different guidance.','CLIENT_ID_REUSED',409);
  const saved=JSON.parse(row.result);if(!coordinatorGuideSelectionSource(store,saved.messageId))fail('The original guidance receipt changed.','NOT_FOUND',404);
  return {message:store.messageView(store.messageRow(saved.messageId)),replayed:true};};
 task();const replay=prior();if(replay)return replay;
 const profiles=ids.map(id=>catalog.entries.find(p=>p.publicId===id));
 const text=profiles.map(p=>skillInstruction(p?.name||'Unavailable guide')).join('\n')+'\nSelected catalog guidance for this task.';
 const selectedGuidance=await loadSelectedSkillBundle({ids,text,catalog,loadGuide,authorize,orgId:store.id,referenceOnly:true});
 task();return store.tx(()=>{const replay=prior();if(replay)return replay;const viewer=task();
  const out=store.post({channelId:input.conversationId,clientId,text,via:'other',viewer,replyTo:input.taskId,taskId:input.taskId,resolvedRecipients:recipients.map(id=>({kind:'seat',id})),selectedGuidance});
  const changed=store.db.prepare("UPDATE messages SET author='staffmor' WHERE id=? AND author='assistant' AND member_id IS NULL AND speaker_seat_id IS NULL").run(out.message.id).changes;
  if(changed!==1)fail('Coordinator authorship could not be verified.','WRONG_ACTOR',409);
  store.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)').run(scope,clientId,request,JSON.stringify({messageId:out.message.id,selectionHash:hash(JSON.stringify(selectedGuidance))}),store.clock().toISOString());
  return {message:store.messageView(store.messageRow(out.message.id)),replayed:false};
 });
}
export function coordinatorGuideSelectionSource(store,messageId,notice=null){
 try{const m=store.messageRow(messageId);if(!m||m.author!=='staffmor'||m.member_id!==null||m.speaker_seat_id!==null||m.kind!=='message'||!m.task_id)return false;
  const row=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(scope,m.client_id);if(!row)return false;
  const saved=JSON.parse(row.result),request=JSON.parse(row.request),bundle=checkedSelectedSkillBundle(JSON.parse(m.context).selectedSkills,{orgId:store.id});
  if(saved.messageId!==m.id||saved.selectionHash!==hash(JSON.stringify(bundle))||request.taskId!==m.task_id||request.conversationId!==m.channel_id)return false;
  if(notice&&(notice.from?.kind!=='staffmor'||notice.from.seatId!==null||!request.recipientSeatIds.includes(notice.to?.seatId)||notice.messageId!==m.id))return false;
  return true;
 }catch{return false;}
}
