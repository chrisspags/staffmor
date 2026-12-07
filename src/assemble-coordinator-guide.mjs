import {createHash} from 'node:crypto';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=(message,code='SELECTED_GUIDE_READ_INVALID')=>{throw Object.assign(new Error(message),{code});};
export async function assembleCoordinatorGuide({read,expected,stillAuthorized=()=>false}){
 const active=()=>{if(stillAuthorized()!==true)fail('Original native guide-reader authority is unavailable.','REVOKED');};
 if(typeof read!=='function'||!expected||typeof expected.orgId!=='string'||!/^skill_[a-f0-9]{16}$/.test(expected.skillId||'')||typeof expected.name!=='string'||!expected.name||!['profileHash','commonHash'].every(k=>/^[a-f0-9]{64}$/.test(expected[k]||''))||typeof expected.profileVersion!=='string'||!expected.profileVersion)fail('Keep exact original selected-guide identity/version/hash.');
 active();const m=await read({part:'manifest'});active();
 if(m?.format!=='staffmor.coordinator-guide-manifest'||m.version!==1||m.orgId!==expected.orgId||m.skillId!==expected.skillId||m.name!==expected.name||m.profile?.sha256!==expected.profileHash||m.profile.version!==expected.profileVersion||m.common?.sha256!==expected.commonHash||m.profile.completeness!=='full'||m.common.completeness!=='full'||m.distribution?.profileId!==expected.skillId||m.distribution?.profileVersion!==expected.profileVersion||!/^[a-f0-9]{64}$/.test(m.distribution.indexSha256||'')||Buffer.byteLength(JSON.stringify(m))>65536)fail('The manifest does not match this exact complete selected guide.');
 async function body(kind,ref){
  if(!Number.isSafeInteger(ref.bytes)||ref.bytes<1||ref.bytes>128*1024)fail('The complete guide size is unavailable.');
  let before=0;const parts=[];
  for(let i=0;i<32;i++){
   active();const p=await read({part:kind,before,hash:ref.sha256});active();
   if(!p||Buffer.byteLength(JSON.stringify(p))>65536||p.format!=='staffmor.coordinator-guide-part'||p.version!==1||p.orgId!==expected.orgId||p.skillId!==expected.skillId||p.name!==expected.name||p.profileVersion!==expected.profileVersion||p.part!==kind||p.sha256!==ref.sha256||p.totalBytes!==ref.bytes||p.before!==before||typeof p.text!=='string'||!p.text)fail('An ordered original guide part could not be verified.');
   const bytes=Buffer.from(p.text);if(bytes.length>8192)fail('Guide part exceeds its bounded read.');const end=before+bytes.length;if(end>ref.bytes||p.next!==null&&p.next!==end||p.next===null&&(end!==ref.bytes||p.complete!==true)||p.next!==null&&p.complete!==false)fail('The full guide was truncated, repeated or reordered.');parts.push(bytes);before=end;
   if(p.next===null){const all=Buffer.concat(parts);if(all.length!==ref.bytes||hash(all)!==ref.sha256)fail('Complete guide content changed.','PROFILE_HASH_INVALID');return all.toString('utf8');}
  }
  fail('The full guide exceeded its bounded read count.');
 }
 const profileText=await body('profile',m.profile),commonText=await body('common',m.common);active();
 return {key:expected.skillId,name:expected.name,profileVersion:expected.profileVersion,profileHash:expected.profileHash,commonHash:expected.commonHash,expectedCommonHash:expected.commonHash,profileText,commonText,distribution:m.distribution,sourceComplete:true,nativeConsumed:false};
}
