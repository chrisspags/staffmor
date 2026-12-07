import {taskDeliveryUncertainty} from './task-delivery-uncertainty.mjs';
import {assignmentRead} from './task-assignment-controls.mjs';
import {taskRows} from './task-association-corrections.mjs';
import {createHash} from 'node:crypto';
import {isId} from './ids.mjs';
import {InputError,obj,str,clientId as checkClientId} from './validate.mjs';
import {taskControlView,taskOwnerRequestStatus} from './task-controls.mjs';
import {taskProgressView,ownerCompletionView,assertTaskAssociation} from './task-progress.mjs';

export const CONVERSATION_TASKS_SQL=`
CREATE TABLE conversation_tasks (
 task_id TEXT PRIMARY KEY REFERENCES messages(id),
 conversation_id TEXT NOT NULL REFERENCES channels(id),
 created_at TEXT NOT NULL
);
CREATE INDEX conversation_tasks_by_conversation ON conversation_tasks(conversation_id,task_id);
CREATE INDEX messages_by_conversation_task ON messages(channel_id,task_id,seq);
CREATE TABLE conversation_task_receipts (
 member_id TEXT NOT NULL REFERENCES members(id),client_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL,reply TEXT NOT NULL,created_at TEXT NOT NULL,
 PRIMARY KEY(member_id,client_id)
);
`;
const fail=(code,message,status=409)=>{throw new InputError(message,{code,status});};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const excerpt=(value,max=180)=>{const s=String(value||'');return s.length>max?s.slice(0,max-1)+'…':s;};

export function migrateConversationTasks(db){
 db.exec(CONVERSATION_TASKS_SQL);
 db.exec(`INSERT INTO conversation_tasks(task_id,conversation_id,created_at)
 SELECT m.id,m.channel_id,m.created_at FROM messages m
 JOIN deliveries d ON d.message_id=m.id WHERE m.task_id IS NULL
 AND (m.kind='assignment' OR m.kind='message' AND m.author='owner')`);
}

export function registerConversationTask(store,row){
 const root=row?.task_id?store.messageRow(row.task_id):row;
 if(!root||!store.isStep(root))return null;
 if(root.channel_id!==row.channel_id)fail('TASK_CONVERSATION_MISMATCH','The task belongs to its original conversation.');
 const saved=store.db.prepare('SELECT conversation_id FROM conversation_tasks WHERE task_id=?').get(root.id);
 if(saved&&saved.conversation_id!==root.channel_id)fail('TASK_CONVERSATION_MISMATCH','The original task association changed.');
 store.db.prepare('INSERT OR IGNORE INTO conversation_tasks(task_id,conversation_id,created_at) VALUES(?,?,?)').run(root.id,root.channel_id,root.created_at);
 return root;
}

export function checkedConversationTask(store,conversationId,taskId,viewer){
 if(!isId('chan',conversationId)||!isId('msg',taskId))fail('NOT_FOUND','That original task is unavailable.',404);
 const channel=store.channel(conversationId),row=store.messageRow(taskId);
 if(!channel||!store.visible(viewer,channel)||!row||row.channel_id!==conversationId)fail('NOT_FOUND','That original task is unavailable.',404);
 assertTaskAssociation(store,row.id);
 const root=row.task_id?store.messageRow(row.task_id):row;
 if(!root||root.channel_id!==conversationId||!store.isStep(root))fail('NOT_FOUND','That original task is unavailable.',404);
 const link=store.db.prepare('SELECT conversation_id FROM conversation_tasks WHERE task_id=?').get(root.id);
 if(!link||link.conversation_id!==conversationId)fail('TASK_CONVERSATION_MISMATCH','The task has no verified original conversation association.');
 return root;
}

function focusedConversation(store,channel,viewer,selected) {
 if(!selected)return null;
 const v=store.viewerOf(viewer),members=store.access().get(channel.id);
 const participants=store.visible({staffmor:true},channel)?[{kind:'staffmor',name:'Staffmor',source:'authorized-office-coordinator',pickup:'not-inferred'}]:[];
 if(v.member)participants.push({kind:'member',id:v.member.id,name:v.member.name,source:'authenticated-viewer'});
 const originals=taskRows(store,channel.id,selected.id);
 const seen=new Set();for(const r of [selected,...originals])for(const seatId of [r.assignee_id,r.speaker_seat_id]) {
  if(!seatId||seen.has(seatId))continue;const seat=store.enabledSeat(seatId);
  if(!seat||!store.visible({seatId},channel))continue;seen.add(seatId);
  participants.push({kind:'seat',id:seatId,name:seat.name,platform:seat.platform,sourceMessageId:r.id,source:'original-task-record'});
 }
 if(!members&&channel.kind==='room'&&channel.conversation!==1){
  const ids=[selected,...originals].map(r=>r.id).filter(Boolean);
  const named=ids.length?store.db.prepare("SELECT message_id,target_id FROM mentions WHERE target_kind='seat' AND message_id IN ("+ids.map(()=>'?').join(',')+')').all(...ids):[];
  for(const n of named){
   if(seen.has(n.target_id))continue;const seat=store.enabledSeat(n.target_id);
   if(!seat||!store.visible({seatId:seat.id},channel))continue;seen.add(seat.id);
   participants.push({kind:'seat',id:seat.id,name:seat.name,platform:seat.platform,sourceMessageId:n.message_id,source:'original-task-record'});
  }
 }
 return {version:1,conversationId:channel.id,sourceMessageId:selected.id,
  mode:'selected-task',canonicalHistory:'same-original-conversation',
  audience:channel.kind==='direct'?'original-direct':members?'original-private-group':'shared-office',
  participants,accessChanged:false,aggregateOfficeRetained:channel.kind==='room'&&!members&&channel.conversation!==1};
}

export function noticeTaskContext(store,{conversationId,taskId,viewer}) {
 const root=checkedConversationTask(store,conversationId,taskId,viewer),channel=store.channel(conversationId);
 const focus=focusedConversation(store,channel,viewer,root),participants=focus.participants.map(({kind,id,name})=>({kind,...(id?{id}:{}),name}));
 const member=root.author==='owner'?(root.member_id?store.member(root.member_id):store.ownerMember()):null;
 if(member?.state==='active'&&store.canSee(member,channel)&&!participants.some(p=>p.kind==='member'&&p.id===member.id))participants.push({kind:'member',id:member.id,name:member.name});
 const title=store.db.prepare('SELECT title FROM task_edits WHERE message_id=?').get(root.id)?.title||excerpt(root.text.split(/\r?\n/)[0],120);
 return {version:1,taskId:root.id,conversationId:channel.id,title,participants};
}

function taskMessageWindow(store,channel,selected,records,focus) {
 if(!focus?.aggregateOfficeRetained)return null;
 const messages=[];let bytes=2,omitted=false;
 for(const row of [...records].reverse().filter(r=>r.kind!=='note').slice(0,10)) {
  const message=store.messageView(store.messageRow(row.id)),size=Buffer.byteLength(JSON.stringify(message));
  if(bytes+size+1>32*1024){omitted=true;continue;}
  messages.unshift(message);bytes+=size+1;
 }
 return {format:'staffmor.task-message-window',version:1,conversationId:channel.id,taskId:selected.id,
  messages,source:'original-canonical-records',olderRecordsRemain:omitted||records.filter(r=>r.kind!=='note').length>messages.length,
  boundedRecords:messages.length,canonicalHistoryChanged:false,audienceChanged:false};
}

export function readConversationTasks(store,{conversationId,viewer,selectedTaskId=null,before=null,limit=20}={}){
 const channel=store.channel(conversationId),v=store.viewerOf(viewer);
 if(!isId('chan',conversationId)||!channel||!store.visible(viewer,channel))fail('NOT_FOUND','That original conversation is unavailable.',404);
 if(!Number.isSafeInteger(limit)||limit<1||limit>20||before!==null&&(!Number.isSafeInteger(before)||before<1))fail('INVALID_INPUT','Use a bounded conversation task page.',422);
 const selected=selectedTaskId?checkedConversationTask(store,conversationId,selectedTaskId,viewer):null;
 const rows=store.db.prepare(`SELECT m.* FROM conversation_tasks t JOIN messages m ON m.id=t.task_id
 LEFT JOIN task_visibility visibility ON visibility.message_id=m.id AND visibility.member_id=?
 WHERE t.conversation_id=? AND visibility.archived_at IS NULL AND (? IS NULL OR m.seq<?) ORDER BY m.seq DESC LIMIT ?`).all(v.member?.id||null,conversationId,before,before,limit+1);
 const page=rows.slice(0,limit);
 const title=root=>store.db.prepare('SELECT title FROM task_edits WHERE message_id=?').get(root.id)?.title||excerpt(root.text.split(/\r?\n/)[0],120);
 const view=(root,withProgress=true)=>{
  const current=taskRows(store,conversationId,root.id,{deliveriesOnly:true}).find(r=>r.state!=='handed-off');
  const progress=taskProgressView(store,root.id);
  const control=v.member?taskControlView(store,v.member,root.id):null;
  if(control&&JSON.stringify(control.progress)===JSON.stringify(progress))delete control.progress;
  const assignment=withProgress&&v.member?.role==='owner'?assignmentRead(store,v.member,root.id):null;
  const uncertainty=withProgress&&current&&!['done','failed','handed-off'].includes(current.state)?taskDeliveryUncertainty(store,{taskId:root.id,stepId:current.id,channelId:conversationId,assigneeId:current.assignee_id}):null;
  return {deliveryUncertainty:uncertainty,...(assignment?{assignmentControl:{taskId:assignment.taskId,stepId:assignment.stepId,revision:assignment.revision,canReassign:assignment.canReassign,assigneeId:assignment.assignee?.seatId||null}}:{}),id:root.id,currentStepId:current?.id||root.id,conversationId,channelId:conversationId,title:title(root),sourceMessageId:root.id,
   ...(withProgress?{progress}:{}),completion:current?ownerCompletionView(store,current.id):null,
   state:current?.state||'unknown',updatedAt:progress?.updatedAt&&progress.updatedAt>(current?.updated_at||root.created_at)?progress.updatedAt:current?.updated_at||root.created_at,
   assignee:current?current.to_staffmor?{staffmor:true,name:'Staffmor'}:{seatId:current.assignee_id,name:store.seat(current.assignee_id)?.name||'Unavailable agent',platform:store.seat(current.assignee_id)?.platform||null}:null,
   ...(control?{taskControl:control}:{}),
   ...(v.member?.role==='owner'?{ownerRequestStatus:taskOwnerRequestStatus(store,v.member,current?.id||root.id)}:{}),
   ...(v.member?{readBoundary:store.taskReadBoundary({conversationId,taskId:root.id,memberId:v.member.id})}:{}),
   originalHref:{channelId:conversationId,messageId:root.id}};
 };
 const focus=focusedConversation(store,channel,viewer,selected);
 let detail=null;
 if(selected){
  const raw=taskRows(store,conversationId,selected.id);
  const records=raw.slice(0,40).reverse();
  detail={...view(selected),instructions:store.db.prepare('SELECT instructions FROM task_edits WHERE message_id=?').get(selected.id)?.instructions||selected.text,
   originalInstructions:selected.text,
   steps:records.filter(r=>r.state).map(r=>({id:r.id,state:r.state,detail:excerpt(r.detail),at:r.updated_at,assignee:r.to_staffmor?{staffmor:true,name:'Staffmor'}:{seatId:r.assignee_id,name:store.seat(r.assignee_id)?.name||'Unavailable agent',platform:store.seat(r.assignee_id)?.platform||null},sourceMessageId:r.id,...(v.member?.role==='owner'?{ownerRequestStatus:taskOwnerRequestStatus(store,v.member,r.id)}:{})})),
   updates:records.map(r=>({id:r.id,seq:r.seq,kind:r.kind,text:excerpt(r.text),at:r.created_at})),
   outputs:records.filter(r=>r.kind==='report').map(r=>({sourceMessageId:r.id,conversationId,text:excerpt(r.text),at:r.created_at})),
   messageWindow:taskMessageWindow(store,channel,selected,records,focus),
   coverage:{boundedRecords:records.length,olderRecordsRemain:raw.length>40,measuredPlan:false,nextStage:taskProgressView(store,selected.id)?.next||null}};
 }
 return {format:'staffmor.conversation-tasks',version:1,conversationId,focus,items:page.map(root=>view(root,false)),selectedTask:detail,selectedSourceMessageId:selectedTaskId,
  next:rows.length>limit?page.at(-1).seq:null,canonicalHistory:'same-original-conversation',readStateChanged:false};
}

export function createConversationTask(store,input){
 obj(input,'Conversation task',['conversationId','clientId','title','instructions','memberId','projectId','project'],['conversationId','clientId','title','instructions']);
 checkClientId(input.clientId,'The original retry key');
 const member=store.requireActiveMember(input.memberId||store.ownerMember().id);
 if(member.role!=='owner')fail('NOT_ALLOWED','Only the owner may start this task through this control.',403);
 const title=str(input.title,'Task title',{min:1,max:120}),instructions=str(input.instructions,'Task instructions',{min:1,max:8000,multiline:true});
 const channel=store.channel(input.conversationId);
 if(!channel||!store.canSee(member,channel)||channel.kind==='direct'&&channel.seat_id||channel.kind==='room'&&channel.conversation!==1&&!store.db.prepare('SELECT 1 FROM conversation_tasks WHERE conversation_id=? LIMIT 1').get(channel.id))fail('NOT_ALLOWED','Start coordinated work in your Staffmor or authorized group conversation.',403);
 const fingerprint=hash([input.conversationId,title,instructions,...(input.projectId!=null||input.project!=null?[input.projectId??null,input.project??null]:[])]);
 return store.tx(()=>{
  const live=store.requireActiveMember(member.id);
  if(live.role!=='owner'||!store.canSee(live,store.channel(input.conversationId)))fail('NOT_ALLOWED','Current conversation authority is required.',403);
  const old=store.db.prepare('SELECT * FROM conversation_task_receipts WHERE member_id=? AND client_id=?').get(member.id,input.clientId);
  if(old){if(old.fingerprint!==fingerprint)fail('CLIENT_ID_REUSED','This retry key belongs to a different task.');return {...JSON.parse(old.reply),replayed:true};}
  const out=store.post({projectId:input.projectId??null,project:input.project??null,channelId:input.conversationId,clientId:input.clientId,text:instructions,toStaffmor:true,memberId:member.id,viewer:{member}});
  const root=registerConversationTask(store,store.messageRow(out.message.id));
  store.db.prepare('INSERT INTO task_edits(message_id,revision,title,instructions,member_id,at) VALUES(?,1,?,?,?,?)').run(root.id,title,instructions,member.id,store.clock().toISOString());
  const reply={format:'staffmor.conversation-task-receipt',version:1,conversationId:root.channel_id,taskId:root.id,messageId:root.id,seq:out.message.seq,replayed:false,state:out.message.delivery?.state||'waiting-for-assistant'};
  store.db.prepare('INSERT INTO conversation_task_receipts(member_id,client_id,fingerprint,reply,created_at) VALUES(?,?,?,?,?)').run(member.id,input.clientId,fingerprint,JSON.stringify(reply),store.clock().toISOString());
  store.touch();return reply;
 });
}
