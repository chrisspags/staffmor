import {readFile} from 'node:fs/promises';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {RELEASE_KEYS} from '../release-check.mjs';
const ORIGIN=(process.env.STAFFMOR_PROFILE_URL||'').replace(/\/+$/,'');
const PREFIX='/profiles/approved/v1/';
const HASH=/^[a-f0-9]{64}$/;
const ID=/^skill_[a-f0-9]{16}$/;
const VERSION=/^[A-Za-z0-9][A-Za-z0-9.+_-]{0,79}$/;
const MAX_BYTES=128*1024;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const text=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
function fail(code,message){throw Object.assign(new Error(message),{code});}
function asset(ref,kind){
 if(!ref||!HASH.test(ref.sha256||'')||!VERSION.test(ref.version||'')||!Number.isSafeInteger(ref.size)||ref.size<1||ref.size>MAX_BYTES)fail('PROFILE_INDEX_INVALID','Approved profile metadata is incomplete.');
 const wanted=kind==='common'?'common-'+ref.sha256+'.txt':ref.id+'-'+ref.sha256+'.txt';
 if(ref.file!==wanted)fail('PROFILE_INDEX_INVALID','Approved profile path is invalid.');
}
export function validateApprovedIndex(index){
 if(index?.format!=='staffmor.approved-profile-index'||index.schemaVersion!==1||!VERSION.test(index.catalogVersion||'')||!Array.isArray(index.profiles)||index.profiles.length>1000)fail('PROFILE_INDEX_INVALID','Approved profile index is invalid.');
 asset(index.common,'common');const ids=new Set();
 for(const p of index.profiles){
  if(!ID.test(p.id||'')||ids.has(p.id)||p.reviewed!==true||p.dispatchEligible!==true||typeof p.name!=='string'||!p.name.trim()||p.name.length>120||typeof p.purpose!=='string'||p.purpose.length>500||!Array.isArray(p.requiredCapabilities)||p.requiredCapabilities.some(x=>typeof x!=='string'||x.length>100))fail('PROFILE_INDEX_INVALID','Only exact reviewed public profiles can be distributed.');
  ids.add(p.id);asset(p,'role');
 }
 return index;
}
function signed(bytes,envelopeBytes,keys){
 const e=JSON.parse(text(envelopeBytes));
 if(e.v!==1||e.alg!=='Ed25519'||!Object.hasOwn(keys,e.kid)||typeof e.sig!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(e.sig))fail('PROFILE_SIGNATURE_INVALID','The profile index was not signed by Staffmor.');
 const signature=Buffer.from(e.sig,'base64');
 const key=createPublicKey({key:Buffer.from(keys[e.kid],'base64'),format:'der',type:'spki'});
 if(signature.length!==64||!verify(null,bytes,key,signature))fail('PROFILE_SIGNATURE_INVALID','The profile index signature is invalid.');
 return JSON.parse(text(bytes));
}
async function bounded(response){
 if(!response.ok)fail('PROFILE_SERVICE_UNAVAILABLE','The approved profile service is unavailable.');
 const length=response.headers?.get('content-length');
 if(length&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))fail('PROFILE_RESPONSE_TOO_LARGE','The profile response is too large.');
 if(!response.body?.getReader){const b=Buffer.from(await response.arrayBuffer());if(b.length>MAX_BYTES)fail('PROFILE_RESPONSE_TOO_LARGE','The profile response is too large.');return b;}
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>MAX_BYTES){await reader.cancel();fail('PROFILE_RESPONSE_TOO_LARGE','The profile response is too large.');}chunks.push(Buffer.from(part.value));}}finally{reader.releaseLock();}
 return Buffer.concat(chunks,size);
}
export function createApprovedProfileRepository({root=new URL('./runtime/approved-profiles/',import.meta.url),fetchImpl=fetch,keys=RELEASE_KEYS,clock=()=>Date.now(),timeoutMs=4000,ttlMs=300000,maxEntries=16}={}){
 if(!Number.isInteger(maxEntries)||maxEntries<1||maxEntries>64||!Number.isFinite(ttlMs)||ttlMs<1||ttlMs>3600000||!Number.isFinite(timeoutMs)||timeoutMs<1||timeoutMs>15000)throw Error('Use bounded profile cache and timeout settings.');
 const roles=new Map(),flights=new Map();let remote=null,bundle=null,indexFlight=null,lastFailure=null;
 const local=async file=>{if(!/^(bundle-pin\.json|index-[a-f0-9]{64}\.json|common-[a-f0-9]{64}\.txt|skill_[a-f0-9]{16}-[a-f0-9]{64}\.txt)$/.test(file))fail('PROFILE_INDEX_INVALID','The bundled profile path is invalid.');const b=await readFile(new URL(file,root));if(b.length>MAX_BYTES)fail('PROFILE_RESPONSE_TOO_LARGE','The bundled profile is too large.');return b;};
 async function bundled(){
  if(bundle)return bundle;
  const pin=JSON.parse(text(await local('bundle-pin.json')));
  if(pin.format!=='staffmor.approved-profile-pin'||pin.version!==1||!HASH.test(pin.indexSha256||'')||pin.indexFile!=='index-'+pin.indexSha256+'.json')fail('PROFILE_INDEX_INVALID','The bundled profile pin is invalid.');
  const bytes=await local(pin.indexFile);if(sha(bytes)!==pin.indexSha256)fail('PROFILE_HASH_INVALID','The bundled profile index changed.');
  const index=validateApprovedIndex(JSON.parse(text(bytes)));
  return bundle={index,indexSha256:pin.indexSha256,source:'BUNDLED_VERIFIED'};
 }
 async function at(file,signal){
  if(!ORIGIN)fail('PROFILE_SERVICE_UNAVAILABLE','Hosted profile sync is disabled in local-only mode.');const url=ORIGIN+PREFIX+file;
  const r=await fetchImpl(url,{redirect:'error',cache:'no-store',signal});
  if(r.url&&r.url!==url)fail('PROFILE_ORIGIN_INVALID','The profile response changed destination.');
  return bounded(r);
 }
 async function latest(){
  if(remote&&remote.expires>clock())return remote;
  if(lastFailure&&lastFailure.until>clock())throw lastFailure.error;
  if(indexFlight)return indexFlight;
  indexFlight=(async()=>{
   const signal=AbortSignal.timeout(timeoutMs);
   const [pointerBytes,pointerSig]=await Promise.all([at('latest.json',signal),at('latest.json.sig',signal)]);
   const pointer=signed(pointerBytes,pointerSig,keys);
   if(pointer.format!=='staffmor.approved-profile-pointer'||pointer.version!==1||!HASH.test(pointer.indexSha256||'')||pointer.index!==PREFIX+'index-'+pointer.indexSha256+'.json')fail('PROFILE_INDEX_INVALID','The signed profile pointer is invalid.');
   const file='index-'+pointer.indexSha256+'.json';
   const [bytes,sig]=await Promise.all([at(file,signal),at(file+'.sig',signal)]);
   if(sha(bytes)!==pointer.indexSha256)fail('PROFILE_HASH_INVALID','The approved profile index changed.');
   const index=validateApprovedIndex(signed(bytes,sig,keys));
   if(pointer.catalogVersion!==index.catalogVersion)fail('PROFILE_VERSION_INVALID','The approved profile versions do not agree.');
   return remote={index,indexSha256:pointer.indexSha256,source:'HOSTED_VERIFIED',expires:clock()+ttlMs};
  })();
  try{const result=await indexFlight;lastFailure=null;return result;}catch(error){lastFailure={error,until:clock()+Math.min(ttlMs,30000)};throw error;}finally{indexFlight=null;}
 }
 function selected(snapshot,p){
  const found=snapshot.index.profiles.find(x=>x.id===p.publicId);
  if(!found||found.sha256!==p.guideRef.sha256||found.version!==p.guideRef.version||snapshot.index.common.sha256!==p.common.sha256)fail('PROFILE_UPDATE_REQUIRED','The selected profile does not match this office’s installed reviewed version. Keep the original task and update Staffmor normally.');
  return found;
 }
 async function checked(ref,read){const b=await read(ref.file);if(b.length!==ref.size||sha(b)!==ref.sha256)fail('PROFILE_HASH_INVALID','Approved profile instructions changed.');return text(b);}
 async function loadSelected(catalog,key){
  const p=catalog.entries.find(x=>x.key===key||x.publicId===key);
  if(!p||p.dispatchEligible!==true||!['REVIEWED_COMPACT_RECIPE','REVIEWED_ROLE_PROCEDURE'].includes(p.safetyStatus))fail('PROFILE_REVIEW_HOLD','The exact selected profile is unavailable or still awaiting review.');
  if(!['EXPORTED_GUIDANCE_RUNTIME_UNVERIFIED','SOURCE_READY_RUNTIME_UNVERIFIED'].includes(p.status))fail('PROFILE_NOT_PROVISIONED','The selected profile has not been provisioned for customer distribution. Keep the original task.');
  if(p.guideRef.profileKey)fail('PROFILE_ADAPTER_REQUIRED','This profile requires its reviewed selected-body adapter.');
  const pinned={...p,common:catalog.commonGuideRef};
  const cacheKey=[p.publicId,p.guideRef.version,p.guideRef.sha256,catalog.commonGuideRef.sha256].join(':');
  const cached=roles.get(cacheKey);
  if(cached&&cached.expires>clock()){roles.delete(cacheKey);roles.set(cacheKey,cached);return {...structuredClone(cached.value),key};}
  roles.delete(cacheKey);if(flights.has(cacheKey))return {...structuredClone(await flights.get(cacheKey)),key};
  const flight=(async()=>{
   let snapshot,found,profileText,commonText,hostedError=null;
   try{
    snapshot=await latest();found=selected(snapshot,pinned);const signal=AbortSignal.timeout(timeoutMs);
    [profileText,commonText]=await Promise.all([checked(found,file=>at(file,signal)),checked(snapshot.index.common,file=>at(file,signal))]);
   }catch(error){
    hostedError=typeof error.code==='string'&&error.code.startsWith('PROFILE_')?error.code:'PROFILE_SERVICE_UNAVAILABLE';snapshot=await bundled();found=selected(snapshot,pinned);
    [profileText,commonText]=await Promise.all([checked(found,local),checked(snapshot.index.common,local)]);
   }
   const value={key,profileHash:found.sha256,profileText,profileVersion:found.version,commonHash:snapshot.index.common.sha256,expectedCommonHash:catalog.commonGuideRef.sha256,commonText,distribution:{state:hostedError?'BUNDLED_OFFLINE':'HOSTED_VERIFIED',indexSha256:snapshot.indexSha256,catalogVersion:snapshot.index.catalogVersion,profileId:p.publicId,profileVersion:found.version,...(hostedError?{hostedError}:{}),authority:'Expertise instructions only; no tool, provider, folder or network grants.'}};
   roles.set(cacheKey,{value,expires:clock()+ttlMs});while(roles.size>maxEntries)roles.delete(roles.keys().next().value);
   return value;
  })();flights.set(cacheKey,flight);
  try{return {...structuredClone(await flight),key};}finally{flights.delete(cacheKey);}
 }
 return Object.freeze({loadSelected,cacheState:()=>({entries:roles.size,inFlight:flights.size,maxEntries})});
}
const repository=createApprovedProfileRepository();
export const loadDistributedGuidance=(catalog,key)=>repository.loadSelected(catalog,key);
