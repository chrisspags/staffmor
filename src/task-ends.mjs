import {createHash} from 'node:crypto';
import {newId,isId} from './ids.mjs';
import {InputError,obj,str,clientId as checkClientId} from './validate.mjs';
import {requestTaskStop} from './task-execution-stop.mjs';
import {taskControlView} from './task-controls.mjs';
export const TASK_ENDS_SQL=`CREATE TABLE IF NOT EXISTS task_ends (
 item_id TEXT PRIMARY KEY REFERENCES messages(id),
 quiet_at TEXT, quiet_source TEXT, wrap_at TEXT, wrap_message_id TEXT,
 closed_at TEXT, closed_reason TEXT, closed_from TEXT, closed_message_id TEXT, accepted_at TEXT, member_id TEXT,
 updated_at TEXT NOT NULL
);`;
export const WRAP_UP_TEXT='Please wrap up this task now. If you can finish it, finish it and report it done with the result (text, files or pictures). If you cannot, report it as needs-owner, saying in one or two sentences what is left and what you need from me, and stop. Either way, end this turn with one of those two reports on this task.';
const OPEN=['working','waiting-for-assistant'];
const fail=(code,message,status=409)=>{throw new InputError(message,{code,status});};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const HELD=`SELECT d.message_id AS id,d.state,d.updated_at,p.updated_at AS progress_at FROM deliveries d CROSS JOIN messages m ON m.id=d.message_id
 LEFT JOIN task_progress p ON p.task_id=coalesce(m.task_id,m.id)
 LEFT JOIN task_execution_stops s ON s.task_id=coalesce(m.task_id,m.id) AND s.state='stop-requested'
 WHERE d.state IN ('working','waiting-for-assistant') AND s.task_id IS NULL AND coalesce(json_extract(p.body,'$.type'),'')<>'recurring'`;
const PUT_QUIET=`INSERT INTO task_ends(item_id,quiet_at,quiet_source,updated_at) VALUES(?,?,?,?)
 ON CONFLICT(item_id) DO UPDATE SET quiet_at=excluded.quiet_at,quiet_source=excluded.quiet_source,updated_at=excluded.updated_at`;

export function carryOverQuiet(db,clock){
 const now=clock().toISOString();let n=0;
 const rows=db.prepare(HELD+` AND d.state='working'`).all();
 const put=db.prepare(PUT_QUIET);
 for(const r of rows){
  const c=db.prepare('SELECT claimed_at,lease_until FROM claims WHERE message_id=? AND ended_at IS NULL').get(r.id);
  if(!c||!(c.lease_until<=now))continue;
  const last=db.prepare("SELECT max(created_at) AS at FROM messages WHERE reply_to=? AND kind='report'").get(r.id)?.at;
  const progress=db.prepare('SELECT p.updated_at FROM task_progress p CROSS JOIN messages m ON p.task_id=coalesce(m.task_id,m.id) WHERE m.id=?').get(r.id)?.updated_at;
  const at=[r.updated_at,c.claimed_at,last,progress].filter(x=>typeof x==='string').sort().pop();
  put.run(r.id,at,'carried-over',now);n++;
 }
 console.error('[staffmor] task ends: table made; '+n+' working task'+(n===1?'':'s')+' with a lapsed claim carried over as gone quiet');
 return n;
}

const turnNotices=new WeakMap();
const turnKey=(seatId,provider,sessionId,turnId)=>JSON.stringify([seatId,provider,sessionId,turnId]);
const turnStarts=new WeakMap(),seatEnds=new WeakMap();
const mapOf=(w,store)=>{let m=w.get(store);if(!m)w.set(store,m=new Map());return m;};
export function noteTurnNotices(store,{seatId,provider,sessionId,turnId,noticeIds}){
 if(turnId){const s=mapOf(turnStarts,store),k=turnKey(seatId,provider,sessionId,turnId);if(!s.has(k)){s.set(k,store.clock().toISOString());if(s.size>500)s.delete(s.keys().next().value);}}
 if(!turnId||!Array.isArray(noticeIds)||!noticeIds.length)return;
 let m=turnNotices.get(store);if(!m)turnNotices.set(store,m=new Map());
 m.set(turnKey(seatId,provider,sessionId,turnId),noticeIds.filter(id=>isId('ntc',id)).slice(0,100));
 if(m.size>500)m.delete(m.keys().next().value);
}

export function turnScope(store,{seatId,provider=null,sessionId=null,turnId=null,noticeIds=null}){
 const k=turnKey(seatId,provider,sessionId,turnId),given=new Set(),ids=[...(Array.isArray(noticeIds)?noticeIds:[]),...(turnId?turnNotices.get(store)?.get(k)||[]:[])];
 for(const id of ids)if(isId('ntc',id)){const n=store.db.prepare('SELECT step_id,message_id FROM notices WHERE id=?').get(id);if(n)given.add(n.step_id||n.message_id);}
 return {given,from:(turnId&&turnStarts.get(store)?.get(k))||seatEnds.get(store)?.get(seatId)||null};
}
export function markQuietOnTurnEnd(store,{seatId,provider=null,sessionId=null,turnId=null,noticeIds=null,at,skip=null}){
 const mine=seatId==='staffmor'?' AND m.to_staffmor=1':' AND m.to_staffmor=0 AND m.assignee_id=?';
 const rows=store.db.prepare(HELD+mine).all(...(seatId==='staffmor'?[]:[seatId]));
 const turn=new Set(),k=turnKey(seatId,provider,sessionId,turnId),given=turnId?turnNotices.get(store)?.get(k)||[]:[];
 if(turnId)turnNotices.get(store)?.delete(k);
 for(const id of [...(Array.isArray(noticeIds)?noticeIds:[]),...given])if(isId('ntc',id)){const n=store.db.prepare('SELECT step_id,message_id FROM notices WHERE id=?').get(id);if(n)turn.add(n.step_id||n.message_id);}
 const ends=mapOf(seatEnds,store),from=(turnId&&turnStarts.get(store)?.get(k))||ends.get(seatId)||null;
 if(turnId)turnStarts.get(store)?.delete(k);
 ends.set(seatId,at);
 const began=store.db.prepare('SELECT max(m.created_at,coalesce((SELECT max(c.claimed_at) FROM claims c WHERE c.message_id=m.id AND c.ended_at IS NULL),\'\')) AS at FROM messages m WHERE m.id=?');
 const put=store.db.prepare(PUT_QUIET),had=store.db.prepare('SELECT quiet_at,wrap_at FROM task_ends WHERE item_id=?');let n=0;
 store.tx(()=>{for(const r of rows){
  if(skip?.has(r.id))continue;
  const own=[r.updated_at,r.progress_at].filter(x=>typeof x==='string').sort().pop()||'';
  if(r.state==='waiting-for-assistant'&&!turn.has(r.id))continue;if(own>at)continue;
  if(r.state==='working'&&from&&(began.get(r.id)?.at||'')>=from)continue;
  const e=had.get(r.id);if(e?.quiet_at&&e.quiet_at>=own&&!(e.wrap_at&&e.wrap_at>=e.quiet_at))continue;
  put.run(r.id,at,'turn-end',at);n++;
 }});
 if(n)store.touch();
 return n;
}

export function taskEndView(row,item){
 const q=row?.quiet_at||null,open=OPEN.includes(item.state)&&!row?.closed_at;
 const quiet=open&&q&&q>=String(item.updatedAt||'')&&!(row.wrap_at&&row.wrap_at>=q)&&item.executionStop?.state!=='stop-requested'&&item.progress?.type!=='recurring';
 return {version:1,quietSince:quiet?q:null,quietSource:quiet?row.quiet_source||null:null,wrapAt:row?.wrap_at||null,
  closedAt:row?.closed_at||null,closedReason:row?.closed_reason||null,acceptedAt:row?.accepted_at||null};
}
export function withTaskEnds(store,items){
 const rows=new Map();
 try{if(items.length)for(const r of store.db.prepare('SELECT * FROM task_ends WHERE item_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(items.map(i=>i.id))))rows.set(r.item_id,r);}catch{return items;}
 for(const i of items)i.ending=taskEndView(rows.get(i.id),i);
 return items;
}

export function applyTaskEnds(store,input){
 obj(input,'Task ends',['memberId','clientId','op','items','reason'],['clientId','op','items']);
 checkClientId(input.clientId,'The retry key');
 if(!['wrap-up','close','accept'].includes(input.op))fail('INVALID_INPUT','Choose wrap-up, close or accept.',422);
 if(!Array.isArray(input.items)||!input.items.length||input.items.length>50||input.items.some(id=>!isId('msg',id))||new Set(input.items).size!==input.items.length)fail('INVALID_INPUT','Name 1 to 50 different tasks.',422);
 if(input.reason!==undefined&&input.op!=='close')fail('INVALID_INPUT','A reason belongs to Close only.',422);
 const reason=input.reason===undefined||input.reason===''?'':str(input.reason,'The reason',{min:1,max:200});
 const member=store.requireActiveMember(input.memberId||store.ownerMember()?.id);
 if(member.role!=='owner')fail('NOT_ALLOWED','Only the owner ends tasks.',403);
 const fingerprint=hash(['task-ends',input.op,input.items,reason]);
 return store.tx(()=>{
  const prior=store.db.prepare('SELECT * FROM task_control_receipts WHERE member_id=? AND client_id=?').get(member.id,input.clientId);
  if(prior){if(prior.fingerprint!==fingerprint)fail('CLIENT_ID_REUSED','That retry key belongs to a different change.');return {...JSON.parse(prior.reply),replayed:true};}
  const t=store.clock().toISOString(),out=[];
  const end=(id,cols)=>{const keys=Object.keys(cols);store.db.prepare(`INSERT INTO task_ends(item_id,${keys.join(',')},updated_at) VALUES(?,${keys.map(()=>'?').join(',')},?)
   ON CONFLICT(item_id) DO UPDATE SET ${keys.map(k=>k+'=excluded.'+k).join(',')},updated_at=excluded.updated_at`).run(id,...keys.map(k=>cols[k]),t);};
  for(const id of input.items){
   const r=store.messageRow(id),d=store.db.prepare('SELECT * FROM deliveries WHERE message_id=?').get(id);
   if(!r||!d||!store.canSee(member,r.channel_id)){out.push({id,ended:false,why:'not-found'});continue;}
   const row=store.db.prepare('SELECT * FROM task_ends WHERE item_id=?').get(id);
   const asking=d.state==='needs-owner'||Boolean(store.db.prepare("SELECT 1 FROM work_blockers WHERE item_id=? AND state NOT IN ('resolved','superseded') LIMIT 1").get(id));
   if(input.op==='accept'){
    if(d.state!=='done'){out.push({id,ended:false,why:'not-done'});continue;}
    if(!row?.accepted_at)end(id,{accepted_at:t,member_id:member.id});
    out.push({id,ended:true});continue;
   }
   if(!OPEN.includes(d.state)||asking){out.push({id,ended:false,why:asking?'asks-you':'not-open'});continue;}
   if(input.op==='wrap-up'){
    const item=store.overviewItems?store.overviewItems([id],member.id)[0]:null;
    const view=taskEndView(row,item||{state:d.state,updatedAt:d.updated_at});
    if(!view.quietSince){out.push({id,ended:false,why:'not-quiet'});continue;}
    const sent=store.post({channelId:r.channel_id,clientId:'wrap-'+hash([input.clientId,id]).slice(0,40),text:WRAP_UP_TEXT,memberId:member.id,replyTo:id});
    const messageId=sent.message?.id||null;
    end(id,{wrap_at:t,wrap_message_id:messageId,member_id:member.id});
    out.push({id,ended:true,messageId});continue;
   }
   const view=taskControlView(store,member,id);
   requestTaskStop(store,view,member.id,t);
   store.endClaim(id,'closed by the owner',t);
   store.setState(id,d.seat_id,'failed','owner',member.name+' closed this'+(reason?': '+reason:'.'),t);
   const noteId=newId('msg');
   store.db.prepare(`INSERT INTO messages(id,channel_id,author,kind,text,member_id,reply_to,task_id,created_at,context) VALUES(?,?,'owner','note',?,?,?,?,?,?)`)
    .run(noteId,r.channel_id,'Closed by '+member.name+'.'+(reason?' Reason: '+reason+(/[.!?]$/.test(reason)?'':'.'):'')+' Nothing was deleted: the task, its reports and its history stay here.',member.id,r.id,r.task_id||r.id,t,JSON.stringify({taskEnd:{version:1,op:'close',itemId:r.id,from:d.state}}));
   store.db.prepare('INSERT INTO member_attention (member_id, message_id, dismissed_at) VALUES (?, ?, ?) ON CONFLICT (member_id, message_id) DO UPDATE SET dismissed_at = excluded.dismissed_at').run(member.id,id,t);
   end(id,{closed_at:t,closed_reason:reason||null,closed_from:d.state,closed_message_id:noteId,member_id:member.id});
   out.push({id,ended:true,messageId:noteId});
  }
  store.touch();
  const reply={format:'staffmor.task-ends-receipt',version:1,op:input.op,at:t,items:out,ended:out.filter(x=>x.ended).length,replayed:false};
  store.db.prepare('INSERT INTO task_control_receipts(member_id,client_id,fingerprint,reply,at) VALUES(?,?,?,?,?)').run(member.id,input.clientId,fingerprint,JSON.stringify(reply),t);
  return reply;
 });
}

export function acceptFromForYouMarks(store,memberId,keys){
 const ids=[...new Set(keys.map(k=>/^news-(msg_[A-Za-z0-9_-]+)$/.exec(k)?.[1]).filter(Boolean))];
 if(!ids.length)return 0;
 const member=store.requireActiveMember(memberId);if(member.role!=='owner')return 0;
 const t=store.clock().toISOString();let n=0;
 store.tx(()=>{for(const id of ids){
  const r=store.messageRow(id),d=store.db.prepare('SELECT state,updated_at FROM deliveries WHERE message_id=?').get(id);
  if(!r||d?.state!=='done'||!store.canSee(member,r.channel_id))continue;
  store.db.prepare(`INSERT INTO member_attention (member_id, message_id, seen_at, seen_rev) VALUES (?, ?, ?, ?)
   ON CONFLICT (member_id, message_id) DO UPDATE SET seen_at = excluded.seen_at, seen_rev = CASE WHEN seen_rev IS NULL OR excluded.seen_rev > seen_rev THEN excluded.seen_rev ELSE seen_rev END`).run(member.id,id,t,d.updated_at);
  n+=store.db.prepare(`INSERT INTO task_ends(item_id,accepted_at,member_id,updated_at) VALUES(?,?,?,?)
   ON CONFLICT(item_id) DO UPDATE SET accepted_at=coalesce(task_ends.accepted_at,excluded.accepted_at),member_id=coalesce(task_ends.member_id,excluded.member_id),updated_at=excluded.updated_at WHERE task_ends.accepted_at IS NULL`).run(id,t,member.id,t).changes;
 }});
 return n;
}

export function taskEndCounts(store){
 const byState=Object.fromEntries(store.db.prepare('SELECT state,count(*) AS n FROM deliveries GROUP BY state').all().map(r=>[r.state,r.n]));
 const e=store.db.prepare(`SELECT count(*) AS marked,coalesce(sum(quiet_source='carried-over'),0) AS carried,coalesce(sum(wrap_at IS NOT NULL),0) AS wrapped,
  coalesce(sum(closed_at IS NOT NULL),0) AS closed,coalesce(sum(accepted_at IS NOT NULL),0) AS accepted FROM task_ends`).get();
 const quiet=store.db.prepare(`SELECT count(*) AS n FROM task_ends e CROSS JOIN deliveries d ON d.message_id=e.item_id CROSS JOIN messages m ON m.id=e.item_id
  LEFT JOIN task_progress p ON p.task_id=coalesce(m.task_id,m.id) LEFT JOIN task_execution_stops s ON s.task_id=coalesce(m.task_id,m.id) AND s.state='stop-requested'
  WHERE d.state IN ('working','waiting-for-assistant') AND e.closed_at IS NULL AND e.quiet_at IS NOT NULL AND e.quiet_at>=d.updated_at AND (p.updated_at IS NULL OR e.quiet_at>=p.updated_at)
  AND (e.wrap_at IS NULL OR e.wrap_at<e.quiet_at) AND s.task_id IS NULL AND coalesce(json_extract(p.body,'$.type'),'')<>'recurring'
  AND NOT EXISTS (SELECT 1 FROM work_blockers b WHERE b.item_id=e.item_id AND b.state NOT IN ('resolved','superseded','checking'))`).get().n;
 const open=(byState['working']||0)+(byState['waiting-for-assistant']||0)+(byState['needs-owner']||0)+(byState['simulated']||0);
 const out={format:'staffmor.task-end-counts',version:1,at:store.clock().toISOString(),byState,open,goneQuiet:quiet,carriedOver:e.carried,wrapUpAsked:e.wrapped,closed:e.closed,accepted:e.accepted};
 console.error('[staffmor] task ends: counted '+JSON.stringify({open,goneQuiet:quiet,closed:e.closed,accepted:e.accepted,wrapUpAsked:e.wrapped,byState}));
 return out;
}
