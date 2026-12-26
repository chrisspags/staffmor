import {fileProjectTask} from './task-projects.mjs';
import {InputError,obj,str} from './validate.mjs';
import {isId} from './ids.mjs';
export const TASK_ASSOCIATION_CORRECTIONS_SQL=`
CREATE TABLE task_association_corrections (
 message_id TEXT PRIMARY KEY REFERENCES messages(id),
 effective_task_id TEXT NOT NULL REFERENCES messages(id) CHECK(effective_task_id=message_id),
 historical_task_id TEXT NOT NULL REFERENCES messages(id),
 assignee_id TEXT NOT NULL REFERENCES seats(id), channel_id TEXT NOT NULL REFERENCES channels(id),
 member_id TEXT NOT NULL REFERENCES members(id), source_event_id TEXT NOT NULL UNIQUE REFERENCES messages(id),
 reason TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX task_association_corrections_history ON task_association_corrections(historical_task_id,message_id);
`;
const fail=(code,message,status=409)=>{throw new InputError(message,{code,status});};
const raw=(store,id)=>store.db.prepare('SELECT * FROM messages WHERE id=?').get(id);
function proof(c){return {version:1,itemId:c.message_id,effectiveTaskId:c.effective_task_id,storedTaskId:c.historical_task_id,assigneeId:c.assignee_id,channelId:c.channel_id,ownerMemberId:c.member_id,sourceEventId:c.source_event_id,at:c.at,reason:c.reason,corrected:true};}
function heldCorrections(store){
 if(!store||!store.heldReads)return null;
 return store.heldRead('task_association_corrections',()=>{
  const rows=store.db.prepare('SELECT * FROM task_association_corrections').all();
  const byMsgId=new Map(), channelTasks=new Set();
  for(const c of rows){
   byMsgId.set(c.message_id,c);
   channelTasks.add(c.channel_id+'\0'+c.effective_task_id);
   channelTasks.add(c.channel_id+'\0'+c.historical_task_id);
  }
  return {byMsgId,channelTasks};
 });
}
function direct(store,row,held=null){
 const c=held?held.byMsgId.get(row.id)||null:store.db.prepare('SELECT * FROM task_association_corrections WHERE message_id=?').get(row.id);
 if(!c)return null;
 if(row.kind!=='assignment'||row.task_id!==c.historical_task_id||row.assignee_id!==c.assignee_id||row.channel_id!==c.channel_id||row.handoff_of||c.effective_task_id!==row.id)fail('TASK_ASSOCIATION_CONFLICT','The original corrected assignment identity changed.');
 return c;
}
export function projectTaskAssociation(store,row,seen=new Set()){
 if(!row||row.association_correction)return row;
 const held=heldCorrections(store);
 if(held&&!held.byMsgId.has(row.id)&&(row.kind==='assignment'||!row.task_id||!held.channelTasks.has(row.channel_id+'\0'+row.task_id)))return row;
 if(seen.has(row.id)||seen.size>=32)fail('TASK_ASSOCIATION_CONFLICT','The historical task relationship cannot be verified.');
 seen.add(row.id);let c=direct(store,row,held);
 if(!c&&row.kind!=='assignment')for(const parentId of [row.reply_to,row.handoff_of]){
  if(!parentId)continue;const parent=raw(store,parentId);if(!parent||parent.channel_id!==row.channel_id)continue;
  const p=projectTaskAssociation(store,parent,new Set(seen));
  const pc=p?.association_correction;
  if(pc&&[pc.storedTaskId,pc.effectiveTaskId].includes(row.task_id)){
   if(c&&c.message_id!==pc.itemId)fail('TASK_ASSOCIATION_CONFLICT','The explicit parent relationships conflict.');
   c={message_id:pc.itemId,effective_task_id:pc.effectiveTaskId,historical_task_id:pc.storedTaskId,assignee_id:pc.assigneeId,channel_id:pc.channelId,member_id:pc.ownerMemberId,source_event_id:pc.sourceEventId,reason:pc.reason,at:pc.at};
  }
 }
 return c?{...row,stored_task_id:row.task_id,task_id:c.effective_task_id,association_correction:proof(c)}:row;
}
export function taskAssociationRepair(store,member,row){
 if(member.role!=='owner'||!row||row.association_correction||row.kind!=='assignment'||row.handoff_of||!row.task_id||row.task_id===row.id||!row.assignee_id)return null;
 const historical=raw(store,row.task_id),seat=store.enabledSeat(row.assignee_id);
 if(!historical||historical.channel_id!==row.channel_id||!seat||!store.canSee(member,row.channel_id))return null;
 return {version:1,itemId:row.id,effectiveTaskId:row.id,storedTaskId:row.task_id,assigneeId:row.assignee_id,channelId:row.channel_id};
}
export function checkedAssociationIntent(value){
 obj(value,'Original task association',['version','itemId','effectiveTaskId','storedTaskId','assigneeId','channelId','reason'],['version','itemId','effectiveTaskId','storedTaskId','assigneeId','channelId','reason']);
 if(value.version!==1||!['itemId','effectiveTaskId','storedTaskId'].every(k=>isId('msg',value[k]))||!isId('seat',value.assigneeId)||!isId('chan',value.channelId)||value.itemId!==value.effectiveTaskId||value.storedTaskId===value.itemId)fail('INVALID_INPUT','Use this original assignment and its exact historical association.',422);
 return {...value,reason:str(value.reason,'Correction reason',{min:1,max:500,multiline:true})};
}
export function assertAssociationCorrection(store,member,id,intent){
 const row=raw(store,id),expected=taskAssociationRepair(store,member,row);
 if(store.db.prepare('SELECT 1 FROM task_association_corrections WHERE message_id=?').get(id)||!expected)fail('TASK_ASSOCIATION_CONFLICT','Only an unresolved distinct original assignment can be corrected. Explicit handoffs and sibling tasks remain unchanged.');
 if(Object.keys(expected).some(k=>intent[k]!==expected[k]))fail('TASK_ASSOCIATION_CONFLICT','The expected original assignment, actor or historical relationship does not match.');
 if(!store.visible({seatId:row.assignee_id},store.channel(row.channel_id)))fail('TASK_ASSOCIATION_CONFLICT','The original actor no longer has access to this conversation.');
 const claim=store.db.prepare('SELECT * FROM claims WHERE message_id=? AND ended_at IS NULL').get(id);
 if(claim&&Date.parse(claim.lease_until)>store.clock().getTime())fail('TASK_ASSOCIATION_ACTIVE','Wait for this original assignment’s own active claim to close normally.');
 if(store.db.prepare('SELECT 1 FROM task_execution_stops WHERE task_id=?').get(id))fail('TASK_ASSOCIATION_CONFLICT','This assignment already has an independent stop checkpoint; review it before correcting.');
 return row;
}
export function recordAssociationCorrection(store,{row,member,intent,eventId,at}){
 store.db.prepare('INSERT INTO task_association_corrections(message_id,effective_task_id,historical_task_id,assignee_id,channel_id,member_id,source_event_id,reason,at) VALUES(?,?,?,?,?,?,?,?,?)').run(row.id,row.id,row.task_id,row.assignee_id,row.channel_id,member.id,eventId,intent.reason,at);
 const link=store.db.prepare('SELECT conversation_id FROM conversation_tasks WHERE task_id=?').get(row.id);
 if(link&&link.conversation_id!==row.channel_id)fail('TASK_ASSOCIATION_CONFLICT','The original task has a conflicting conversation registration.');
 store.db.prepare('INSERT OR IGNORE INTO conversation_tasks(task_id,conversation_id,created_at) VALUES(?,?,?)').run(row.id,row.channel_id,row.created_at);
 fileProjectTask(store,row);
 return proof(store.db.prepare('SELECT * FROM task_association_corrections WHERE message_id=?').get(row.id));
}
export function taskRows(store,channelId,rootId,{limit=41,deliveriesOnly=false}={}){
 // A held, read-only snapshot with an empty correction journal has no
 // historical edges to walk. Preserve the same candidate, delivery and order rules.
 if(store.heldReads?.still && !heldCorrections(store).byMsgId.size){
  return store.db.prepare(`SELECT m.*,d.state,d.detail,d.updated_at FROM messages m
   LEFT JOIN deliveries d ON d.message_id=m.id
   WHERE m.seq IN (
    SELECT seq FROM messages WHERE channel_id=?1 AND task_id=?2
    UNION SELECT seq FROM messages WHERE id=?2
   ) AND m.channel_id=?1 AND coalesce(m.task_id,m.id)=?2 AND (?3=0 OR d.state IS NOT NULL)
   ORDER BY m.seq DESC LIMIT ?4`).all(channelId,rootId,deliveriesOnly?1:0,limit);
 }
 const rows=store.db.prepare(`WITH RECURSIVE relevant AS MATERIALIZED (
 SELECT m.id,m.reply_to,m.handoff_of,m.task_id,m.channel_id FROM (
 SELECT channel_id,effective_task_id AS task FROM task_association_corrections
 UNION SELECT channel_id,historical_task_id AS task FROM task_association_corrections
 ) k CROSS JOIN messages m INDEXED BY messages_by_conversation_task
 WHERE m.channel_id=k.channel_id AND m.task_id=k.task AND m.kind!='assignment'
), links(parent,id,task,channel) AS MATERIALIZED (
 SELECT reply_to,id,task_id,channel_id FROM relevant WHERE reply_to IS NOT NULL
 UNION SELECT handoff_of,id,task_id,channel_id FROM relevant WHERE handoff_of IS NOT NULL
), corrected(id,root,historical,channel) AS (
 SELECT message_id,effective_task_id,historical_task_id,channel_id FROM task_association_corrections
 UNION
 SELECT m.id,c.root,c.historical,c.channel FROM corrected c JOIN links m ON m.parent=c.id
 WHERE m.channel=c.channel AND m.task IN (c.root,c.historical)
 ) SELECT m.*,d.state,d.detail,d.updated_at FROM messages m
 LEFT JOIN deliveries d ON d.message_id=m.id LEFT JOIN corrected c ON c.id=m.id
 WHERE m.seq IN (
 SELECT seq FROM messages WHERE channel_id=?1 AND task_id=?2
 UNION SELECT seq FROM messages WHERE id=?2
 UNION SELECT x.seq FROM corrected k JOIN messages x ON x.id=k.id WHERE k.root=?2
 ) AND m.channel_id=?1 AND coalesce(c.root,m.task_id,m.id)=?2 AND (?3=0 OR d.state IS NOT NULL)
 ORDER BY m.seq DESC LIMIT ?4`).all(channelId,rootId,deliveriesOnly?1:0,limit);
 return rows.map(r=>projectTaskAssociation(store,r));
}
