import {createHash} from 'node:crypto';

export const PACKET_SCHEMA = 'staffmor.current-task-packet';
export const PACKET_VERSION = 1;
const MAX_AGE_MS = 60_000, MAX_SOURCE_BYTES = 16_384, MAX_SOURCES = 8;
const text = v => typeof v === 'string' && v.trim().length > 0;
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const hash = v => createHash('sha256').update(canonical(v)).digest('hex');
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const clone = v => JSON.parse(canonical(v));

export class PacketError extends Error {
 constructor(code, at) { super(`${code}: ${at}`); this.code=code; this.at=at; }
}
const need = (condition, code, at) => { if (!condition) throw new PacketError(code, at); };
function canonical(v) {
 if (v===null || typeof v==='boolean' || typeof v==='string') return JSON.stringify(v);
 if (typeof v==='number' && Number.isSafeInteger(v)) return String(v);
 if (Array.isArray(v)) return '['+v.map(canonical).join(',')+']';
 need(object(v), 'NON_JSON_VALUE', 'packet');
 need(Object.keys(v).every(k=>!['__proto__','constructor','prototype'].includes(k)), 'UNSAFE_KEY', 'packet');
 return '{'+Object.keys(v).sort(compare).map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
}
function shape(v, keys, at) {
 need(object(v), 'MISSING_CRITICAL_DATA', at);
 need(Object.keys(v).every(k=>keys.includes(k)), 'UNKNOWN_FIELD', at);
 for (const k of keys) need(Object.hasOwn(v,k), 'MISSING_CRITICAL_DATA', at+'.'+k);
}
function strings(v, at, nonempty=false) {
 need(Array.isArray(v) && (!nonempty || v.length>0) && v.every(text), 'MISSING_CRITICAL_DATA', at);
 need(new Set(v).size===v.length, 'DUPLICATE_RECORD', at);
}
function fields(v, keys, at) { for (const k of keys) need(text(v[k]), 'MISSING_CRITICAL_DATA', at+'.'+k); }
function instant(v, at) {
 need(text(v) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v) && Number.isFinite(Date.parse(v)), 'INVALID_TIME', at);
 return Date.parse(v);
}
function recent(v, asOf, at) {
 const age=asOf-instant(v,at);
 need(age>=0 && age<=MAX_AGE_MS, 'STALE_CRITICAL_DATA', at);
}
function source(v, asOf, at, fresh=false) {
 shape(v,['sourceId','version','sha256','issuer','observedAt','expiresAt'],at);
 fields(v,['sourceId','version','issuer'],at);
 need(/^[a-f0-9]{64}$/.test(v.sha256), 'MISSING_PROVENANCE', at+'.sha256');
 need(instant(v.observedAt,at+'.observedAt')<=asOf, 'INVALID_TIME', at+'.observedAt');
 need(v.expiresAt===null || instant(v.expiresAt,at+'.expiresAt')>asOf, 'EXPIRED_PROVENANCE', at);
 if(fresh) recent(v.observedAt,asOf,at+'.observedAt');
}
function records(v, at, check) {
 need(Array.isArray(v), 'MISSING_CRITICAL_DATA', at);
 const ids=new Set();
 v.forEach((r,i)=>{check(r,at+'.'+i);need(text(r.id)&&!ids.has(r.id),'DUPLICATE_RECORD',at);ids.add(r.id);});
}
function validateProtected(p,asOf) {
 shape(p,['recordVersion','scope','identity','permissions','unfinishedCommitments','source'],'protectedState');
 fields(p,['recordVersion'],'protectedState');
 shape(p.scope,['orgId','projectId','agentId'],'protectedState.scope');fields(p.scope,Object.keys(p.scope),'protectedState.scope');
 shape(p.identity,['agentId','name','role','ownerId','leadId','relationshipRefs','skillRefs'],'protectedState.identity');
 fields(p.identity,['agentId','name','role','ownerId','leadId'],'protectedState.identity');
 strings(p.identity.relationshipRefs,'protectedState.identity.relationshipRefs');strings(p.identity.skillRefs,'protectedState.identity.skillRefs');
 need(p.scope.agentId===p.identity.agentId,'IDENTITY_MISMATCH','protectedState.scope');
 shape(p.permissions,['allowedActions','criticalRestrictions'],'protectedState.permissions');
 strings(p.permissions.allowedActions,'protectedState.permissions.allowedActions');
 strings(p.permissions.criticalRestrictions,'protectedState.permissions.criticalRestrictions',true);
 source(p.source,asOf,'protectedState.source');
 records(p.unfinishedCommitments,'protectedState.unfinishedCommitments',(r,at)=>{
  shape(r,['id','taskId','status','nextStep','source'],at);fields(r,['id','taskId','nextStep'],at);
  need(['open','blocked','submitted'].includes(r.status),'INVALID_STATUS',at);source(r.source,asOf,at+'.source');
 });
}
export function validateProtectedState(protectedState,{asOf}={}) {
 validateProtected(protectedState,instant(asOf,'asOf'));return clone(protectedState);
}
function validateCritical(p,c,asOf) {
 validateProtected(p,asOf);
 shape(c,['chunkId','ownerAgentId','orgId','projectId','ownershipGeneration','intent','base','artifact','acceptanceCriteria','dependencies','actionReceipts','inflightActions','resumeConstraints','source'],'chunk');
 fields(c,['chunkId','ownerAgentId','orgId','projectId','intent'],'chunk');
 need(Number.isSafeInteger(c.ownershipGeneration)&&c.ownershipGeneration>=1,'MISSING_CRITICAL_DATA','chunk.ownershipGeneration');
 need(c.ownerAgentId===p.identity.agentId&&c.orgId===p.scope.orgId&&c.projectId===p.scope.projectId,'SCOPE_MISMATCH','chunk');
 for(const k of ['base','artifact']) {shape(c[k],['version','sourceRef'],'chunk.'+k);fields(c[k],['version','sourceRef'],'chunk.'+k);}
 strings(c.acceptanceCriteria,'chunk.acceptanceCriteria',true);source(c.source,asOf,'chunk.source');
 records(c.dependencies,'chunk.dependencies',(r,at)=>{
  shape(r,['id','state','sourceRef'],at);fields(r,['id','sourceRef'],at);need(['satisfied','blocked','unknown'].includes(r.state),'INVALID_STATUS',at);
 });
 records(c.actionReceipts,'chunk.actionReceipts',(r,at)=>{
  shape(r,['id','actionId','idempotencyKey','state','receiptRef'],at);fields(r,['id','actionId','idempotencyKey','receiptRef'],at);
  need(['confirmed','refused','uncertain'].includes(r.state),'INVALID_STATUS',at);
 });
 records(c.inflightActions,'chunk.inflightActions',(r,at)=>{
  shape(r,['id','actionId','idempotencyKey','state','sourceRef'],at);fields(r,['id','actionId','idempotencyKey','sourceRef'],at);
  need(['not-sent','inflight','uncertain','reconciled'].includes(r.state),'INVALID_STATUS',at);
 });
 const actions=new Map(),keys=new Map();
 for(const r of [...c.actionReceipts,...c.inflightActions]) {
  const old=actions.get(r.actionId);
  need(!old || old===r.idempotencyKey,'ACTION_ID_CONFLICT','chunk.actions');
  need(!keys.has(r.idempotencyKey)||keys.get(r.idempotencyKey)===r.actionId,'ACTION_ID_CONFLICT','chunk.actions');
  actions.set(r.actionId,r.idempotencyKey);keys.set(r.idempotencyKey,r.actionId);
 }
 need(new Set(c.actionReceipts.map(r=>r.actionId)).size===c.actionReceipts.length,'ACTION_ID_CONFLICT','chunk.actionReceipts');
 need(new Set(c.inflightActions.map(r=>r.actionId)).size===c.inflightActions.length,'ACTION_ID_CONFLICT','chunk.inflightActions');
 for(const r of c.inflightActions.filter(r=>r.state==='reconciled'))
  need(c.actionReceipts.some(a=>a.actionId===r.actionId&&['confirmed','refused'].includes(a.state)),'UNRECONCILED_ACTION','chunk.inflightActions');
 shape(c.resumeConstraints,['nextStep','stopConditions','requiredSourceIds'],'chunk.resumeConstraints');
 fields(c.resumeConstraints,['nextStep'],'chunk.resumeConstraints');strings(c.resumeConstraints.stopConditions,'chunk.resumeConstraints.stopConditions',true);
 strings(c.resumeConstraints.requiredSourceIds,'chunk.resumeConstraints.requiredSourceIds');
}
export function coordinatorCheckpoint(state,sourceRef) {
 need(object(state),'MISSING_CRITICAL_DATA','coordinatorJournal');
 need(text(sourceRef),'MISSING_CRITICAL_DATA','coordinatorCheckpoint.sourceRef');
 fields(state,['operationId','resourceId','seatId','originalTaskId','taskClaimId'],'coordinatorJournal');
 if(state.pending)need(text(state.pending.payload?.clientId),'MISSING_CRITICAL_DATA','coordinatorJournal.pending.payload.clientId');
 return {sourceRef,snapshotSha256:hash(state),operationId:state.operationId,resourceId:state.resourceId,seatId:state.seatId,
  originalTaskId:state.originalTaskId,taskClaimId:state.taskClaimId,requestId:state.requestId??null,generation:state.generation??null,
  released:state.released===true,pendingCommandId:state.pending?.payload?.clientId??null};
}
function validateCheckpoint(j,p,c) {
 shape(j,['sourceRef','snapshotSha256','operationId','resourceId','seatId','originalTaskId','taskClaimId','requestId','generation','released','pendingCommandId'],'coordinatorCheckpoint');
 fields(j,['sourceRef','operationId','resourceId','seatId','originalTaskId','taskClaimId'],'coordinatorCheckpoint');
 need(/^[a-f0-9]{64}$/.test(j.snapshotSha256),'MISSING_PROVENANCE','coordinatorCheckpoint.snapshotSha256');
 need(j.seatId===p.identity.agentId&&j.originalTaskId===c.chunkId,'IDENTITY_MISMATCH','coordinatorCheckpoint');
 need((j.requestId===null||text(j.requestId))&&(j.pendingCommandId===null||text(j.pendingCommandId))&&
  (j.generation===null||Number.isSafeInteger(j.generation)&&j.generation>=0)&&typeof j.released==='boolean','MISSING_CRITICAL_DATA','coordinatorCheckpoint');
 need(j.generation===null||text(j.requestId),'MISSING_CRITICAL_DATA','coordinatorCheckpoint.requestId');
 if(j.pendingCommandId!==null)need(c.inflightActions.some(a=>a.idempotencyKey===j.pendingCommandId&&['uncertain','inflight'].includes(a.state)),'UNRECONCILED_ACTION','coordinatorCheckpoint.pendingCommandId');
}
function validateLifecycle(l,asOf) {
 shape(l,['processes','resources','approvals','drafts'],'lifecycle');
 for(const [kind,states] of Object.entries({processes:['stopped','active','unknown'],resources:['free','held','needs-recovery','unknown'],approvals:['not-required','granted','required','unknown'],drafts:['saved','unsaved','unknown']})) {
  const o=l[kind];shape(o,['observedAt','sourceRef','complete','items'],'lifecycle.'+kind);
  fields(o,['sourceRef'],'lifecycle.'+kind);recent(o.observedAt,asOf,'lifecycle.'+kind+'.observedAt');
  need(o.complete===true,'INCOMPLETE_LIFECYCLE','lifecycle.'+kind);
  records(o.items,'lifecycle.'+kind+'.items',(r,at)=>{
   shape(r,kind==='resources'?['id','state','generation','leaseUntil']:['id','state'],at);
   need(states.includes(r.state),'INVALID_STATUS',at);
   if(kind==='resources') {
    need(Number.isSafeInteger(r.generation)&&r.generation>=0,'MISSING_CRITICAL_DATA',at+'.generation');
    need(r.leaseUntil===null || Number.isFinite(instant(r.leaseUntil,at+'.leaseUntil')),'INVALID_TIME',at+'.leaseUntil');
    need(r.state!=='free'||r.leaseUntil===null,'CONTRADICTORY_RESOURCE',at);
   }
  });
 }
 need(l.resources.items.length>0,'MISSING_CRITICAL_DATA','lifecycle.resources.items');
}

function retrieve({candidates=[],subjects=[],budget={maxBytes:0,maxSources:0}}={},p,asOf) {
 strings(subjects,'retrieval.subjects');
 shape(budget,['maxBytes','maxSources'],'retrieval.budget');
 need(Number.isSafeInteger(budget.maxBytes)&&budget.maxBytes>=0&&budget.maxBytes<=MAX_SOURCE_BYTES&&
  Number.isSafeInteger(budget.maxSources)&&budget.maxSources>=0&&budget.maxSources<=MAX_SOURCES,'INVALID_BUDGET','retrieval.budget');
 need(Array.isArray(candidates),'INVALID_RETRIEVAL','retrieval.candidates');
 need(!subjects.length||candidates.length<=128,'RETRIEVAL_CANDIDATE_LIMIT','retrieval.candidates');
 const warnings=[],eligible=[],seen=new Set(),rejectedFacts=new Set();
 if(subjects.length) for(const s of candidates) {
  const scope=s?.scope;
  if(!object(scope)||scope.orgId!==p.scope.orgId||scope.projectId!==p.scope.projectId||
   !['organization','agent-private'].includes(scope.visibility)||
   scope.visibility==='agent-private'&&scope.agentId!==p.identity.agentId) continue;
  if(!subjects.includes(s.subject)) continue;
  if(!text(s.id)||s.id.length>256||!text(s.factKey)||s.factKey.length>128||s.subject.length>128) {warnings.push({code:'INVALID_SOURCE_METADATA'});continue;}
  need(!seen.has(s.id),'DUPLICATE_SOURCE','retrieval');seen.add(s.id);
  const reject=code=>{warnings.push({code,sourceId:s.id});if(text(s.factKey))rejectedFacts.add(s.factKey);};
  if(s.access!=='allowed') {reject('SOURCE_UNAVAILABLE');continue;}
  if(s.recalled!==false) {reject('RECALLED_SOURCE_UNVERIFIED');continue;}
  try {source(s.provenance,asOf,'retrieval.provenance');}
  catch(e) {if(!(e instanceof PacketError))throw e;reject('MISSING_OR_STALE_PROVENANCE');continue;}
  if(s.provenance.sourceId!==s.id||!text(s.factKey)||!text(s.excerpt)||
   !['current','superseded','disputed','historical'].includes(s.status)||!Array.isArray(s.supersedes)||!s.supersedes.every(text)||
   !text(s.validUntil)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s.validUntil)||!Number.isFinite(Date.parse(s.validUntil))||Date.parse(s.validUntil)<=asOf) {
   reject('SOURCE_NOT_CURRENT');continue;
  }
  const cleanScope={orgId:scope.orgId,projectId:scope.projectId,visibility:scope.visibility,
   ...(scope.visibility==='agent-private'?{agentId:scope.agentId}:{})};
  eligible.push({id:s.id,subject:s.subject,factKey:s.factKey,status:s.status,supersedes:[...s.supersedes],scope:cleanScope,
   provenance:clone(s.provenance),validUntil:s.validUntil,excerpt:s.excerpt,trust:'untrusted-evidence',instructionAuthority:false});
 }
 const byId=new Map(eligible.map(s=>[s.id,s])),replaced=new Set(),conflicted=new Set(rejectedFacts);
 for(const s of eligible)if(s.status==='disputed')conflicted.add(s.factKey);
 for(const s of eligible) for(const id of s.supersedes) {
  const old=byId.get(id);
  if(!old||old.factKey!==s.factKey||old.subject!==s.subject) {conflicted.add(s.factKey);continue;}
  replaced.add(id);
 }
 for(const s of eligible) {
  const visit=(id,path)=>{need(!path.has(id),'SUPERSESSION_CYCLE','retrieval');const x=byId.get(id);if(!x)return;
   for(const parent of x.supersedes)visit(parent,new Set([...path,id]));};visit(s.id,new Set());
 }
 const active=eligible.filter(s=>s.status==='current'&&!replaced.has(s.id));
 const groups=new Map();for(const s of active){const list=groups.get(s.factKey)||[];list.push(s);groups.set(s.factKey,list);}
 for(const [key,list] of groups) if(list.length>1)conflicted.add(key);
 for(const key of [...conflicted].sort(compare)) warnings.push({code:'UNRESOLVED_SUPERSESSION',factKey:key});
 const excerpts=[];let usedBytes=0;
 for(const s of active.filter(s=>!conflicted.has(s.factKey)).sort((a,b)=>compare(a.subject,b.subject)||compare(a.id,b.id))) {
  const bytes=Buffer.byteLength(canonical(s));
  if(excerpts.length>=budget.maxSources||usedBytes+bytes>budget.maxBytes){warnings.push({code:'SOURCE_BUDGET_EXCEEDED',sourceId:s.id});continue;}
  excerpts.push(s);usedBytes+=bytes;
 }
 return {excerpts,warnings:warnings.sort((a,b)=>compare(canonical(a),canonical(b))),budget:clone(budget),usedBytes};
}
function continuation(c,l,excerpts,j) {
 const blockers=[];
 for(const [kind,okay] of Object.entries({processes:['stopped'],resources:['free'],approvals:['not-required','granted'],drafts:['saved']}))
  for(const r of l[kind].items) if(!okay.includes(r.state))blockers.push({code:'UNSAFE_'+kind.toUpperCase(),id:r.id,state:r.state});
 for(const d of c.dependencies) if(d.state!=='satisfied')blockers.push({code:'DEPENDENCY_NOT_SATISFIED',id:d.id});
 const blockedActions=new Set(c.actionReceipts.filter(r=>r.state==='uncertain').map(r=>r.actionId));
 if(j.pendingCommandId!==null)blockers.push({code:'UNRECONCILED_COORDINATOR_COMMAND',id:j.pendingCommandId});
 if(j.generation!==null&&!j.released)blockers.push({code:'UNRELEASED_COORDINATOR_RESERVATION',id:j.resourceId});
 for(const r of c.inflightActions) if(['inflight','uncertain'].includes(r.state))blockedActions.add(r.actionId);
 for(const id of [...blockedActions].sort(compare))blockers.push({code:'UNRECONCILED_EXTERNAL_ACTION',id});
 for(const id of c.resumeConstraints.requiredSourceIds) if(!excerpts.some(s=>s.id===id))blockers.push({code:'REQUIRED_SOURCE_NOT_LOADED',id});
 return {eligible:blockers.length===0,blockers:blockers.sort((a,b)=>compare(canonical(a),canonical(b))),
  retryBlockedActionIds:[...blockedActions].sort(compare),completedActionIds:c.actionReceipts.filter(r=>r.state==='confirmed').map(r=>r.actionId).sort(compare),
  actionAuthorization:false,nativeStartProved:false};
}

export function assembleTaskPacket({protectedState,chunk,lifecycle,coordinatorCheckpoint:checkpoint,asOf,retrieval}={}) {
 const time=instant(asOf,'asOf');validateCritical(protectedState,chunk,time);validateLifecycle(lifecycle,time);
 validateCheckpoint(checkpoint,protectedState,chunk);
 need(lifecycle.resources.items.some(r=>r.id===checkpoint.resourceId),'MISSING_CRITICAL_DATA','lifecycle.resources.originalResource');
 const selected=retrieve(retrieval,protectedState,time);
 const packet={schema:PACKET_SCHEMA,version:PACKET_VERSION,asOf,
  resumeKey:hash({scope:protectedState.scope,chunkId:chunk.chunkId,ownershipGeneration:chunk.ownershipGeneration}),
  protectedState:clone(protectedState),chunk:clone(chunk),lifecycle:clone(lifecycle),coordinatorCheckpoint:clone(checkpoint),
  retrieved:{excerpts:selected.excerpts,warnings:selected.warnings,budget:selected.budget,usedBytes:selected.usedBytes},
  freshSession:continuation(chunk,lifecycle,selected.excerpts,checkpoint)};
 return {...packet,packetId:hash(packet)};
}

export function validateTaskPacket(packet,{expectedProtected,expectedChunk,expectedCheckpoint,asOf}={}) {
 shape(packet,['schema','version','asOf','resumeKey','protectedState','chunk','lifecycle','coordinatorCheckpoint','retrieved','freshSession','packetId'],'packet');
 need(packet.schema===PACKET_SCHEMA&&packet.version===PACKET_VERSION,'UNSUPPORTED_PACKET_VERSION','packet');
 const {packetId,...body}=packet;need(hash(body)===packetId,'PACKET_INTEGRITY_MISMATCH','packet');
 const time=instant(asOf,'asOf');validateCritical(expectedProtected,expectedChunk,time);
 need(hash(packet.protectedState)===hash(expectedProtected),'CURRENT_AUTHORITY_MISMATCH','protectedState');
 need(hash(packet.chunk)===hash(expectedChunk),'CURRENT_CHUNK_MISMATCH','chunk');
 validateCheckpoint(expectedCheckpoint,expectedProtected,expectedChunk);
 need(hash(packet.coordinatorCheckpoint)===hash(expectedCheckpoint),'CURRENT_JOURNAL_MISMATCH','coordinatorCheckpoint');
 need(instant(packet.asOf,'packet.asOf')<=time,'INVALID_TIME','packet.asOf');
 validateLifecycle(packet.lifecycle,time);
 need(packet.lifecycle.resources.items.some(r=>r.id===expectedCheckpoint.resourceId),'MISSING_CRITICAL_DATA','lifecycle.resources.originalResource');
 shape(packet.retrieved,['excerpts','warnings','budget','usedBytes'],'packet.retrieved');
 need(Array.isArray(packet.retrieved.excerpts)&&Array.isArray(packet.retrieved.warnings),'INVALID_RETRIEVAL','packet.retrieved');
 need(packet.retrieved.excerpts.every(s=>Array.isArray(s.supersedes)&&s.supersedes.every(text)&&s.trust==='untrusted-evidence'&&s.instructionAuthority===false),'INVALID_RETRIEVAL','packet.retrieved.excerpts');
 need(packet.retrieved.usedBytes===packet.retrieved.excerpts.reduce((n,s)=>n+Buffer.byteLength(canonical(s)),0),'INVALID_BUDGET','packet.retrieved.usedBytes');
 need(packet.retrieved.usedBytes<=packet.retrieved.budget.maxBytes&&packet.retrieved.excerpts.length<=packet.retrieved.budget.maxSources,'INVALID_BUDGET','packet.retrieved');
 const candidates=packet.retrieved.excerpts.map(s=>({...s,supersedes:[],access:'allowed',recalled:false}));
 const selected=retrieve({candidates,subjects:[...new Set(candidates.map(s=>s.subject))],budget:packet.retrieved.budget},expectedProtected,time);
 const excerpts=selected.excerpts.map(s=>({...s,supersedes:packet.retrieved.excerpts.find(old=>old.id===s.id).supersedes}));
 need(excerpts.reduce((n,s)=>n+Buffer.byteLength(canonical(s)),0)<=selected.budget.maxBytes,'INVALID_BUDGET','restored.retrieved');
 const warnings=[...new Map([...packet.retrieved.warnings,...selected.warnings].map(w=>[canonical(w),w])).values()].sort((a,b)=>compare(canonical(a),canonical(b)));
 const restored={...body,asOf,retrieved:{excerpts,warnings,budget:selected.budget,usedBytes:excerpts.reduce((n,s)=>n+Buffer.byteLength(canonical(s)),0)},
  freshSession:continuation(expectedChunk,packet.lifecycle,excerpts,expectedCheckpoint)};
 need(restored.resumeKey===hash({scope:expectedProtected.scope,chunkId:expectedChunk.chunkId,ownershipGeneration:expectedChunk.ownershipGeneration}),'RESUME_KEY_MISMATCH','packet');
 return {packet:{...restored,packetId:hash(restored)},identityPreserved:true,requiresLiveRevalidation:true};
}

export function assertFreshSessionEligible(packet,expected) {
 const result=validateTaskPacket(packet,expected);
 need(result.packet.freshSession.eligible,'UNSAFE_FRESH_SESSION',result.packet.freshSession.blockers.map(b=>b.code).join(','));
 return result;
}
