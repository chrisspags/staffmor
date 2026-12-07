import {randomUUID} from 'node:crypto';
import {InputError} from './validate.mjs';
const states=new WeakMap(), registered=new WeakSet();
const types=new Set(['all','chats','tasks','subtasks','agent-to-agent','resources']);
const bad=(code,message,status=422)=>{throw new InputError(message,{code,status});};
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_.:/-]{1,200}$/.test(v);
const queryKey=q=>{const key=[q.search,q.type,q.agentId,q.from,q.to];return JSON.stringify(q.personId||q.conversationId||q.taskId?[...key,q.personId||'',q.conversationId||'',q.taskId||'']:key);};
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
function query(input={}){
 if(!plain(input)||Object.keys(input).some(k=>!['search','type','agentId','from','to','personId','conversationId','taskId'].includes(k)))bad('HISTORY_QUERY','Use the supported History filters.');
 const q={search:'',type:'all',agentId:'',from:'',to:'',personId:'',conversationId:'',taskId:'',...input};
 if(typeof q.search!=='string'||q.search.length>160||!types.has(q.type)||typeof q.agentId!=='string'||q.agentId&&!token(q.agentId)||[q.from,q.to].some(v=>v!==''&&!date(v))||q.from&&q.to&&q.from>q.to||[q.personId,q.conversationId,q.taskId].some(v=>typeof v!=='string'||v!==''&&!token(v))||q.personId&&q.agentId&&q.personId!==q.agentId)bad('HISTORY_QUERY','Use a bounded search and valid UTC date range.');
 return q;
}
function access(s,memberId){
 let m;try{m=s.requireActiveMember(memberId);}catch(e){if(e?.code==='NOT_A_MEMBER')bad('REVOKED','This office access changed.',403);throw e;}
 if(m.role!=='owner')bad('FORBIDDEN','Only the current owner can read office History.',403);
 const channels=s.db.prepare('SELECT id FROM channels ORDER BY id').all().filter(c=>s.canSee(m,c.id)).map(c=>c.id);
 return {m,channels,key:JSON.stringify(channels)};
}
const families=['messages','message_versions','claims','inbox_history','coordination_events','coordination_assignments','agent_stream_events','reactions'];
function snapshot(s,memberId,q,a){
 const max=Object.fromEntries(families.map(t=>[t,s.db.prepare('SELECT coalesce(max(rowid),0) n FROM '+t).get().n]));
 const actors=Object.fromEntries(s.db.prepare('SELECT id,name FROM seats').all().map(r=>[r.id,r.name]));
 const members=Object.fromEntries(s.db.prepare('SELECT id,name FROM members').all().map(r=>[r.id,r.name]));
 return {id:'history-'+randomUUID(),memberId,queryKey:queryKey(q),at:s.clock().toISOString(),expires:s.clock().getTime()+15*60000,max,actors,members,permission:a.key,cursors:new Map()};
}
const iso="strftime('%Y-%m-%dT%H:%M:%fZ',at)";
function records(){return `
 SELECT 'message' family,m.rowid rid,m.created_at at,m.channel_id channel,m.id item,coalesce(m.task_id,(SELECT ct.task_id FROM conversation_tasks ct WHERE ct.task_id=m.id AND ct.conversation_id=m.channel_id)) task,m.speaker_seat_id seat,m.member_id member,
  CASE WHEN m.kind='handoff' THEN 'subtask' WHEN m.kind IN ('assignment','report') THEN 'task'
   WHEN m.speaker_seat_id IS NOT NULL AND (c.conversation=1 OR EXISTS(SELECT 1 FROM mentions n WHERE n.message_id=m.id AND n.target_kind='seat' AND n.target_id!=m.speaker_seat_id)) THEN 'exchange'
   WHEN m.author='owner' THEN 'owner' ELSE 'agent' END kind,
  CASE WHEN m.kind IN ('assignment','handoff') THEN 'pending' ELSE 'observed' END status,
  coalesce((SELECT v.text FROM message_versions v WHERE v.message_id=m.id AND v.version=0),m.text) text,
  CASE m.kind WHEN 'assignment' THEN 'Task assigned' WHEN 'handoff' THEN 'Subtask handed off' WHEN 'report' THEN 'Task report recorded' ELSE 'Message recorded' END action,
  'office' provider,NULL body,NULL extra
 FROM messages m JOIN channels c ON c.id=m.channel_id WHERE m.rowid<=:messages AND m.id NOT IN (SELECT message_id FROM intake_notice_only)
 UNION ALL SELECT 'edit',v.rowid,v.at,m.channel_id,m.id,m.task_id,coalesce(v.seat_id,m.speaker_seat_id),coalesce(v.member_id,m.member_id),'office','observed',v.text,'Message edited','office',NULL,cast(v.version AS TEXT)
 FROM message_versions v JOIN messages m ON m.id=v.message_id WHERE v.rowid<=:message_versions AND v.version>0 AND m.rowid<=:messages
 UNION ALL SELECT 'claim',c.rowid,c.claimed_at,m.channel_id,m.id,coalesce(m.task_id,m.id),m.assignee_id,NULL,CASE WHEN m.handoff_of IS NULL THEN 'task' ELSE 'subtask' END,'accepted','The original work claim was recorded.','Work claimed','office',NULL,NULL
 FROM claims c JOIN messages m ON m.id=c.message_id WHERE c.rowid<=:claims AND m.rowid<=:messages
 UNION ALL SELECT 'claim-end',c.rowid,c.ended_at,m.channel_id,m.id,coalesce(m.task_id,m.id),m.assignee_id,NULL,CASE WHEN m.handoff_of IS NULL THEN 'task' ELSE 'subtask' END,'observed','Original claim end reason: '||coalesce(c.end_reason,'Not recorded'),'Work claim ended','office',NULL,NULL
 FROM claims c JOIN messages m ON m.id=c.message_id WHERE c.rowid<=:claims AND m.rowid<=:messages AND c.ended_at IS NOT NULL AND c.ended_at<=:at
 UNION ALL SELECT 'inbox',i.rowid,i.at,m.channel_id,m.id,i.item_id,NULL,i.member_id,'approval',CASE WHEN i.disposition='completed' THEN 'accepted' ELSE 'observed' END,
  CASE WHEN i.disposition='completed' THEN 'A reply was recorded for this original request. This does not mark the parent task complete.' ELSE 'This request was cleared from this member’s inbox; nothing was approved or completed.' END,
  CASE WHEN i.disposition='completed' THEN 'Request answered' ELSE 'Request cleared' END,'office',NULL,NULL
 FROM inbox_history i JOIN messages m ON m.id=i.request_id WHERE i.rowid<=:inbox_history AND i.member_id=:memberId AND m.rowid<=:messages
 UNION ALL SELECT 'resource',e.rowid,e.at,m.channel_id,m.id,coalesce(m.task_id,m.id),e.actor_seat_id,NULL,'resource','observed',
  'Resource: '||e.resource_id||'. Recorded event: '||e.event_type,'Resource coordination','coordination',NULL,
  json_object('resourceId',e.resource_id,'eventId',e.seq,'revision',e.resource_revision,'generation',e.generation)
 FROM coordination_events e LEFT JOIN coordination_waiters w ON w.request_id=e.request_id LEFT JOIN messages m ON m.id=w.original_task_id
 WHERE e.rowid<=:coordination_events AND (w.request_id IS NULL OR m.rowid<=:messages)
 UNION ALL SELECT 'assignment',a.rowid,a.created_at,m.channel_id,m.id,a.task_id,a.target_seat_id,NULL,'task','pending','An original coordinator assignment was recorded.','Coordinator assignment','office',NULL,NULL
 FROM coordination_assignments a JOIN messages m ON m.id=a.step_id WHERE a.rowid<=:coordination_assignments AND m.rowid<=:messages
 UNION ALL SELECT 'assignment-accepted',a.rowid,a.accepted_at,m.channel_id,m.id,a.task_id,a.target_seat_id,NULL,'task','accepted','The original coordinator assignment was accepted.','Assignment accepted','office',NULL,NULL
 FROM coordination_assignments a JOIN messages m ON m.id=a.step_id WHERE a.rowid<=:coordination_assignments AND m.rowid<=:messages AND a.accepted_at IS NOT NULL AND a.accepted_at<=:at
 UNION ALL SELECT 'reaction',r.rowid,r.at,m.channel_id,m.id,m.task_id,r.seat_id,r.member_id,'office','observed','Reaction recorded: '||r.emoji,'Reaction recorded','office',NULL,NULL
 FROM reactions r JOIN messages m ON m.id=r.message_id WHERE r.rowid<=:reactions AND m.rowid<=:messages
 UNION ALL SELECT 'native',e.seq,json_extract(e.body,'$.at'),e.channel_id,json_extract(e.body,'$.source.itemId'),e.task_id,json_extract(e.body,'$.source.seatId'),NULL,json_extract(e.body,'$.kind'),json_extract(e.body,'$.status'),json_extract(e.body,'$.text'),'Native activity',json_extract(e.body,'$.source.provider'),e.body,NULL
 FROM agent_stream_events e WHERE e.seq<=:agent_stream_events AND json_valid(e.body) AND json_extract(e.body,'$.source.orgId')=:orgId AND json_extract(e.body,'$.source.provider') IN ('codex','claude-code') AND json_extract(e.body,'$.kind')!='thinking'
 `;}
const order=['message','edit','claim','claim-end','inbox','resource','assignment','assignment-accepted','reaction','native'];
export function readHistoryPage(controller,memberId,input={},projection){
 const s=controller.store,db=s.db,a=access(s,memberId);
 if(!plain(input)||Object.keys(input).some(k=>!['query','snapshot','cursor','limit'].includes(k)))bad('HISTORY_INPUT','Use the current History request.');
 const q=query(input.query),limit=input.limit??40;
 if(!Number.isSafeInteger(limit)||limit<1||limit>40||input.cursor!=null&&!token(input.cursor)||input.snapshot!=null&&!token(input.snapshot)||input.cursor&&!input.snapshot)bad('HISTORY_CURSOR','Use the original bounded History page.');
 if(!registered.has(db)){db.function('staffmor_history_text',{deterministic:true},value=>projection.text(value));registered.add(db);}
 let cache=states.get(controller);if(!cache){cache=new Map();states.set(controller,cache);}
 for(const [id,v]of cache)if(v.expires<=s.clock().getTime())cache.delete(id);
 let snap;
 if(input.snapshot){snap=cache.get(input.snapshot);if(!snap||snap.memberId!==memberId||snap.queryKey!==queryKey(q))bad('HISTORY_SNAPSHOT_EXPIRED','Check for updates to open a new History snapshot.',409);
  if(snap.permission!==a.key)bad('FORBIDDEN','History permissions changed. Open a fresh authorized view.',403);
 }else{snap=snapshot(s,memberId,q,a);cache.set(snap.id,snap);while(cache.size>32)cache.delete(cache.keys().next().value);}
 const anchor=input.cursor?snap.cursors.get(input.cursor):null;if(input.cursor&&!anchor)bad('HISTORY_CURSOR','Use the original older-page cursor.',409);
 const p={...snap.max,at:snap.at,memberId,orgId:s.id,search:q.search.toLowerCase(),agent:q.agentId,person:q.personId,conversation:q.conversationId,task:q.taskId,from:q.from,to:q.to};
 const channels=a.channels.map((v,i)=>(p['c'+i]=v,':c'+i));
 const names=Object.fromEntries(Object.entries({...snap.actors,...snap.members}).map(([k,v])=>[k,projection.text(v)]));
 db.function('staffmor_history_actor',v=>names[v]||'');
 const raw=`WITH originals AS (${records()}), projected AS (SELECT *,${iso} stamp,
  rid*16+CASE family ${order.map((f,i)=>`WHEN '${f}' THEN ${i}`).join(' ')} END seq,
  family||':'||rid id,${q.search?'staffmor_history_text(text)':'NULL'} safe_text FROM originals)
 SELECT * FROM projected WHERE (channel IN (${channels.join(',')||'NULL'}) OR family='resource' AND channel IS NULL) AND stamp IS NOT NULL
 AND (:search='' OR instr(lower(safe_text||' '||action||' '||staffmor_history_actor(coalesce(seat,member))),:search)>0)
 AND (:agent='' OR seat=:agent OR family IN ('message','edit') AND EXISTS(SELECT 1 FROM mentions n WHERE n.message_id=item AND n.target_kind='seat' AND n.target_id=:agent))
 AND (:person='' OR seat=:person OR member=:person OR family IN ('message','edit') AND EXISTS(SELECT 1 FROM mentions n WHERE n.message_id=item AND n.target_kind IN ('seat','member') AND n.target_id=:person))
 AND (:conversation='' OR channel=:conversation AND EXISTS(SELECT 1 FROM channels c WHERE c.id=channel AND (c.kind='direct' OR c.conversation=1)))
 AND (:task='' OR coalesce(task,item)=:task)
 AND (:from='' OR substr(stamp,1,10)>=:from) AND (:to='' OR substr(stamp,1,10)<=:to)
 ${q.type==='all'?"AND family!='resource'":q.type==='chats'?"AND kind IN ('owner','agent','tool','artifact','approval','turn','skill','steering','office')":q.type==='agent-to-agent'?"AND kind='exchange'":q.type==='resources'?"AND kind='resource'":`AND kind='${q.type==='tasks'?'task':'subtask'}'`}
 ${anchor?'AND (stamp<:before OR stamp=:before AND seq<:beforeSeq)':''}
 ORDER BY stamp DESC,seq DESC LIMIT :take`;
 if(anchor){p.before=anchor.at;p.beforeSeq=anchor.seq;}p.take=limit+1;
 const rows=db.prepare(raw).all(p),events=[];let bytes=0;
 for(const r of rows.slice(0,limit)){
  let e;if(r.family==='native'){try{e=projection.event(JSON.parse(r.body));}catch{bad('HISTORY_SOURCE_INVALID','One recorded native source could not be verified.',409);}
   if(e.source.orgId!==s.id||e.source.channelId!==r.channel||e.source.taskId!==r.task||s.messageRow(r.task).channel_id!==r.channel)bad('HISTORY_SOURCE_INVALID','The native record no longer matches its original task.',409);
  }else if(r.family==='resource'){
   const original=r.channel?{provider:'office',orgId:s.id,channelId:r.channel,itemId:r.item,...(r.task?{taskId:r.task}:{}),...(r.seat?{seatId:r.seat}:{})}:null;
   e={kind:r.kind,status:r.status,text:r.safe_text??projection.text(r.text),source:{provider:'coordination',orgId:s.id,...JSON.parse(r.extra),...(original?{original}:{})}};
  }else{e={kind:r.kind,status:r.status,text:r.safe_text??projection.text(r.text),source:{provider:'office',orgId:s.id,channelId:r.channel,itemId:r.item,...(r.task?{taskId:r.task}:{}),...(r.seat?{seatId:r.seat}:{})}};}
  const event={...e,id:r.id,seq:r.seq,at:r.stamp,visibility:'public-projection',text:projection.text(e.text),actorName:names[r.seat||r.member]|| (['office','coordination'].includes(r.provider)?'Staffmor':r.provider==='codex'?'Codex':'Claude Code'),actionLabel:r.action,...(r.family==='edit'&&r.extra?{version:Number(r.extra)}:{})};
  if(!Number.isSafeInteger(event.seq))bad('HISTORY_SOURCE_INVALID','The original record sequence exceeds the supported bound.',409);
  const size=Buffer.byteLength(JSON.stringify(event));if(bytes+size>70000)break;bytes+=size;events.push(event);
 }
 if(access(s,memberId).key!==a.key)bad('FORBIDDEN','History permissions changed.',403);
 const hasMore=rows.length>events.length;let nextCursor=null;
 if(hasMore&&events.length){const last=events.at(-1);nextCursor='older-'+randomUUID();snap.cursors.set(nextCursor,{at:last.at,seq:last.seq});while(snap.cursors.size>512)snap.cursors.delete(snap.cursors.keys().next().value);}
 const currentResources=q.type==='resources'?s.coordination.read({member:a.m}):null;
 return {orgId:s.id,queryKey:queryKey(q),snapshot:snap.id,events,hasMore,nextCursor,searchScope:'authorized-records',...(currentResources?{currentResources}:{}),
  coverage:{state:'partial',label:q.type==='resources'?'Recorded resource events.':'Original office messages, edits, work claims, assignments and your request actions.',
   detail:'Resource events are available through the separate Resources filter; their body-free original metadata and private task links remain restricted. Native tool/results/approval updates include only already recorded authorized runtime events; original desktop conversations are not imported. Report text is retained, but earlier task outcomes were not recorded per report. Delivery receipts and settings/security changes are not a complete audit here.'}};
}
