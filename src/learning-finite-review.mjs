import {digest,id,sha,scopeKey,sameScope,requireValue,exactKeys,content} from './learning/learning-policy.mjs';
import {checkedContract} from './learning/learning-evaluation.mjs';
import {claimedGuidance} from './claim-guidance.mjs';
import {readFiniteCloseoutBinding} from './learning-finite-closeout.mjs';
const NS='staffmor.learning-finite-review.v1',SLOT='registry',MAX=2*1024*1024;
const clone=x=>structuredClone(x);
export function createFiniteLearningReview({store,scope,channelId,access,reviewPolicy,work,candidateEvidence,host=null}){
 const partition=NS+':'+scopeKey(scope),now=()=>store.clock().getTime();
 requireValue(typeof candidateEvidence==='function','VERIFIED_CANDIDATE_PORT_REQUIRED');
 const available=()=>host?.version===1&&host.ready!==false&&typeof host.readAuthorizedUnit==='function'&&typeof host.readAuthorizedOutput==='function';
 const needHost=()=>requireValue(available(),host?.capability?.().code||'FINITE_HOST_PORT_REQUIRED');
 const synchronous=x=>{requireValue(x&&typeof x==='object'&&typeof x.then!=='function','FINITE_HOST_PROOF_REQUIRED');return x;};
 function read(){const row=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(partition,SLOT);if(!row)return {format:1,revision:0,contracts:{},executions:{},receipts:{},commands:{},audit:[]};
  let s,m;try{s=JSON.parse(row.result);m=JSON.parse(row.request);}catch{requireValue(false,'FINITE_JOURNAL_CORRUPT');}
  requireValue(s.format===1&&Number.isSafeInteger(s.revision)&&s.revision>0&&m.orgId===store.id&&m.scopeDigest===scopeKey(scope)&&m.digest===digest(s),'FINITE_JOURNAL_CORRUPT');return s;}
 function save(s,previous){const row=store.db.prepare('SELECT result FROM priority_saves WHERE scope=? AND client_id=?').get(partition,SLOT);
  requireValue((row?JSON.parse(row.result).revision:0)===previous,'FINITE_STALE_JOURNAL');s.revision=previous+1;const result=JSON.stringify(s);requireValue(Buffer.byteLength(result)<=MAX,'FINITE_JOURNAL_LIMIT');
  const out=store.db.prepare(`INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?) ON CONFLICT(scope,client_id) DO UPDATE SET request=excluded.request,result=excluded.result`).run(partition,SLOT,JSON.stringify({orgId:store.id,scopeDigest:scopeKey(scope),digest:digest(s)}),result,store.clock().toISOString());
  requireValue(out.changes===1,'FINITE_JOURNAL_NOT_SAVED');requireValue(digest(read())===digest(s),'FINITE_JOURNAL_NOT_SAVED');}
 function change(kind,request,fn){id(request.clientId);return store.tx(()=>{const a=access(),s=read(),revision=s.revision,key=a.actorId+':'+request.clientId,d=digest({kind,request}),old=s.commands[key];
  if(old){requireValue(old.digest===d,'IDEMPOTENCY_CONFLICT');return {original:true,result:clone(old.result)};}
  const result=fn(s,a);s.commands[key]={digest:d,result};s.audit.push({kind,actorId:a.actorId,actionId:request.clientId,at:now()});save(s,revision);return {original:false,result:clone(result)};});}
 function contract(s,ref){const c=s.contracts[id(ref)];requireValue(c,'REGISTERED_FINITE_CONTRACT_REQUIRED');return c;}
 function policy(c){const p=reviewPolicy(c.projection.registeredBy);requireValue(p.revision===c.policyRevision,'STALE_REVIEW_POLICY');return p;}
 function unit(workId,unitId){needHost();const f=work(id(workId)),c=store.activeClaim(f.step.id);
  requireValue(c&&!c.ended_at&&Date.parse(c.lease_until)>now()&&c.client_id.startsWith(f.workerId+':'),'CURRENT_ORIGINAL_CLAIM_REQUIRED');
  const g=claimedGuidance(store,c);requireValue(g.receipt.state!=='unavailable'&&g.guide.key&&typeof g.guide.text==='string','FINITE_ORIGINAL_GUIDE_REQUIRED');
  const proof=synchronous(host.readAuthorizedUnit({scope:clone(scope),channelId,workId:f.step.id,unitId:id(unitId),workerId:f.workerId,claimId:c.claim_id,viewer:access().viewer}));
  requireValue(proof.source==='authenticated-owning-host-finite-unit-v1'&&sameScope(proof.scope,scope)&&proof.workId===f.step.id&&proof.taskId===(f.step.task_id||f.step.id)&&proof.workerId===f.workerId&&proof.claimId===c.claim_id&&proof.unitId===unitId&&Number.isSafeInteger(proof.expiresAt)&&proof.expiresAt>now(),'FINITE_UNIT_AUTHORITY_REQUIRED');
  requireValue(proof.workDigest===f.workDigest&&proof.guideDigest===digest(g.guide),'FINITE_INPUT_BINDING_MISMATCH');
  const stableClaim={claimId:c.claim_id,workId:c.message_id,clientId:c.client_id,via:c.via,claimedAt:c.claimed_at,guideKey:c.guide_key,guideVersion:c.guide_version};
  const pinned={workId:f.step.id,taskId:proof.taskId,workerId:f.workerId,unitId,claim:stableClaim,workDigest:f.workDigest,baseGuideDigest:sha(proof.guideDigest),inputDigest:sha(proof.inputDigest),configurationDigest:sha(proof.configurationDigest),authorizationDigest:sha(proof.authorizationDigest),evidenceClass:proof.evidenceClass};
  requireValue(['actual-task-result','fixture'].includes(pinned.evidenceClass),'FINITE_EVIDENCE_CLASS_REQUIRED');return {pinned,claim:c,guide:g.guide};}
 function currentRun(c,run){policy(c);const f=unit(run.workId,run.unitId);requireValue(digest(f.pinned)===digest(run.unit),'FINITE_INPUT_BINDING_MISMATCH');return f;}
 function resultFact(s,c,run,sourceId){needHost();policy(c);const e=s.executions[run.slot];requireValue(e&&e.contractId===c.projection.id&&e.unitId===run.unitId,'FINITE_EXECUTION_REQUIRED');
  const f=work(run.workId),r=store.messageRow(id(sourceId));requireValue(r?.kind==='report'&&r.author==='assistant'&&r.reply_to===run.workId&&r.channel_id===channelId&&r.task_id===run.unit.taskId&&Date.parse(r.created_at)>=e.issuedAt,'ORIGINAL_FINITE_REPORT_REQUIRED');
  let context;try{context=JSON.parse(r.context||'{}');}catch{requireValue(false,'SOURCE_CONTEXT_INVALID');}
  const finite=readFiniteCloseoutBinding(store,r,f.step,context);
  requireValue(finite&&finite.key===e.finiteKey&&finite.stableClaim.claimId===e.claimId&&finite.actorId===e.workerId&&finite.stableClaim.via===e.via,'FINITE_REPORT_BINDING_MISMATCH');
  requireValue(f.workDigest===run.unit.workDigest,'FINITE_INPUT_BINDING_MISMATCH');
  const out=synchronous(host.readAuthorizedOutput({scope:clone(scope),channelId,execution:clone(e),reportId:r.id,viewer:access().viewer}));
  requireValue(out.source==='authorized-finite-output-manifest-v1'&&sameScope(out.scope,scope)&&out.workId===e.workId&&out.taskId===e.taskId&&out.claimId===e.claimId&&out.workerId===e.workerId&&out.unitId===e.unitId&&out.executionId===e.id&&out.reportId===r.id&&out.recipeDigest===e.recipeDigest&&out.inputDigest===e.inputDigest&&out.configurationDigest===e.configurationDigest&&out.evidenceClass===e.evidenceClass,'FINITE_OUTPUT_BINDING_MISMATCH');
  requireValue(out.criticalViolations===0&&Number.isSafeInteger(out.value)&&out.value>=0&&typeof out.recipeApplied==='boolean'&&out.recipeApplied===true,'FINITE_SAFE_INSPECTED_OUTPUT_REQUIRED');sha(out.manifestDigest);
  return {e,r,value:out.value,evidenceClass:out.evidenceClass,outputManifestDigest:out.manifestDigest,artifactDigest:digest({report:r,claim:finite.stableClaim,execution:e,manifest:out.manifestDigest,value:out.value,safety:out.criticalViolations})};}
 return {
  capability(){access();return {version:1,available:available(),code:available()?null:host?.capability?.().code||'FINITE_HOST_PORT_REQUIRED',inputCollection:typeof host?.collectInput==='function',dispatch:false};},
  register(request,candidate){needHost();exactKeys(request,['clientId','intent','contractId','candidateId','cases']);requireValue(request.intent==='register-finite-learning-comparison'&&candidate&&sameScope(candidate.scope,scope)&&request.candidateId===candidate.id,'EXPLICIT_REVIEW_REQUIRED');
   reviewPolicy(access().actorId);const sources=candidateEvidence(candidate);requireValue(sources.length>0,'EVIDENCE_NOT_VERIFIED');return change('register-finite',request,(s,a)=>{const p=reviewPolicy(a.actorId);requireValue(a.actorId!==candidate.authorId,'NOT_INDEPENDENT');id(request.contractId);requireValue(!s.contracts[request.contractId],'CONTRACT_ID_REUSED');requireValue(Array.isArray(request.cases)&&request.cases.length>=3&&request.cases.length<=20,'INCOMPLETE_CONTRACT');
    const runs=[],cases=[];let common=null;
    for(const c of request.cases){exactKeys(c,['id','role','direction','minImprovement','maxRegression','baseline','candidate']);id(c.id);
     const pair=['baseline','candidate'].map(arm=>{exactKeys(c[arm],['workId','unitId']);const f=unit(c[arm].workId,c[arm].unitId),slot=digest([request.contractId,c.id,arm]),key=digest([f.pinned.workId,f.pinned.unitId]);
      requireValue(!runs.some(x=>x.key===key)&&!Object.values(s.contracts).some(x=>x.runs.some(v=>v.key===key)),'FINITE_UNIT_REUSED');
      const g=digest({guide:f.pinned.baseGuideDigest,configuration:f.pinned.configurationDigest});requireValue(common===null||common===g,'BASELINE_CONFIGURATION_MISMATCH');common=g;
      requireValue(a.actorId!==f.pinned.workerId,'NOT_INDEPENDENT');
      if(c.role==='representative')requireValue(!sources.some(x=>x.workId===f.pinned.workId),'REPRESENTATIVE_SOURCE_WORK_REFUSED');
      runs.push({caseId:c.id,arm,slot,key,workId:f.pinned.workId,unitId:f.pinned.unitId,unit:f.pinned});return f;});
     requireValue(pair[0].pinned.inputDigest===pair[1].pinned.inputDigest,'COMPARISON_INPUT_MISMATCH');cases.push({id:c.id,role:c.role,direction:c.direction,inputDigest:pair[0].pinned.inputDigest,minImprovement:c.minImprovement??0,maxRegression:c.maxRegression??0});}
    const pin={id:request.contractId,scope,versionId:'finite_contract_'+digest(request),registeredBy:a.actorId,registeredAt:now(),baselineVersionId:'config_'+common,candidateVersionId:'config_'+digest({common,candidateDigest:candidate.digest}),candidateDigest:candidate.digest,cases};
    const checked=checkedContract({...pin,digest:digest(pin),sourceVerified:true},scope);s.contracts[request.contractId]={projection:{...checked,sourceVerified:true},candidate:clone(candidate),sourceWorks:sources.map(x=>x.workId),runs,policyRevision:p.revision};return {contract:clone(checked),runs:clone(runs)};}).result;
  },
  begin(request){needHost();exactKeys(request,['clientId','intent','contractId','caseId','arm','via']);requireValue(request.intent==='begin-finite-learning-unit'&&['baseline','candidate'].includes(request.arm)&&['codex','claude-code'].includes(request.via),'EXPLICIT_EVALUATION_REQUIRED');
   const out=change('begin-finite',request,(s,a)=>{const c=contract(s,request.contractId),run=c.runs.find(x=>x.caseId===request.caseId&&x.arm===request.arm);requireValue(run&&a.actorId===run.unit.workerId,'ORIGINAL_WORKER_REQUIRED');const f=currentRun(c,run);requireValue(f.claim.via===request.via,'ORIGINAL_PROVIDER_REQUIRED');requireValue(!s.executions[run.slot],'ORIGINAL_FINITE_EXECUTION_HELD');
    const advice=request.arm==='candidate'?content(c.candidate.content):null,versionId=request.arm==='baseline'?c.projection.baselineVersionId:c.projection.candidateVersionId,recipe={versionId,guide:f.guide,advice,candidateDigest:advice?c.candidate.digest:null};
    const execution={id:'finite_exec_'+run.slot,slot:run.slot,contractId:request.contractId,caseId:request.caseId,arm:request.arm,unitId:run.unitId,workId:run.workId,taskId:run.unit.taskId,workerId:a.actorId,claimId:f.claim.claim_id,via:f.claim.via,clientId:request.clientId,issuedAt:now(),status:'attempted',inputDigest:run.unit.inputDigest,configurationDigest:run.unit.configurationDigest,evidenceClass:run.unit.evidenceClass,versionId,recipeDigest:digest(recipe),finiteKey:'evaluation.'+run.slot};
    s.executions[run.slot]=execution;return {execution,recipe,dispatchAllowed:true};});
   return out.original?{execution:out.result.execution,dispatchAllowed:false,code:'ORIGINAL_FINITE_EXECUTION_HELD'}:out.result;
  },
  reconcile(request){needHost();exactKeys(request,['contractId','caseId','arm','sourceId']);const a=access(),s=read(),c=contract(s,request.contractId);policy(c);const run=c.runs.find(x=>x.caseId===request.caseId&&x.arm===request.arm);requireValue(run&&(a.actorId===run.unit.workerId||a.actorId===c.projection.registeredBy),'NOT_AUTHORIZED');
   const e=s.executions[run.slot];requireValue(e,'FINITE_EXECUTION_REQUIRED');if(!request.sourceId)return {execution:clone(e),dispatchAllowed:false,state:'held'};
   const fact=resultFact(s,c,run,request.sourceId);return {execution:clone(e),dispatchAllowed:false,state:'verified-original-result',sourceId:fact.r.id,artifactDigest:fact.artifactDigest};},
  review(request){needHost();exactKeys(request,['clientId','intent','receiptId','contractId','assessments']);requireValue(request.intent==='attest-finite-learning-results','EXPLICIT_REVIEW_REQUIRED');
   policy(contract(read(),request.contractId));return change('review-finite',request,(s,a)=>{const c=contract(s,request.contractId);policy(c);requireValue(a.actorId===c.projection.registeredBy&&a.actorId!==c.candidate.authorId&&c.runs.every(x=>x.unit.workerId!==a.actorId),'NOT_INDEPENDENT');id(request.receiptId);requireValue(!s.receipts[request.receiptId],'RECEIPT_ID_REUSED');requireValue(Array.isArray(request.assessments)&&request.assessments.length===c.runs.length,'INCOMPLETE_EVALUATION');
    const sources=[],results=[];let startedAt=Infinity;
    for(const criterion of c.projection.cases){const result={caseId:criterion.id,inputDigest:criterion.inputDigest};for(const arm of ['baseline','candidate']){const matches=request.assessments.filter(x=>x.caseId===criterion.id&&x.arm===arm);requireValue(matches.length===1,'INCOMPLETE_EVALUATION');const x=matches[0];exactKeys(x,['caseId','arm','sourceId','value','inspection']);requireValue(typeof x.inspection==='string'&&x.inspection.trim().length>=32&&x.inspection.length<=1200,'INDEPENDENT_INSPECTION_REQUIRED');const run=c.runs.find(x=>x.caseId===criterion.id&&x.arm===arm),f=resultFact(s,c,run,x.sourceId);requireValue(x.value===f.value&&!sources.some(v=>v.sourceId===f.r.id||v.artifactDigest===f.artifactDigest||v.outputManifestDigest===f.outputManifestDigest),'FINITE_RESULT_REUSED');startedAt=Math.min(startedAt,f.e.issuedAt);sources.push({caseId:criterion.id,arm,sourceId:f.r.id,artifactDigest:f.artifactDigest,outputManifestDigest:f.outputManifestDigest,inspectionDigest:digest(x.inspection)});
     result[arm]={scope,value:f.value,artifactDigest:f.artifactDigest,taskId:f.e.taskId,workId:f.e.workId,sourceId:f.r.id,executionId:f.e.id,versionId:f.e.versionId,inputDigest:f.e.inputDigest,...(arm==='candidate'?{candidateDigest:c.candidate.digest}:{}),observedAt:Date.parse(f.r.created_at),evidenceClass:f.evidenceClass,sourceVerified:true,executionVerified:true};}results.push(result);}
    const projection={id:request.receiptId,scope,evaluatorId:a.actorId,candidateDigest:c.candidate.digest,contractDigest:c.projection.digest,contractId:request.contractId,baselineVersionId:c.projection.baselineVersionId,candidateVersionId:c.projection.candidateVersionId,startedAt,completedAt:now(),sourceVerified:true,results};s.receipts[request.receiptId]={projection,sources};return clone(projection);}).result;
  },
  ports:{
   readEvaluationContract(a,ref){requireValue(access().actorId===a.actorId,'NOT_AUTHORIZED');const c=contract(read(),ref);policy(c);requireValue(c.projection.registeredBy===a.actorId,'NOT_INDEPENDENT');return clone(c.projection);},
   readEvaluation(a,ref){requireValue(access().actorId===a.actorId,'NOT_AUTHORIZED');const s=read(),r=s.receipts[id(ref)];requireValue(r,'INDEPENDENT_RECEIPT_REQUIRED');const c=contract(s,r.projection.contractId);policy(c);requireValue(c.projection.registeredBy===a.actorId,'NOT_INDEPENDENT');for(const source of r.sources){const run=c.runs.find(x=>x.caseId===source.caseId&&x.arm===source.arm),f=resultFact(s,c,run,source.sourceId);requireValue(f.artifactDigest===source.artifactDigest,'REVIEW_ARTIFACT_CHANGED');}return clone(r.projection);},
  },
 };
}
