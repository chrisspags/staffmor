import {createHash} from 'node:crypto';
import {InputError} from './validate.mjs';
import {coordinatorGuide} from './catalog-service.mjs';
export const GUIDE_PART_BYTES=8192;
const hash=text=>createHash('sha256').update(text).digest('hex');
const fail=(message,code='INVALID_GUIDE_PART',status=422)=>{throw new InputError(message,{code,status});};
export async function coordinatorGuidePart(store,id,input,options={}){
 const allowed=new Set(['part','before','hash']);if(!input||Object.keys(input).some(k=>!allowed.has(k))||!['manifest','profile','common'].includes(input.part))fail('Use the original bounded guide read.');
 if(input.part==='manifest'&&(input.before!==undefined||input.hash!==undefined))fail('Manifest read has no content cursor.');
 if(input.part!=='manifest'&&(!Number.isSafeInteger(input.before)||input.before<0||input.before>128*1024||!/^[a-f0-9]{64}$/.test(input.hash||'')))fail('Keep the original content hash and byte cursor.');
 const g=await coordinatorGuide(store,id,options),profile=Buffer.from(g.profileText),common=Buffer.from(g.commonText);
 if(hash(profile)!==g.profileHash||hash(common)!==g.commonHash||profile.length>128*1024||common.length>128*1024)fail('The complete approved guide could not be verified.','PROFILE_HASH_INVALID');
 let out;
 if(input.part==='manifest')out={format:'staffmor.coordinator-guide-manifest',version:1,orgId:g.orgId,skillId:g.skillId,name:g.name,catalogVersion:g.catalogVersion,catalogSha256:g.catalogSha256,profile:{sha256:g.profileHash,version:g.distribution.profileVersion,bytes:profile.length,completeness:'full'},common:{sha256:g.commonHash,bytes:common.length,completeness:'full'},distribution:g.distribution,nativeConsumed:false,authority:g.authority};
 else{
  const bytes=input.part==='profile'?profile:common,want=input.part==='profile'?g.profileHash:g.commonHash;
  if(want!==input.hash)fail('The selected guide changed; keep the original request.','PROFILE_UPDATE_REQUIRED',409);
  const begin=input.before;if(begin>=bytes.length)fail('The guide cursor is outside the complete source.');
  const prefix=bytes.subarray(0,begin);if(!Buffer.from(prefix.toString('utf8')).equals(prefix))fail('Use a returned complete UTF-8 byte cursor.');
  let end=Math.min(begin+GUIDE_PART_BYTES,bytes.length);for(let n=0;n<4&&!Buffer.from(bytes.subarray(begin,end).toString('utf8')).equals(bytes.subarray(begin,end));n++)end--;
  if(end<=begin)fail('The guide part could not be decoded.');
  out={format:'staffmor.coordinator-guide-part',version:1,orgId:g.orgId,skillId:g.skillId,name:g.name,profileVersion:g.distribution.profileVersion,part:input.part,sha256:want,totalBytes:bytes.length,before:begin,text:bytes.subarray(begin,end).toString('utf8'),next:end===bytes.length?null:end,complete:end===bytes.length,nativeConsumed:false};
 }
 if(Buffer.byteLength(JSON.stringify(out))>65536)fail('The bounded guide response is too large.','PROFILE_RESPONSE_TOO_LARGE');
 return out;
}
