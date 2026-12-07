import {createHash} from 'node:crypto';
import {InputError} from './validate.mjs';
import {guideForWork} from './guides.mjs';
import {taskAssociationIssue} from './task-progress.mjs';
export const EXISTING_REGISTRATION_MS = 10 * 60 * 1000;
export const EXISTING_OBSERVATION_MS = 60 * 1000;
export const actorProfileVersion = seat => createHash('sha256').update(JSON.stringify({
 id:seat.id,name:seat.name,job:seat.job,platform:seat.platform,
 enabled:seat.enabled,guide:seat.guide,sharedOnly:seat.sharedOnly,
 personality:seat.personality,capabilities:seat.capabilities,
})).digest('hex');
const refused=(code,message,status=409)=>{throw new InputError(message,{code,status});};
export function existingActorBindingStatus({store,viewer,workspaceId,workId=null}) {
 const actor=viewer?.seatId;
 if(!actor||viewer.connector||viewer.staffmor||viewer.member)refused('OWN_CONTEXT_ONLY','Use this original agent’s own current seat key.',403);
 const seat=store.seat(actor);
 if(!seat?.enabled)refused('EXISTING_ACTOR_REVOKED','The original agent is not enabled.',403);
 const guide=guideForWork(seat),now=store.clock().getTime();
 const result={version:1,domain:'original-external-connector',actorId:actor,
  workspaceId:workspaceId||null,profileVersion:actorProfileVersion(seat),
  available:false,code:null,registration:null,ownObservation:null,taskScope:null,
  guide:{key:guide.key,version:guide.version,sha256:createHash('sha256').update(guide.text).digest('hex'),consumptionVerified:false},
  replyAuthority:{actorId:actor,source:'current authenticated own seat',nativeUseVerified:false},
  providerAdmissionVerified:false,nativeTaskCorrelationVerified:false,pilotReady:false,
  actorCreated:false,authorityChanged:false,providerStarted:false,delivery:null};
 if(workId) {
  const original=store.messageRow(workId);
  if(!original||original.assignee_id!==actor||original.to_staffmor||!store.visible(viewer,store.channel(original.channel_id)))refused('ORIGINAL_WORK_SCOPE_REFUSED','Use this agent’s original visible assigned work.',403);
  if(taskAssociationIssue(store,original))refused('ORIGINAL_WORK_ASSOCIATION_HELD','The original work has an unresolved task association; preserve its history.');
  result.taskScope={workId:original.id,taskId:original.task_id||original.id,channelId:original.channel_id,nativeConsumptionVerified:false};
 }
 const hold=code=>({...result,code});
 if(!workspaceId)return hold('EXISTING_WORKSPACE_UNBOUND');
 const provider=seat.platform==='claude'?'claude':seat.platform==='chatgpt'?'codex':null;
 if(!provider)return hold('EXISTING_PROVIDER_UNASSIGNED');
 const entries=[...store.sessions].filter(([,b])=>b.seatId===actor&&Number.isFinite(b.at)&&now>=b.at&&now-b.at<EXISTING_REGISTRATION_MS);
 if(entries.length===0)return hold('EXISTING_HOST_NOT_REGISTERED');
 if(entries.length!==1)return hold('EXISTING_HOST_AMBIGUOUS');
 const [key,bound]=entries[0],colon=key.indexOf(':'),registeredProvider=key.slice(0,colon),sessionId=key.slice(colon+1);
 if(registeredProvider!==provider||!sessionId||!Number.isSafeInteger(bound.generation))return hold('EXISTING_HOST_MISMATCH');
 result.registration={provider,sessionId,generation:bound.generation,observedAt:new Date(bound.at).toISOString(),source:'authenticated original connector registration',nativeReadbackVerified:false};
 const observation=store.existingActorObservations?.get(actor);
 if(!observation)return hold('ORIGINAL_OWN_OBSERVATION_REQUIRED');
 if(observation.provider!==provider||observation.sessionId!==sessionId||observation.generation!==bound.generation||observation.profileVersion!==result.profileVersion)return hold('ORIGINAL_OWN_OBSERVATION_MISMATCH');
 const at=Date.parse(observation.observedAt),received=Date.parse(observation.receivedAt);
 if(!Number.isFinite(at)||!Number.isFinite(received)||at>now||received>now||now-at>=EXISTING_OBSERVATION_MS||now-received>=EXISTING_OBSERVATION_MS)return hold('ORIGINAL_OWN_OBSERVATION_STALE');
 if(observation.event==='SessionEnd')return hold('ORIGINAL_OWN_SESSION_ENDED');
 result.ownObservation={...observation,source:'own-authenticated existing activity route'};
 return {...result,available:true,code:'EXISTING_REGISTRATION_OBSERVED_NATIVE_ADMISSION_UNPROVED'};
}
