import {createHash} from 'node:crypto';
import {InputError} from './validate.mjs';
const NS='staffmor.claim-guidance.v1',MAX_BYTES=256*1024,clone=x=>structuredClone(x);
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const admission=(store,c)=>({orgId:store.id,claimId:c.claim_id,workId:c.message_id,via:c.via,worker:c.worker,clientId:c.client_id,claimedAt:c.claimed_at,guideKey:c.guide_key,guideVersion:c.guide_version});
const reject=code=>{throw new InputError('The original claim guidance could not be confirmed.',{status:409,code});};
const receipt=(c,r)=>({namespace:NS,claimId:c.claim_id,baseDigest:digest(r.base),...(r.response?{returnedGuideDigest:digest(r.response.guide),responseDigest:digest(r.response)}:{})});
function read(store,c){
 const row=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(NS,c.claim_id);if(!row)return null;
 let r,m;try{r=JSON.parse(row.result);m=JSON.parse(row.request);}catch{reject('CLAIM_GUIDE_CORRUPT');}
 if(r?.format!==1||JSON.stringify(r.claim)!==JSON.stringify(admission(store,c))||m?.digest!==digest(r)||m.orgId!==store.id||typeof r.base?.text!=='string'||r.base.key!==(c.guide_key||null)||r.base.version!==c.guide_version)reject('CLAIM_GUIDE_CORRUPT');
 return r;
}
function write(store,c,r,initial=false){
 const body=JSON.stringify(r);if(Buffer.byteLength(body)>MAX_BYTES)reject('CLAIM_GUIDE_LIMIT');
 const sql=initial?'INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)':'UPDATE priority_saves SET request=?,result=? WHERE scope=? AND client_id=?';
 const meta=JSON.stringify({orgId:store.id,digest:digest(r)});
 const result=initial?store.db.prepare(sql).run(NS,c.claim_id,meta,body,store.clock().toISOString()):store.db.prepare(sql).run(meta,body,NS,c.claim_id);
 if(result.changes!==1)reject('CLAIM_GUIDE_NOT_SAVED');return receipt(c,r);
}
export function pinClaimGuidance(store,c,guide){
 if(!guide||typeof guide.text!=='string'||guide.key!==(c.guide_key||null)||guide.version!==c.guide_version)reject('CLAIM_GUIDE_BINDING');
 return write(store,c,{format:1,claim:admission(store,c),base:clone(guide),response:null},true);
}
export function claimedGuidance(store,c){
 try{const r=read(store,c);if(r)return {guide:clone(r.response?.guide||r.base),response:r.response&&clone(r.response),receipt:receipt(c,r)};}catch(e){if(!e?.code?.startsWith('CLAIM_GUIDE_'))throw e;return unavailable(c,e.code);}
 return unavailable(c,'CLAIM_GUIDE_UNAVAILABLE');
}
function unavailable(c,code){return {guide:{for:'Original claimed guidance',key:c.guide_key||null,version:c.guide_version||null,text:null,state:'unavailable',code},response:null,receipt:{namespace:NS,claimId:c.claim_id,state:'unavailable',code}};}
export function completeClaimGuidance(store,c,response){
 return store.tx(()=>{const r=read(store,c);if(!r)reject('CLAIM_GUIDE_UNAVAILABLE');
  if(r.response){if(digest(r.response)!==digest(response))reject('CLAIM_GUIDE_RESPONSE_REUSED');return receipt(c,r);}
  if(!response||typeof response.guide?.text!=='string'||response.guide.key!==r.base.key||response.guide.version!==r.base.version||!response.guide.text.startsWith(r.base.text))reject('CLAIM_GUIDE_BINDING');
  const baseFields={...r.base},returnedFields={...response.guide};delete baseFields.text;delete returnedFields.text;
  if(JSON.stringify(baseFields)!==JSON.stringify(returnedFields))reject('CLAIM_GUIDE_BINDING');
  r.response=clone(response);return write(store,c,r);
 });
}
