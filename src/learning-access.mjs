import {createHash} from 'node:crypto';
import {LearningStoreError} from './learning-store.mjs';

const BASIC=new Set(['capture','propose','inspect','retrieve','application']);
const REVIEW=new Set(['evaluate','promote','rollback']);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const need=(value,code)=>{if(!value)throw new LearningStoreError(code);};
function normalizedScope(store,input){
 need(input?.orgId===store.id&&['team','private'].includes(input.kind),'FOREIGN_SCOPE');
 if(input.kind==='team'){need(input.teamId===store.id,'FOREIGN_SCOPE');return{kind:'team',orgId:store.id,teamId:store.id};}
 need(typeof input.ownerId==='string'&&store.member(input.ownerId)?.state==='active','FOREIGN_SCOPE');
 return{kind:'private',orgId:store.id,ownerId:input.ownerId};
}

export function createLearningAccess(store,{scope:input,channelId,getViewer,checkReviewedFence}={}) {
 need(typeof getViewer==='function','AUTHENTICATED_VIEWER_REQUIRED');
 const scope=normalizedScope(store,input),scopeDigest=hash(scope);
 function current(operation){
  need(BASIC.has(operation)||REVIEW.has(operation),'INVALID_OPERATION');
  normalizedScope(store,scope);
  const raw=getViewer();need(raw&&typeof raw==='object'&&!raw.connector,'AUTHENTICATED_VIEWER_REQUIRED');
  let viewer,actorId,identity;
  if(raw.seatId){
   const seat=store.seat(raw.seatId);need(seat?.enabled,'NOT_AUTHORIZED');
   viewer={seatId:seat.id};actorId=seat.id;identity=seat;
  }else if(raw.staffmor===true){
   viewer={staffmor:true};actorId='staffmor';identity={staffmor:true};
  }else{
   const member=store.requireActiveMember(raw.member?.id||raw.id);
   viewer={member};actorId=member.id;identity=member;
  }
  const channel=store.channel(channelId);need(channel&&store.visible(viewer,channel),'SOURCE_SCOPE_REFUSED');
  if(scope.kind==='team')need(channel.kind==='room'&&!channel.conversation&&!store.access().has(channel.id),'PRIVATE_TO_TEAM_REFUSED');
  else need(channel.kind==='direct'&&channel.member_id===scope.ownerId,'PRIVATE_SCOPE_BINDING_REQUIRED');
  const fence=hash({orgId:store.id,scopeDigest,operation,actorId,identity,channel,membership:[...(store.access().get(channel.id)?.members||[])].sort(),seats:[...(store.access().get(channel.id)?.seats||[])].sort()});
  return{actorId,scopeDigest,operation,fence};
 }
 function checkCurrentFence(access){
  const now=current(access?.operation);
  if(now.actorId!==access.actorId||now.scopeDigest!==access.scopeDigest||now.fence!==access.fence)return false;
  if(REVIEW.has(access.operation)||access.approvalFence||access.taskFence)
   return typeof checkReviewedFence==='function'&&checkReviewedFence(access)===true;
  return true;
 }
 return{scope,scopeDigest,checkCurrentFence,verifyAccess(selected,operation){
  const result=current(operation);
  need(selected?.actorId===result.actorId&&hash(normalizedScope(store,selected.scope))===scopeDigest,'NOT_AUTHORIZED');
  if(REVIEW.has(operation))need(typeof checkReviewedFence==='function'&&checkReviewedFence(result)===true,'REVIEW_POLICY_REQUIRED');
  return result;
 }};
}
