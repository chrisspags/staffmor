import {blockerRow,blockerView,markBlockerDecision,askKind,closeAsk,waitingAsks,isWaitingAsk,decisionsByRequest} from './work-blockers.mjs';
import {createHash} from 'node:crypto';
import {newId,isId} from './ids.mjs';
import {InputError,clientId as checkClientId,oneOf} from './validate.mjs';
export const INBOX_DECISIONS_SQL=`
CREATE TABLE inbox_decisions (
 member_id TEXT NOT NULL REFERENCES members(id), request_id TEXT NOT NULL REFERENCES messages(id),
 item_id TEXT NOT NULL REFERENCES messages(id), client_id TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('approve','deny','chat')),
 event_id TEXT NOT NULL UNIQUE REFERENCES messages(id), channel_id TEXT REFERENCES channels(id),
 recipient_id TEXT REFERENCES seats(id), work_id TEXT REFERENCES messages(id), route_error TEXT, at TEXT NOT NULL,
 PRIMARY KEY(member_id,request_id), UNIQUE(member_id,client_id)
);
CREATE INDEX inbox_decisions_by_channel ON inbox_decisions(member_id,channel_id,at);
CREATE INDEX inbox_decisions_by_item ON inbox_decisions(item_id,at);
CREATE INDEX inbox_decisions_by_work ON inbox_decisions(work_id,at);
`;
const fail=(code,message)=>{throw new InputError(message,{status:409,code})};
const clip=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;
function owner(store,memberId){const m=memberId?store.requireActiveMember(memberId):store.ownerMember();if(m.role!=='owner')throw new InputError('Only the owner may decide this request.',{status:403,code:'NOT_ALLOWED'});return m;}
export function approveOption(...texts){
 for(const t of texts){const m=/Approve\s*=\s*([^;\n]+)/i.exec(String(t||''));if(m&&m[1].trim())return m[1].trim().replace(/\.$/,'');}
 return null;
}
export function decisionView(store,row,reads=null){
 if(!row)return null;
 const eventContext=(()=>{try{const c=store.messageRow(row.event_id)?.context;const j=c?JSON.parse(c):null;return j?.ownerDecision?.option||null;}catch{return null;}})();
 const item=reads?reads.messages.get(row.item_id):store.messageRow(row.item_id),request=reads?reads.messages.get(row.request_id):store.messageRow(row.request_id),recipient=row.recipient_id?store.seat(row.recipient_id):null;
 const n=reads ? [reads.notices.get(row.event_id),reads.notices.get(row.work_id||row.event_id)].filter(Boolean).sort((a,b)=>b.seq-a.seq)[0] : store.db.prepare(`SELECT n.*,o.delivery,o.uncertain_at,o.declined_at FROM notices n LEFT JOIN notice_outcomes o ON o.notice_id=n.id WHERE n.seq IN (SELECT max(seq) FROM notices WHERE message_id=? UNION ALL SELECT max(seq) FROM notices WHERE message_id=?) ORDER BY n.seq DESC LIMIT 1`).get(row.event_id,row.work_id||row.event_id);
 const answered=row.channel_id&&store.db.prepare(`SELECT id FROM messages WHERE channel_id=? AND author='assistant' AND coalesce(speaker_seat_id,'')=? AND reply_to=? ORDER BY seq LIMIT 1`).get(row.channel_id,row.recipient_id||'',row.event_id);
 const activity=store.conversationActivityFor(row.event_id);
 const state=row.route_error?'handoff-unavailable':answered?'replied':n?.declined_at?'declined':n?.uncertain_at?'uncertain':activity&&!activity.stale&&activity.state==='working'?'working':n?.delivery==='started'||n?.delivery==='accepted-active'?'picked-up':n?.acked_at?'delivered':'queued';
 return {version:1,itemId:row.item_id,requestId:row.request_id,eventId:row.event_id,decision:row.decision,status:row.decision==='approve'?'approved':row.decision==='deny'?'declined':row.decision,option:eventContext,by:(()=>{const m=store.member(row.member_id);return m?{id:m.id,name:m.name}:null;})(),at:row.at,
  sourceChannelId:item.channel_id,channelId:row.channel_id,recipient:recipient?{seatId:recipient.id,name:recipient.name,staffmor:false}:{seatId:null,name:'Staffmor',staffmor:true},
  title:clip(item.text,200),question:clip(request.text,1000),state,workItemId:row.decision==='approve'?(row.work_id||row.item_id):null,
  blocker:blockerView(store,reads?.blockers?reads.blockers.get(row.request_id):blockerRow(store,row.request_id),reads?.blockerDecisions?{decision:reads.blockerDecisions.get(row.request_id)||null}:null),
  fallback:!row.recipient_id&&item.to_staffmor!==1,connected:store.connected(row.recipient_id),canRetry:!!row.route_error};
}
const inTask=(store,row)=>Boolean(row&&store.db.prepare('SELECT reply_to FROM messages WHERE id=?').get(row.event_id)?.reply_to);
export function readChannelDecisions(store,channels){
 const rows=[],out=new Map(),reads={messages:new Map(),notices:new Map()};
 const select=store.db.prepare('SELECT d.* FROM inbox_decisions d JOIN messages e ON e.id=d.event_id WHERE d.member_id=? AND d.channel_id=? AND e.reply_to IS NULL ORDER BY d.at DESC,d.rowid DESC LIMIT 1');
 for(const c of channels)if(c.kind==='direct'&&c.member_id){const row=select.get(c.member_id,c.id);out.set(c.id,null);if(row)rows.push(row);}
 const ids=[...new Set(rows.flatMap(r=>[r.item_id,r.request_id]))],events=[...new Set(rows.flatMap(r=>[r.event_id,r.work_id||r.event_id]))];
 for(let i=0;i<ids.length;i+=128)for(const m of store.db.prepare('SELECT * FROM messages WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids.slice(i,i+128))))reads.messages.set(m.id,m);
 for(let i=0;i<events.length;i+=128)for(const n of store.db.prepare('SELECT n.*,o.delivery,o.uncertain_at,o.declined_at FROM notices n LEFT JOIN notice_outcomes o ON o.notice_id=n.id WHERE n.seq IN (SELECT max(seq) FROM notices WHERE message_id IN (SELECT value FROM json_each(?)) GROUP BY message_id)').all(JSON.stringify(events.slice(i,i+128))))reads.notices.set(n.message_id,n);
 for(const row of rows)out.set(row.channel_id,decisionView(store,row,reads));
 return out;
}
export function batchDecisionReads(store,decisionRows,extraRequestIds=[]){
 const reads={messages:new Map(),notices:new Map(),blockers:new Map(),blockerDecisions:new Map()};
 const rows=(decisionRows||[]).filter(Boolean);if(!rows.length&&!extraRequestIds.length)return reads;
 const ids=[...new Set(rows.flatMap(r=>[r.item_id,r.request_id]))],events=[...new Set(rows.flatMap(r=>[r.event_id,r.work_id||r.event_id]))];
 for(let i=0;i<ids.length;i+=128)for(const m of store.db.prepare('SELECT * FROM messages WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids.slice(i,i+128))))reads.messages.set(m.id,m);
 for(let i=0;i<events.length;i+=128)for(const n of store.db.prepare('SELECT n.*,o.delivery,o.uncertain_at,o.declined_at FROM notices n LEFT JOIN notice_outcomes o ON o.notice_id=n.id WHERE n.seq IN (SELECT max(seq) FROM notices WHERE message_id IN (SELECT value FROM json_each(?)) GROUP BY message_id)').all(JSON.stringify(events.slice(i,i+128))))reads.notices.set(n.message_id,n);
 const requestIds=[...new Set([...rows.map(r=>r.request_id),...extraRequestIds].filter(Boolean))];
 for(let i=0;i<requestIds.length;i+=128)for(const b of store.db.prepare('SELECT * FROM work_blockers WHERE request_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(requestIds.slice(i,i+128))))reads.blockers.set(b.request_id,b);
 reads.blockerDecisions=decisionsByRequest(store,requestIds);
 return reads;
}
export function decisionForChannel(store,memberId,channelId){return decisionView(store,store.db.prepare('SELECT d.* FROM inbox_decisions d JOIN messages e ON e.id=d.event_id WHERE d.member_id=? AND d.channel_id=? AND e.reply_to IS NULL ORDER BY d.at DESC,d.rowid DESC LIMIT 1').get(memberId,channelId));}
export function decisionNotice(store,messageId){
 const row=store.db.prepare('SELECT * FROM inbox_decisions WHERE event_id=? OR (work_id=? AND work_id!=item_id) LIMIT 1').get(messageId,messageId);
 if(!row||inTask(store,row))return null;
 const m=store.member(row.member_id);if(!m||m.role!=='owner'||m.state!=='active')return null;
 return {...decisionView(store,row),owner:{id:m.id,name:m.name},originalRequest:store.messageRow(row.request_id).text};
}
function route(store,row,step,t){
 const seat=step.assignee_id?store.seat(step.assignee_id):null;
 const assigned=seat?.enabled&&!seat.sharedOnly&&seat.runtime==='assistant'&&store.connected(seat.id)?seat:null;
 const channel=store.openDirect({seatId:assigned?.id||null,memberId:row.member_id}).channel;
 let workId=step.id;
 if(row.decision==='approve'&&!blockerRow(store,row.request_id)){
  if((assigned?.id||null)!==(step.to_staffmor===1?null:step.assignee_id)){
   const r=store.post({channelId:step.channel_id,memberId:row.member_id,clientId:'decision-work-'+createHash('sha256').update(row.event_id).digest('hex').slice(0,32),text:'The owner approved only this request: '+store.messageRow(row.request_id).text,toStaffmor:true,handoffOf:step.id});
   workId=r.message.id;
  }else store.setState(step.id,assigned?.id||null,'waiting-for-assistant','owner','Approved request; pickup has not been confirmed.',t);
 }
 store.db.prepare('UPDATE messages SET channel_id=?,assignee_id=?,to_staffmor=? WHERE id=?').run(channel.id,assigned?.id||null,assigned?0:1,row.event_id);
 store.db.prepare('UPDATE inbox_decisions SET channel_id=?,recipient_id=?,work_id=?,route_error=NULL WHERE event_id=?').run(channel.id,assigned?.id||null,workId,row.event_id);
 if(row.decision!=='approve'||workId===step.id)store.addNotice({messageId:row.event_id,seatId:assigned?.id||null,staffmor:!assigned,stepId:row.event_id,t});
}
export function decideInbox(store,{messageId,requestId,decision,clientId,memberId=null}){
 checkClientId(clientId,'The retry key');oneOf(decision,'The decision',['approve','deny','chat']);
 if(!isId('msg',messageId)||!isId('msg',requestId))fail('INVALID','Name the original item and request.');
 return store.tx(()=>{
  const m=owner(store,memberId),key=store.db.prepare('SELECT * FROM inbox_decisions WHERE member_id=? AND client_id=?').get(m.id,clientId);
  if(key&&(key.item_id!==messageId||key.request_id!==requestId||key.decision!==decision))fail('CLIENT_ID_REUSED','This retry key belongs to another decision.');
  const prior=store.db.prepare('SELECT * FROM inbox_decisions WHERE member_id=? AND request_id=?').get(m.id,requestId);
  if(prior){if(prior.item_id!==messageId||prior.decision!==decision)fail('ALREADY_DECIDED','This request already has a different owner decision.');if(!store.canSee(m,store.messageRow(messageId).channel_id))fail('NOT_ALLOWED','This request is no longer available.');return {decision:decisionView(store,prior),replayed:true};}
  const step=store.workStep(messageId),d=store.db.prepare('SELECT state FROM deliveries WHERE message_id=?').get(messageId);
  const latest=store.db.prepare(`SELECT id,seq FROM messages WHERE reply_to=? AND kind='report' ORDER BY seq DESC LIMIT 1`).get(messageId);
  if(!store.canSee(m,step.channel_id))fail('NOT_ALLOWED','This request is no longer available.');
  const b=blockerRow(store,requestId);
  const answered=b&&latest&&store.db.prepare("SELECT 1 FROM inbox_history h JOIN messages a ON a.id=h.action_id WHERE h.request_id=? AND h.disposition='completed' AND a.author='owner' AND a.kind='message' AND a.reply_to=? AND a.seq>?").get(requestId,messageId,latest.seq);
  const waiting=Boolean(b&&b.item_id===messageId&&isWaitingAsk(store,requestId));
  if(!d||(d.state!=='needs-owner'&&!(waiting&&d.state!=='handed-off'))||answered||(b?b.item_id!==messageId||b.state==='resolved'||(b.state==='superseded'&&!waiting):latest?.id!==requestId||store.db.prepare('SELECT 1 FROM inbox_history WHERE member_id=? AND request_id=?').get(m.id,requestId)))fail('SUPERSEDED','This request changed or was already acknowledged.');
  const t=store.clock().toISOString(),eventId=newId('msg'),row={member_id:m.id,item_id:messageId,request_id:requestId,client_id:clientId,decision,event_id:eventId,at:t};
  if(decision!=='chat')return answerInTask(store,{m,step,b,row,requestId,clientId,decision,t});
  store.db.prepare(`INSERT INTO messages(id,channel_id,author,member_id,kind,text,context,created_at) VALUES(?,?,'staffmor',?,'note',?,?,?)`).run(eventId,step.channel_id,m.id,({approve:b?'Owner approved only the supported recovery action. The original task remains blocked; do not repeat the blocked effect until the original worker verifies recovery.':'Owner approved the disclosed request.',deny:'Owner declined the request; ask for an alternative.',chat:'Owner acknowledged the request; continue in chat without executing it.'})[decision],JSON.stringify({ownerDecision:{version:1,requestId,itemId:messageId,decision,...stillWaits(store,messageId,requestId)}}),t);
  store.db.prepare(`INSERT INTO inbox_decisions(member_id,request_id,item_id,client_id,decision,event_id,route_error,at) VALUES(?,?,?,?,?,?,'pending',?)`).run(m.id,requestId,messageId,clientId,decision,eventId,t);
  store.db.prepare(`INSERT INTO inbox_history(member_id,request_id,item_id,disposition,action_id,at) VALUES(?,?,?,'completed',?,?)
   ON CONFLICT(member_id,request_id) DO UPDATE SET disposition='completed',item_id=excluded.item_id,action_id=excluded.action_id,at=excluded.at`).run(m.id,requestId,messageId,eventId,t);
  markBlockerDecision(store,row);
  if(decision!=='approve'){store.endClaim(step.id,'owner '+decision+' decision: original request held',t);store.setState(step.id,step.assignee_id,'needs-owner','owner','Acknowledged; original execution is held. Continue in the decision conversation.',t);}
  store.db.exec('SAVEPOINT inbox_decision_route');
  try{route(store,row,step,t);store.db.exec('RELEASE inbox_decision_route');}
  catch(e){store.db.exec('ROLLBACK TO inbox_decision_route; RELEASE inbox_decision_route');store.db.prepare('UPDATE inbox_decisions SET route_error=? WHERE event_id=?').run(e.code||'HANDOFF_UNAVAILABLE',eventId);}
  store.touch();return {decision:decisionView(store,store.db.prepare('SELECT * FROM inbox_decisions WHERE event_id=?').get(eventId)),replayed:false};
 });
}
function stillWaits(store,itemId,requestId){const ids=waitingAsks(store,itemId,requestId);return ids.length?{stillWaitsOn:ids}:{};}
function answerInTask(store,{m,step,b,row,requestId,clientId,decision,t}){
 const one=s=>String(s||'').replace(/\s+/g,' ').trim(),clip=(s,n)=>{s=one(s);return s.length>n?s.slice(0,n-1)+'…':s;};
 const who=one(m.name)||'The owner',line=clip(b?b.reason:store.messageRow(requestId).text,400),done=decision==='approve'&&askKind(b)==='action';
 const seatId=step.to_staffmor===1?null:step.assignee_id,seat=seatId?store.seat(seatId):null,agent=seat?.name||'Staffmor',holder=store.activeClaim(step.id);
 const others=stillWaits(store,step.id,requestId),remaining=(others.stillWaitsOn||[]).length
  +(()=>{const d=store.db.prepare('SELECT state FROM deliveries WHERE message_id=?').get(step.id);if(!d||d.state!=='needs-owner')return 0;const latest=store.db.prepare("SELECT id FROM messages WHERE reply_to=? AND kind='report' ORDER BY seq DESC LIMIT 1").get(step.id);return latest&&latest.id!==requestId&&!store.db.prepare('SELECT 1 FROM inbox_decisions WHERE request_id=?').get(latest.id)&&!store.db.prepare('SELECT 1 FROM work_blockers WHERE request_id=?').get(latest.id)?1:0;})();
 const replaced=b?.state==='superseded';
 const text=decision==='deny'?who+' declined: '+line+(remaining>0?'\nThis ask ends here. The task still waits on '+remaining+' more.':'\nThis task is stopped.')
  :done?who+' says it is done: '+clip(b.action_text,400)
  :who+' approved: '+line;
 const option=decision==='approve'?approveOption(b?.reason,b?.action_text,store.messageRow(requestId).text):null;
 const context={ownerDecision:{version:1,requestId,itemId:step.id,decision,...(option?{option}:{}),...others},...(done&&!replaced?{blockerAction:{version:1,requestId,revision:b.revision,actionId:row.event_id}}:{})};
 store.db.prepare(`INSERT INTO messages(id,channel_id,author,member_id,kind,text,reply_to,task_id,context,created_at) VALUES(?,?,'staffmor',?,'note',?,?,?,?,?)`).run(row.event_id,step.channel_id,m.id,text,requestId,step.task_id||step.id,JSON.stringify(context),t);
 store.db.prepare(`INSERT INTO inbox_decisions(member_id,request_id,item_id,client_id,decision,event_id,channel_id,recipient_id,work_id,route_error,at) VALUES(?,?,?,?,?,?,?,?,?,NULL,?)`).run(m.id,requestId,step.id,clientId,decision,row.event_id,step.channel_id,seatId,step.id,t);
 store.db.prepare(`INSERT INTO inbox_history(member_id,request_id,item_id,disposition,action_id,at) VALUES(?,?,?,'completed',?,?)
  ON CONFLICT(member_id,request_id) DO UPDATE SET disposition='completed',item_id=excluded.item_id,action_id=excluded.action_id,at=excluded.at`).run(m.id,requestId,step.id,row.event_id,t);
 if(b){
  if(done&&!replaced)closeAsk(store,requestId,{to:'checking',eventId:row.event_id,memberId:m.id,at:t});
  else closeAsk(store,requestId,{to:decision==='deny'?'superseded':'resolved',eventId:row.event_id,memberId:m.id,detail:text,at:t});
  if(done)store.db.prepare('INSERT INTO blocker_actions(member_id,client_id,request_id,revision,event_id,at) VALUES(?,?,?,?,?,?)').run(m.id,clientId,requestId,b.revision,row.event_id,t);
 }
 if(remaining>0)store.setState(step.id,seatId,'needs-owner','owner',who+(decision==='deny'?' declined one ask. '+agent+' still waits on '+remaining+' more.':' approved. '+agent+' still waits on '+remaining+' more.'),t);
 else if(decision==='deny'){if(holder)store.endClaim(step.id,'owner declined: task stopped',t);store.setState(step.id,seatId,'failed','owner',who+' declined: '+line,t);}
 else store.setState(step.id,seatId,holder?'working':'waiting-for-assistant','owner',(done?who+' says it is done. '+agent+' checks it':who+' approved. '+agent+' goes on')+(holder?'.':' when it next picks this up.'),t);
 if(!(seat&&seat.runtime==='simulator'))store.addNotice({messageId:row.event_id,seatId,staffmor:!seatId,stepId:step.id,t});
 store.touch();return {decision:decisionView(store,store.db.prepare('SELECT * FROM inbox_decisions WHERE event_id=?').get(row.event_id)),replayed:false};
}
export function repairDecision(store,{requestId,memberId=null}){
 return store.tx(()=>{const m=owner(store,memberId),r=store.db.prepare('SELECT * FROM inbox_decisions WHERE member_id=? AND request_id=?').get(m.id,requestId);
  if(!r||!store.canSee(m,store.messageRow(r.item_id).channel_id))fail('NOT_ALLOWED','That decision is not available.');
  if(r.route_error){
   const current=store.db.prepare('SELECT event_id FROM inbox_decisions WHERE item_id=? ORDER BY at DESC,rowid DESC LIMIT 1').get(r.item_id);
   const pending=store.db.prepare('SELECT state FROM deliveries WHERE message_id=?').get(r.item_id);
   const latest=store.db.prepare(`SELECT id FROM messages WHERE reply_to=? AND kind='report' ORDER BY seq DESC LIMIT 1`).get(r.item_id);
   if(current?.event_id!==r.event_id||pending?.state==='needs-owner'&&(blockerForItem(store,r.item_id)?.request_id||latest?.id)!==r.request_id)fail('SUPERSEDED','This handoff belongs to an earlier question. Continue with the current owner request.');
   route(store,r,store.workStep(r.item_id),store.clock().toISOString());store.touch();
  }
  return {decision:decisionView(store,store.db.prepare('SELECT * FROM inbox_decisions WHERE event_id=?').get(r.event_id)),replayed:true};
 });
}
