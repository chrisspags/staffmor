import {createQuietReadRetry} from './quiet-read-retry.mjs';
import {createTaskReadFloor,checkedTaskRead} from './task-read-floor.mjs';
import {projectOwnerCompletion,createOwnerCompletionProjection} from './task-open-view.mjs';
import {checkedTaskControl,checkedStructuredProgress,checkedOwnerRequestStatus} from './task-controls-ui.mjs';
import {focusedTaskMessageWindow} from './task-message-window.mjs';
const id=(x,k)=>typeof x==='string'&&new RegExp('^'+k+'_[a-z2-7]{20}$').test(x);
const text=(x,n)=>typeof x==='string'&&x.length<=n;
const fail=()=>{const e=Error('The task progress reply could not be verified. The conversation is kept.');e.code='INVALID_REPLY';throw e;};
export function checkedConversationTasks(value,conversationId,selectedTaskId=null){
 if(!value||value.format!=='staffmor.conversation-tasks'||value.version!==1||value.conversationId!==conversationId||!id(conversationId,'chan')||!Array.isArray(value.items)||value.items.length>20||value.readStateChanged!==false||value.canonicalHistory!=='same-original-conversation'||new TextEncoder().encode(JSON.stringify(value)).length>96*1024)fail();
 const seen=new Set();
 function task(t){if(!t||!id(t.id,'msg')||t.conversationId!==conversationId||t.channelId!==conversationId||!text(t.title,120)||!text(t.state,64)||!Number.isFinite(Date.parse(t.updatedAt))||t.sourceMessageId!==t.id||t.originalHref?.channelId!==conversationId||t.originalHref?.messageId!==t.id)fail();if(t.currentStepId!==undefined&&!id(t.currentStepId,'msg'))fail();if(t.ownerRequestStatus!==undefined)checkedOwnerRequestStatus(t.ownerRequestStatus,t.currentStepId||t.id);if(t.assignee&&(!text(t.assignee.name,120)||!(t.assignee.staffmor===true||id(t.assignee.seatId,'seat'))))fail();if(t.progress){checkedStructuredProgress(t.progress);if(t.progress.taskId!==t.id)fail();}if(t.taskControl){if(t.taskControl.id!==t.id||t.taskControl.channelId!==conversationId)fail();checkedTaskControl(t.taskControl);}if(t.readBoundary)checkedTaskRead(t.readBoundary,{...t.readBoundary,conversationId,taskId:t.id});return t;}
 for(const t of value.items){task(t);if(seen.has(t.id))fail();seen.add(t.id);}
 if(selectedTaskId!==null&&!id(selectedTaskId,'msg')||value.selectedSourceMessageId!==undefined&&value.selectedSourceMessageId!==selectedTaskId)fail();
 if(value.focus!==undefined&&value.focus!==null){const f=value.focus;if(f.version!==1||f.conversationId!==conversationId||f.sourceMessageId!==value.selectedTask?.id||f.mode!=='selected-task'||f.canonicalHistory!=='same-original-conversation'||f.accessChanged!==false||typeof f.aggregateOfficeRetained!=='boolean'||!['original-direct','original-private-group','shared-office'].includes(f.audience)||!Array.isArray(f.participants)||f.participants.length>84)fail();const identities=new Set();for(const p of f.participants){if(!['staffmor','member','seat'].includes(p.kind)||!text(p.name,120)||p.kind!=='staffmor'&&!id(p.id,p.kind==='member'?'mem':p.kind)||p.kind==='seat'&&(!id(p.sourceMessageId,'msg')||p.source!=='original-task-record'))fail();const key=p.kind+':'+(p.id||'');if(identities.has(key))fail();identities.add(key);}}
 if(selectedTaskId){const t=task(value.selectedTask);if(t.id!==selectedTaskId&&value.selectedSourceMessageId!==selectedTaskId||!text(t.instructions,8000)||!text(t.originalInstructions,8000)||!Array.isArray(t.steps)||t.steps.length>40||!Array.isArray(t.updates)||t.updates.length>40||!Array.isArray(t.outputs)||t.outputs.length>40||t.coverage?.measuredPlan!==false||typeof t.coverage.olderRecordsRemain!=='boolean')fail();
  for(const s of t.steps){if(!id(s.id,'msg')||s.sourceMessageId!==s.id||!text(s.state,64)||!text(s.detail,180)||!Number.isFinite(Date.parse(s.at)))fail();if(s.ownerRequestStatus!==undefined)checkedOwnerRequestStatus(s.ownerRequestStatus,s.id);}
  for(const u of t.updates)if(!id(u.id,'msg')||!Number.isSafeInteger(u.seq)||!text(u.text,180)||!Number.isFinite(Date.parse(u.at)))fail();
  for(const o of t.outputs)if(!id(o.sourceMessageId,'msg')||o.conversationId!==conversationId||!text(o.text,180)||!Number.isFinite(Date.parse(o.at)))fail();
 }else if(value.selectedTask!==null)fail();
 return structuredClone(value);
}
export function createConversationTaskReader({read,scope,currentConversation,onChange,onSelected,readTask,foreground}){
 const quietTaskRead=createQuietReadRetry();
 const taskReads=readTask?createTaskReadFloor({read:readTask,scope,foreground,changed:onChange}):null;
 const completionProjection=createOwnerCompletionProjection(scope);
 let deliveryDirty=false;
 let identity=null,conversationId=null,selectedTaskId=null,data=null,loading=false,error=null,generation=0,observedThrough=0,loadedThrough=-1,retryGeneration=null,previewing=false;
 const cachedTasks=new Map(),cacheKey=(s,c,t)=>JSON.stringify([s,c,t]);
 function preview(value){const v=structuredClone(value);for(const task of [...v.items,...(v.selectedTask?[v.selectedTask]:[])]){delete task.taskControl;delete task.assignmentControl;delete task.deliveryUncertainty;}return v;}
 function remember(key,value){cachedTasks.delete(key);cachedTasks.set(key,structuredClone(value));while(cachedTasks.size>8)cachedTasks.delete(cachedTasks.keys().next().value);}
 function presentationKey(){return identity&&data&&!previewing&&!loading&&!error&&focusedTaskMessageWindow(data,{conversationId,selectedTaskId,sharedOffice:true}).state==='ready'?JSON.stringify([identity,conversationId,selectedTaskId,generation]):null;}
 async function presented(value){enter();const key=presentationKey();if(!taskReads||!key||value?.presentationKey!==key||value.conversationId!==conversationId||value.taskId!==selectedTaskId)return;
  const window=focusedTaskMessageWindow(data,{conversationId,selectedTaskId,sharedOffice:true}),ids=value.messageIds,f=foreground?.();
  if(!f||f.conversationId!==conversationId||f.taskId!==selectedTaskId||!Array.isArray(ids)||!ids.length||ids.length>window.messages.length||new Set(ids).size!==ids.length||ids.some(id=>!window.messages.some(m=>m.id===id)))return;
  const retry=retryGeneration===generation;retryGeneration=null;
  if(taskReads.error(data)&&!retry)return;
  const eligible=()=>presentationKey()===key&&foreground?.()?.conversationId===conversationId&&foreground?.()?.taskId===selectedTaskId;
  quietTaskRead.update({key,state:'pending'});
  await taskReads.acknowledge(data,{presentedIds:ids,retry});
  if(!eligible()){quietTaskRead.update(null);return;}
  quietTaskRead.update({key,state:taskReads.error(data)?'failed':'confirmed',eligible,retry:()=>{if(eligible()){retryGeneration=generation;onChange();}}});
 }
 function enter(){const next=scope(),c=currentConversation();if(identity===next&&conversationId===c)return;quietTaskRead.update(null);if(identity!==next)cachedTasks.clear();identity=next;conversationId=c;selectedTaskId=null;data=null;previewing=false;loading=false;error=null;observedThrough=0;loadedThrough=-1;generation++;deliveryDirty=false;}
 async function load(taskId=selectedTaskId,{quiet=false}={}){enter();if(!identity||!id(conversationId,'chan'))return;const s=identity,c=conversationId,g=++generation,through=observedThrough;deliveryDirty=false;
  const key=cacheKey(s,c,taskId),cached=cachedTasks.get(key);if(cached){cachedTasks.delete(key);cachedTasks.set(key,cached);}
  if(!(quiet&&data&&!previewing&&selectedTaskId===taskId)){data=cached?preview(cached):null;previewing=Boolean(cached);}selectedTaskId=taskId;onSelected?.(taskId,c);loading=true;error=null;onChange();
  try{const result=await read({conversationId:c,selectedTaskId:taskId});if(g!==generation||scope()!==s||currentConversation()!==c)return;data=taskReads?.project(completionProjection.apply(checkedConversationTasks(result,c,taskId)))||completionProjection.apply(checkedConversationTasks(result,c,taskId));selectedTaskId=data.selectedTask?.id||null;if(selectedTaskId!==taskId)onSelected?.(selectedTaskId,c);if(data.selectedTask&&data.focus?.aggregateOfficeRetained&&focusedTaskMessageWindow(data,{conversationId:c,selectedTaskId,sharedOffice:true}).state!=='ready')fail();previewing=false;if(!error&&id(taskId,'msg')&&focusedTaskMessageWindow(data,{conversationId:c,selectedTaskId,sharedOffice:true}).state==='ready')remember(key,data);}
  catch(e){if(g!==generation||scope()!==s||currentConversation()!==c)return;const transient=['NETWORK','UNAVAILABLE','TASK_PROGRESS_PENDING'].includes(e.code)||[408,429].includes(e.status)||e.status>=500;if(!transient){data=null;previewing=false;if(['NOT_ALLOWED','REVOKED','SESSION_CHANGED','INVALID_STATE'].includes(e.code)||[401,403].includes(e.status))cachedTasks.clear();else cachedTasks.delete(key);}error=e.message||'Task progress is unavailable.';}
  finally{if(g===generation&&scope()===s&&currentConversation()===c){loadedThrough=through;loading=false;onChange();const needsDelivery=deliveryDirty;deliveryDirty=false;if(!error&&(observedThrough>through||needsDelivery))queueMicrotask(()=>{if(g===generation&&scope()===s&&currentConversation()===c&&!loading)void load(selectedTaskId,{quiet:needsDelivery&&observedThrough<=through});});}}
 }
 async function afterArchive(taskId){
  enter();if(selectedTaskId!==taskId)return false;const originalScope=identity,originalConversation=conversationId;
  await load(taskId);if(scope()!==originalScope||currentConversation()!==originalConversation||selectedTaskId!==taskId)return false;
  if(error||!data?.selectedTask)throw Error('The task is archived, but the current progress rail could not refresh.');
  return data.selectedTask.taskControl?.archived===true;
 }
 return {load,afterArchive,presented,event(){enter();if(!identity||!id(selectedTaskId,'msg'))return;if(loading){deliveryDirty=true;return;}return load(selectedTaskId,{quiet:true});},retryRead(){enter();if(!presentationKey())return;retryGeneration=generation;onChange();},recordCompletion(item){enter();cachedTasks.clear();completionProjection.remember(item);if(!data||item.channelId!==conversationId||!data.selectedTask||![data.selectedTask.id,data.selectedTask.currentStepId].includes(item.id))return false;data=completionProjection.apply(data);onChange();return true;},select:taskId=>{if(!id(taskId,'msg'))return;return load(taskId);},ensure(taskId=null,canonicalThrough=0){enter();if(Number.isSafeInteger(canonicalThrough)&&canonicalThrough>observedThrough)observedThrough=canonicalThrough;
   if(identity&&id(conversationId,'chan')&&id(taskId,'msg')&&taskId!==selectedTaskId){void load(taskId);return;}
   if(identity&&id(conversationId,'chan')&&!loading&&(!error||observedThrough>loadedThrough)&&(!data||observedThrough>loadedThrough))void load(taskId||selectedTaskId);
  },invalidate(){quietTaskRead.update(null);cachedTasks.clear();generation++;deliveryDirty=false;data=null;previewing=false;loading=false;error=null;selectedTaskId=null;loadedThrough=-1;onSelected?.(null,conversationId);},get view(){enter();return {data:data&&taskReads?taskReads.project(structuredClone(data)):data&&structuredClone(data),loading,error,preview:previewing,readError:previewing?null:taskReads?.error(data)||null,selectedTaskId,presentationKey:presentationKey()};}};
}
export function createRelayConversationTaskRead({transport,scope,allowed}){
 return async({conversationId,selectedTaskId=null})=>{
  const original=scope(),check=()=>{if(!original||scope()!==original||!allowed(conversationId)){const e=Error('Task progress is unavailable with current office access.');e.code='NOT_ALLOWED';throw e;}};check();
  const actionId=transport.prepare({format:'staffmor.device-action',version:1,type:'fetch',what:'conversation-tasks',channelId:conversationId,...(selectedTaskId?{selectedTaskId}:{}),limit:20});let result=await transport.retry(actionId);
  for(let n=0;n<20;n++){check();if(result?.status==='applied')return checkedConversationTasks(result.reply,conversationId,selectedTaskId);if(result?.status==='rejected'){const e=Error(result.reply?.message||'Task progress could not be read.');e.code=result.reason;throw e;}await new Promise(r=>setTimeout(r,500));check();result=await transport.actionStatus(actionId);}
  const e=Error('Task progress is still waiting for the office. The conversation is kept.');e.code='TASK_PROGRESS_PENDING';throw e;
 };
}
