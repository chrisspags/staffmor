import {checkedSelectedSkillBundle} from './selected-skill-bundle.mjs';
import {assembleCoordinatorGuide} from './assemble-coordinator-guide.mjs';
export async function assembleSelectedGuideInput({bundle,orgId,read,stillAuthorized=()=>false}){
 const refs=checkedSelectedSkillBundle(bundle,{orgId});
 if(refs.format!=='staffmor.selected-guides.v2'||typeof read!=='function'||stillAuthorized()!==true)throw Object.assign(Error('Complete selected-guide reader is unavailable.'),{code:'SELECTED_GUIDE_READER_UNAVAILABLE'});
 const skills=[];let commonText=null;
 for(const s of refs.skills){
  const g=await assembleCoordinatorGuide({read:args=>read(s.key,args),expected:{orgId,key:s.key,skillId:s.key,name:s.name,profileVersion:s.profileVersion,profileHash:s.profileHash,commonHash:refs.commonHash},stillAuthorized});
  if(Buffer.byteLength(g.profileText)!==s.profileBytes||Buffer.byteLength(g.commonText)!==refs.commonBytes||commonText!==null&&g.commonText!==commonText)throw Object.assign(Error('Complete guide length/common identity changed.'),{code:'PROFILE_HASH_INVALID'});
  commonText=g.commonText;skills.push({key:s.key,name:s.name,profileVersion:s.profileVersion,profileHash:s.profileHash,profileText:g.profileText});
 }
 if(stillAuthorized()!==true)throw Object.assign(Error('Original guide reader was revoked.'),{code:'REVOKED'});
 return {format:'staffmor.selected-guide-input',version:1,orgId,skills,commonHash:refs.commonHash,commonText,sourceComplete:true,nativeConsumed:false};
}
