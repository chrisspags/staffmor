import {InputError,str} from './validate.mjs';
import {requireValue} from './learning/learning-policy.mjs';
const keys=['version','key','state','title'];
export function finiteCloseoutInput(input,viewer){
 if(!Object.hasOwn(input,'finiteCloseout'))return null;
 const value=input.finiteCloseout;
 const actorId=viewer?.seatId||(viewer?.staffmor===true?'staffmor':null);
 if(!actorId||viewer?.connector)throw new InputError('A finite closeout needs its original authenticated worker.',{status:403,code:'FINITE_WORKER_REQUIRED'});
 if(input.state!=='working'||!Object.hasOwn(input,'lesson')||Object.hasOwn(input,'evaluation')||Object.hasOwn(input,'application'))throw new InputError('Report the finite result under working with its assessment; leave the continuing assignment open.',{code:'FINITE_CLOSEOUT_INVALID'});
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==4||Object.keys(value).some(k=>!keys.includes(k))||value.version!==1||!['done','failed'].includes(value.state))throw new InputError('The finite closeout must identify its scope and completed outcome.',{code:'FINITE_CLOSEOUT_INVALID'});
 const key=str(value.key,'The finite result key',{min:1,max:80});
 if(!/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(key))throw new InputError('Keep the original finite result key.',{code:'FINITE_CLOSEOUT_INVALID'});
 return {version:1,key,state:value.state,title:str(value.title,'The finite result',{min:1,max:160}),actorId};
}
export function bindFiniteCloseout(value,claim){
 return {version:1,key:value.key,state:value.state,title:value.title,
  source:'authenticated-finite-work-closeout',actorId:value.actorId,claimId:claim.claim_id,
  claimClientId:claim.client_id,via:claim.via,claimedAt:claim.claimed_at,leaseUntilAtAdmission:claim.lease_until};
}
export function readFiniteCloseoutBinding(store,report,step,context){
 const value=context?.learningFiniteCloseout;
 if(value===undefined)return null;
 const allowed=[...keys,'source','actorId','claimId','claimClientId','via','claimedAt','leaseUntilAtAdmission'];
 requireValue(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===allowed.length&&Object.keys(value).every(k=>allowed.includes(k))&&value.version===1&&value.source==='authenticated-finite-work-closeout'&&['done','failed'].includes(value.state)&&typeof value.key==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(value.key)&&typeof value.title==='string'&&value.title.trim().length>0&&value.title.length<=160,'SOURCE_CLOSEOUT_INVALID');
 const actorId=step?.to_staffmor===1?'staffmor':step?.assignee_id;
 const claim=store.db.prepare('SELECT * FROM claims WHERE claim_id=?').get(value.claimId);
 requireValue(claim&&claim.message_id===step?.id&&claim.client_id===value.claimClientId&&claim.client_id.startsWith(actorId+':')&&claim.via===value.via&&claim.claimed_at===value.claimedAt&&value.actorId===actorId&&report.via===claim.via&&report.speaker_seat_id===(actorId==='staffmor'?null:actorId),'ORIGINAL_WORKER_BINDING_REQUIRED');
 requireValue(claim.claimed_at<=report.created_at&&Number.isFinite(Date.parse(value.leaseUntilAtAdmission))&&Date.parse(value.leaseUntilAtAdmission)>Date.parse(report.created_at)&&(!claim.ended_at||claim.ended_at>=report.created_at),'ORIGINAL_TERMINAL_CLAIM_REQUIRED');
 requireValue(report.task_id===(step.task_id||step.id)&&step.channel_id===report.channel_id&&context.learningReporter?.version===1&&context.learningReporter.source==='authenticated-work-report'&&context.learningReporter.actorId===actorId&&context.learningReporter.via===report.via&&context.learningCloseout?.version===1&&context.learningCloseout.state===value.state,'SOURCE_CLOSEOUT_INVALID');
 return {claim,state:value.state,key:value.key,title:value.title,actorId,
  stableClaim:{claimId:claim.claim_id,messageId:claim.message_id,clientId:claim.client_id,via:claim.via,claimedAt:claim.claimed_at,guideKey:claim.guide_key,guideVersion:claim.guide_version}};
}
