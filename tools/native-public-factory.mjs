import {PublicRetention} from '../src/native-public-retention.mjs';
import {streamDigest,publicStreamEvent} from '../src/agent-streams.mjs';
import {binding,sameBinding,token,decodePage,awaitPublic,PublicStreamError,nativeEvent,visibleDigest,refuse,INITIAL_ITEMS,INCREMENTAL_ITEMS} from '../src/native-public-protocol.mjs';
const terminal=s=>['completed','failed','interrupted','declined','observed'].includes(s);
export const PUBLIC_READ_LIMITS=Object.freeze({pageBytes:65536,initialItems:40,incrementalItems:20,minIntervalMs:5000,requestsPerMinute:12,originalBindings:16,orgPorts:16,maxReadMs:5000,chunksPerPage:128});
export function createTrustedPublicFactory({resolveOriginal,authorizeOriginal,clock=()=>Date.now(),sharedBudget=new PublicRetention()}={}){
 if(!(sharedBudget instanceof PublicRetention))refuse('PUBLIC_SHARED_BUDGET');
 const budget=sharedBudget,ports=new Map();let flight=null,disposed=false;
 const supported=typeof resolveOriginal==='function'&&typeof authorizeOriginal==='function';
 function forStore(store){
  if(disposed||!supported)return null;
  if(ports.has(store.id))return ports.get(store.id);
  if(ports.size>=PUBLIC_READ_LIMITS.orgPorts)refuse('PUBLIC_PORT_CAPACITY');
  const raw=resolveOriginal(store);
  if(!Array.isArray(raw)||raw.length>PUBLIC_READ_LIMITS.originalBindings)refuse('ORIGINAL_ADMISSION_BOUNDS');
  const records=raw.map(r=>{
   const b=Object.freeze(binding(r.binding)),c=r.connection;
   if(b.orgId!==store.id||!c||!token(c.hostId)||typeof c.readPublicPage!=='function'||typeof c.acknowledgePublicPage!=='function')refuse('ORIGINAL_PUBLIC_EXPORT_REQUIRED');
   return Object.freeze({binding:b,connection:c,hostId:c.hostId,read:c.readPublicPage,ack:c.acknowledgePublicPage,identity:streamDigest(b)});
  });
  if(budget.values().filter(x=>x.type==='consumer').length+records.length>16)refuse('ORIGINAL_ADMISSION_BOUNDS');
  if(new Set(records.map(r=>r.identity)).size!==records.length)refuse('ORIGINAL_DUPLICATE_BINDING');
  if(!budget.commit(records.map(r=>({key:'consumer:'+r.identity,body:{type:'consumer',orgId:store.id,identity:r.identity,binding:r.binding,after:0,ackThrough:0,history:'partial',reason:null},nonterminal:false}))))refuse('PUBLIC_RETENTION_CAPACITY');
  let closed=false;const abort=new AbortController();
  function fresh(r){
   try{
    if(r.connection.hostId!==r.hostId||r.connection.readPublicPage!==r.read||r.connection.acknowledgePublicPage!==r.ack||!budget.get('consumer:'+r.identity)||closed||disposed||authorizeOriginal(store,r.binding,r.connection)!==true)return false;
    const now=resolveOriginal(store);
    if(!Array.isArray(now)||now.length>16||!now.some(x=>x.connection===r.connection&&sameBinding(x.binding,r.binding)))return false;
    const owner=store.requireActiveMember(store.ownerMember().id),task=store.messageRow(r.binding.taskId);
    const claim=store.db.prepare('SELECT * FROM claims WHERE claim_id=? AND message_id=?').get(r.binding.claimId,r.binding.taskId);
    return owner.role==='owner'&&store.canSee(owner,r.binding.channelId)&&store.seat(r.binding.seatId)?.enabled===true&&task.channel_id===r.binding.channelId&&task.assignee_id===r.binding.seatId&&claim&&claim.via===r.binding.provider&&!claim.ended_at&&Number.isFinite(Date.parse(claim.lease_until))&&Date.parse(claim.lease_until)>store.clock().getTime();
   }catch{return false;}
  }
  const find=d=>records.find(r=>sameBinding(r.binding,d));
  function retire(r){budget.retire(x=>x.identity===r.identity);}
  function setReason(r,reason){const k='consumer:'+r.identity,m=budget.get(k);if(m)budget.commit([{key:k,body:{...m,reason}}],{drain:true});}
  function sessions(){return records.filter(r=>{if(fresh(r))return true;retire(r);return false;}).map(r=>r.binding);}
  async function replay(d){
   const r=find(d);if(!r||!fresh(r)){if(r)retire(r);return {state:'unavailable',reason:'REVOKED',history:'partial'};}
   if(flight)return {state:'deferred',reason:'READ_IN_FLIGHT',history:'partial'};
   const k='consumer:'+r.identity,meta=budget.get(k);
   if(meta?.reason==='PUBLIC_TIMEOUT')return {state:'stopped',reason:'PUBLIC_TIMEOUT',history:'partial'};
   if(!meta||budget.stopped)return {state:'stopped',reason:'PUBLIC_RETENTION_CAPACITY',history:'partial'};
   const rateKey='rate:'+r.hostId,t=clock(),rate=budget.get(rateKey);
   if(rate&&(t-rate.last<5000||t-rate.window<60000&&rate.count>=12))return {state:'deferred',reason:'READ_RATE_BOUND',history:'partial'};
   const window=rate&&t-rate.window<60000?rate.window:t,count=window===rate?.window?rate.count+1:1;
   if(!budget.commit([{key:rateKey,body:{type:'rate',hostId:r.hostId,last:t,window,count}}]))return {state:'stopped',reason:'PUBLIC_RETENTION_CAPACITY',history:'partial'};
   const ownedFlight={orgId:store.id,identity:r.identity};flight=ownedFlight;
   const requestAbort=new AbortController(),cancel=()=>requestAbort.abort(abort.signal.reason);
   abort.signal.addEventListener('abort',cancel,{once:true});
   const deadline=setTimeout(()=>requestAbort.abort(new PublicStreamError('PUBLIC_TIMEOUT')),PUBLIC_READ_LIMITS.maxReadMs),signal=requestAbort.signal;
   let persisted=meta.after,acknowledged=false;
   try{
    const limit=meta.after===0?INITIAL_ITEMS:INCREMENTAL_ITEMS;
    const chunks=await awaitPublic(r.read.call(r.connection,{binding:r.binding,after:meta.after,limit,maxBytes:65536,deadlineMs:PUBLIC_READ_LIMITS.maxReadMs,signal}),signal);
    if(!fresh(r))refuse('REVOKED');
    const page=await decodePage(chunks,{expectedBinding:r.binding,after:meta.after,limit},{signal});
    if(!fresh(r))refuse('REVOKED');
    if(page.reason==='REVOKED'||page.reason==='CURSOR_RETIRED')refuse(page.reason);
    const staged=new Map();
    for(const entry of page.items){
     const item=entry.item,key='seen:'+streamDigest([r.identity,item.id]);
     const old=staged.get(key)||budget.get(key),digest=visibleDigest(item);
     if(old&&(item.position!==old.position||item.at!==old.firstAt||item.revision<old.revision||item.revision===old.revision&&digest!==old.digest||old.terminal&&!terminal(item.status)))refuse('PUBLIC_REVISION_CONFLICT');
     staged.set(key,{type:'seen',identity:r.identity,itemId:item.id,position:item.position,firstAt:item.at,revision:item.revision,digest,terminal:terminal(item.status)});
    }
    const changes=[...staged].map(([key,body])=>({key,body,nonterminal:!body.terminal}));
    const through=page.through;
    changes.push({key:k,body:{...meta,after:through,reason:null}});
    if(!budget.canCommit(changes))refuse('PUBLIC_RETENTION_CAPACITY');
    store.tx(()=>{
     for(const entry of page.items){
      if(!fresh(r)||signal.aborted)refuse(signal.reason?.code||'REVOKED');
      const e=nativeEvent(r.binding,entry.item),revision=streamDigest({...publicStreamEvent(e),at:null});
      const inserted=store.agentStreams.appendNative(e);
      if(!inserted&&!store.db.prepare('SELECT seq FROM agent_stream_events WHERE revision=?').get(revision))refuse('JOURNAL_BACKPRESSURE');
     }
    });
    if(!budget.commit(changes))refuse('PUBLIC_RETENTION_CAPACITY');
    persisted=through;
    if(!fresh(r))refuse('REVOKED');
    if(persisted>meta.ackThrough){
     const ack=await awaitPublic(r.ack.call(r.connection,{binding:r.binding,through:persisted,signal}),signal);
     if(!fresh(r))refuse('REVOKED');
     acknowledged=ack?.state==='acknowledged'&&ack.through===persisted;
     if(acknowledged)budget.commit([{key:k,body:{...meta,after:persisted,ackThrough:persisted,reason:null}}],{drain:true});
    }
    setReason(r,page.stopped?'HOST_CAPACITY':acknowledged||persisted===meta.after?null:'ACK_UNCONFIRMED');
    return {state:page.stopped?'partial':'journal-verified',through:persisted,acknowledged,history:'partial',more:page.more};
   }catch(error){
    const reason=error?.code||'PUBLIC_EXPORT_UNAVAILABLE';
    if(reason==='REVOKED'||reason==='PUBLIC_CANCELLED')retire(r);else setReason(r,reason);
    return {state:'unavailable',reason,through:persisted,acknowledged:false,history:'partial'};
   }finally{clearTimeout(deadline);abort.signal.removeEventListener('abort',cancel);if(flight===ownedFlight)flight=null;}
  }
  const port={sessions,replay,subscribe(){return ()=>{};},status(d){const r=find(d);if(!r||!fresh(r))return {live:false,active:false,steering:false,history:'unavailable',reason:'Original mapping revoked or unavailable.'};const m=budget.get('consumer:'+r.identity);return {live:false,active:true,steering:false,history:'partial',reason:m?.reason||'Bounded snapshots only; continuous output and genuine delivery unverified.'};},stats:()=>budget.stats(),close(){closed=true;abort.abort();for(const r of records)retire(r);ports.delete(store.id);}};
  ports.set(store.id,port);return port;
 }
 return {forStore,stats:()=>budget.stats(),close(){disposed=true;for(const p of [...ports.values()])p.close();}};
}
