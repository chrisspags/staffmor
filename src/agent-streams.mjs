import {createHash} from 'node:crypto';
import {InputError} from './validate.mjs';
import {readHistoryPage} from './office-history.mjs';
import {utf8Prefix,serializedBytes} from './agent-stream-retention.mjs';
export const AGENT_STREAM_SQL = `
CREATE TABLE agent_stream_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 revision TEXT NOT NULL UNIQUE,
 logical_id TEXT NOT NULL,
 channel_id TEXT NOT NULL REFERENCES channels(id),
 task_id TEXT,
 source_session TEXT,
 body TEXT NOT NULL
);
CREATE INDEX stream_context ON agent_stream_events(channel_id,task_id,seq);
CREATE TABLE agent_stream_sessions (binding_id TEXT PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE agent_stream_steering (
 client_id TEXT PRIMARY KEY,
 digest TEXT NOT NULL,
 member_id TEXT NOT NULL REFERENCES members(id),
 body TEXT NOT NULL
);`;
export const streamDigest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fail=(code,message,status=409)=>{throw new InputError(message,{code,status});};
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const token=x=>typeof x==='string'&&/^[A-Za-z0-9_.:/-]{1,200}$/.test(x);
const kinds=new Set(['owner','agent','tool','artifact','exchange','approval','turn','skill','steering','thinking','task','subtask']);
const states=new Set(['active','completed','failed','interrupted','pending','accepted','unavailable','declined','observed']);
export function boundedStreamText(value,{partial=false}={}) {
 let s=String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
 s=s.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,'[private key omitted]')
  .replace(/\b(?:sk-[A-Za-z0-9_-]+|sm_(?:dev|key)_[A-Za-z0-9_-]+|gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|AKIA[A-Z0-9]{16})\b/g,'[credential omitted]')
  .replace(/\bBearer\s+[^\s,;"']+/gi,'Bearer [omitted]')
  .replace(/\b([A-Za-z0-9_]*(?:TOKEN|PASSWORD|SECRET|API_KEY|ACCESS_KEY|AUTHORIZATION)[A-Za-z0-9_]*)\s*[:=]\s*(?:"[^"\n]*"|'[^'\n]*'|[^\s,;]+)/gi,'$1=[omitted]')
  .replace(/https?:\/\/[^\s/@]+:[^\s/@]+@/gi,'https://[credentials omitted]@')
  .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,'[credential omitted]');
 if(partial){s=s.replace(/-----[^\n]*$/,'[incomplete key marker omitted]');s=s.replace(/\S+$/,'');}
 return utf8Prefix(s);
}
export function streamText(value,options={}){return boundedStreamText(value,options).text;}
export function publicStreamEvent(raw,{step=false}={}) {
 if(!plain(raw)||!kinds.has(raw.kind)||!states.has(raw.status)||!token(raw.logicalId)||!Number.isFinite(Date.parse(raw.at)))fail('STREAM_EVENT_INVALID','The runtime event has no complete provenance.');
 const s=raw.source;
 const stepOnly=step||['connector','job'].includes(s?.provider);
 if(!plain(s)||!['office','codex','claude-code','connector','job'].includes(s.provider)||(stepOnly?!token(s.seatId)||(s.channelId!=null&&!token(s.channelId))||(s.itemId!=null&&!token(s.itemId)):!token(s.channelId)||!token(s.itemId)))fail('STREAM_EVENT_INVALID','The runtime event has no original source.');
 const source={provider:s.provider,orgId:s.orgId,...(s.channelId!=null?{channelId:s.channelId}:{}),...(s.itemId!=null?{itemId:s.itemId}:{})};
 for(const k of ['sessionId','threadId','turnId','taskId','claimId','seatId','jobId','parentId','senderThreadId','receiverThreadId','requestId']) {
  if(s[k]!=null){if(!token(s[k]))fail('STREAM_EVENT_INVALID','A source identifier is invalid.');source[k]=s[k];}
 }
 if(s.receiverThreadIds!==undefined){if(!Array.isArray(s.receiverThreadIds)||s.receiverThreadIds.length>20||!s.receiverThreadIds.every(token))fail('STREAM_EVENT_INVALID','Receiving thread identities are invalid.');source.receiverThreadIds=[...s.receiverThreadIds];}
 if(s.receiverSeatIds!==undefined){if(!Array.isArray(s.receiverSeatIds)||s.receiverSeatIds.length>100||!s.receiverSeatIds.every(token))fail('STREAM_EVENT_INVALID','Receiving seat identities are invalid.');source.receiverSeatIds=[...s.receiverSeatIds];}
 const text=boundedStreamText(raw.text,{partial:raw.partial===true&&raw.textTruncated!==true});
 return {logicalId:raw.logicalId,kind:raw.kind,status:raw.status,at:raw.at,source,
  text:text.text,partial:raw.partial===true||text.truncated,
  ...(text.truncated||raw.textTruncated===true?{textTruncated:true}:{}),
  order:Number.isSafeInteger(raw.order)&&raw.order>=0?raw.order:0,
  ...(s.provider==='office'&&Array.isArray(raw.files)?{files:raw.files.slice(0,12).filter(f=>token(f.id)&&typeof f.name==='string'&&typeof f.mime==='string'&&Number.isSafeInteger(f.size)&&f.size>=0&&/^[0-9a-f]{64}$/.test(f.sha256)).map(f=>({id:f.id,name:streamText(f.name),mime:f.mime,size:f.size,sha256:f.sha256,preview:f.preview===true}))}:{})};
}
export const AGENT_STREAM_JOURNAL_BYTES=64*1024*1024;
const JOURNAL_ENVELOPE_OVERHEAD=serializedBytes({revision:null,logicalId:null,channelId:null,taskId:null,sourceSession:null,event:null})-6*4;
export class AgentStreams {
 historyPage(memberId,input){return readHistoryPage(this,memberId,input,{text:streamText,event:publicStreamEvent});}
 constructor(store,{port=null,journalBytes=AGENT_STREAM_JOURNAL_BYTES}={}) {
  if(!Number.isSafeInteger(journalBytes)||journalBytes<1024||journalBytes>AGENT_STREAM_JOURNAL_BYTES)throw new TypeError('Invalid bounded journal byte limit.');this.journalBytes=journalBytes;
  this.store=store;this.port=port;this.closed=false;this.states=new Map();this.historyIngestSeq=0;this.officeWatermarks=new Map();
  this.unsubscribe=port?.subscribe?.(event=>{try{this.appendNative(event);}catch{ }});
 }
 bindPort(port){this.unsubscribe?.();const prior=this.port;if(prior&&prior!==port)prior.close?.();this.port=port;this.closed=false;this.unsubscribe=port?.subscribe?.(event=>{try{this.appendNative(event);}catch{ }});return this;}
 close(){this.closed=true;this.unsubscribe?.();this.port?.close?.();}
 context(memberId,context) {
  const member=this.store.requireActiveMember(memberId);
  if(member.role!=='owner')fail('STREAM_OWNER_ONLY','Only the owner can open native task activity.',403);
  if(!plain(context)||Object.keys(context).some(k=>!['channelId','taskId'].includes(k))||!token(context.channelId)||!this.store.canSee(member,context.channelId))fail('STREAM_SCOPE','Choose an original visible conversation.',403);
  const channel=this.store.db.prepare('SELECT * FROM channels WHERE id=?').get(context.channelId);
  if(context.taskId){const task=this.store.messageRow(context.taskId);if(task.channel_id!==channel.id)fail('STREAM_SCOPE','That task belongs to a different conversation.',403);}
  else if(channel.kind!=='direct'||!channel.seat_id)fail('STREAM_CONTEXT','Select an Agent DM or one original Progress task.');
  return {member,channel,taskId:context.taskId||null};
 }
 claimLive(d){const c=this.store.db.prepare('SELECT * FROM claims WHERE claim_id=? AND message_id=?').get(d.claimId,d.taskId);return !!c&&!c.ended_at&&Date.parse(c.lease_until)>this.store.clock().getTime();}
 descriptors({saved=false}={}) {
  const sources=this.port?.sessions?.()||[];
  const accepted=sources.filter(d=>plain(d)&&d.orgId===this.store.id&&['codex','claude-code'].includes(d.provider)&&token(d.sessionId)&&token(d.taskId)&&token(d.channelId)&&token(d.turnId)&&token(d.claimId)&&token(d.generation)).filter(d=>{
   try{const m=this.store.messageRow(d.taskId),c=this.store.db.prepare('SELECT * FROM claims WHERE claim_id=? AND message_id=?').get(d.claimId,d.taskId);
    return c&&m.channel_id===d.channelId&&m.assignee_id===d.seatId&&this.store.seat(d.seatId)?.enabled;
   }catch{return false;}
  });
   for(const d of accepted){const safe=Object.fromEntries(['provider','orgId','seatId','sessionId','taskId','channelId','turnId','claimId','generation'].map(k=>[k,d[k]]));this.store.db.prepare('INSERT INTO agent_stream_sessions VALUES(?,?) ON CONFLICT(binding_id) DO UPDATE SET body=excluded.body WHERE body<>excluded.body').run(streamDigest(safe),JSON.stringify(safe));}
  return saved?this.store.db.prepare('SELECT body FROM agent_stream_sessions').all().map(r=>JSON.parse(r.body)):accepted;
 }
 append(event) {
  if(this.capacityReached)return false;
  const e=publicStreamEvent(event);
  if(e.source.orgId!==this.store.id)fail('STREAM_SCOPE','The event belongs to a different office.',403);
  if(e.source.provider==='connector'||e.source.provider==='job')fail('STREAM_SCOPE','Steps go to Thoughts only, never the journal.',403);
  this.store.messageRow(e.source.taskId||e.source.itemId);
  const revision=streamDigest({...e,at:null});
  return this.store.tx(()=>{
   if(this.store.db.prepare('SELECT seq FROM agent_stream_events WHERE revision=?').get(revision))return false;
   const size=this.store.db.prepare("SELECT count(*) n,coalesce(sum(length(CAST(body AS BLOB))+length(CAST(json_quote(revision) AS BLOB))+length(CAST(json_quote(logical_id) AS BLOB))+length(CAST(json_quote(channel_id) AS BLOB))+length(CAST(json_quote(task_id) AS BLOB))+length(CAST(json_quote(source_session) AS BLOB))+?),0) bytes FROM agent_stream_events").get(JOURNAL_ENVELOPE_OVERHEAD);
   const row={revision,logicalId:e.logicalId,channelId:e.source.channelId,taskId:e.source.taskId||null,sourceSession:e.source.sessionId||null,event:e};
   const prospective=size.bytes+serializedBytes(row)+size.n+2;
   if(size.n>=100000||prospective>this.journalBytes){this.capacityReached=true;return false;}
   this.store.db.prepare('INSERT INTO agent_stream_events(revision,logical_id,channel_id,task_id,source_session,body) VALUES(?,?,?,?,?,?)').run(revision,e.logicalId,e.source.channelId,e.source.taskId||null,e.source.sessionId||null,JSON.stringify(e));return true;
  });
 }
 appendNative(raw) {
  if(this.closed) return false;
  const s=raw?.source,d=this.descriptors().find(d=>s?.provider===d.provider&&s.orgId===d.orgId&&s.seatId===d.seatId&&s.sessionId===d.sessionId&&s.turnId===d.turnId&&s.taskId===d.taskId&&s.claimId===d.claimId&&s.channelId===d.channelId&&raw.generation===d.generation);
  if(!d)fail('STREAM_UNBOUND','The event is not from the original registered task runtime.');
  return this.append(raw);
 }
 officeEvent(m,taskId=null) {
  const room=this.store.channel(m.channel_id),receivers=m.speaker_seat_id?[...new Set([
   ...this.store.db.prepare("SELECT target_id FROM mentions WHERE message_id=? AND target_kind='seat' ORDER BY target_id").all(m.id).map(r=>r.target_id),
   ...(m.kind==='handoff'&&m.assignee_id?[m.assignee_id]:[])])].filter(id=>id!==m.speaker_seat_id&&this.store.seat(id)).slice(0,100):[];
  const originalTask=m.task_id||(this.store.isStep(m)?m.id:taskId);
  return {logicalId:'office:'+m.id,kind:m.author==='owner'?'owner':receivers.length||m.speaker_seat_id&&room.conversation===1?'exchange':'agent',status:'observed',at:m.created_at,text:m.text,order:m.seq,
   files:(this.store.messageExtras(m).attachments||[]).map(a=>({...a,preview:Boolean(a.preview)})),
   source:{provider:'office',orgId:this.store.id,channelId:m.channel_id,itemId:m.id,...(originalTask?{taskId:originalTask}:{}),...(m.speaker_seat_id||m.assignee_id?{seatId:m.speaker_seat_id||m.assignee_id}:{}),...(receivers.length?{receiverSeatIds:receivers}:{}),...(m.client_id?{requestId:m.client_id}:{}),...(m.reply_to?{parentId:m.reply_to}:{})}};
 }
 officeRevision() {
  return {changes:this.store.db.prepare('SELECT total_changes() n').get().n,
   version:this.store.db.prepare('PRAGMA data_version').get().data_version};
 }
 officeHistory(context) {
  const key=JSON.stringify([context.channel.id,context.taskId||null]);
  const prior=this.officeWatermarks.get(key),revision=this.officeRevision(),args=[context.channel.id];
  let where='channel_id=?';
  if(context.taskId){where+=' AND (id=? OR reply_to=?)';args.push(context.taskId,context.taskId);}
  if(prior&&prior.changes===revision.changes&&prior.version===revision.version){where+=' AND seq>?';args.push(prior.seq);}
  const rows=this.store.db.prepare('SELECT * FROM messages WHERE '+where+' ORDER BY seq DESC LIMIT 41').all(...args);
  const window=rows.slice(0,40).reverse();
  for(const m of window)this.append(this.officeEvent(m,context.taskId));
  const partial=Boolean(prior?.partial)||rows.length>40;
  this.officeWatermarks.delete(key);
  this.officeWatermarks.set(key,{seq:rows[0]?.seq??prior?.seq??0,partial,...this.officeRevision()});
  while(this.officeWatermarks.size>64)this.officeWatermarks.delete(this.officeWatermarks.keys().next().value);
  return partial;
 }

 async read(memberId,{context,after=0,limit=40}={}) {
  const ctx=this.context(memberId,context);
  if(!Number.isSafeInteger(after)||after<0||!Number.isSafeInteger(limit)||limit<1||limit>40)fail('STREAM_CURSOR','Use the original bounded replay cursor.');
  const partialOffice=this.officeHistory(ctx),descriptors=this.descriptors({saved:true}).filter(d=>(ctx.taskId?d.taskId===ctx.taskId:d.seatId===ctx.channel.seat_id)&&this.store.canSee(ctx.member,d.channelId));
  const sources=[{provider:'office',state:partialOffice||this.capacityReached?'partial-history':'connected',history:partialOffice||this.capacityReached?'partial':'complete',live:false,steering:false}];
  for(const provider of ['codex','claude-code']) {
   const ds=descriptors.filter(d=>d.provider===provider);
   if(!ds.length)sources.push({provider,state:'unavailable',history:'unavailable',live:false,steering:false,reason:'No original task session is bound to the owning runtime.'});
   for(const d of ds){
    let status;try{await this.port?.replay?.(d);status=await this.port?.status(d);}catch{status=null;}
    if(!ctx.taskId)this.officeHistory({member:ctx.member,channel:this.store.db.prepare('SELECT * FROM channels WHERE id=?').get(d.channelId),taskId:d.taskId});
    sources.push({provider,sessionId:d.sessionId,threadId:d.threadId||d.sessionId,channelId:d.channelId,taskId:d.taskId,turnId:d.turnId,generation:d.generation,
     state:this.capacityReached?'partial-history':status?.live===true?'connected':status?.history==='partial'?'partial-history':status?.history==='complete'?'history-only':'unavailable',
     history:this.capacityReached?'partial':['complete','partial'].includes(status?.history)?status.history:'unavailable',live:status?.live===true&&!this.capacityReached,
     steering:!this.capacityReached&&status?.live===true&&status?.active===true&&status?.steering===true&&this.claimLive(d),
     active:status?.active===true&&this.claimLive(d),reason:this.capacityReached?'Activity journal byte capacity reached; intake stopped and original sources remain retained.':status?.reason?streamText(status.reason):null});
   }
  }
  this.context(memberId,context);
  const taskIds=[...new Set(descriptors.map(d=>d.taskId))];
  const params=ctx.taskId?[ctx.channel.id,ctx.taskId,after]:[ctx.channel.id,...taskIds,after];
  const where=ctx.taskId?'channel_id=? AND task_id=?':taskIds.length?'(channel_id=? OR task_id IN ('+taskIds.map(()=>'?').join(',')+'))':'channel_id=?';
  const initial=after===0;
  const query='SELECT seq,body FROM agent_stream_events WHERE '+where+' AND seq>? ORDER BY seq '+(initial?'DESC':'ASC')+' LIMIT ?';
  const rows=this.store.db.prepare(query).all(...params,limit+1),events=[];let bytes=0;
  for(const r of rows.slice(0,limit)){const e={...JSON.parse(r.body),seq:r.seq};const n=Buffer.byteLength(JSON.stringify(e));if(bytes+n>80000)break;bytes+=n;events.push(e);}
  if(initial){events.reverse();if(rows.length>events.length){sources[0].state='partial-history';sources[0].history='partial';}}
  if(sources[0].history==='partial')sources[0].reason='Initial activity is a bounded recent window. Earlier originals remain in the original conversation and History.';
  return {format:'staffmor.agent-stream',version:1,orgId:this.store.id,context:{channelId:ctx.channel.id,taskId:ctx.taskId},after,through:events.at(-1)?.seq??after,more:!initial&&rows.length>events.length,sources,events};
 }

 async history(memberId,{context,after=0,limit=40}={}){
  const member=this.store.requireActiveMember(memberId);
  if(member.role!=='owner')fail('STREAM_OWNER_ONLY','Only the owner can open the work history.',403);
  if(!plain(context)||context.history!==true||Object.keys(context).some(k=>!['history','filter','agentId','dateFrom','dateTo'].includes(k))||!['all','chats','tasks','subtasks','agent-to-agent'].includes(context.filter||'all')||context.agentId&&!token(context.agentId)||[context.dateFrom,context.dateTo].some(x=>x&&!/^\d{4}-\d{2}-\d{2}$/.test(x)))fail('STREAM_FILTER','Choose a supported History filter.');
  if(!Number.isSafeInteger(after)||after<0||!Number.isSafeInteger(limit)||limit<1||limit>40)fail('STREAM_CURSOR','Keep the original bounded cursor.');
  const originals=this.store.db.prepare('SELECT * FROM messages WHERE seq>? ORDER BY seq LIMIT 200').all(this.historyIngestSeq);
  for(const m of originals){this.historyIngestSeq=m.seq;if(!this.store.canSee(member,m.channel_id))continue;
   this.append(this.officeEvent(m));
  }
  for(const task of this.store.workItems(this.store.db.prepare("SELECT m.* FROM messages m JOIN deliveries d ON d.message_id=m.id WHERE d.state IN ('done','failed') ORDER BY m.seq").all(),member)){if(!this.store.canSee(member,task.channelId))continue;const m=this.store.messageRow(task.id);
   this.append({logicalId:'work:'+task.id,kind:m.handoff_of?'subtask':'task',status:task.state==='failed'?'failed':'completed',at:task.updatedAt,text:task.task+(task.lastReport?'\n'+task.lastReport.text:''),source:{provider:'office',orgId:this.store.id,channelId:task.channelId,itemId:task.id,taskId:m.task_id||task.id,...(m.handoff_of?{parentId:m.handoff_of}:{}),...(task.assignee?.seatId?{seatId:task.assignee.seatId}:{})}});
  }
  const ds=this.descriptors({saved:true}).filter(d=>this.store.canSee(member,d.channelId));
  const sources=[{provider:'office',state:originals.length===200||this.capacityReached?'partial-history':'connected',history:originals.length===200||this.capacityReached?'partial':'complete',live:false,steering:false,reason:this.capacityReached?'Activity cache capacity reached; original conversations are retained.':originals.length===200?'Earlier originals are being rebuilt in bounded pages.':null}];
  for(const provider of ['codex','claude-code']){const bindings=ds.filter(d=>d.provider===provider);if(!bindings.length)sources.push({provider,state:'unavailable',history:'unavailable',live:false,steering:false,reason:'No original session is connected. Ordinary app chats are not accessible.'});
   for(const d of bindings.slice(0,20)){let status;try{await this.port?.replay?.(d);status=await this.port?.status(d);}catch{};sources.push({provider,sessionId:d.sessionId,taskId:d.taskId,channelId:d.channelId,state:this.capacityReached?'partial-history':status?.live?'connected':status?.history==='complete'?'history-only':status?.history==='partial'?'partial-history':'unavailable',history:this.capacityReached?'partial':status?.history||'unavailable',live:status?.live===true&&!this.capacityReached,steering:false,reason:this.capacityReached?'Activity journal byte capacity reached; intake stopped.':status?.reason?streamText(status.reason):null});}
   if(bindings.length>20)sources.push({provider,state:'partial-history',history:'partial',live:false,steering:false,reason:'More bound sessions can be opened in their original task details.'});
  }
  this.store.requireActiveMember(memberId);if(this.store.member(memberId)?.role!=='owner')fail('STREAM_REVOKED','Owner access changed.',403);
  const categories={chats:['owner','agent','thinking','tool','artifact','approval','skill','steering'],tasks:['task'],subtasks:['subtask'],'agent-to-agent':['exchange']};
  const rows=this.store.db.prepare('SELECT seq,body FROM agent_stream_events WHERE seq>? ORDER BY seq LIMIT 250').all(after),events=[];let through=after,bytes=0;
  for(const row of rows){const e={...JSON.parse(row.body),seq:row.seq};if(!this.store.canSee(member,e.source.channelId)||categories[context.filter]?.includes(e.kind)===false||context.agentId&&e.source.seatId!==context.agentId&&!e.source.receiverSeatIds?.includes(context.agentId)||context.dateFrom&&e.at.slice(0,10)<context.dateFrom||context.dateTo&&e.at.slice(0,10)>context.dateTo){through=row.seq;continue;}
   const n=Buffer.byteLength(JSON.stringify(e));if(events.length===limit||bytes+n>80000)break;bytes+=n;events.push(e);through=row.seq;}
  return {format:'staffmor.agent-stream',version:1,orgId:this.store.id,context,after,through,more:originals.length===200||rows.some(r=>r.seq>through)||rows.length===250,sources,events};
 }
 async steer(memberId,input,stillBound=()=>true) {
  if(this.capacityReached)return {state:'unavailable',clientId:input?.clientId,reason:'Activity journal byte capacity reached; native intake is stopped.'};
  if(!plain(input)||Object.keys(input).some(k=>!['context','sessionId','turnId','generation','clientId','text'].includes(k)))fail('STREAM_INPUT','Use the selected original session and request fields.');
  if(!stillBound())fail('STREAM_REVOKED','The original input binding changed.',403);
  const ctx=this.context(memberId,input.context);
  if(!ctx.taskId||![input.clientId,input.sessionId,input.turnId,input.generation].every(token)||typeof input.text!=='string'||!input.text.trim()||input.text.length>4000)fail('STREAM_INPUT','Choose a task and its current original session.');
  if(streamText(input.text)!==input.text)fail('STREAM_SECRET','Remove credentials from this guidance before sending.');
  const digest=streamDigest(input),old=this.store.db.prepare('SELECT * FROM agent_stream_steering WHERE client_id=?').get(input.clientId);
  if(old){if(old.member_id!==memberId||old.digest!==digest)fail('STREAM_RETRY_CHANGED','Keep the original request for retry.');return {...JSON.parse(old.body),replayed:true};}
  const d=this.descriptors().find(d=>d.sessionId===input.sessionId&&d.turnId===input.turnId&&d.generation===input.generation&&d.taskId===ctx.taskId&&d.channelId===ctx.channel.id);
  if(!d) return {state:'unavailable',clientId:input.clientId,reason:'The selected original runtime is not connected. Nothing was sent.'};
  const live=await this.port.status(d);this.context(memberId,input.context);if(!stillBound())fail('STREAM_REVOKED','The original input binding changed.',403);
  const claim=this.store.db.prepare('SELECT * FROM claims WHERE claim_id=?').get(d.claimId);
  if(!this.descriptors().some(x=>streamDigest(x)===streamDigest(d))||!live?.live||!live.active||!live.steering||!claim||claim.ended_at||!Number.isFinite(Date.parse(claim.lease_until))||Date.parse(claim.lease_until)<=this.store.clock().getTime())return {state:'unavailable',clientId:input.clientId,reason:'The selected original task is not available for steering. Nothing was sent.'};
  const receipt={state:'pending',clientId:input.clientId,sessionId:d.sessionId,turnId:d.turnId,taskId:d.taskId};
  const inserted=this.store.tx(()=>{const prior=this.store.db.prepare('SELECT * FROM agent_stream_steering WHERE client_id=?').get(input.clientId);if(prior)return false;this.store.db.prepare('INSERT INTO agent_stream_steering VALUES(?,?,?,?)').run(input.clientId,digest,memberId,JSON.stringify(receipt));return true;});
  if(!inserted)return this.steer(memberId,input,stillBound);
  try {
   const result=await this.port.steer(d,{text:input.text,clientId:input.clientId,expectedTurnId:d.turnId});
   receipt.state=result?.accepted===true&&result.turnId===d.turnId?'accepted':result?.unavailable===true?'unavailable':'pending';
  }catch{ }
  this.store.db.prepare('UPDATE agent_stream_steering SET body=? WHERE client_id=?').run(JSON.stringify(receipt),input.clientId);
  this.append({logicalId:'steering:'+input.clientId,kind:'steering',status:receipt.state,at:this.store.clock().toISOString(),text:input.text,source:{provider:d.provider,orgId:this.store.id,channelId:d.channelId,taskId:d.taskId,claimId:d.claimId,sessionId:d.sessionId,threadId:d.threadId||d.sessionId,turnId:d.turnId,itemId:input.clientId,requestId:input.clientId}});
  return receipt;
 }
}
