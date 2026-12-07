import {focusedTaskMessageWindow} from './task-message-window.mjs';
export function taskOpenTarget(item){
 if(!/^chan_[A-Za-z0-9_-]+$/.test(item?.channelId||'')||!/^msg_[A-Za-z0-9_-]+$/.test(item?.id||''))throw Error('This original task link could not be verified.');
 return {conversationId:item.channelId,taskId:item.id};
}
export function selectedTaskShell(data,{conversationId,taskId,error=null}={}){
 if(!taskId)return null;
 const metadataReady=Boolean(data?.conversationId===conversationId&&(data.selectedSourceMessageId===taskId||data.selectedTask?.id===taskId)&&data.focus?.conversationId===conversationId&&data.focus?.sourceMessageId===data.selectedTask?.id&&data.focus?.canonicalHistory==='same-original-conversation'&&data.focus?.accessChanged===false);
 const messagesReady=metadataReady&&(!data.focus.aggregateOfficeRetained||focusedTaskMessageWindow(data,{conversationId,selectedTaskId:taskId,sharedOffice:true}).state==='ready');
 return {ready:Boolean(messagesReady),metadataReady,title:metadataReady&&data.selectedTask?.title||'Task conversation',participants:metadataReady?data.focus.participants:[],message:error?'This task could not be loaded. Your draft is kept. Try again.':'Loading this task conversation…'};
}
function workerEvidence(completion){
 if(completion?.workerReportedOutcome!==true||!/^msg_[A-Za-z0-9_-]+$/.test(completion.workerMessageId||'')||!Number.isFinite(Date.parse(completion.workerAt)))return null;
 return {workerReportedOutcome:true,workerMessageId:completion.workerMessageId,workerAt:completion.workerAt};
}
function mergeCompletionFacts(known={},incoming={}){
 known=known??{};incoming=incoming??{};
 const a=workerEvidence(known),b=workerEvidence(incoming);
 const worker=!a?b:!b?a:Date.parse(b.workerAt)>Date.parse(a.workerAt)?b:a;
 return {...incoming,...known,...(worker||{workerReportedOutcome:false,workerMessageId:null,workerAt:null}),nativeStopConfirmed:known.nativeStopConfirmed===true||incoming.nativeStopConfirmed===true};
}
export function ownerCompletionFromReceipt(item,reply){
 if(reply?.format!=='staffmor.task-control-receipt'||reply.version!==1||reply.op!=='complete'||reply.ids?.length!==1||reply.ids[0]!==item?.id||reply.eventIds?.length!==1||!/^msg_[A-Za-z0-9_-]+$/.test(reply.eventIds[0])||!Number.isFinite(Date.parse(reply.at)))throw Error('The completion receipt could not be verified. Check this same request.');
 return {...item,state:'done',updatedAt:reply.at,completion:{...mergeCompletionFacts(item.completion),version:1,ownerMarked:true,ownerMessageId:reply.eventIds[0],ownerAt:reply.at}};
}
export function projectOwnerCompletion(value,item){
 if(!value||typeof value!=='object')return value;
 if(Array.isArray(value))return value.map(v=>projectOwnerCompletion(v,item));
 const out=Object.fromEntries(Object.entries(value).map(([k,v])=>[k,projectOwnerCompletion(v,item)]));
 if((value.id===item.id||value.currentStepId===item.id)&&(!value.updatedAt||Date.parse(value.updatedAt)<=Date.parse(item.updatedAt)))return {...out,state:'done',completion:mergeCompletionFacts(item.completion,value.completion),updatedAt:item.updatedAt};
 return out;
}

export function createOwnerCompletionProjection(identity){
 let scope=null;const records=new Map();
 const sync=()=>{const next=identity();if(next!==scope){scope=next;records.clear();}return Boolean(scope);};
 function absorb(value,record){
  if(!value||typeof value!=='object')return;
  if((value.id===record.id||value.currentStepId===record.id)&&value.completion)record.completion=mergeCompletionFacts(record.completion,value.completion);
  for(const child of Object.values(value))absorb(child,record);
 }
 return {remember(item){if(!sync()||!item?.completion?.ownerMarked)return;const previous=records.get(item.id);records.set(item.id,{id:item.id,channelId:item.channelId,updatedAt:item.updatedAt,completion:mergeCompletionFacts(item.completion,previous?.completion)});if(records.size>100)records.delete(records.keys().next().value);},apply(value){if(!sync())return value;let out=value;for(const record of records.values()){absorb(value,record);out=projectOwnerCompletion(out,record);}return out;}};
}
