import {newId,isId} from './ids.mjs';
import {InputError,str,obj,clientId as checkClientId} from './validate.mjs';
import {readTaskStop} from './task-execution-stop.mjs';

export const WORK_BLOCKERS_SQL = `
CREATE TABLE work_blockers (
 request_id TEXT PRIMARY KEY REFERENCES messages(id), item_id TEXT NOT NULL REFERENCES messages(id),
 claim_id TEXT REFERENCES claims(claim_id), code TEXT NOT NULL, reason TEXT NOT NULL,
 action_kind TEXT NOT NULL, action_text TEXT NOT NULL, limitation TEXT,
 revision INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL CHECK(state IN ('blocked','checking','held','resolved','superseded')),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 action_id TEXT REFERENCES messages(id), action_member_id TEXT REFERENCES members(id),
 recovery_id TEXT REFERENCES messages(id), recovery_detail TEXT
);
CREATE UNIQUE INDEX work_blockers_active_identity ON work_blockers(item_id,code,claim_id) WHERE state NOT IN ('resolved','superseded');
CREATE INDEX work_blockers_pending ON work_blockers(state,updated_at);
CREATE INDEX work_blockers_by_item ON work_blockers(item_id,state);
CREATE TABLE blocker_actions (
 member_id TEXT NOT NULL REFERENCES members(id), client_id TEXT NOT NULL,
 request_id TEXT NOT NULL REFERENCES work_blockers(request_id), revision INTEGER NOT NULL,
 event_id TEXT NOT NULL REFERENCES messages(id), at TEXT NOT NULL,
 PRIMARY KEY(member_id,client_id)
);
`;
export function migrateWorkBlockers(db){
 db.exec(WORK_BLOCKERS_SQL);
 db.exec(`INSERT INTO work_blockers(request_id,item_id,claim_id,code,reason,action_kind,action_text,state,created_at,updated_at)
 SELECT r.id,m.id,(SELECT c.claim_id FROM claims c WHERE c.message_id=m.id ORDER BY c.claimed_at DESC,c.rowid DESC LIMIT 1),
 'owner-help',substr(r.text,1,1000),'owner-decision',
 'Review this original worker request with Staffmor. Take the supported action it specifies; acknowledgement alone is not recovery.',
 CASE WHEN EXISTS(SELECT 1 FROM inbox_decisions d WHERE d.request_id=r.id AND d.decision='deny') THEN 'held' ELSE 'blocked' END,r.created_at,r.created_at
 FROM deliveries v JOIN messages m ON m.id=v.message_id JOIN messages r ON r.id=(SELECT x.id FROM messages x WHERE x.reply_to=m.id AND x.kind='report' ORDER BY x.seq DESC LIMIT 1)
 WHERE v.state='needs-owner' OR (v.state NOT IN ('done','failed','handed-off') AND EXISTS(SELECT 1 FROM inbox_decisions d WHERE d.request_id=r.id));`);
}
const fail=(code,message,status=409)=>{throw new InputError(message,{status,code});};
const kinds=['owner-decision','provide-context','original-native-app','office-connection','unsupported'];
const nativeAction={code:'native-approval',actionKind:'unsupported',
 action:'Open this original task’s Staffmor conversation and ask for a permitted alternative or a specific manual step. This connector has no native approval-response control; an Inbox acknowledgement cannot enable the blocked tool. No hidden-chat visit is required.',
 limitation:'Staffmor chat and these Inbox buttons cannot grant native tool authority. This connector does not provide a trusted native approval-response control.'};
export function checkedBlocker(input,text){
 if(input==null)return {code:'owner-help',reason:text.slice(0,1000),actionKind:'owner-decision',action:'Review the exact request above with Staffmor in the original conversation and take the supported action it specifies. The assigned worker must then verify recovery.',limitation:null};
 const x=obj(input,'The blocker',['code','reason','actionKind','action','limitation'],['code','reason','actionKind','action']);
 if(typeof x.code!=='string'||!(/^[a-z][a-z0-9-]{0,63}$/).test(x.code))fail('INVALID','Use a stable blocker code.');
 if(!kinds.includes(x.actionKind))fail('INVALID','Use a supported owner action kind.');
 return {code:x.code,reason:str(x.reason,'The exact blocker reason',{min:1,max:1000,multiline:true}),actionKind:x.actionKind,
  action:str(x.action,'The specific supported owner action',{min:1,max:600,multiline:true}),limitation:x.limitation==null?null:str(x.limitation,'The capability limitation',{min:1,max:600,multiline:true})};
}
export function blockerRow(store,requestId){return store.db.prepare('SELECT * FROM work_blockers WHERE request_id=?').get(requestId);}
export function latestDecisionRow(rows){let best=null;for(const r of rows||[]){if(!best||r.at>best.at||(r.at===best.at&&Number(r._rowid||0)>Number(best._rowid||0)))best=r;}return best;}
export function decisionsByRequest(store,requestIds){
 const out=new Map(),ids=[...new Set((requestIds||[]).filter(Boolean))];
 for(let i=0;i<ids.length;i+=128){
  const grouped=new Map();
  for(const r of store.db.prepare('SELECT d.*,d.rowid AS _rowid,m.state AS owner_state,m.name AS owner_name FROM inbox_decisions d JOIN members m ON m.id=d.member_id WHERE d.request_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids.slice(i,i+128)))){if(!grouped.has(r.request_id))grouped.set(r.request_id,[]);grouped.get(r.request_id).push(r);}
  for(const [k,v] of grouped)out.set(k,latestDecisionRow(v));
 }
 return out;
}
export function decisionsByItem(store,itemIds){
 const out=new Map(),ids=[...new Set((itemIds||[]).filter(Boolean))];
 for(let i=0;i<ids.length;i+=128){
  const grouped=new Map();
  for(const r of store.db.prepare('SELECT d.*,d.rowid AS _rowid FROM inbox_decisions d WHERE d.item_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids.slice(i,i+128)))){if(!grouped.has(r.item_id))grouped.set(r.item_id,[]);grouped.get(r.item_id).push(r);}
  for(const [k,v] of grouped)out.set(k,latestDecisionRow(v));
 }
 return out;
}
export function blockerForItem(store,itemId){return store.db.prepare("SELECT * FROM work_blockers WHERE item_id=? AND state NOT IN ('resolved','superseded') ORDER BY updated_at DESC,rowid DESC LIMIT 1").get(itemId);}
const DEFAULT_ACTIONS=['Review the exact request above with Staffmor in the original conversation and take the supported action it specifies. The assigned worker must then verify recovery.','Review this original worker request with Staffmor. Take the supported action it specifies; acknowledgement alone is not recovery.'];
function yesOnlyAction(said){
 const [first,...rest]=String(said||'').split(/[.;]\s*/).map(x=>x.trim()).filter(Boolean);
 return Boolean(first)&&/^Choose Yes(?:, go ahead)?(?: to (?:authorize|approve|allow|confirm|accept)\b[^,]*)?$/.test(first)&&!/\b(?:then|and|after|before|also)\b/i.test(first)&&rest.every(x=>/^(?:No|Ask for changes|Choose No)\b/.test(x));
}
export function askKind(r){
 if(!r)return null;
 if(r.action_kind==='provide-context')return 'question';
 if(r.action_kind!=='owner-decision')return 'action';
 const said=String(r.action_text||'').trim();
 return !said||DEFAULT_ACTIONS.includes(said)||yesOnlyAction(said)?'question':'action';
}
export function askForItem(store,itemId){return store.db.prepare("SELECT * FROM work_blockers WHERE item_id=? AND state IN ('blocked','held') ORDER BY updated_at DESC,rowid DESC LIMIT 1").get(itemId);}
export function closeAsk(store,requestId,{to,eventId,memberId=null,detail=null,at}){
 const clip=s=>{s=String(s||'').replace(/\s+/g,' ').trim();return s.length>600?s.slice(0,599)+'…':s;};
 const open="(state NOT IN ('resolved','superseded') OR (state='superseded' AND recovery_id IS NULL))";
 if(to==='checking')store.db.prepare("UPDATE work_blockers SET state='checking',action_id=?,action_member_id=?,updated_at=? WHERE request_id=? AND state NOT IN ('resolved','superseded')").run(eventId,memberId,at,requestId);
 else if(to==='resolved')store.db.prepare("UPDATE work_blockers SET state='resolved',action_id=coalesce(action_id,?),action_member_id=coalesce(action_member_id,?),recovery_id=?,recovery_detail=?,updated_at=? WHERE request_id=? AND "+open).run(eventId,memberId,eventId,clip(detail)||'Answered by the owner.',at,requestId);
 else store.db.prepare("UPDATE work_blockers SET state='superseded',recovery_id=?,recovery_detail=?,updated_at=? WHERE request_id=? AND "+open).run(eventId,clip(detail)||null,at,requestId);
}
export function ownerAnswered(store,itemId,{messageId,memberId=null,who='The owner',text='',at}){
 const asks=store.db.prepare("SELECT request_id FROM work_blockers WHERE item_id=? AND state IN ('blocked','held')").all(itemId);
 for(const a of asks)closeAsk(store,a.request_id,{to:'resolved',eventId:messageId,memberId,detail:who+' answered: '+text,at});
 return asks.length;
}
function decision(store,r){return store.db.prepare('SELECT d.*,m.state AS owner_state,m.name AS owner_name FROM inbox_decisions d JOIN members m ON m.id=d.member_id WHERE d.request_id=? ORDER BY d.at DESC,d.rowid DESC LIMIT 1').get(r.request_id);}
function current(store,r){
 const latest=store.db.prepare('SELECT claim_id FROM claims WHERE message_id=? ORDER BY claimed_at DESC,rowid DESC LIMIT 1').get(r.item_id);
 return !r.claim_id||latest?.claim_id===r.claim_id;
}
export function blockerView(store,r,pref=null){
 if(!r)return null;
 const m=store.messageRow(r.item_id),root=m.task_id||m.id,who=m.to_staffmor?null:store.seat(m.assignee_id),d=pref&&'decision' in pref?pref.decision:decision(store,r);
 const stop=readTaskStop(store,m.id);
 return {version:1,requestId:r.request_id,itemId:r.item_id,taskId:root,conversationId:m.channel_id,revision:r.revision,
  code:r.code,reason:r.reason,actionKind:r.action_kind,askKind:askKind(r),ownerAction:r.action_text,limitation:r.limitation,
  state:r.state,createdAt:r.created_at,updatedAt:r.updated_at,
  assignee:{seatId:who?.id||null,name:who?.name||'Staffmor',staffmor:!who},
  decision:d?{decision:d.decision,status:d.decision==='approve'?'approved':d.decision==='deny'?'declined':d.decision,eventId:d.event_id,at:d.at,by:{id:d.member_id,name:d.owner_name||null},authorityActive:d.owner_state==='active',handoffError:d.route_error||null}:null,
  ownerActionRecorded:r.action_id?{id:r.action_id,at:store.messageRow(r.action_id)?.created_at||null}:null,
  recovery:r.recovery_id?{id:r.recovery_id,detail:r.recovery_detail,at:store.messageRow(r.recovery_id)?.created_at||null}:null,
  canRecordAction:r.state==='blocked'&&current(store,r)&&(!stop||stop.dispatchAllowed)&&d?.owner_state==='active'&&d.decision==='approve'&&!d.route_error,
  resumeAllowed:r.state==='resolved'&&current(store,r)&&(!stop||stop.dispatchAllowed)&&d?.owner_state==='active'&&d.decision==='approve'};
}
const OPEN_ITEM="coalesce((SELECT state FROM deliveries WHERE message_id=b.item_id),'') NOT IN ('done','failed')";
const UNDECIDED='NOT EXISTS (SELECT 1 FROM inbox_decisions d0 WHERE d0.request_id=b.request_id)';
const STILL_REPLACED=`b.state='superseded' AND b.recovery_id IS NULL AND ${UNDECIDED}
 AND NOT EXISTS (SELECT 1 FROM work_blockers n JOIN messages nm ON nm.id=n.request_id LEFT JOIN inbox_decisions d2 ON d2.request_id=n.request_id
  LEFT JOIN messages e ON e.id=coalesce(d2.event_id,n.action_id,n.recovery_id)
  WHERE n.item_id=b.item_id AND nm.seq>(SELECT seq FROM messages WHERE id=b.request_id)
  AND (d2.request_id IS NOT NULL OR n.action_id IS NOT NULL OR n.recovery_id IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(e.context) THEN e.context ELSE '{}' END,'$.ownerDecision.stillWaitsOn') w WHERE w.value=b.request_id))`;
const WAITING=`${OPEN_ITEM} AND ${UNDECIDED} AND (b.state IN ('blocked','held') OR (${STILL_REPLACED}))`;
export function waitingAsks(store,itemId,except=''){return store.db.prepare(`SELECT b.request_id FROM work_blockers b JOIN messages m ON m.id=b.request_id WHERE b.item_id=? AND b.request_id!=? AND ${WAITING} ORDER BY m.seq`).all(itemId,except).map(r=>r.request_id);}
export function isWaitingAsk(store,requestId){return Boolean(store.db.prepare(`SELECT 1 FROM work_blockers b WHERE b.request_id=? AND ${WAITING}`).get(requestId));}
export function pendingBlockers(store,member){
 if(member.role!=='owner')return [];
 const pendingRows=store.db.prepare(`SELECT b.*,m.seq FROM work_blockers b JOIN messages m ON m.id=b.request_id WHERE ${OPEN_ITEM} AND (b.state IN ('blocked','held') OR (${STILL_REPLACED})) ORDER BY b.updated_at DESC,b.rowid DESC`).all()
  .filter(r=>store.canSee(member,store.messageRow(r.item_id).channel_id));
 const pendingDecisions=decisionsByRequest(store,pendingRows.map(r=>r.request_id));
 return pendingRows.map(r=>{
   const b=blockerView(store,r,{decision:pendingDecisions.get(r.request_id)||null}),item=store.messageRow(r.item_id),request=store.messageRow(r.request_id);
   return {requestId:r.request_id,itemId:r.item_id,seq:r.seq,channelId:item.channel_id,from:b.assignee.name,question:r.reason,task:store.messageRow(b.taskId).text.slice(0,200),askedAt:request.created_at,blocker:b};
  });
}
export function recordReportedBlocker(store,{step,claim,requestId,blocker,text,at}){
 const b=checkedBlocker(blocker,text),old=store.db.prepare("SELECT * FROM work_blockers WHERE item_id=? AND code=? AND claim_id=? AND state NOT IN ('resolved','superseded')").get(step.id,b.code,claim.claim_id);
 const same=old&&['blocked','held'].includes(old.state)&&old.reason===b.reason&&old.action_kind===b.actionKind&&old.action_text===b.action&&old.limitation===b.limitation;
 store.db.prepare("UPDATE work_blockers SET state='superseded',updated_at=? WHERE item_id=? AND request_id!=? AND state NOT IN ('resolved','superseded')").run(at,step.id,same?old.request_id:'');
 if(same){store.db.prepare('UPDATE work_blockers SET updated_at=? WHERE request_id=?').run(at,old.request_id);return blockerView(store,blockerRow(store,old.request_id));}
 const revision=old?old.revision+1:1;
 store.db.prepare("INSERT INTO work_blockers(request_id,item_id,claim_id,code,reason,action_kind,action_text,limitation,revision,state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,'blocked',?,?)").run(requestId,step.id,claim.claim_id,b.code,b.reason,b.actionKind,b.action,b.limitation,revision,at,at);
 return blockerView(store,blockerRow(store,requestId));
}
export function markBlockerDecision(store,row){
 const r=blockerRow(store,row.request_id);if(!r||r.state==='superseded')return;
 if(!current(store,r))fail('SUPERSEDED','This blocker belongs to an earlier work generation.');
 store.db.prepare("UPDATE work_blockers SET state=?,updated_at=? WHERE request_id=? AND state NOT IN ('resolved','superseded')").run(row.decision==='deny'?'held':'blocked',row.at,r.request_id);
}
export function recordBlockerAction(store,{requestId,revision,clientId,memberId=null}){
 checkClientId(clientId,'The retry key');
 return store.tx(()=>{
  const member=memberId?store.requireActiveMember(memberId):store.ownerMember();if(member.role!=='owner')fail('NOT_ALLOWED','Only the office owner may record taking this action.',403);
  const r=blockerRow(store,requestId);if(!r||!store.canSee(member,store.messageRow(r.item_id).channel_id))fail('NOT_ALLOWED','This blocker is not available.',403);
  const prior=store.db.prepare('SELECT * FROM blocker_actions WHERE member_id=? AND client_id=?').get(member.id,clientId);
  if(prior){if(prior.request_id!==requestId||prior.revision!==revision)fail('CLIENT_ID_REUSED','This retry key belongs to another action.');return {blocker:blockerView(store,r),replayed:true};}
  if(['resolved','superseded'].includes(r.state)||revision!==r.revision||!current(store,r))fail('SUPERSEDED','The blocker changed. Review its current reason and action first.');
  if(r.state==='checking'&&r.action_id)return {blocker:blockerView(store,r),replayed:true};
  if(!blockerView(store,r).canRecordAction)fail('RECOVERY_HELD','The current request must be approved and available before a recovery check. An acknowledgement does not grant native authority.');
  const at=store.clock().toISOString(),id=newId('msg'),step=store.messageRow(r.item_id);
  store.db.prepare("INSERT INTO messages(id,channel_id,author,member_id,kind,text,reply_to,task_id,context,created_at) VALUES(?,?,'staffmor',?,'note',?,?,?,?,?)").run(id,step.channel_id,member.id,'Owner reports taking the requested action. Recovery is not yet verified. Check only this original task at its existing checkpoint; do not repeat the blocked action or treat this note as native permission.',r.request_id,step.task_id||step.id,JSON.stringify({blockerAction:{version:1,requestId,revision,actionId:id}}),at);
  store.db.prepare('INSERT INTO blocker_actions(member_id,client_id,request_id,revision,event_id,at) VALUES(?,?,?,?,?,?)').run(member.id,clientId,requestId,revision,id,at);
  store.db.prepare("UPDATE work_blockers SET state='checking',action_id=?,action_member_id=?,updated_at=? WHERE request_id=?").run(id,member.id,at,requestId);
  store.addNotice({messageId:id,seatId:step.to_staffmor?null:step.assignee_id,staffmor:step.to_staffmor===1,stepId:step.id,t:at});
  const holder=store.activeClaim(step.id);
  store.setState(step.id,step.to_staffmor?null:step.assignee_id,holder?'working':'waiting-for-assistant','owner',(member.name||'The owner')+' says it is done. '+(step.to_staffmor?'Staffmor':store.seat(step.assignee_id)?.name||'The agent')+' checks it'+(holder?'.':' when it next picks this up.'),at);
  store.touch();return {blocker:blockerView(store,blockerRow(store,requestId)),replayed:false};
 });
}
export function validateRecovery(store,{step,claim,viewer,recovery,state,text=''}){
 const active=blockerForItem(store,step.id);
 if(!active)return null;
 if(!recovery)return state==='needs-owner'?null:state==='working'?{closeChecking:true,itemId:step.id,text}:{close:true,itemId:step.id,text};
 const withdrawing=recovery!==null&&typeof recovery==='object'&&!Array.isArray(recovery)&&Object.hasOwn(recovery,'withdraw');
 const x=withdrawing?obj(recovery,'The withdrawal',['requestId','revision','withdraw'],['requestId','revision','withdraw']):obj(recovery,'The recovery proof',['requestId','revision','actionId','check'],['requestId','revision','actionId','check']);
 const check=withdrawing?null:obj(x.check,'The original recovery check',['result','detail'],['result','detail']);
 if(withdrawing&&!['working','done'].includes(state))fail('INVALID','A withdrawn ask goes with a working or done report.');
 const r=blockerRow(store,x.requestId),actor=step.to_staffmor?'staffmor':step.assignee_id;
 if(!r||r.item_id!==step.id||x.revision!==r.revision||['resolved','superseded'].includes(r.state))fail('SUPERSEDED','Use the current original blocker and held work claim.');
 if(viewer?.connector||!(actor==='staffmor'?viewer?.staffmor:viewer?.seatId===actor))fail('ORIGINAL_WORKER_REQUIRED','Only the original assigned worker may verify this recovery.',403);
 if(withdrawing){
  const w=obj(x.withdraw,'The withdrawal',['reason'],['reason']);
  const reason=str(w.reason,'Why the ask is withdrawn',{min:1,max:600,multiline:true});
  if(readTaskStop(store,step.id)?.dispatchAllowed===false)fail('TASK_STOP_REQUESTED','This task is stopped or awaiting stop; a withdrawal cannot resume it.');
  return {requestId:r.request_id,itemId:step.id,detail:'Withdrawn by the original worker: '+reason,withdrawn:true,text};
 }
 const d=decision(store,r),owner=r.action_member_id&&store.member(r.action_member_id);
 if(r.state!=='checking'||r.action_id!==x.actionId||owner?.state!=='active'||owner.role!=='owner'||d?.decision!=='approve'||d.owner_state!=='active'||d.route_error)fail('RECOVERY_HELD','The action, current owner authority or handoff has not been confirmed.');
 if(check.result!=='pass')fail('RECOVERY_NOT_VERIFIED','Keep the blocker open until the actual recovery check passes.');
 const detail=str(check.detail,'What was actually verified',{min:1,max:600,multiline:true});
 if(readTaskStop(store,step.id)?.dispatchAllowed===false)fail('TASK_STOP_REQUESTED','This task is stopped or awaiting stop; recovery cannot resume it.');
 return {requestId:r.request_id,itemId:step.id,detail,text,closeOthers:state!=='needs-owner'};
}
export function finishRecovery(store,proof,reportId,at){
 if(!proof)return;
 const clip=s=>{s=String(s||'').replace(/\s+/g,' ').trim();return s.length>560?s.slice(0,559)+'…':s;};
 if(proof.withdrawn)store.db.prepare("UPDATE work_blockers SET state='superseded',recovery_id=?,recovery_detail=?,updated_at=? WHERE request_id=? AND state NOT IN ('resolved','superseded')").run(reportId,proof.detail,at,proof.requestId);
 else if(proof.requestId)store.db.prepare("UPDATE work_blockers SET state='resolved',recovery_id=?,recovery_detail=?,updated_at=? WHERE request_id=? AND state='checking'").run(reportId,proof.detail,at,proof.requestId);
 if(!proof.close&&!proof.closeChecking&&!proof.withdrawn&&!proof.closeOthers)return;
 store.db.prepare("UPDATE work_blockers SET state='resolved',recovery_id=?,recovery_detail=?,updated_at=? WHERE item_id=? AND state='checking' AND action_id IS NOT NULL").run(reportId,'Checked by the worker: '+clip(proof.text),at,proof.itemId);
 if(proof.close)store.db.prepare("UPDATE work_blockers SET state='superseded',recovery_id=?,recovery_detail=?,updated_at=? WHERE item_id=? AND state NOT IN ('resolved','superseded')").run(reportId,'The worker went on: '+clip(proof.text),at,proof.itemId);
}
export function recordNativeBlocker(store,{seatId,provider,sessionId,turnId,noticeIds,event,at}){
 if(!['ApprovalWait','ApprovalUnavailable'].includes(event)||!turnId||!Array.isArray(noticeIds)||!noticeIds.length)return {created:0,reason:'original-task-unavailable'};
 let created=0;
 for(const id of new Set(noticeIds)){
  const n=store.db.prepare('SELECT n.*,o.delivery FROM notices n LEFT JOIN notice_outcomes o ON o.notice_id=n.id WHERE n.id=?').get(id);
  if(!n||(n.to_staffmor?'staffmor':n.seat_id)!==seatId||n.delivery!=='started')continue;
  const original=store.messageRow(n.message_id);if(original?.author!=='owner'||!['message','assignment','handoff'].includes(original.kind))continue;
  const step=n.step_id&&store.messageRow(n.step_id);if(!step||(step.to_staffmor?'staffmor':step.assignee_id)!==seatId)continue;
  const claim=store.activeClaim(step.id);if(!claim||claim.via!==(provider==='codex'?'codex':'claude-code'))continue;
  if(Date.parse(at)<Date.parse(claim.claimed_at))continue;
  if(store.db.prepare("SELECT 1 FROM work_blockers b JOIN messages r ON r.id=b.request_id WHERE b.item_id=? AND b.code='native-approval' AND b.claim_id=? AND json_extract(r.context,'$.nativeBlocker.turnId')=?").get(step.id,claim.claim_id,turnId))continue;
  if(store.db.prepare("SELECT 1 FROM work_blockers WHERE item_id=? AND code='native-approval' AND claim_id=? AND state NOT IN ('resolved','superseded')").get(step.id,claim.claim_id))continue;
  store.tx(()=>{
   const requestId=newId('msg'),reason=event==='ApprovalUnavailable'?'The native app requested approval, but this connector cannot answer that request. The task remains blocked.':'The original agent turn is waiting for native approval. Staffmor cannot grant it here.';
   store.db.prepare("INSERT INTO messages(id,channel_id,author,kind,text,via,speaker_seat_id,reply_to,task_id,created_at,context) VALUES(?,?,'assistant','report',?,?,?,?,?,?,?)").run(requestId,step.channel_id,reason,provider==='codex'?'codex':'claude-code',seatId==='staffmor'?null:seatId,step.id,step.task_id||step.id,at,JSON.stringify({nativeBlocker:{version:1,noticeId:id,event,turnId}}));
   recordReportedBlocker(store,{step,claim,requestId,blocker:{...nativeAction,reason},text:reason,at});
   store.setState(step.id,step.to_staffmor?null:step.assignee_id,'needs-owner',provider==='codex'?'codex':'claude-code',reason,at);store.touch();created++;
  });
 }
 return {created,reason:created?null:'original-task-unavailable-or-already-recorded'};
}
