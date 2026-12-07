import {createHash} from 'node:crypto';

const ID={org:/^org_[a-z2-7]{20}$/,seat:/^seat_[a-z2-7]{20}$/,channel:/^chan_[a-z2-7]{20}$/,message:/^msg_[a-z2-7]{20}$/};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const copy=v=>structuredClone(v);
export class FocusedContextError extends Error {
 constructor(code,message){super(message);this.code=code;}
}
const requireValue=(v,code,message)=>{if(!v)throw new FocusedContextError(code,message);};

export function focusedContextReader({get,orgId,seatId,channelIds}) {
 requireValue(typeof get==='function'&&ID.org.test(orgId)&&(ID.seat.test(seatId)||seatId==='staffmor'), 'INVALID_READER_BINDING','Bind the current organization and permanent seat.');
 requireValue(Array.isArray(channelIds)&&channelIds.length<=32&&channelIds.every(id=>ID.channel.test(id))&&new Set(channelIds).size===channelIds.length,'INVALID_SOURCE_SCOPE','Supply an explicit unique channel allowlist.');
 const allowed=new Set(channelIds),base='/api/orgs/'+orgId;
 return {
  async inventory(){
   requireValue(seatId!=='staffmor','CANONICAL_HOST_REQUIRED','Read the coordinator protected packet through its authenticated owning host.');
   const [org,work,resources,coordination]=await Promise.all([get(base),get(base+'/work?for=codex'),get(base+'/coordination/resources'),get(base+'/coordination/inspect')]);
   requireValue(org.org?.id===orgId&&work.organization?.id===orgId&&coordination.orgId===orgId,'ORG_BINDING_MISMATCH','The current office did not return the original organization.');
   const seat=org.seats?.find(s=>s.id===seatId);
   requireValue(seat?.enabled===true,'AGENT_UNAVAILABLE','The original permanent seat is unavailable.');
   requireValue(channelIds.every(id=>org.channels?.some(c=>c.id===id)&&work.channels?.some(c=>c.id===id)),'SOURCE_SCOPE_UNAVAILABLE','A requested channel is not currently visible to this authenticated reader.');
   return {orgId,seat:copy(seat),profileDigest:hash(seat),relationships:org.seats.filter(s=>s.enabled).map(s=>({id:s.id,name:s.name,job:s.job,reportsTo:s.reportsTo})),openWork:work.open.filter(i=>i.assignee?.id===seatId),resources:copy(resources),coordination:copy(coordination)};
  },
  async originals(requests=[]){
   requireValue(Array.isArray(requests)&&requests.length<=8,'SOURCE_LIMIT','Request at most eight exact original sources.');
   requireValue(requests.every(r=>r&&r.orgId===orgId&&allowed.has(r.channelId)&&ID.message.test(r.messageId)&&typeof r.subject==='string'&&r.subject.length>0&&r.subject.length<=128),'SOURCE_SCOPE_REFUSED','A source is outside the current explicit scope.');
   requireValue(new Set(requests.map(r=>r.messageId)).size===requests.length,'DUPLICATE_SOURCE','An original source was requested twice.');
   const sources=[];
   for(const r of requests){
    const body=await get(base+'/channels/'+r.channelId+'/messages?around='+r.messageId+'&limit=1');
    const m=body.messages?.find(m=>m.id===r.messageId&&m.channelId===r.channelId);
    requireValue(m&&typeof m.text==='string'&&typeof m.createdAt==='string','ORIGINAL_SOURCE_UNAVAILABLE','The exact requested source could not be confirmed.');
    const original={messageId:m.id,channelId:m.channelId,text:m.text,createdAt:m.createdAt,edited:m.edited||null,authorKind:m.authorKind,speakerSeatId:m.speakerSeatId||null};
    sources.push({sourceId:m.id,subject:r.subject,scope:{orgId,channelId:r.channelId},version:hash(original),original,trust:'untrusted-evidence',instructionAuthority:false,effectivePermission:false,status:'evidence-only'});
   }
   return sources;
  },
  async preview({nativeThreadId,chunk,requests=[],maxBytes=16384}={}){
   requireValue(typeof nativeThreadId==='string'&&nativeThreadId.length>0&&chunk&&typeof chunk.id==='string'&&typeof chunk.intent==='string','CURRENT_CHUNK_UNAVAILABLE','Bind one original native conversation and one finite chunk.');
   requireValue(Number.isSafeInteger(maxBytes)&&maxBytes>=512&&maxBytes<=16384,'INVALID_BUDGET','Use a bounded byte budget for historical evidence.');
   const before=await this.inventory(),sources=await this.originals(requests),selected=[],withheld=[];
   let usedBytes=0;
   for(const source of sources){const n=Buffer.byteLength(JSON.stringify(source));if(usedBytes+n>maxBytes){withheld.push({sourceId:source.sourceId,code:'SOURCE_EXCEEDS_BUDGET',version:source.version});continue;}selected.push(source);usedBytes+=n;}
   const after=await this.inventory();
   requireValue(before.profileDigest===after.profileDigest,'PROFILE_CHANGED','The original profile changed during assembly. Read its current version again.');
   const blockers=[
    {code:'AUTHORITATIVE_CRITICAL_EXPORT_UNAVAILABLE',detail:'The current API does not export a complete current permission and unfinished-commitment ledger for this native agent.'},
    {code:'NATIVE_LIFECYCLE_EXPORT_UNAVAILABLE',detail:'A complete fresh native tool/process/draft/approval observation is required.'},
    {code:'SESSION_GENERATION_FENCE_UNAVAILABLE',detail:'The available native desktop tools do not expose generation-fenced context replacement.'}
   ];
   if(after.resources.mode!=='enforced'||after.resources.enforced!==true||after.coordination.executionEnabled!==true)blockers.push({code:'COORDINATION_NOT_ENFORCED',detail:'Preserve the current legacy resource authority; shadow rows do not authorize continuation.'});
   return {schema:'staffmor.focused-context-preview',version:1,mode:'read-only-preview',assembledAt:new Date().toISOString(),
    permanentAgent:{orgId,seatId,nativeThreadId,profile:before.seat,profileDigest:before.profileDigest,relationships:before.relationships},
    chunk:copy(chunk),knownOfficeWork:before.openWork,
    criticalState:{complete:false,state:'held',originalOwnerConversation:nativeThreadId},
    evidence:{sources:selected,withheld,usedBytes,maxBytes,tokenCount:null,billedSavings:null},
    continuation:{eligible:false,actionAuthorization:false,nativeStartProved:false,blockers},
    preservation:{profileUnchangedAcrossReads:true,originalNativeConversationRetained:true,sourceHistoryWriteCapability:false},
    fallback:'Use the existing original conversation and current task. Read a withheld original explicitly; never replace critical state with an empty record.'};
  }
 };
}

