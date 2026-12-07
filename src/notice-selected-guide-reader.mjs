import {coordinatorGuideSelectionSource} from './coordinator-selected-guides.mjs';
import {createHash} from 'node:crypto';
import {InputError} from './validate.mjs';
import {checkedSelectedSkillBundle} from './selected-skill-bundle.mjs';
import {coordinatorGuidePart} from './coordinator-guide-parts.mjs';
import {taskNoticeAdmitted} from './task-execution-stop.mjs';
const fail=()=>{throw new InputError('This original selected-guide notice is unavailable; delivery is held.',{code:'SELECTED_GUIDE_NOTICE_UNAVAILABLE',status:403});};
export const selectedNoticeFingerprint=n=>createHash('sha256').update(JSON.stringify([n.id,n.messageId,n.itemId??null,n.channel?.id,n.to,n.from,n.text,n.directScope??null,n.selectedSkills])).digest('hex');
export function originalSelectedGuideNotice(store,{noticeId,messageId,viewer}){
 if(!/^ntc_[a-z2-7]{20}$/.test(noticeId||'')||!/^msg_[a-z2-7]{20}$/.test(messageId||'')||!viewer||!(viewer.connector||viewer.seatId||viewer.staffmor||viewer.member?.role==='owner'))fail();
 const n=store.notices({messageId,limit:500,viewer}).notices.find(x=>x.id===noticeId);
 if(!n||n.acked||n.replied||!(n.from?.kind==='person'&&n.from.owner===true||coordinatorGuideSelectionSource(store,n.messageId,n))||!taskNoticeAdmitted(n,n))fail();
 const refs=checkedSelectedSkillBundle(n.selectedSkills,{orgId:store.id});
 if(refs.format!=='staffmor.selected-guides.v2')fail();
 return n;
}
export async function noticeSelectedGuidePart(store,{noticeId,messageId,skillId,input,viewerOf},options={}){
 if(typeof viewerOf!=='function')fail();
 const n=originalSelectedGuideNotice(store,{noticeId,messageId,viewer:viewerOf()}),fingerprint=selectedNoticeFingerprint(n),ref=n.selectedSkills.skills.find(s=>s.key===skillId);
 if(!ref)fail();
 const stillAuthorized=()=>{try{return selectedNoticeFingerprint(originalSelectedGuideNotice(store,{noticeId,messageId,viewer:viewerOf()}))===fingerprint;}catch{return false;}};
 const out=await coordinatorGuidePart(store,skillId,input,{...options,stillAuthorized});
 if(!stillAuthorized())fail();
 if(out.name!==ref.name||(out.format==='staffmor.coordinator-guide-manifest'?(out.profile.sha256!==ref.profileHash||out.profile.version!==ref.profileVersion||out.profile.bytes!==ref.profileBytes||out.common.sha256!==n.selectedSkills.commonHash||out.common.bytes!==n.selectedSkills.commonBytes):(out.profileVersion!==ref.profileVersion||out.sha256!==(out.part==='profile'?ref.profileHash:n.selectedSkills.commonHash))))throw new InputError('The complete original selected guide changed; delivery is held.',{code:'PROFILE_UPDATE_REQUIRED',status:409});
 return out;
}
