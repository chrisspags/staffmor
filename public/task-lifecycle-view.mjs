const clean=x=>typeof x==='string'?x.trim():'';
export function taskAssigneeName(item){
 const a=item&&Object.prototype.hasOwnProperty.call(item,'assignee')?item.assignee:item?.taskControl?.assignee;
 if(a?.staffmor===true)return 'Staffmor';
 return /^seat_[a-z2-7]{20}$/.test(a?.seatId||'')&&clean(a.name)?clean(a.name):null;
}
export function taskLifecycle(item){
 const c=item?.taskControl||item,d=item?.delivery||item,state=d?.state||item?.state;
 const who=taskAssigneeName(item),assigned=who?'Assigned to '+who+'. ':'';
 const blocker=item?.blocker||item?.ownerRequestStatus||c?.ownerRequestStatus,decision=blocker?.decision;
 if(c?.archived)return {kind:'archived',label:'Archived',detail:assigned+'The original task is kept in Archive.'};
 if(['done','completed','shipped'].includes(state))return {kind:'completed',label:state==='shipped'?'Shipped':'Completed',detail:assigned+'Completion is recorded.'};
 if(state==='failed')return {kind:'failed',label:'Could not finish',detail:assigned+'Review the task details.'};
 const recorded=decision?.decision==='approve'?'Your approval is recorded. ':decision?'Your decision is recorded. ':'';
 if(c?.executionStop?.state==='stop-requested')return {kind:'blocked',label:'Stop requested',detail:assigned+recorded+'A stop was requested. Completion is not confirmed.'};
 if(['needs-owner','blocked'].includes(state)&&decision){
  if(decision.authorityActive===false)return {kind:'blocked',label:'Permission unavailable',detail:assigned+recorded+'The task cannot continue with the current permission. Check its status.'};
  if(decision.handoffError)return {kind:'blocked',label:'Delivery not confirmed',detail:assigned+recorded+'The next step could not be delivered. Check its status.'};
  if(blocker.state==='checking')return {kind:'blocked',label:'Nothing needed from you · waiting for '+(who||'the agent')+' to check',detail:assigned+recorded+'Checking the original request. No new decision is needed.'};
  const label=({approve:'Approved',deny:'Declined',chat:'Discussion requested'})[decision.decision]||'Decision recorded';
  return {kind:'blocked',label,detail:assigned+(decision.decision==='deny'?'The task remains on hold.':decision.decision==='chat'?'Your request to discuss this is recorded.':'Your approval is recorded. The next step is not confirmed.')};
 }
 if(['queued','pending','waiting-for-assistant'].includes(state))return {kind:'pending',label:who?'Waiting to start':'Choose an assignee',detail:who?assigned+'Waiting to start.':'Choose an assignee for this task.'};
 return null;
}
