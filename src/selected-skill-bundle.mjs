import {createHash} from 'node:crypto';
import {InputError} from './validate.mjs';
export const MAX_SELECTED_SKILLS=8;
export const MAX_SELECTED_GUIDE_BYTES=96*1024;
const hash=text=>createHash('sha256').update(text).digest('hex');
const fail=(message,code='SELECTED_GUIDES_UNAVAILABLE',status=422)=>{throw new InputError(message,{code,status});};
export function selectedSkillIds(value){
 if(!Array.isArray(value)||value.length<1||value.length>MAX_SELECTED_SKILLS||new Set(value).size!==value.length||value.some(id=>!/^skill_[a-f0-9]{16}$/.test(id)))fail('Select up to eight distinct reviewed skills for the original request.');
 return [...value];
}
export const skillInstruction=name=>'Use '+name+' for this request';
export function selectedSkillReceipt(bundle){
 const b=checkedSelectedSkillBundle(bundle);
 if(b.format==='staffmor.selected-guides.v2')return {...b,nativeConsumed:false};
 return {format:b.format,version:b.version,commonHash:b.commonHash,skills:b.skills.map(s=>({key:s.key,name:s.name,profileHash:s.profileHash,profileVersion:s.profileVersion})),nativeConsumed:false};
}
export function publicSelectedSkillContext(context){
 if(!context?.selectedSkills)return context;
 return {...context,selectedSkills:selectedSkillReceipt(context.selectedSkills)};
}
export function checkedSelectedSkillBundle(bundle,{orgId=null}={}){
 if(bundle?.format==='staffmor.selected-guides.v2')return checkedSelectedGuideReferences(bundle,orgId);
 if(!bundle||bundle.format!=='staffmor.selected-guides.v1'||bundle.version!==1||!Array.isArray(bundle.skills))fail('The original selected guides could not be verified.');
 selectedSkillIds(bundle.skills.map(s=>s?.key));
 if(typeof bundle.commonText!=='string'||!bundle.commonText.trim()||hash(bundle.commonText)!==bundle.commonHash)fail('The original common guide changed.');
 for(const s of bundle.skills){
  if(typeof s.name!=='string'||!s.name.trim()||s.name.length>120||/[\r\n]/.test(s.name)||typeof s.profileText!=='string'||!s.profileText.trim()||hash(s.profileText)!==s.profileHash)fail('A selected reviewed guide changed.');
 }
 if(Buffer.byteLength(JSON.stringify(bundle))>MAX_SELECTED_GUIDE_BYTES)fail('The selected guides exceed this bounded delivery. Keep the draft and choose fewer skills.','SELECTED_GUIDES_TOO_LARGE');
 return structuredClone(bundle);
}
export async function loadSelectedSkillBundle({ids,text,catalog,loadGuide,authorize,orgId=null,referenceOnly=false}){
 const keys=selectedSkillIds(ids);
 if(typeof text!=='string'||typeof loadGuide!=='function'||typeof authorize!=='function'||authorize()!==true)fail('Original owner authorization is unavailable.','NOT_ALLOWED',403);
 const profiles=keys.map(key=>catalog.entries.find(p=>p.publicId===key));
 if(profiles.some(p=>!p||p.dispatchEligible!==true||!['REVIEWED_COMPACT_RECIPE','REVIEWED_ROLE_PROCEDURE'].includes(p.safetyStatus)))fail('A selected skill is held or unavailable. Your original draft is kept.','PROFILE_REVIEW_HOLD',409);
 const prefix=profiles.map(p=>skillInstruction(p.name)).join('\n')+'\n';
 if(!text.startsWith(prefix))fail('The visible skill instructions changed. Review this original draft before sending.','VISIBLE_SKILL_INTENT_REQUIRED');
 if(referenceOnly&&(!/^org_[a-z0-9]{8,64}$/.test(orgId||'')))fail('Keep the original office identity for complete guide reads.');
 let commonText=null,commonHash=null;const skills=[];
 const bundle=()=>referenceOnly?{format:'staffmor.selected-guides.v2',version:2,orgId,readMode:'complete-authorized-parts',skills,commonHash,commonBytes:Buffer.byteLength(commonText||'')}:{format:'staffmor.selected-guides.v1',version:1,skills,commonHash,commonText};
 for(const p of profiles){
  if(authorize()!==true)fail('Original owner authorization changed.','REVOKED',403);
  const g=await loadGuide(catalog,p.publicId);
  if(authorize()!==true)fail('Original owner authorization changed before delivery.','REVOKED',403);
  if(g.key!==p.publicId||g.profileHash!==p.guideRef.sha256||g.commonHash!==catalog.commonGuideRef.sha256||g.expectedCommonHash!==g.commonHash)fail('This selected guide does not match the current reviewed catalog.');
  if(g.profileVersion!==p.guideRef.version||typeof g.profileText!=='string'||hash(g.profileText)!==g.profileHash||typeof g.commonText!=='string'||hash(g.commonText)!==g.commonHash)fail('The complete canonical guide version/content changed.');
  if(commonText!==null&&(commonText!==g.commonText||commonHash!==g.commonHash))fail('Selected guides require different common guidance. Keep this request unchanged.');
  commonText=g.commonText;commonHash=g.commonHash;
  const distribution={state:g.distribution.state,indexSha256:g.distribution.indexSha256,catalogVersion:g.distribution.catalogVersion,profileId:g.distribution.profileId,profileVersion:g.distribution.profileVersion};
  skills.push(referenceOnly?{key:p.publicId,name:p.name,profileHash:g.profileHash,profileVersion:g.profileVersion,profileBytes:Buffer.byteLength(g.profileText),distribution}:{key:p.publicId,name:p.name,profileHash:g.profileHash,profileVersion:g.profileVersion,profileText:g.profileText,distribution:g.distribution});
  checkedSelectedSkillBundle(bundle(),{orgId});
 }
 return checkedSelectedSkillBundle(bundle(),{orgId});
}

function checkedSelectedGuideReferences(b,orgId){
 const keys=['format','version','orgId','readMode','skills','commonHash','commonBytes','nativeConsumed'];
 if(Object.keys(b).some(k=>!keys.includes(k))||b.version!==2||b.readMode!=='complete-authorized-parts'||!/^org_[a-z0-9]{8,64}$/.test(b.orgId||'')||orgId!==null&&b.orgId!==orgId||!Array.isArray(b.skills)||!/^[a-f0-9]{64}$/.test(b.commonHash||'')||!Number.isSafeInteger(b.commonBytes)||b.commonBytes<1||b.commonBytes>128*1024||b.nativeConsumed!==undefined&&b.nativeConsumed!==false)fail('Keep the original complete guide references.');
 selectedSkillIds(b.skills.map(s=>s?.key));
 for(const s of b.skills){
  if(!s||Object.keys(s).some(k=>!['key','name','profileHash','profileVersion','profileBytes','distribution'].includes(k))||typeof s.name!=='string'||!s.name.trim()||s.name.length>120||/[\r\n]/.test(s.name)||!/^[a-f0-9]{64}$/.test(s.profileHash||'')||typeof s.profileVersion!=='string'||!s.profileVersion||s.profileVersion.length>120||!Number.isSafeInteger(s.profileBytes)||s.profileBytes<1||s.profileBytes>128*1024||s.distribution?.profileId!==s.key||s.distribution?.profileVersion!==s.profileVersion||!/^[a-f0-9]{64}$/.test(s.distribution?.indexSha256||''))fail('A canonical guide reference changed.');
 }
 if(Buffer.byteLength(JSON.stringify(b))>MAX_SELECTED_GUIDE_BYTES)fail('Selected guide references exceed this bounded delivery.','SELECTED_GUIDES_TOO_LARGE');
 return structuredClone(b);
}
