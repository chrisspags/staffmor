import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {digest,id,scopeKey,sameScope,exactKeys,requireValue} from './learning/learning-policy.mjs';
import {claimedGuidance} from './claim-guidance.mjs';
import {createLearningAccess} from './learning-access.mjs';
import {createOriginalFiniteResultAdapter} from './learning-native-result.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url)),NS='staffmor.learning-owning-host.v1:',SLOT='inputs',LIMIT=2*1024*1024;
const hash=b=>createHash('sha256').update(b).digest('hex'),clone=v=>structuredClone(v);
function checkedFile(file,max=256*1024*1024){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 try{const stat=fs.fstatSync(fd);requireValue(stat.isFile()&&stat.size<=max,'FINITE_SOURCE_FILE_REFUSED');const bytes=fs.readFileSync(fd);requireValue(bytes.length===stat.size,'FINITE_SOURCE_FILE_CHANGED');return {size:bytes.length,sha256:hash(bytes)};}finally{fs.closeSync(fd);}
}
export function owningRuntimePin(){
 const files=[];function visit(dir){for(const name of fs.readdirSync(dir).sort()){const file=path.join(dir,name),stat=fs.lstatSync(file);requireValue(!stat.isSymbolicLink(),'FINITE_SOURCE_FILE_REFUSED');if(stat.isDirectory())visit(file);else if(stat.isFile())files.push({name:path.relative(ROOT,file),...checkedFile(file,16*1024*1024)});}}
 visit(path.join(ROOT,'src'));
 return {version:1,sourceInventoryDigest:digest(files),sourceEntries:files.length,sourceFiles:files,runtime:{kind:'node-owning-office',nodeVersion:process.version,execPath:fs.realpathSync(process.execPath),...checkedFile(fs.realpathSync(process.execPath))}};
}
export function createOwningFiniteHost(store,{runtimePin=owningRuntimePin,nativeResultPort=null}={}){
 const runtime=()=>runtimePin();
 const ready=()=>nativeResultPort?.version===1&&nativeResultPort.available!==false&&typeof nativeResultPort.readOriginalUnitResult==='function';
 function selected(channelId){const channel=store.channel(id(channelId));requireValue(channel,'SOURCE_SCOPE_REFUSED');return channel.kind==='direct'?{orgId:store.id,kind:'private',ownerId:channel.member_id}:{orgId:store.id,kind:'team',teamId:store.id};}
 function actor(scope,channelId,viewer){const actorId=viewer?.seatId||(viewer?.staffmor===true?'staffmor':null);requireValue(actorId,'ORIGINAL_WORKER_REQUIRED');createLearningAccess(store,{scope,channelId,getViewer:()=>viewer}).verifyAccess({actorId,scope},'inspect');return actorId;}
 function original(scope,channelId,workId,claimId,viewer){const actorId=actor(scope,channelId,viewer),step=store.workStep(id(workId)),claim=store.activeClaim(step.id),workerId=step.to_staffmor?'staffmor':step.assignee_id;
  requireValue(step.id===workId&&step.channel_id===channelId&&actorId===workerId,'ORIGINAL_WORKER_REQUIRED');
  requireValue(claim&&claim.claim_id===claimId&&!claim.ended_at&&Date.parse(claim.lease_until)>store.clock().getTime()&&claim.client_id.startsWith(workerId+':'),'CURRENT_ORIGINAL_CLAIM_REQUIRED');
  const g=claimedGuidance(store,claim);requireValue(g.guide.key&&typeof g.guide.text==='string'&&g.guide.text.length>0,'FINITE_ORIGINAL_GUIDE_REQUIRED');
  const attachments=store.db.prepare('SELECT name,mime,size,sha256 FROM attachments WHERE message_id=? ORDER BY position').all(step.id).map(a=>{requireValue(typeof a.sha256==='string'&&/^[a-f0-9]{64}$/.test(a.sha256),'FINITE_SOURCE_ATTACHMENT_INVALID');const pin=checkedFile(path.join(store.files,a.sha256),8*1024*1024);requireValue(pin.sha256===a.sha256&&pin.size===a.size,'FINITE_SOURCE_ATTACHMENT_CHANGED');return clone(a);});
  return {step,claim,workerId,guide:g.guide,input:{scope,text:step.text,context:step.context,attachments}};
 }
 function read(scope){const row=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(NS+scopeKey(scope),SLOT);if(!row)return {format:1,revision:0,units:{},commands:{}};const s=JSON.parse(row.result),meta=JSON.parse(row.request);requireValue(s.format===1&&s.revision>0&&meta.digest===digest(s)&&meta.orgId===store.id,'FINITE_HOST_JOURNAL_CORRUPT');return s;}
 function save(scope,s,prior){const before=read(scope);requireValue(before.revision===prior,'FINITE_STALE_JOURNAL');s.revision=prior+1;const encoded=JSON.stringify(s);requireValue(Buffer.byteLength(encoded)<=LIMIT,'FINITE_HOST_JOURNAL_LIMIT');const out=store.db.prepare(`INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?) ON CONFLICT(scope,client_id) DO UPDATE SET request=excluded.request,result=excluded.result`).run(NS+scopeKey(scope),SLOT,JSON.stringify({orgId:store.id,digest:digest(s)}),encoded,store.clock().toISOString());requireValue(out.changes===1&&digest(read(scope))===digest(s),'FINITE_HOST_JOURNAL_NOT_SAVED');}
 function proof(u){return {source:'authenticated-owning-host-finite-unit-v1',scope:clone(u.scope),workId:u.workId,taskId:u.taskId,workerId:u.workerId,claimId:u.claimId,unitId:u.unitId,expiresAt:u.expiresAt,workDigest:u.workDigest,guideDigest:u.guideDigest,inputDigest:u.inputDigest,configurationDigest:u.configurationDigest,authorizationDigest:u.authorizationDigest,evidenceClass:u.evidenceClass};}
 return {
  version:1,get ready(){return ready();},
  capability(){return {version:1,inputCollection:true,execution:false,resultCollection:ready(),available:ready(),code:ready()?null:'FINITE_NATIVE_RESULT_PORT_REQUIRED',dispatch:false};},
  collectInput(channelId,request,viewer){exactKeys(request,['clientId','intent','workId','unitId','claimId']);requireValue(request.intent==='collect-original-finite-input','EXPLICIT_COLLECTION_REQUIRED');id(request.clientId);id(request.unitId);id(request.claimId);
   const scope=selected(channelId);return store.tx(()=>{const f=original(scope,channelId,id(request.workId),request.claimId,viewer),s=read(scope),prior=s.revision,key=f.workerId+':'+request.clientId,requestDigest=digest(request),existing=s.commands[key];
    if(existing){requireValue(existing.requestDigest===requestDigest,'IDEMPOTENCY_CONFLICT');return {original:true,unit:proof(s.units[existing.unitKey]),dispatch:false};}
    const unitKey=digest([request.workId,request.unitId]);requireValue(!s.units[unitKey],'ORIGINAL_FINITE_UNIT_HELD');const pin=runtime(),u={scope,channelId,workId:f.step.id,taskId:f.step.task_id||f.step.id,workerId:f.workerId,claimId:f.claim.claim_id,via:f.claim.via,unitId:request.unitId,workDigest:digest(f.step),guide:clone(f.guide),guideDigest:digest(f.guide),input:f.input,inputDigest:digest(f.input),runtime:clone(pin),configurationDigest:digest(pin),authorizationDigest:digest({scope,channelId,workerId:f.workerId,claim:{claimId:f.claim.claim_id,clientId:f.claim.client_id,via:f.claim.via,claimedAt:f.claim.claimed_at},workDigest:digest(f.step)}),collectedAt:store.clock().getTime(),expiresAt:Date.parse(f.claim.lease_until),evidenceClass:store.orgRow().entitlement_source==='test'?'fixture':'actual-task-result'};
    s.units[unitKey]=u;s.commands[key]={requestDigest,unitKey};save(scope,s,prior);return {original:false,unit:proof(u),dispatch:false};});
  },
  readAuthorizedUnit({scope,channelId,workId,unitId,workerId,claimId,viewer}){
   const currentScope=selected(channelId);requireValue(sameScope(currentScope,scope),'SOURCE_SCOPE_REFUSED');const viewerId=viewer?.seatId||viewer?.member?.id||(viewer?.staffmor?'staffmor':null);createLearningAccess(store,{scope,channelId,getViewer:()=>viewer}).verifyAccess({actorId:viewerId,scope},'inspect');
   const u=read(scope).units[digest([workId,unitId])];requireValue(u&&u.workerId===workerId&&u.claimId===claimId&&u.channelId===channelId,'FINITE_ORIGINAL_INPUT_REQUIRED');
   const f=original(scope,channelId,workId,claimId,workerId==='staffmor'?{staffmor:true}:{seatId:workerId});requireValue(u.workDigest===digest(f.step)&&u.guideDigest===digest(f.guide)&&u.inputDigest===digest(f.input)&&u.configurationDigest===digest(runtime()),'FINITE_INPUT_BINDING_MISMATCH');return proof(u);
  },
  readAuthorizedOutput(request){
   requireValue(ready(),'FINITE_NATIVE_RESULT_PORT_REQUIRED');
   const observed=nativeResultPort.readOriginalUnitResult(clone(request));requireValue(observed&&typeof observed.then!=='function','FINITE_NATIVE_RESULT_PROOF_REQUIRED');
   requireValue(observed.source==='supported-owning-host-original-finite-result-v1'&&observed.originalExecutionId===request.execution.id&&observed.originalReportId===request.reportId&&typeof observed.observerId==='string'&&observed.observerId.length>0&&observed.observerId!==request.execution.workerId&&observed.appliedRecipeDigest===request.execution.recipeDigest,'FINITE_NATIVE_RESULT_PROOF_REQUIRED');
   const o=observed.output;requireValue(o&&o.source==='authorized-finite-output-manifest-v1'&&sameScope(o.scope,request.scope)&&o.executionId===request.execution.id&&o.reportId===request.reportId,'FINITE_OUTPUT_BINDING_MISMATCH');return clone(o);
  },
 };
}
export function createFiniteLearningHostBinding({runtimeForStore=()=>null,inspectionForStore=()=>null}={}){
 const hosts=new WeakMap();
 return {forStore(store){
  const runtime=runtimeForStore(store),inspectionPort=inspectionForStore(store),prior=hosts.get(store);
  const adapter=createOriginalFiniteResultAdapter(store,{runtime,inspectionPort});
  const available=adapter.capability().available;
  if(prior&&prior.runtime===runtime&&prior.inspectionPort===inspectionPort&&prior.available===available)return prior.host;
  const host=createOwningFiniteHost(store,{nativeResultPort:adapter.nativeResultPort});
  host.captureOriginalOutput=request=>adapter.captureOriginalOutput(request);
  host.originalProviderInput=request=>adapter.originalProviderInput(request);
  hosts.set(store,{host,runtime,inspectionPort,available});return host;
 }};
}
export const configuredFiniteLearningHost=createFiniteLearningHostBinding();
