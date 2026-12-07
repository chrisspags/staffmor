import {readRegistry,updateRegistry} from './owned-registry.mjs';
import {validateProtectedState} from './current-task-packet.mjs';
import {focusedContextReader} from './focused-context-reader.mjs';
import {contextDigest,ownedAuthority} from '../src/owned-context-authority.mjs';
const refuse=(code,text)=>Object.assign(new Error(text),{code});
const validKey=id=>typeof id==='string'&&id.length>0&&id.length<=200&&!['__proto__','prototype','constructor'].includes(id);
function entry(reg,seat,threadId=null){const s=reg.sessions[seat];if(!s||!s.name||s.stop||threadId&&s.threadId!==threadId)throw refuse('OWNED_SESSION_REVOKED','Use the original current registered owned session.');return s;}
function journal(s){
 const j=s.contextJournal,object=x=>x&&typeof x==='object'&&!Array.isArray(x),hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 if(!j||j.version!==1||j.threadId!==s.threadId||typeof j.orgId!=='string'||!j.orgId.startsWith('org_')||!Number.isSafeInteger(j.generation)||j.generation<1||j.continuationEnabled!==false||!object(j.effects)||!object(j.drafts))throw refuse('OWNED_JOURNAL_UNAVAILABLE','The owning operator has not initialized this original journal, or it is incomplete.');
 for(const [id,e] of Object.entries(j.effects))if(!validKey(id)||!object(e)||e.actionId!==id||e.threadId!==j.threadId||!Number.isSafeInteger(e.generation)||e.generation<1||e.generation>j.generation||!hash(e.digest)||!hash(e.authorityVersion)||!hash(e.inputTextDigest)||typeof e.hasImages!=='boolean'||!['inflight','uncertain','confirmed','refused'].includes(e.state)||!Number.isFinite(Date.parse(e.startedAt)))throw refuse('OWNED_JOURNAL_INCOMPLETE','An original effect receipt is incomplete; reconcile it before admission.');
 for(const [id,d] of Object.entries(j.drafts))if(!validKey(id)||!object(d)||d.id!==id||d.state!=='unsaved'||!hash(d.bodyDigest))throw refuse('OWNED_JOURNAL_INCOMPLETE','An original draft observation is incomplete.');
 return j;
}
function boundJournal(s,store){const j=journal(s);if(j.orgId!==store.id)throw refuse('OWNED_ORG_MISMATCH','Use the journal original organization.');return j;}
export function initializeOwnedJournal(file,seat,store){return updateRegistry(file,reg=>{const s=entry(reg,seat);if(reg.creations?.[seat])throw refuse('OWNED_CREATION_UNRECONCILED','Reconcile the original session-creation effect before binding context metadata.');ownedAuthority(store,seat,s);if(s.contextJournal)return structuredClone(boundJournal(s,store));s.contextJournal={version:1,orgId:store.id,threadId:s.threadId,generation:1,continuationEnabled:false,effects:{},drafts:{}};return structuredClone(s.contextJournal);});}
export function invalidateOwnedJournal(s){if(s.contextJournal){journal(s).generation++;s.contextJournal.revoked=true;}}
export class OwnedContextRuntime {
 constructor({registry,store}){if(!registry||!store?.db)throw new Error('Bind the existing registry and actual OrgStore.');this.registry=registry;this.store=store;}
 async protectedPacket(seat,{binding,workId=null,requests=[],receiptIds=[]}={}) {
  const registry=readRegistry(this.registry);
  if(registry.creations?.[seat])throw Object.assign(refuse('OWNED_CREATION_UNRECONCILED','Preserve the original uncertain session-creation receipt.'),{status:409});
  const before=entry(registry,seat);
  if(!binding||binding.threadId!==before.threadId||binding.cwd!==before.cwd||binding.name!==before.name)throw Object.assign(refuse('OWNED_BINDING_MISMATCH','The saved owning-host binding does not match this original session.'),{status:409});
  const authority=ownedAuthority(this.store,seat,before),viewer=seat==='staffmor'?{staffmor:true}:{seatId:seat};
  if(!Array.isArray(requests)||requests.some(r=>!r||!authority.record.permissions.channels.includes(r.channelId)))throw Object.assign(refuse('SOURCE_SCOPE_REFUSED','Every original reference must be currently visible before retrieval.'),{status:403});
  const reader=focusedContextReader({orgId:this.store.id,seatId:seat,channelIds:[...new Set(requests.map(r=>r.channelId))],get:async p=>{
   const match=/^\/api\/orgs\/([^/]+)\/channels\/([^/]+)\/messages\?around=([^&]+)&limit=1$/.exec(p);
   if(!match||match[1]!==this.store.id||!this.store.visible(viewer,this.store.channel(match[2])))throw Object.assign(refuse('SOURCE_SCOPE_REFUSED','Use a currently visible original source.'),{status:403});
   return this.store.messages(match[2],{around:match[3],limit:1});
  }});
  if(workId&&!authority.record.commitments.some(c=>c.taskId===workId))throw Object.assign(refuse('ORIGINAL_WORK_REQUIRED','Choose your own unfinished original work; no assignment is created.'),{status:403});
  const sources=await reader.originals(requests),selected=[],withheld=[];let usedBytes=0;
  for(const source of sources){const size=Buffer.byteLength(JSON.stringify(source));if(usedBytes+size>16384)withheld.push({sourceId:source.sourceId,version:source.version,code:'SOURCE_EXCEEDS_BUDGET'});else{selected.push(source);usedBytes+=size;}}
  const current=entry(readRegistry(this.registry),seat),fresh=ownedAuthority(this.store,seat,current);
  if(contextDigest(before)!==contextDigest(current)||authority.version!==fresh.version)throw Object.assign(refuse('OWNED_CONTEXT_CHANGED','Current authority or the original session changed during this read; read again.'),{status:409});
  const assembledAt=this.store.clock().toISOString(),protectedState=validateProtectedState(fresh.protectedState,{asOf:assembledAt});
  const original=workId?this.store.db.prepare('SELECT id,channel_id,kind,text,context,created_at FROM messages WHERE id=?').get(workId):null;
  if(!Array.isArray(receiptIds)||receiptIds.length>8||receiptIds.some(id=>!validKey(id))||new Set(receiptIds).size!==receiptIds.length)throw Object.assign(refuse('ORIGINAL_RECEIPT_REQUIRED','Request at most eight unique original receipt IDs.'),{status:400});
  const originalJournal=current.contextJournal?boundJournal(current,this.store):null;
  if(receiptIds.some(id=>!originalJournal?.effects[id]))throw Object.assign(refuse('ORIGINAL_RECEIPT_UNAVAILABLE','The requested original receipt is not in this session.'),{status:404});
  const journal=originalJournal?{version:originalJournal.version,orgId:originalJournal.orgId,threadId:originalJournal.threadId,generation:originalJournal.generation,continuationEnabled:false,
   unreconciledEffects:Object.values(originalJournal.effects).filter(e=>['inflight','uncertain'].includes(e.state)),drafts:originalJournal.drafts,
   receiptIndex:{count:Object.keys(originalJournal.effects).length,version:contextDigest(originalJournal.effects),sourceId:'owned-journal:'+this.store.id+':'+seat},historyRetained:true}:null;
  const effectReceipts=receiptIds.map(id=>structuredClone(originalJournal.effects[id]));
  const packet={schema:'staffmor.owned-protected-packet',version:1,mode:'read-only',assembledAt,orgId:this.store.id,agentId:seat,originalThreadId:current.threadId,
   protectedState,profile:structuredClone(fresh.record.profile),authorityVersion:fresh.version,
   currentChunk:original?{originalWorkId:original.id,channelId:original.channel_id,originalText:original.text,version:contextDigest(original),trust:'untrusted-evidence',instructionAuthority:false}:null,
   originalJournal:journal,effectReceipts,sourceEvidence:{sources:selected,withheld,usedBytes,maxBytes:16384},
   continuation:{enabled:false,eligible:false,actionAuthorization:false,fileOrPublishFenced:false,blockers:['CONTEXT_REPLACEMENT_DISABLED','PROVIDER_PROCESS_CENSUS_UNAVAILABLE',...(journal?[]:['OWNED_JOURNAL_NOT_INITIALIZED'])]},
   completeness:{currentOwnedOrgRecords:true,externalNativeObligations:false,fullNativePersonality:false,providerLifecycle:false},
   preservation:{originalIdentity:true,historyWrite:false,profileWrite:false,journalWrite:false,generationWrite:false},
   fallback:'Keep the original conversation and current chunk. Retrieve exact sources as needed; no summary or reference grants an action.'};
  return {...packet,packetId:contextDigest(packet)};
 }
 authority(seat,threadId=null){const s=entry(readRegistry(this.registry),seat,threadId);boundJournal(s,this.store);return ownedAuthority(this.store,seat,s);}
 admit({seat,threadId,generation,authorityVersion,actionId,payload}){
  if(!validKey(actionId))throw refuse('OWNED_ACTION_ID','Retain one original provider-input ID.');
  if(!payload||typeof payload.text!=='string'||payload.clientUserMessageId!==actionId||(payload.images!=null&&!Array.isArray(payload.images)))throw refuse('OWNED_INPUT_INCOMPLETE','Use the exact original provider input and ID.');
  return updateRegistry(this.registry,reg=>{
   const s=entry(reg,seat,threadId),j=boundJournal(s,this.store),a=ownedAuthority(this.store,seat,s);
   if(j.revoked||generation!==j.generation)throw refuse('OWNED_STALE_GENERATION','The original owned writer generation is no longer current.');
   if(authorityVersion!==a.version)throw refuse('OWNED_STALE_AUTHORITY','Current authority supersedes the original snapshot or approval.');
   const digest=contextDigest({threadId,actionId,payload});
   const prior=j.effects[actionId];
   if(prior){if(prior.digest!==digest)throw refuse('OWNED_ACTION_REUSED','The original input ID cannot be used for different content.');return {send:false,receipt:structuredClone(prior)};}
   const receipt={actionId,threadId,generation,authorityVersion,digest,inputTextDigest:contextDigest(payload.text),hasImages:Boolean(payload.images?.length),state:'inflight',startedAt:new Date().toISOString()};j.effects[actionId]=receipt;
   return {send:true,receipt:structuredClone(receipt)};
  });
 }
 settle({seat,threadId,actionId,digest,state,result}){
  if(!['confirmed','refused','uncertain'].includes(state))throw refuse('OWNED_RECEIPT_STATE','Use the observed original outcome.');
  return updateRegistry(this.registry,reg=>{
   const s=reg.sessions[seat];if(!s)throw refuse('OWNED_RECEIPT_MISMATCH','The original registered session is unavailable.');const j=boundJournal(s,this.store),p=j.effects[actionId];
   if(!p||p.threadId!==threadId||p.digest!==digest)throw refuse('OWNED_RECEIPT_MISMATCH','Settle only the exact original provider input.');
   if(['confirmed','refused'].includes(p.state)){if(p.state!==state||contextDigest(p.result)!==contextDigest(result))throw refuse('OWNED_RECEIPT_REUSED','The original definitive result is immutable.');return structuredClone(p);}
   p.state=state;p.result=structuredClone(result);p.observedAt=new Date().toISOString();return structuredClone(p);
  });
 }
 reconcileRead(seat,thread,actionId){
  const s=readRegistry(this.registry).sessions[seat];if(!s)throw refuse('OWNED_RECONCILIATION_HELD','The original session is unavailable.');const p=boundJournal(s,this.store).effects[actionId];
  if(!p||p.threadId!==thread?.id||!thread.name?.startsWith('Staffmor · ')||!Array.isArray(thread.turns)||p.hasImages)throw refuse('OWNED_RECONCILIATION_HELD','Exact original input readback is unavailable or requires image proof.');
  for(const turn of thread.turns)for(const item of turn.items||[]){
   if(item.type!=='userMessage'||item.clientId!==actionId)continue;
   if(!Array.isArray(item.content)||item.content.length!==1||!['text','inputText','input_text'].includes(item.content[0]?.type)||typeof item.content[0]?.text!=='string'||contextDigest(item.content[0].text)!==p.inputTextDigest)throw refuse('OWNED_RECONCILIATION_HELD','The exact original text/version could not be verified.');
   return this.settle({seat,threadId:thread.id,actionId,digest:p.digest,state:'confirmed',result:{outcome:'reconciled',turnId:turn.id,source:'owned-provider-read'}});
  }
  return {state:p.state,landed:false,actionId};
 }
 draft(seat,{id,body=null}){return updateRegistry(this.registry,reg=>{const j=boundJournal(entry(reg,seat),this.store);if(!validKey(id))throw refuse('OWNED_DRAFT_ID','Use an original runtime draft ID.');if(body===null)delete j.drafts[id];else j.drafts[id]={id,state:'unsaved',bodyDigest:contextDigest(body)};});}
 snapshot(seat,{thread,transport}={}){
  const s=entry(readRegistry(this.registry),seat),j=journal(s),authority=this.authority(seat,s.threadId);
  const blockers=[];let complete=true;
  const same=thread?.id===s.threadId&&typeof thread.name==='string'&&thread.name.startsWith('Staffmor · ');
  const turns=same&&Array.isArray(thread.turns)?thread.turns:null;
  if(!same||!turns||!['active','idle'].includes(thread.status?.type)){complete=false;blockers.push('PROVIDER_OBSERVATION_INCOMPLETE');}
  const tools=[],activeTurns=[],unknown=[];
  const textItems=new Set(['userMessage','agentMessage','reasoning','contextCompaction','plan','tokenCount']);
  for(const t of turns||[]){if(t.status==='inProgress')activeTurns.push(t.id);else if(!['completed','failed','interrupted'].includes(t.status))unknown.push(t.id);
   if(!Array.isArray(t.items)){unknown.push(t.id);continue;}
   for(const i of t.items){if(textItems.has(i.type))continue;
    if(['commandExecution','mcpToolCall','dynamicToolCall','fileChange','webSearch','collabAgentToolCall','imageGeneration'].includes(i.type)&&['completed','failed','declined','inProgress'].includes(i.status))tools.push({id:i.id,type:i.type,state:i.status==='inProgress'?'active':'stopped'});
    else unknown.push(i.id||i.type||'unknown-item');
   }
  }
  if(unknown.length){complete=false;blockers.push('PROVIDER_TOOL_STATE_UNKNOWN');}
  if(thread?.status?.type==='active'&&!activeTurns.length||thread?.status?.type==='idle'&&(activeTurns.length||thread.canAcceptDirectInput!==true)){complete=false;blockers.push('PROVIDER_IDLE_STATE_UNPROVED');}
  if(thread?.status?.activeFlags?.includes('waitingOnApproval'))blockers.push('PROVIDER_APPROVAL_REQUIRED');
  if(activeTurns.length||tools.some(t=>t.state==='active'))blockers.push('OWNED_WORK_ACTIVE');
  const transportComplete=transport?.complete===true&&transport.threadDomain==='owned-client'&&Array.isArray(transport.pendingRequests)&&Array.isArray(transport.serverRequests)&&transport.closed===false;
  if(!transportComplete){complete=false;blockers.push('OWNED_TRANSPORT_INCOMPLETE');}
  if(transportComplete&&(transport.pendingRequests.length||transport.serverRequests.length))blockers.push('OWNED_REQUEST_OR_APPROVAL_ACTIVE');
  const effects=Object.values(j.effects).map(e=>({actionId:e.actionId,state:e.state,generation:e.generation,digest:e.digest}));
  if(effects.some(e=>['inflight','uncertain'].includes(e.state)))blockers.push('OWNED_EFFECT_UNRECONCILED');
  const drafts=Object.values(j.drafts);if(drafts.length)blockers.push('OWNED_DRAFT_UNSAVED');
  const guidance=s.conversationGuidanceApplication||null;
  if(guidance&&!['applied','refused'].includes(guidance.state))blockers.push('OWNED_GUIDANCE_EFFECT_UNRECONCILED');
  if(authority.record.commitments.some(w=>w.status==='blocked'))blockers.push('ORIGINAL_OWNER_INPUT_REQUIRED');
  blockers.push('PROVIDER_PROCESS_CENSUS_UNAVAILABLE','CONTEXT_REPLACEMENT_DISABLED');
  return {schema:'staffmor.owned-context-checkpoint',version:1,seatId:seat,threadId:s.threadId,generation:j.generation,authority,
   lifecycle:{observedAt:new Date().toISOString(),domain:'owned-client-and-provider-items',completeWithinDomain:complete,processes:{complete:false,reason:'Provider descendants/detached processes are not fully observed.'},activeTurns,tools,unknown,effects,drafts,guidanceEffect:guidance,transport:transportComplete?transport:{complete:false}},
   continuation:{enabled:false,eligible:false,blockers:[...new Set(blockers)],fileOrPublishFenced:false},
   preservation:{nativeThreadUnchanged:true,profileWrite:false,historyWrite:false,originalReceiptsRetained:true},
   packetIntegration:{protectedStateAvailable:authority.protectedState,readyForAcceptedAssembler:false,reason:'Complete native lifecycle and actual resource/journal authority are required; no synthetic empty observations are supplied.'}};
 }
}
