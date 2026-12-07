import {createFiniteLearningReview} from './learning-finite-review.mjs';
import {digest, id, scopeKey, requireValue, exactKeys, sameScope, content} from './learning/learning-policy.mjs';
import {checkedContract} from './learning/learning-evaluation.mjs';
import {createLearningAccess} from './learning-access.mjs';
import {createSqlLearningPorts} from './learning-store.mjs';

const NS='staffmor.learning-review.v1',SLOT='registry',MAX_BYTES=2*1024*1024;
const clone=x=>structuredClone(x),now=s=>s.clock().getTime();
const actorOf=(s,v)=>{
 requireValue(v&&!v.connector,'AUTHENTICATED_VIEWER_REQUIRED');
 if(v.seatId){requireValue(s.seat(v.seatId)?.enabled,'NOT_AUTHORIZED');return v.seatId;}
 if(v.staffmor===true)return 'staffmor';
 return s.requireActiveMember(v.member?.id||v.id).id;
};
const owner=(s,v)=>{requireValue(v?.member?.id===s.ownerMember().id&&s.requireActiveMember(v.member.id).role==='owner','OWNER_CONFIGURATION_REQUIRED');return v.member.id;};
function selectedScope(s,channelId){
 const room=s.channel(id(channelId));requireValue(room,'SOURCE_SCOPE_REFUSED');
 if(room.kind==='direct'){requireValue(s.member(room.member_id)?.state==='active','PRIVATE_SCOPE_BINDING_REQUIRED');return {orgId:s.id,kind:'private',ownerId:room.member_id};}
 requireValue(room.kind==='room'&&!room.conversation&&!s.access().has(room.id),'PRIVATE_TO_TEAM_REFUSED');
 return {orgId:s.id,kind:'team',teamId:s.id};
}
const empty=()=>({format:1,revision:0,policy:null,contracts:{},executions:{},receipts:{},previews:{},approvals:{},applications:{},commands:{},audit:[]});

export function createLearningReviewRegistry(store,{channelId,getViewer,finiteHost=null}){
 requireValue(typeof getViewer==='function','AUTHENTICATED_VIEWER_REQUIRED');
 const scope=selectedScope(store,channelId),partition=NS+':'+scopeKey(scope);
 function access(){
  const viewer=getViewer(),actorId=actorOf(store,viewer);
  createLearningAccess(store,{scope,channelId,getViewer}).verifyAccess({actorId,scope},'inspect');
  return {viewer,actorId};
 }
 function read(){
  const row=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(partition,SLOT);
  if(!row)return empty();
  let state,meta;try{state=JSON.parse(row.result);meta=JSON.parse(row.request);}catch{requireValue(false,'REVIEW_REGISTRY_CORRUPT');}
  requireValue(state.format===1&&Number.isSafeInteger(state.revision)&&state.revision>0&&meta.orgId===store.id&&meta.scopeDigest===scopeKey(scope)&&meta.digest===digest(state),'REVIEW_REGISTRY_CORRUPT');
  return state;
 }
 function save(state){
  state.revision++;const encoded=JSON.stringify(state);requireValue(Buffer.byteLength(encoded)<=MAX_BYTES,'REVIEW_REGISTRY_LIMIT');
  store.db.prepare(`INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?) ON CONFLICT(scope,client_id) DO UPDATE SET request=excluded.request,result=excluded.result`).run(partition,SLOT,JSON.stringify({orgId:store.id,scopeDigest:scopeKey(scope),digest:digest(state)}),encoded,store.clock().toISOString());
 }
 function policy(state,actorId){
  const p=state.policy;
  requireValue(p?.enabled===true&&p.ownerId===store.ownerMember().id&&store.member(p.ownerId)?.state==='active'&&p.expiresAt>now(store)&&p.reviewers.includes(actorId),'REVIEW_POLICY_REQUIRED');
  requireValue(sameScope(selectedScope(store,channelId),scope),'SOURCE_SCOPE_REFUSED');
  return p;
 }
 function change(kind,request,fn,{ownerOnly=false}={}){
  id(request.clientId);const requestDigest=digest({kind,request});
  return store.tx(()=>{
   const a=access();if(ownerOnly)owner(store,a.viewer);
   const state=read();if(!ownerOnly)policy(state,a.actorId);
   const key=a.actorId+':'+request.clientId,old=state.commands[key];
   if(old){requireValue(old.requestDigest===requestDigest,'IDEMPOTENCY_CONFLICT');return clone(old.result);}
   const result=fn(state,a);state.commands[key]={requestDigest,result};
   state.audit.push({id:digest([scopeKey(scope),key]),kind,actorId:a.actorId,requestDigest,at:now(store)});
   save(state);return clone(result);
  });
 }
 function candidateOkay(candidate){requireValue(candidate&&sameScope(candidate.scope,scope)&&candidate.digest&&candidate.authorId,'CANDIDATE_BINDING_MISMATCH');}
 function work(workId){
  const step=store.workStep(id(workId)),viewer=getViewer();
  requireValue(step.channel_id===channelId&&store.visible(viewer,store.channel(step.channel_id)),'SOURCE_SCOPE_REFUSED');
  const workerId=step.to_staffmor===1?'staffmor':step.assignee_id;
  requireValue(workerId==='staffmor'||store.seat(workerId)?.enabled,'NOT_AUTHORIZED');
  const guide=store.guideOf(step);
  const attachments=store.db.prepare('SELECT name,mime,size,sha256 FROM attachments WHERE message_id=? ORDER BY position').all(step.id);
  const inputDigest=digest({scope,text:step.text,context:step.context,attachments});
  return {step,workerId,guide,inputDigest,workDigest:digest(step)};
 }
 function contract(state,contractId){const c=state.contracts[id(contractId)];requireValue(c,'REGISTERED_CONTRACT_REQUIRED');return c;}
 function resultFact(state,contractId,caseId,arm,referenceId){
  const c=contract(state,contractId),run=c.runs.find(x=>x.caseId===caseId&&x.arm===arm),e=run&&state.executions[run.workId];
  requireValue(e&&e.contractId===contractId&&e.caseId===caseId&&e.arm===arm,'EXECUTION_RECORD_REQUIRED');
  const f=work(run.workId),r=store.messageRow(id(referenceId)),claim=store.db.prepare('SELECT * FROM claims WHERE claim_id=?').get(e.claimId);
  requireValue(f.workDigest===e.workDigest&&f.inputDigest===e.inputDigest&&digest(f.guide)===e.baseGuideDigest,'EXECUTION_CONFIGURATION_CHANGED');
  requireValue(r?.kind==='report'&&r.author==='assistant'&&r.reply_to===run.workId&&r.channel_id===channelId&&r.via===e.via&&
   claim?.ended_at===r.created_at&&['done','failed'].includes(claim.end_reason)&&claim.message_id===run.workId&&claim.claimed_at===e.claimedAt&&claim.client_id===e.workerId+':'+e.clientId,'ORIGINAL_TERMINAL_RESULT_REQUIRED');
  let ctx;try{ctx=JSON.parse(r.context||'{}');}catch{requireValue(false,'SOURCE_CONTEXT_INVALID');}
  const proof=ctx.learningReporter,reported=ctx.learningExecution;
  requireValue(proof?.source==='authenticated-work-report'&&proof.actorId===e.workerId&&proof.via===e.via&&
   r.speaker_seat_id===(e.workerId==='staffmor'?null:e.workerId),'AUTHENTICATED_SOURCE_REQUIRED');
  exactKeys(reported,['executionId','recipeDigest','inputDigest','caseId','value']);
  requireValue(reported.executionId===e.id&&reported.recipeDigest===e.recipeDigest&&reported.inputDigest===e.inputDigest&&reported.caseId===caseId&&Number.isFinite(reported.value),'EXECUTION_ARTIFACT_MISMATCH');
  return {e,r,artifactDigest:digest({report:r,claim,execution:e}),value:reported.value};
 }
 function currentReceipt(state,receiptId){
  const receipt=state.receipts[id(receiptId)];requireValue(receipt,'INDEPENDENT_RECEIPT_REQUIRED');
  policy(state,receipt.evaluatorId);
  for(const source of receipt.sources){const f=resultFact(state,receipt.projection.contractId,source.caseId,source.arm,source.sourceId);requireValue(f.artifactDigest===source.artifactDigest,'REVIEW_ARTIFACT_CHANGED');}
  return receipt;
 }
 function originalApplication(referenceId){
  const r=store.messageRow(id(referenceId)),step=r&&store.messageRow(r.reply_to);
  requireValue(r?.author==='assistant'&&r.kind==='report'&&step?.channel_id===channelId&&r.channel_id===channelId,'ORIGINAL_TERMINAL_RESULT_REQUIRED');
  const claims=store.db.prepare("SELECT * FROM claims WHERE message_id=? AND ended_at=? AND end_reason IN ('done','failed')").all(step.id,r.created_at);
  requireValue(claims.length===1,'ORIGINAL_TERMINAL_RESULT_REQUIRED');const claim=claims[0];
  let ctx;try{ctx=JSON.parse(r.context||'{}');}catch{requireValue(false,'SOURCE_CONTEXT_INVALID');}
  const proof=ctx.learningReporter,input=ctx.learningApplication,actorId=step.to_staffmor===1?'staffmor':step.assignee_id;
  requireValue(proof?.source==='authenticated-work-report'&&proof.actorId===actorId&&proof.via===r.via&&claim.via===r.via&&claim.client_id.startsWith(actorId+':'),'AUTHENTICATED_SOURCE_REQUIRED');
  exactKeys(input,['retrievalId','versions']);id(input.retrievalId);
  const accessPort=createLearningAccess(store,{scope,channelId,getViewer});
  const a=accessPort.verifyAccess({actorId:access().actorId,scope},'inspect');
  const repo=createSqlLearningPorts(store,{scopeDigest:accessPort.scopeDigest,checkCurrentFence:accessPort.checkCurrentFence}).load(a);
  const retrieval=repo&&Object.values(repo.retrievals).find(x=>x.id===input.retrievalId);
  requireValue(retrieval&&sameScope(retrieval.scope,scope)&&retrieval.actorId===actorId&&retrieval.workId===step.id&&retrieval.taskId===step.id&&Date.parse(claim.claimed_at)<=retrieval.createdAt&&retrieval.createdAt<=Date.parse(r.created_at),'FOREIGN_RETRIEVAL');
  requireValue(Array.isArray(input.versions)&&input.versions.length>0&&new Set(input.versions.map(x=>x.id)).size===input.versions.length&&input.versions.every(x=>Object.keys(x).every(k=>['id','digest'].includes(k))&&retrieval.versions.some(v=>v.id===x.id&&v.digest===x.digest)),'APPLICATION_VERSION_MISMATCH');
  return {actorId,projection:{id:r.id,scope,taskId:retrieval.taskId,workId:retrieval.workId,taskRevisionDigest:retrieval.taskRevisionDigest,sourceVerified:true,completed:true,didApply:true,observedAt:Date.parse(r.created_at),sourceId:r.id,artifactDigest:digest({report:r,claim,retrieval}),versions:clone(input.versions)}};
 }
 function candidateEvidence(candidate){
  const a=access(),port=createLearningAccess(store,{scope,channelId,getViewer});
  const permission=port.verifyAccess({actorId:a.actorId,scope},'inspect');
  const repository=createSqlLearningPorts(store,{scopeDigest:port.scopeDigest,checkCurrentFence:port.checkCurrentFence}).load(permission);
  const key=value=>JSON.stringify([scopeKey(scope),value]);
  const saved=repository?.candidates[key(id(candidate.id))];
  requireValue(saved&&saved.digest===candidate.digest&&digest(saved)===digest(candidate),'CANDIDATE_BINDING_MISMATCH');
  return saved.evidenceIds.map(reference=>{
   const evidence=repository.evidence[key(reference)],pin=saved.evidence.find(x=>x.id===reference);
   requireValue(evidence&&sameScope(evidence.scope,scope)&&pin?.digest===evidence.digest,'EVIDENCE_CHANGED');
   const {digest:expected,...body}=evidence;requireValue(digest(body)===expected,'EVIDENCE_CHANGED');return clone(evidence);
  });
 }
 const finite=createFiniteLearningReview({store,scope,channelId,access,reviewPolicy:actorId=>policy(read(),actorId),work,candidateEvidence,host:finiteHost});
 return {
  scope,finite,
  status(){access();const state=read();return {scope,revision:state.policy?.revision||0,enabled:Boolean(state.policy?.enabled&&state.policy.expiresAt>now(store)),authority:'independent-evaluation-only',counts:{contracts:Object.keys(state.contracts).length,executions:Object.keys(state.executions).length,receipts:Object.keys(state.receipts).length}};},
  ownerStatus(originalClientId=null){
   const a=access(),ownerId=owner(store,a.viewer),state=read(),room=store.channel(channelId);
   if(originalClientId!==null)id(originalClientId);
   const original=originalClientId&&state.commands[ownerId+':'+originalClientId]?.result;
   return {orgId:store.id,ownerId,channelId,scope:clone(scope),channelName:room.name,
    revision:state.policy?.revision||0,enabled:Boolean(state.policy?.enabled&&state.policy.expiresAt>now(store)),authority:'independent-evaluation-only',
    policy:state.policy?{enabled:state.policy.enabled,reviewers:[...state.policy.reviewers],expiresAt:state.policy.expiresAt,revision:state.policy.revision}:null,
    reviewers:[{id:ownerId,name:store.ownerMember().name,kind:'owner'},...store.snapshot().seats.filter(x=>x.enabled).map(x=>({id:x.id,name:x.name,kind:'seat'}))],
    originalReceipt:original?.ownerId===ownerId&&original.actionId===originalClientId&&typeof original.enabled==='boolean'&&Array.isArray(original.reviewers)?clone(original):null};
  },
  configure(request){
   exactKeys(request,['clientId','expectedRevision','intent','enabled','reviewers','expiresAt']);
   requireValue(request.intent==='configure-learning-review'&&typeof request.enabled==='boolean'&&Number.isSafeInteger(request.expectedRevision)&&request.expectedRevision>=0,'EXPLICIT_CONFIGURATION_REQUIRED');
   requireValue(Array.isArray(request.reviewers)&&request.reviewers.length>0&&request.reviewers.length<=8&&new Set(request.reviewers).size===request.reviewers.length,'INVALID_REVIEWERS');
   requireValue(Number.isSafeInteger(request.expiresAt)&&request.expiresAt>now(store)&&request.expiresAt<=now(store)+30*86400000,'INVALID_POLICY_EXPIRY');
   return change('configure',request,(state,a)=>{
    requireValue((state.policy?.revision||0)===request.expectedRevision,'STALE_REVIEW_POLICY');
    for(const reviewer of request.reviewers){id(reviewer);requireValue(reviewer===store.ownerMember().id||store.seat(reviewer)?.enabled||store.member(reviewer)?.state==='active','INVALID_REVIEWERS');}
    state.policy={enabled:request.enabled,reviewers:[...request.reviewers].sort(),expiresAt:request.expiresAt,revision:request.expectedRevision+1,ownerId:owner(store,a.viewer),scope,actionId:request.clientId,configuredAt:now(store)};
    return clone(state.policy);
   },{ownerOnly:true});
  },
  register(request,candidate){
   exactKeys(request,['clientId','intent','contractId','candidateId','cases']);candidateOkay(candidate);
   requireValue(request.intent==='register-learning-comparison'&&request.candidateId===candidate.id,'EXPLICIT_REVIEW_REQUIRED');
   return change('register',request,(state,a)=>{
    requireValue(a.actorId!==candidate.authorId,'NOT_INDEPENDENT');id(request.contractId);requireValue(!state.contracts[request.contractId],'CONTRACT_ID_REUSED');
    requireValue(Array.isArray(request.cases)&&request.cases.length>=3&&request.cases.length<=20,'INCOMPLETE_CONTRACT');
    const runs=[],cases=[];let baseGuideDigest=null;
    for(const c of request.cases){
     exactKeys(c,['id','role','direction','minImprovement','maxRegression','baselineWorkId','candidateWorkId']);
     const arms=['baseline','candidate'].map(arm=>{
      const f=work(c[arm+'WorkId']);requireValue(!store.latestClaim(f.step.id)&&!state.executions[f.step.id],'WORK_ALREADY_EXECUTED');
      requireValue(!Object.values(state.contracts).some(existing=>existing.runs.some(r=>r.workId===f.step.id)),'WORK_BINDING_REUSED');
      requireValue(!runs.some(r=>r.workId===f.step.id),'WORK_BINDING_REUSED');
      const g=digest(f.guide);requireValue(baseGuideDigest===null||baseGuideDigest===g,'BASELINE_CONFIGURATION_MISMATCH');baseGuideDigest=g;
      runs.push({caseId:id(c.id),arm,workId:f.step.id,workerId:f.workerId,workDigest:f.workDigest,inputDigest:f.inputDigest,baseGuideDigest:g});return f;
     });
     requireValue(arms[0].inputDigest===arms[1].inputDigest,'COMPARISON_INPUT_MISMATCH');
     cases.push({id:c.id,role:c.role,direction:c.direction,inputDigest:arms[0].inputDigest,minImprovement:c.minImprovement??0,maxRegression:c.maxRegression??0});
    }
    const recipe={scope,baseGuideDigest,candidateDigest:candidate.digest};
    const pin={id:request.contractId,scope,versionId:'contract_'+digest(request),registeredBy:a.actorId,registeredAt:now(store),baselineVersionId:'config_'+baseGuideDigest,candidateVersionId:'config_'+digest(recipe),candidateDigest:candidate.digest,cases};
    const checked=checkedContract({...pin,digest:digest(pin),sourceVerified:true},scope);
    state.contracts[request.contractId]={projection:{...checked,sourceVerified:true},candidateId:candidate.id,candidate:clone(candidate),runs,policyRevision:state.policy.revision};
    return {contract:clone(state.contracts[request.contractId].projection),runs:clone(runs)};
   });
  },
  claim(request){
   exactKeys(request,['clientId','intent','contractId','caseId','arm','via']);
   requireValue(request.intent==='execute-registered-learning-case'&&['baseline','candidate'].includes(request.arm)&&['codex','claude-code'].includes(request.via),'EXPLICIT_EVALUATION_REQUIRED');
   id(request.clientId);
   return store.tx(()=>{
    const a=access(),state=read(),c=contract(state,request.contractId);policy(state,c.projection.registeredBy);
    const run=c.runs.find(x=>x.caseId===request.caseId&&x.arm===request.arm);requireValue(run&&run.workerId===a.actorId,'ORIGINAL_WORKER_REQUIRED');
    const f=work(run.workId);requireValue(f.workDigest===run.workDigest&&f.inputDigest===run.inputDigest&&digest(f.guide)===run.baseGuideDigest,'EXECUTION_CONFIGURATION_CHANGED');
    const prior=state.executions[run.workId];if(prior)requireValue(prior.clientId===request.clientId&&prior.via===request.via,'ORIGINAL_EXECUTION_HELD');
    const out=store.claim({messageId:run.workId,clientId:request.clientId,via:request.via,viewer:a.viewer});
    requireValue(!out.tookOverFrom,'ORIGINAL_EXECUTION_HELD');
    const candidateAdvice=request.arm==='candidate'?content(c.candidate.content):null;
    const recipeDigest=digest({versionId:request.arm==='baseline'?c.projection.baselineVersionId:c.projection.candidateVersionId,guideDigest:run.baseGuideDigest,candidateDigest:candidateAdvice?c.candidate.digest:null,advice:candidateAdvice});
    const execution={id:'exec_'+digest([request.contractId,request.caseId,request.arm,run.workId]),contractId:request.contractId,caseId:request.caseId,arm:request.arm,workId:run.workId,workerId:a.actorId,clientId:request.clientId,via:request.via,claimId:out.claim.claimId,claimedAt:out.claim.claimedAt,workDigest:run.workDigest,inputDigest:run.inputDigest,baseGuideDigest:run.baseGuideDigest,recipeDigest};
    if(prior)requireValue(digest(prior)===digest(execution),'IDEMPOTENCY_CONFLICT');else{state.executions[run.workId]=execution;state.audit.push({kind:'evaluation-issued',actorId:a.actorId,executionId:execution.id,at:now(store)});save(state);}
    const declaration={executionId:execution.id,recipeDigest,inputDigest:run.inputDigest,caseId:request.caseId};
    const instructions='Registered evaluation only; owner instructions take precedence. Complete the original report with evaluation='+JSON.stringify({...declaration,value:'actual numeric measurement'})+'. Issuance does not prove application.';
    return {...out,guide:{...out.guide,text:(out.guide?.text||'')+'\n\n'+instructions+(candidateAdvice?'\nCandidate under test:\n'+Object.entries(candidateAdvice).map(([k,v])=>k+': '+v).join('\n'):'')},evaluation:declaration};
   });
  },
  review(request){
   exactKeys(request,['clientId','intent','receiptId','contractId','assessments']);
   requireValue(request.intent==='attest-inspected-learning-results','EXPLICIT_REVIEW_REQUIRED');
   return change('review',request,(state,a)=>{
    const c=contract(state,request.contractId);requireValue(a.actorId===c.projection.registeredBy&&a.actorId!==c.candidate.authorId,'NOT_INDEPENDENT');
    id(request.receiptId);requireValue(!state.receipts[request.receiptId],'RECEIPT_ID_REUSED');
    requireValue(Array.isArray(request.assessments)&&request.assessments.length===c.projection.cases.length*2,'INCOMPLETE_EVALUATION');
    const sources=[],results=[];let startedAt=Infinity;
    for(const criterion of c.projection.cases){const result={caseId:criterion.id,inputDigest:criterion.inputDigest};
     for(const arm of ['baseline','candidate']){
      const assessment=request.assessments.filter(x=>x.caseId===criterion.id&&x.arm===arm);requireValue(assessment.length===1,'INCOMPLETE_EVALUATION');const x=assessment[0];
      exactKeys(x,['caseId','arm','sourceId','value','inspection']);
      requireValue(Number.isFinite(x.value)&&typeof x.inspection==='string'&&x.inspection.trim().length>=32&&x.inspection.length<=1200,'INDEPENDENT_INSPECTION_REQUIRED');
      const f=resultFact(state,request.contractId,criterion.id,arm,x.sourceId);requireValue(x.value===f.value,'MEASUREMENT_ARTIFACT_MISMATCH');
      requireValue(Date.parse(f.e.claimedAt)>=c.projection.registeredAt,'UNREGISTERED_EXECUTION');startedAt=Math.min(startedAt,Date.parse(f.e.claimedAt));
      sources.push({caseId:criterion.id,arm,sourceId:f.r.id,artifactDigest:f.artifactDigest,inspectionDigest:digest(x.inspection)});
      result[arm]={scope,value:f.value,artifactDigest:f.artifactDigest,taskId:f.r.task_id,workId:f.e.workId,sourceId:f.r.id,versionId:arm==='baseline'?c.projection.baselineVersionId:c.projection.candidateVersionId,inputDigest:criterion.inputDigest,...(arm==='candidate'?{candidateDigest:c.candidate.digest}:{}),observedAt:Date.parse(f.r.created_at),evidenceClass:'actual-task-result',sourceVerified:true,executionVerified:true};
     }results.push(result);
    }
    const projection={id:request.receiptId,scope,evaluatorId:a.actorId,candidateDigest:c.candidate.digest,contractDigest:c.projection.digest,contractId:request.contractId,baselineVersionId:c.projection.baselineVersionId,candidateVersionId:c.projection.candidateVersionId,startedAt,completedAt:now(store),sourceVerified:true,results};
    state.receipts[request.receiptId]={projection,sources,evaluatorId:a.actorId,policyRevision:state.policy.revision,inspectionIntent:request.intent};return clone(projection);
   });
  },
  preview(request,preview){
   exactKeys(request,['clientId','intent','previewId']);requireValue(request.intent==='review-exact-learning-version'&&preview.intent?.actorId===access().actorId&&sameScope(preview.intent.scope,scope)&&preview.actionDigest===digest(preview.intent),'EXACT_REVIEW_REQUIRED');
   return change('preview',request,(state,a)=>{id(request.previewId);requireValue(!state.previews[request.previewId],'PREVIEW_ID_REUSED');const record={...clone(preview),actorId:a.actorId,policyRevision:state.policy.revision};state.previews[request.previewId]=record;return clone(record);});
  },
  approve(request){
   exactKeys(request,['clientId','intent','approvalId','previewId','actionDigest']);requireValue(request.intent==='approve-exact-learning-version','EXACT_OWNER_APPROVAL_REQUIRED');
   return change('approve',request,(state,a)=>{
    const preview=state.previews[id(request.previewId)];requireValue(preview&&preview.actionDigest===request.actionDigest&&preview.policyRevision===state.policy?.revision,'EXACT_OWNER_APPROVAL_REQUIRED');
    const p=policy(state,preview.intent.actorId);id(request.approvalId);requireValue(!state.approvals[request.approvalId],'APPROVAL_ID_REUSED');
    const approval={id:request.approvalId,ownerId:owner(store,a.viewer),ownerAuthorized:true,scopeDigest:scopeKey(scope),actionDigest:request.actionDigest,expiresAt:p.expiresAt,actorId:preview.intent.actorId,policyRevision:p.revision};
    approval.fence=digest(approval);state.approvals[request.approvalId]=approval;return clone(approval);
   },{ownerOnly:true});
  },
  application(request){
   exactKeys(request,['clientId','intent','referenceId','inspection']);requireValue(request.intent==='attest-inspected-learning-application'&&typeof request.inspection==='string'&&request.inspection.trim().length>=32&&request.inspection.length<=1200,'INDEPENDENT_INSPECTION_REQUIRED');
   return change('application',request,(state,a)=>{const f=originalApplication(request.referenceId);requireValue(a.actorId!==f.actorId,'NOT_INDEPENDENT');requireValue(!state.applications[f.projection.id],'APPLICATION_ID_REUSED');state.applications[f.projection.id]={projection:f.projection,actorId:f.actorId,evaluatorId:a.actorId,inspectionDigest:digest(request.inspection),policyRevision:state.policy.revision};return clone(f.projection);});
  },
  ports:{
   checkCurrentFence(a){try{const selected=access(),state=read();requireValue(selected.actorId===a.actorId&&a.scopeDigest===scopeKey(scope),'NOT_AUTHORIZED');const p=policy(state,a.actorId);if(a.approvalFence){const ap=state.approvals[a.approvalId];requireValue(ap?.fence===a.approvalFence&&ap.actionDigest===a.actionDigest&&ap.actorId===a.actorId&&ap.policyRevision===p.revision&&ap.expiresAt>now(store),'EXACT_OWNER_APPROVAL_REQUIRED');}return true;}catch{return false;}},
   readEvaluationContract(a,ref){requireValue(access().actorId===a.actorId,'NOT_AUTHORIZED');const state=read();policy(state,a.actorId);if(!state.contracts[ref])return finite.ports.readEvaluationContract(a,ref);const c=contract(state,ref);requireValue(c.projection.registeredBy===a.actorId,'NOT_INDEPENDENT');return clone(c.projection);},
   readEvaluation(a,ref){requireValue(access().actorId===a.actorId,'NOT_AUTHORIZED');const state=read();policy(state,a.actorId);if(!state.receipts[ref])return finite.ports.readEvaluation(a,ref);const r=currentReceipt(state,ref);requireValue(r.evaluatorId===a.actorId,'NOT_INDEPENDENT');return clone(r.projection);},
   readApproval(a,ref){requireValue(access().actorId===a.actorId,'NOT_AUTHORIZED');const state=read();const p=policy(state,a.actorId),ap=state.approvals[id(ref)];requireValue(ap&&ap.actorId===a.actorId&&ap.policyRevision===p.revision&&ap.expiresAt>now(store),'EXACT_OWNER_APPROVAL_REQUIRED');return clone(ap);},
   readApplication(a,ref){requireValue(access().actorId===a.actorId,'NOT_AUTHORIZED');const state=read(),record=state.applications[id(ref)];requireValue(record&&record.actorId===a.actorId,'ORIGINAL_APPLICATION_REVIEW_REQUIRED');policy(state,record.evaluatorId);const fresh=originalApplication(ref);requireValue(digest(fresh.projection)===digest(record.projection),'APPLICATION_ARTIFACT_CHANGED');return clone(record.projection);},
  },
 };
}
