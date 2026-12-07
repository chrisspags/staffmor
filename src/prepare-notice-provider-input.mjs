import {checkedSelectedSkillBundle} from './selected-skill-bundle.mjs';
import {assembleSelectedGuideInput} from './assemble-selected-guide-input.mjs';
import {deliveryNotice} from './notice-envelope.mjs';
import {selectedNoticeFingerprint} from './notice-selected-guide-reader.mjs';
import {taskNoticeAdmitted} from './task-execution-stop.mjs';
export async function prepareNoticeProviderInput({notice,orgId,owner=null,office='',read,refreshNotice,stillAuthorized=()=>true}){
 notice=structuredClone(notice);
 let selectedGuideInput=null,assertCurrent=async()=>{};
 if(notice.selectedSkills){
  const refs=checkedSelectedSkillBundle(notice.selectedSkills,{orgId});
  if(refs.format==='staffmor.selected-guides.v2'){
   if(typeof read!=='function'||typeof refreshNotice!=='function')throw Object.assign(Error('Complete selected-guide reader unavailable; original delivery held.'),{code:'SELECTED_GUIDE_READER_UNAVAILABLE'});
   const unchanged=async()=>{const n=await refreshNotice(notice.messageId,notice.id);if(stillAuthorized()!==true||!n||n.acked||n.replied||!taskNoticeAdmitted(notice,n)||selectedNoticeFingerprint(n)!==selectedNoticeFingerprint(notice))throw Object.assign(Error('Original selected-guide notice changed; delivery held.'),{code:'SELECTED_GUIDE_NOTICE_UNAVAILABLE'});};
   await unchanged();
   selectedGuideInput=await assembleSelectedGuideInput({bundle:refs,orgId,read,stillAuthorized});
   await unchanged();
   assertCurrent=async()=>{
    await unchanged();
    for(const s of refs.skills){
     const m=await read(s.key,{part:'manifest'});
     if(stillAuthorized()!==true||m?.format!=='staffmor.coordinator-guide-manifest'||m.version!==1||m.orgId!==orgId||m.skillId!==s.key||m.name!==s.name||m.profile?.version!==s.profileVersion||m.profile.sha256!==s.profileHash||m.profile.bytes!==s.profileBytes||m.profile.completeness!=='full'||m.common?.sha256!==refs.commonHash||m.common.bytes!==refs.commonBytes||m.common.completeness!=='full'||m.distribution?.profileId!==s.key||m.distribution.profileVersion!==s.profileVersion||!/^[a-f0-9]{64}$/.test(m.distribution.indexSha256||''))throw Object.assign(Error('The selected full guide changed before delivery; original effect held.'),{code:'PROFILE_UPDATE_REQUIRED'});
    }
    await unchanged();
   };
  }
 }
 const text=deliveryNotice(notice,{orgId,owner,office,selectedGuideInput});
 return {text,assertCurrent,receipt:selectedGuideInput?{format:'staffmor.selected-guide-input-preparation',version:1,orgId,noticeId:notice.id,messageId:notice.messageId,skills:selectedGuideInput.skills.map(({key,name,profileVersion,profileHash})=>({key,name,profileVersion,profileHash})),commonHash:selectedGuideInput.commonHash,sourceComplete:true,nativeConsumed:false}:null};
}
