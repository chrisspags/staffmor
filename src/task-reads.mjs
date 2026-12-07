import {InputError,clientId as checkedClientId} from './validate.mjs';
import {checkedConversationTask} from './conversation-tasks.mjs';
import {createHash} from 'node:crypto';
export const TASK_READ_SQL=`
CREATE TABLE task_read_cursors (
 member_id TEXT NOT NULL REFERENCES members(id),task_id TEXT NOT NULL REFERENCES messages(id),
 last_read_seq INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL,
 PRIMARY KEY(member_id,task_id)
);
CREATE TABLE task_read_receipts (
 member_id TEXT NOT NULL REFERENCES members(id),client_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL,reply TEXT NOT NULL,created_at TEXT NOT NULL,
 PRIMARY KEY(member_id,client_id)
);
`;
const fail=(code,message,status=409)=>{throw new InputError(message,{code,status});};
const EFFECTIVE_CTE=`WITH RECURSIVE relevant AS MATERIALIZED (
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
)`;
const effectiveFrom=' FROM messages m LEFT JOIN corrected c ON c.id=m.id WHERE ';
const predicate='m.channel_id=? AND (m.id=? OR coalesce(c.root,m.task_id)=? OR (m.task_id IS NULL AND c.root IS NULL AND m.reply_to=?))';
export const TASK_READ_UNREAD_SQL=`WITH RECURSIVE relevant AS MATERIALIZED (
 SELECT m.id,m.reply_to,m.handoff_of,m.task_id,m.channel_id FROM (
 SELECT channel_id,effective_task_id AS task FROM task_association_corrections
 UNION SELECT channel_id,historical_task_id AS task FROM task_association_corrections
 ) k CROSS JOIN messages m INDEXED BY messages_by_conversation_task
 WHERE m.channel_id=k.channel_id AND m.task_id=k.task AND m.kind!='assignment'
), links(parent,id,task,channel) AS MATERIALIZED (
 SELECT reply_to,id,task_id,channel_id FROM relevant WHERE reply_to IS NOT NULL
 UNION SELECT handoff_of,id,task_id,channel_id FROM relevant WHERE handoff_of IS NOT NULL
), corrected(id,root,historical,channel) AS (
 SELECT message_id,effective_task_id,historical_task_id,channel_id FROM task_association_corrections WHERE channel_id=?1
 UNION
 SELECT m.id,c.root,c.historical,c.channel FROM corrected c JOIN links m ON m.parent=c.id
 WHERE m.channel=c.channel AND m.task IN (c.root,c.historical)
), covered(seq) AS (
 SELECT m.seq FROM task_read_cursors tr CROSS JOIN messages m INDEXED BY messages_by_conversation_task
  WHERE tr.member_id=?5 AND m.channel_id=?1 AND m.task_id=tr.task_id AND m.seq>?2 AND m.seq<=tr.last_read_seq AND m.id NOT IN (SELECT id FROM corrected)
 UNION
 SELECT m.seq FROM task_read_cursors tr CROSS JOIN messages m
  WHERE tr.member_id=?5 AND m.id=tr.task_id AND m.channel_id=?1 AND m.seq>?2 AND m.seq<=tr.last_read_seq
 UNION
 SELECT m.seq FROM task_read_cursors tr CROSS JOIN messages m INDEXED BY messages_by_reply
  WHERE tr.member_id=?5 AND m.reply_to=tr.task_id AND m.task_id IS NULL AND m.channel_id=?1 AND m.seq>?2 AND m.seq<=tr.last_read_seq AND m.id NOT IN (SELECT id FROM corrected)
 UNION
 SELECT m.seq FROM corrected c CROSS JOIN task_read_cursors tr CROSS JOIN messages m
  WHERE tr.member_id=?5 AND tr.task_id=c.root AND m.id=c.id AND m.channel_id=?1 AND m.seq>?2 AND m.seq<=tr.last_read_seq
)
 SELECT count(*) AS n,min(m.seq) AS first,max(m.seq) AS last FROM messages m INDEXED BY messages_unread_by_channel
 WHERE m.channel_id=?1 AND m.seq>?2 AND m.author!='simulator' AND NOT(m.author='owner' AND coalesce(m.member_id,?3)=?4)
 AND m.seq NOT IN (SELECT seq FROM covered)
 AND m.id NOT IN (SELECT message_id FROM intake_quiet) AND NOT(m.author='assistant' AND coalesce(m.reply_to,'') IN (SELECT message_id FROM intake_quiet))`;

function context(store,{conversationId,taskId,memberId}){
 const member=store.requireActiveMember(memberId),root=checkedConversationTask(store,conversationId,taskId,{member});
 return {member,root};
}
export function taskReadBoundary(store,{conversationId,taskId,memberId}){
 const {member,root}=context(store,{conversationId,taskId,memberId});
 const observedThroughSeq=store.db.prepare(EFFECTIVE_CTE+' SELECT max(m.seq) AS n'+effectiveFrom+predicate).get(conversationId,root.id,root.id,root.id).n||0;
 const floor=store.db.prepare('SELECT last_read_seq FROM task_read_cursors WHERE member_id=? AND task_id=?').get(member.id,root.id)?.last_read_seq||0;
 const roomFloor=store.db.prepare('SELECT last_read_seq FROM channel_reads WHERE member_id=? AND channel_id=?').get(member.id,conversationId)?.last_read_seq||0;
 const lastReadSeq=Math.min(observedThroughSeq,Math.max(floor,roomFloor));
 const unread=store.db.prepare(EFFECTIVE_CTE+" SELECT count(*) AS n,min(m.seq) AS first"+effectiveFrom+predicate+" AND seq>? AND author!='simulator' AND NOT(author='owner' AND coalesce(member_id,?)=?)").get(conversationId,root.id,root.id,root.id,lastReadSeq,member.id,member.id);
 const first=unread.first===null?null:store.db.prepare('SELECT id,seq FROM messages WHERE seq=?').get(unread.first);
 return {format:'staffmor.task-read-boundary',version:1,orgId:store.id,memberId:member.id,conversationId,taskId:root.id,lastReadSeq,unread:unread.n,firstUnread:first?{messageId:first.id,seq:first.seq}:null,observedThroughSeq};
}
export function markTaskRead(store,{conversationId,taskId,memberId,seq,clientId}){
 checkedClientId(clientId,'The original task read retry key');
 if(!Number.isSafeInteger(seq)||seq<0)fail('INVALID_INPUT','Use the captured canonical task boundary.',422);
 return store.tx(()=>{
  const {member,root}=context(store,{conversationId,taskId,memberId});
  const fingerprint=createHash('sha256').update(JSON.stringify([conversationId,root.id,seq])).digest('hex');
  const old=store.db.prepare('SELECT * FROM task_read_receipts WHERE member_id=? AND client_id=?').get(member.id,clientId);
  if(old){if(old.fingerprint!==fingerprint)fail('CLIENT_ID_REUSED','The original task read boundary changed.');return {...JSON.parse(old.reply),replayed:true};}
  const current=taskReadBoundary(store,{conversationId,taskId:root.id,memberId:member.id});
  if(seq>current.observedThroughSeq||seq>0&&!store.db.prepare(EFFECTIVE_CTE+' SELECT 1'+effectiveFrom+predicate+' AND m.seq=?').get(conversationId,root.id,root.id,root.id,seq))fail('INVALID_INPUT','That boundary is not in this original task.',422);
  const at=store.clock().toISOString();
  store.db.prepare(`INSERT INTO task_read_cursors(member_id,task_id,last_read_seq,updated_at) VALUES(?,?,?,?)
  ON CONFLICT(member_id,task_id) DO UPDATE SET last_read_seq=max(last_read_seq,excluded.last_read_seq),updated_at=excluded.updated_at`).run(member.id,root.id,seq,at);
  const reply={...taskReadBoundary(store,{conversationId,taskId:root.id,memberId:member.id}),clientId,replayed:false};
  store.db.prepare('INSERT INTO task_read_receipts(member_id,client_id,fingerprint,reply,created_at) VALUES(?,?,?,?,?)').run(member.id,clientId,fingerprint,JSON.stringify(reply),at);
  store.touch();return reply;
 });
}
