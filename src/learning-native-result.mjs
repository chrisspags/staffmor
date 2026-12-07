import {canonical,digest,id,scopeKey,sameScope,requireValue,sha} from './learning/learning-policy.mjs';
import {createLearningAccess} from './learning-access.mjs';
import {createLearningReviewRegistry} from './learning-review-registry.mjs';
import {readFiniteCloseoutBinding} from './learning-finite-closeout.mjs';

const NS='staffmor.learning-native-result.v1:',SLOT='original-results',LIMIT=2*1024*1024;
const clone=x=>structuredClone(x);
function journal(store,partition,slot,code){
 const row=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(partition,slot);
 requireValue(row,code);let state,meta;
 try{state=JSON.parse(row.result);meta=JSON.parse(row.request);}catch{requireValue(false,'FINITE_NATIVE_JOURNAL_CORRUPT');}
 requireValue(state.format===1&&Number.isSafeInteger(state.revision)&&state.revision>0&&meta.orgId===store.id&&meta.digest===digest(state),'FINITE_NATIVE_JOURNAL_CORRUPT');
 return {state,meta};
}

export function createOriginalFiniteResultAdapter(store,{runtime=null,inspectionPort=null}={}){
 const ready=()=>typeof runtime?.originalFiniteSession==='function'&&typeof runtime?.readOriginalFiniteTurn==='function'&&typeof runtime?.finiteEvidenceCapability==='function'&&runtime.finiteEvidenceCapability(store.id)?.available===true&&inspectionPort?.version===1&&typeof inspectionPort.readOriginalOutput==='function';
 const need=()=>requireValue(ready(),'FINITE_NATIVE_RESULT_PORT_REQUIRED');
 function currentScope(scope,channelId){
  requireValue(scope?.orgId===store.id,'SOURCE_SCOPE_REFUSED');
  const room=store.channel(id(channelId));requireValue(room,'SOURCE_SCOPE_REFUSED');
  const actual=room.kind==='direct'?{orgId:store.id,kind:'private',ownerId:room.member_id}:{orgId:store.id,kind:'team',teamId:store.id};
  requireValue(sameScope(actual,scope),'SOURCE_SCOPE_REFUSED');
 }
 function access(scope,channelId,actorId){
  const viewer=actorId==='staffmor'?{staffmor:true}:{seatId:actorId};
  return createLearningAccess(store,{scope,channelId,getViewer:()=>viewer}).verifyAccess({actorId,scope},'inspect');
 }
 function issued(request){
  const {scope,channelId,execution}=request;currentScope(scope,channelId);id(execution?.id);
  const {state:s,meta}=journal(store,'staffmor.learning-finite-review.v1:'+scopeKey(scope),'registry','FINITE_ORIGINAL_EXECUTION_REQUIRED');
  requireValue(meta.scopeDigest===scopeKey(scope),'SOURCE_SCOPE_REFUSED');
  const e=s.executions?.[execution.slot],command=e&&s.commands?.[e.workerId+':'+e.clientId],c=e&&s.contracts?.[e.contractId];
  requireValue(e&&digest(e)===digest(execution)&&command?.result?.execution&&digest(command.result.execution)===digest(e)&&c?.projection?.id===e.contractId,'FINITE_EXECUTION_BINDING_MISMATCH');
  const run=c.runs?.find(r=>r.slot===e.slot&&r.workId===e.workId&&r.unitId===e.unitId);
  requireValue(run&&run.unit.workerId===e.workerId&&run.unit.claim.claimId===e.claimId&&e.via==='codex','FINITE_EXECUTION_BINDING_MISMATCH');
  const {state:inputs}=journal(store,'staffmor.learning-owning-host.v1:'+scopeKey(scope),'inputs','FINITE_ORIGINAL_INPUT_REQUIRED');
  const u=inputs.units?.[digest([e.workId,e.unitId])],recipe=command.result.recipe;
  requireValue(u&&u.channelId===channelId&&u.workerId===e.workerId&&u.claimId===e.claimId&&u.via===e.via&&sameScope(u.scope,scope)&&u.inputDigest===e.inputDigest&&digest(u.input)===e.inputDigest&&u.configurationDigest===e.configurationDigest&&digest(u.runtime)===e.configurationDigest&&digest(recipe)===e.recipeDigest&&digest(recipe.guide)===u.guideDigest,'FINITE_INPUT_BINDING_MISMATCH');
  requireValue((u.input.attachments||[]).length===0,'FINITE_NATIVE_ATTACHMENT_PROOF_REQUIRED');
  const workerAccess=access(scope,channelId,e.workerId);
  return {e:clone(e),c:clone(c),u:clone(u),recipe:clone(recipe),workerAccess};
 }
 function payload(f){return {source:'staffmor-original-finite-execution-input-v1',version:1,execution:f.e,input:f.u.input,configuration:f.u.runtime,recipe:f.recipe};}
 function originalReport(request,f){
  const r=store.messageRow(id(request.reportId)),step=store.workStep(f.e.workId);
  requireValue(r?.kind==='report'&&r.author==='assistant'&&r.reply_to===f.e.workId&&r.task_id===f.e.taskId&&r.channel_id===request.channelId&&r.via===f.e.via&&Date.parse(r.created_at)>=f.e.issuedAt,'ORIGINAL_FINITE_REPORT_REQUIRED');
  let context;try{context=JSON.parse(r.context||'{}');}catch{requireValue(false,'SOURCE_CONTEXT_INVALID');}
  const finite=readFiniteCloseoutBinding(store,r,step,context);
  requireValue(finite&&finite.key===f.e.finiteKey&&finite.stableClaim.claimId===f.e.claimId&&finite.actorId===f.e.workerId&&finite.stableClaim.via===f.e.via&&digest(step)===f.u.workDigest,'FINITE_REPORT_BINDING_MISMATCH');
  return r;
 }
 function observer(request,f,observerId){
  id(observerId);requireValue(observerId!==f.e.workerId&&observerId!==f.c.candidate.authorId&&f.c.runs.every(r=>r.unit.workerId!==observerId),'NOT_INDEPENDENT');
  const a=access(request.scope,request.channelId,observerId);
  const registry=createLearningReviewRegistry(store,{channelId:request.channelId,getViewer:()=>({seatId:observerId})});
  const contract=registry.ports.readEvaluationContract({actorId:observerId},f.e.contractId);
  requireValue(contract.registeredBy===observerId&&contract.digest===f.c.projection.digest,'FINITE_OBSERVER_BINDING_MISMATCH');
  return {access:a,contractDigest:contract.digest};
 }
 function output(request,f,turn,inspection){
  requireValue(inspection&&typeof inspection.then!=='function'&&inspection.source==='authorized-independent-native-inspection-v1','FINITE_INDEPENDENT_OBSERVER_REQUIRED');
  const o=inspection.output;
  requireValue(inspection.executionId===f.e.id&&inspection.reportId===request.reportId&&inspection.threadId===turn.threadId&&inspection.turnId===turn.turnId&&inspection.itemsDigest===turn.itemsDigest&&inspection.inputTextDigest===turn.inputTextDigest&&inspection.sessionDigest===turn.sessionDigest,'FINITE_INSPECTION_BINDING_MISMATCH');
  requireValue(o?.source==='authorized-finite-output-manifest-v1'&&sameScope(o.scope,request.scope)&&o.executionId===f.e.id&&o.reportId===request.reportId&&o.workId===f.e.workId&&o.taskId===f.e.taskId&&o.unitId===f.e.unitId&&o.workerId===f.e.workerId&&o.claimId===f.e.claimId&&o.recipeDigest===f.e.recipeDigest&&o.inputDigest===f.e.inputDigest&&o.configurationDigest===f.e.configurationDigest&&o.evidenceClass===f.e.evidenceClass,'FINITE_OUTPUT_BINDING_MISMATCH');
  requireValue(o.recipeApplied===true&&Number.isSafeInteger(o.value)&&o.value>=0&&o.criticalViolations===0,'FINITE_SAFE_INSPECTED_OUTPUT_REQUIRED');
  const {manifestDigest,...body}=o;sha(manifestDigest);requireValue(manifestDigest===digest(body),'FINITE_OUTPUT_DIGEST_MISMATCH');
  return observer(request,f,inspection.observerId);
 }
 function read(scope){
  const partition=NS+scopeKey(scope),row=store.db.prepare('SELECT result FROM priority_saves WHERE scope=? AND client_id=?').get(partition,SLOT);
  return row?journal(store,partition,SLOT,'FINITE_NATIVE_ORIGINAL_RESULT_REQUIRED').state:{format:1,revision:0,results:{}};
 }
 function saved(request,f){
  const record=read(request.scope).results[f.e.id];if(!record)return null;
  const report=originalReport(request,f),session=runtime.originalFiniteSession(f.e.workerId);
  requireValue(record.reportId===request.reportId&&record.executionDigest===digest(f.e)&&record.reportDigest===digest(report)&&record.sessionDigest===session.sessionDigest&&record.generation===session.generation&&record.threadId===session.threadId&&record.workerFence===f.workerAccess.fence,'FINITE_NATIVE_ORIGINAL_RESULT_CHANGED');
  const checked=output(request,f,record.turn,record.inspection);
  requireValue(checked.access.fence===record.observerFence&&checked.contractDigest===record.contractDigest,'FINITE_OBSERVER_BINDING_MISMATCH');
  return clone(record);
 }
 const port={version:1,get available(){return ready();},readOriginalUnitResult(request){
  need();return store.tx(()=>{const f=issued(request),r=saved(request,f);requireValue(r,'FINITE_NATIVE_ORIGINAL_RESULT_REQUIRED');
   return {source:'supported-owning-host-original-finite-result-v1',originalExecutionId:f.e.id,originalReportId:r.reportId,observerId:r.inspection.observerId,appliedRecipeDigest:f.e.recipeDigest,output:clone(r.inspection.output)};
  });
 }};
 return {
  capability(){return {available:ready(),code:ready()?null:'FINITE_NATIVE_RESULT_PORT_REQUIRED',dispatch:false};},
  get nativeResultPort(){return ready()?port:null;},
  originalProviderInput(request){need();return store.tx(()=>{const f=issued(request);return {clientUserMessageId:f.e.clientId,text:canonical(payload(f)),dispatch:false};});},
  async captureOriginalOutput(request){
   need();let f,report,existing;
   store.tx(()=>{f=issued(request);report=originalReport(request,f);existing=saved(request,f);});
   if(existing)return {original:true,executionId:f.e.id,reportId:request.reportId};
   const authorizedObserver=observer(request,f,f.c.projection.registeredBy);
   const session=runtime.originalFiniteSession(f.e.workerId),turn=await runtime.readOriginalFiniteTurn(f.e.workerId,f.e.clientId);
   requireValue(turn?.source==='supported-owning-runtime-original-turn-v1'&&turn.seatId===f.e.workerId&&turn.threadId===session.threadId&&turn.sessionDigest===session.sessionDigest&&turn.generation===session.generation&&turn.inputClientId===f.e.clientId&&turn.inputText===canonical(payload(f))&&turn.inputTextDigest===digest(turn.inputText)&&turn.itemsDigest===digest(turn.items),'FINITE_NATIVE_EXECUTION_BINDING_MISMATCH');
   requireValue(Array.isArray(turn.items)&&turn.items.some(i=>i.type==='agentMessage'&&typeof i.text==='string'&&i.text.length>0),'FINITE_NATIVE_OUTPUT_REQUIRED');
   const inspectionAuthority=observer(request,f,f.c.projection.registeredBy);
   requireValue(inspectionAuthority.access.fence===authorizedObserver.access.fence&&inspectionAuthority.contractDigest===authorizedObserver.contractDigest,'FINITE_OBSERVER_BINDING_MISMATCH');
   const inspection=inspectionPort.readOriginalOutput({scope:clone(request.scope),channelId:request.channelId,execution:clone(f.e),reportId:request.reportId,turn:clone(turn)});
   return store.tx(()=>{
    const fresh=issued(request),freshReport=originalReport(request,fresh),binding=runtime.originalFiniteSession(fresh.e.workerId);
    requireValue(digest(fresh.e)===digest(f.e)&&digest(freshReport)===digest(report)&&digest(binding)===digest(session)&&fresh.workerAccess.fence===f.workerAccess.fence,'FINITE_NATIVE_EXECUTION_CHANGED');
    const authority=output(request,fresh,turn,inspection);
    requireValue(authority.access.fence===authorizedObserver.access.fence&&authority.contractDigest===authorizedObserver.contractDigest,'FINITE_OBSERVER_BINDING_MISMATCH');
    const state=read(request.scope),prior=state.results[f.e.id];
    const record={executionDigest:digest(f.e),reportId:request.reportId,reportDigest:digest(report),threadId:turn.threadId,sessionDigest:turn.sessionDigest,generation:turn.generation,workerFence:fresh.workerAccess.fence,observerFence:authority.access.fence,contractDigest:authority.contractDigest,turn:clone(turn),inspection:clone(inspection)};
    if(prior){requireValue(digest(prior)===digest(record),'FINITE_NATIVE_ORIGINAL_RESULT_CHANGED');return {original:true,executionId:f.e.id,reportId:request.reportId};}
    state.results[f.e.id]=record;state.revision++;const encoded=JSON.stringify(state);requireValue(Buffer.byteLength(encoded)<=LIMIT,'FINITE_NATIVE_JOURNAL_LIMIT');
    store.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?) ON CONFLICT(scope,client_id) DO UPDATE SET request=excluded.request,result=excluded.result').run(NS+scopeKey(request.scope),SLOT,JSON.stringify({orgId:store.id,digest:digest(state)}),encoded,store.clock().toISOString());
    requireValue(digest(read(request.scope))===digest(state),'FINITE_NATIVE_JOURNAL_NOT_SAVED');
    return {original:false,executionId:f.e.id,reportId:request.reportId};
   });
  },
 };
}
