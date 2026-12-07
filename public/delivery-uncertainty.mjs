export function checkedDeliveryUncertainty(value,target,now=Date.now()){
 if(value==null)return null;
 if(value.version!==1||value.kind!=='uncertain'||value.basis!=='office-notice-ack'||
  !['taskId','stepId','channelId','assigneeId'].every(k=>typeof target?.[k]==='string'&&value[k]===target[k])||
  !['noticeId','sourceMessageId'].every(k=>typeof value[k]==='string'&&value[k].length>0)||
  !['since','uncertainRecordedAt','observedAt'].every(k=>typeof value[k]==='string'&&Number.isFinite(Date.parse(value[k])))||
  Date.parse(value.since)>Date.parse(value.uncertainRecordedAt)||Date.parse(value.uncertainRecordedAt)>Date.parse(value.observedAt)||Date.parse(value.observedAt)>now)return null;
 return value;
}
export function deliveryUncertaintyLabel(value,target,{now=Date.now(),formatTime=at=>new Date(at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}={}){
 const v=checkedDeliveryUncertainty(value,target,now);return v?'Not receiving since '+formatTime(v.since):null;
}
export function assignmentLauncher(task){
 const a=task?.assignmentControl;
 return !!(task?.taskControl&&/^[a-f0-9]{64}$/.test(task.taskControl.revision||'')&&a?.canReassign===true&&/^[a-f0-9]{64}$/.test(a.revision||'')&&a.taskId===task.id&&a.stepId===task.currentStepId&&a.assigneeId===task.assignee?.seatId);
}
