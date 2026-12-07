export function focusedTaskMessageWindow(data,{conversationId,selectedTaskId,sharedOffice=false}={}) {
 if(!selectedTaskId||!sharedOffice)return {focused:false,messages:null};
 const waiting={focused:true,state:'checking',messages:[],olderRecordsRemain:false};
 if(!data||data.conversationId!==conversationId||(data.selectedSourceMessageId!==selectedTaskId&&data.selectedTask?.id!==selectedTaskId)||data.focus?.aggregateOfficeRetained!==true)return waiting;
 const window=data.selectedTask?.messageWindow;
 if(!window||window.format!=='staffmor.task-message-window'||window.version!==1||window.conversationId!==conversationId||window.taskId!==data.selectedTask.id||window.source!=='original-canonical-records'||window.canonicalHistoryChanged!==false||window.audienceChanged!==false||!Array.isArray(window.messages)||!window.messages.length||window.messages.length>10)return waiting;
 const seen=new Set();let through=0;
 for(const m of window.messages){
  if(!m||typeof m!=='object'||Array.isArray(m)||!/^msg_[a-z0-9]{20}$/.test(m.id||'')||seen.has(m.id)||m.channelId!==conversationId||!Number.isSafeInteger(m.seq)||m.seq<=through||typeof m.text!=='string'||!(m.id===window.taskId||m.taskId===window.taskId||m.replyTo===window.taskId))return waiting;
  seen.add(m.id);through=m.seq;
 }
 if(data.selectedTask.readBoundary&&(!Number.isSafeInteger(data.selectedTask.readBoundary.observedThroughSeq)||through>data.selectedTask.readBoundary.observedThroughSeq))return waiting;
 return {focused:true,state:'ready',messages:[...window.messages],olderRecordsRemain:window.olderRecordsRemain===true,taskId:window.taskId};
}

export function pendingInFocusedTask(job,taskId) {
 return !taskId||job?.payload?.taskId===taskId||job?.taskId===taskId;
}

export function focusedRecordSummary(message,taskId,title='') {
 if(!taskId||!(message?.id===taskId||['assignment','handoff'].includes(message?.kind)))return null;
 const source=message.id===taskId&&typeof title==='string'&&title.trim()?title:message.text;
 const first=String(source||'').split(/\r?\n/).find(line=>line.trim())?.trim()||'Original task';
 return Array.from(first).slice(0,180).join('');
}

export function taskFeedSelection(channel,route){
 return channel?.kind==='room'&&!channel.conversation&&!channel.private&&route?.channelId===channel.id&&!route.threadId&&typeof route.selectedTaskId==='string'?route.selectedTaskId:null;
}
export function taskFeedPlaceKey(orgId,channelId,taskId=null){return orgId+':'+channelId+(taskId?':task:'+taskId:'');}
export function sameTaskFeedPlace(place,channelId,taskId=null){return !!place&&place.channelId===channelId&&(place.projectionTaskId||null)===(taskId||null);}
