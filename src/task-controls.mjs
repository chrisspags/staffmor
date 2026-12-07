import {assignmentCatalog,assignmentRead,applyAssignmentControl} from './task-assignment-controls.mjs';
import {projectTaskAssociation,taskAssociationRepair,checkedAssociationIntent,assertAssociationCorrection,recordAssociationCorrection} from './task-association-corrections.mjs';
import {createHash} from 'node:crypto';
import {newId,isId} from './ids.mjs';
import {taskProgressView,checkedProgress,assertProgressRevision,recordTaskProgress,ownerCompletionView,recordOwnerCompletion,assertTaskAssociation,taskAssociationIssue} from './task-progress.mjs';
import {readTaskStop,taskStopView,requestTaskStop,approveTaskResume} from './task-execution-stop.mjs';
import {blockerForItem,blockerView} from './work-blockers.mjs';
import {InputError,obj,str,clientId as checkClientId} from './validate.mjs';
export const TASK_CONTROLS_SQL=`
CREATE TABLE task_edits (
 message_id TEXT PRIMARY KEY REFERENCES messages(id), revision INTEGER NOT NULL,
 title TEXT NOT NULL, instructions TEXT NOT NULL, member_id TEXT NOT NULL REFERENCES members(id), at TEXT NOT NULL
);
CREATE TABLE task_visibility (
 member_id TEXT NOT NULL REFERENCES members(id), message_id TEXT NOT NULL REFERENCES messages(id),
 revision INTEGER NOT NULL, archived_at TEXT, PRIMARY KEY(member_id,message_id)
);
CREATE INDEX task_visibility_archived ON task_visibility(member_id,archived_at,message_id);
CREATE TABLE task_control_receipts (
 member_id TEXT NOT NULL REFERENCES members(id), client_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL, reply TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(member_id,client_id)
);
`;
const fail=(code,message,status=409)=>{throw new InputError(message,{code,status});};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function person(store,memberId){const m=store.requireActiveMember(memberId||store.ownerMember()?.id);return m;}
function visibleStep(store,member,id){
 if(!isId('msg',id))fail('NOT_FOUND','That task was not found.',404);
 const r=store.messageRow(id),d=store.db.prepare('SELECT * FROM deliveries WHERE message_id=?').get(id);
 if(!r||!d||!store.canSee(member,r.channel_id))fail('NOT_FOUND','That task was not found.',404);
 return {r,d};
}
export function taskControlView(store,member,id,{full=false,row,delivery,edit,visibility,claim,executionStop,assignment:cachedAssignment,progress:cachedProgress,completion:cachedCompletion}={}){
 const {r,d}=row?{r:projectTaskAssociation(store,row),d:delivery}:visibleStep(store,member,id),e=row?edit:store.db.prepare('SELECT * FROM task_edits WHERE message_id=?').get(id),v=row?visibility:store.db.prepare('SELECT * FROM task_visibility WHERE member_id=? AND message_id=?').get(member.id,id);
 const c=row?claim:store.db.prepare('SELECT * FROM claims WHERE message_id=? AND ended_at IS NULL').get(id);
 const execution=taskAssociationIssue(store,r)?null:executionStop===undefined?readTaskStop(store,r.id):taskStopView(executionStop);
 const progress=cachedProgress===undefined?taskProgressView(store,r.id):cachedProgress,completion=cachedCompletion===undefined?ownerCompletionView(store,r.id):cachedCompletion;
 const assignment=cachedAssignment===undefined?assignmentRead(store,member,r.id):cachedAssignment;
 if(assignment instanceof Error)throw assignment;
 const revision=hash([assignment.revision,store.id,member.id,r.id,r.text,d.state,d.updated_at,c?.claim_id||null,c?.lease_until||null,e?.revision||0,v?.revision||0,...(execution?[execution.revision,execution.checkpoint]:[]),...(progress?.sourceMessageId?[progress.revision]:[]),...(completion?[completion.ownerMessageId,completion.workerMessageId]:[]),...(r.association_correction?[r.association_correction.sourceEventId]:[])]);
 return {version:1,id:r.id,channelId:r.channel_id,revision,title:e?.title||'',state:d.state,updatedAt:progress?.updatedAt&&progress.updatedAt>d.updated_at?progress.updatedAt:d.updated_at,
  assignee:assignment.stepId?assignment.assignee:r.to_staffmor===1?{staffmor:true,name:'Staffmor'}:r.assignee_id?{seatId:r.assignee_id,name:store.seat(r.assignee_id)?.name||'Unavailable agent'}:null,
  progress,completion,executionStop:execution,resumeCheckpoint:execution?.checkpoint||revision,
  associationRepair:taskAssociationRepair(store,member,r),associationCorrection:r.association_correction||null,
  archived:Boolean(v?.archived_at),archivedAt:v?.archived_at||null,editedAt:e?.at||null,
  running:!!c&&Date.parse(c.lease_until)>store.clock().getTime(),
  ...(full?{instructions:e?.instructions??r.text,originalInstructions:r.text}: {})};
}
export function taskOwnerRequestStatus(store,member,itemId){
 if(member?.role!=='owner')return null;
 const row=store.messageRow(itemId);
 if(!row||!store.canSee(member,row.channel_id))return null;
 const b=blockerView(store,blockerForItem(store,itemId));
 return b?{requestId:b.requestId,itemId:b.itemId,state:b.state,decision:b.decision}:null;
}
function withOwnerRequestStatus(store,member,item){
 return member.role==='owner'?{...item,ownerRequestStatus:taskOwnerRequestStatus(store,member,item.id)}:item;
}
function taskListMetadata(store,item){
 const row=store.messageRow(item.id),seat=row.to_staffmor===1?null:store.seat(row.assignee_id);
 const completedAt=item.completion?.ownerAt||item.completion?.workerAt||(item.state==='done'?store.db.prepare('SELECT updated_at FROM deliveries WHERE message_id=?').get(item.id)?.updated_at:null)||null;
 return {assignee:item.assignee,completedAt};
}
export function taskControlsRead(store,{memberId,id=null,list='archived',before=null,limit=20,clientId=null}={}){
 const member=person(store,memberId);
 if(clientId){if(member.role!=='owner')fail('NOT_ALLOWED','Only the owner can check this change.',403);checkClientId(clientId);const receipt=store.db.prepare('SELECT reply FROM task_control_receipts WHERE member_id=? AND client_id=?').get(member.id,clientId);if(!receipt)fail('NOT_FOUND','This original change is not confirmed yet.',404);const value=JSON.parse(receipt.reply);for(const itemId of value.ids)visibleStep(store,member,itemId);if(value.assignment&&!store.canSee(member,value.assignment.channelId))fail('NOT_ALLOWED','This conversation is unavailable.',403);return value;}
 if(list==='create'){if(member.role!=='owner')fail('NOT_ALLOWED','Only the owner can create tasks.',403);return {format:'staffmor.task-controls',version:1,creation:assignmentCatalog(store,member)};}
 if(id)return {format:'staffmor.task-controls',version:1,item:withOwnerRequestStatus(store,member,taskControlView(store,member,id,{full:true})),...(member.role==='owner'?{assignment:assignmentRead(store,member,id),assignmentOptions:assignmentCatalog(store,member).assignees}:{})};
 if(!['archived','completed','all'].includes(list)||!Number.isSafeInteger(limit)||limit<1||limit>20||before!==null&&(!Number.isSafeInteger(before)||before<1))fail('INVALID_INPUT','Choose a bounded task list.',422);
 const channels=store.db.prepare('SELECT id FROM channels').all().filter(c=>store.canSee(member,c.id)).map(c=>c.id);
 if(!channels.length)return {format:'staffmor.task-controls',version:1,list,total:0,items:[],next:null};
 const where=`FROM messages m JOIN deliveries d ON d.message_id=m.id
 LEFT JOIN task_visibility v ON v.message_id=m.id AND v.member_id=?
 WHERE ${list==='all'?'1=1':list==='archived'?'v.archived_at IS NOT NULL':"d.state='done' AND v.archived_at IS NULL"}
 AND m.channel_id IN (${channels.map(()=>'?').join(',')})`;
 const total=store.db.prepare('SELECT count(*) AS n '+where).get(member.id,...channels).n;
 const rows=store.db.prepare('SELECT m.id,m.seq,m.text '+where+' AND (? IS NULL OR m.seq<?) ORDER BY m.seq DESC LIMIT ?').all(member.id,...channels,before,before,limit+1);
 const page=rows.slice(0,limit);
 return {format:'staffmor.task-controls',version:1,list,total,items:page.map(r=>{const item=withOwnerRequestStatus(store,member,taskControlView(store,member,r.id));return {...item,...taskListMetadata(store,item),task:r.text.slice(0,280)};}),next:rows.length>limit?page.at(-1).seq:null};
}
export function applyTaskControl(store,input){
 if(['create','assign'].includes(input?.op))return applyAssignmentControl(store,input,taskControlView);
 obj(input,'Task control',['memberId','clientId','op','items','title','instructions','confirmActive','confirmResume','resumeCheckpoint','progress','association'],['clientId','op','items']);
 const member=person(store,input.memberId);checkClientId(input.clientId,'The original retry key');
 if(member.role!=='owner')fail('NOT_ALLOWED','Only the owner edits or archives office tasks.',403);
 if(!['edit','archive','restore','clear-completed','complete','progress','correct-association'].includes(input.op))fail('INVALID_INPUT','Choose edit, progress, complete, archive, restore or clear-completed.',422);
 if(!Array.isArray(input.items)||!input.items.length||input.items.length>(input.op==='clear-completed'?20:1))fail('INVALID_INPUT','Choose the exact current task revisions (up to 20 completed tasks).',422);
 const ids=new Set();for(const i of input.items){obj(i,'Task revision',['id','revision'],['id','revision']);if(!isId('msg',i.id)||!/^([a-f0-9]{64})$/.test(i.revision)||ids.has(i.id))fail('INVALID_INPUT','Use unique original tasks and current revisions.',422);ids.add(i.id);}
 if(input.confirmActive!==undefined&&typeof input.confirmActive!=='boolean')fail('INVALID_INPUT','Active-task confirmation must be explicit.',422);
 if(input.op!=='edit'&&(input.title!==undefined||input.instructions!==undefined))fail('INVALID_INPUT','Task text belongs only in an edit.',422);
 if(input.confirmResume!==undefined&&typeof input.confirmResume!=='boolean')fail('INVALID_INPUT','Resume approval must be an explicit owner choice.',422);
 if(input.op!=='restore'&&(input.confirmResume!==undefined||input.resumeCheckpoint!==undefined))fail('INVALID_INPUT','Resume approval belongs only in Restore.',422);
 if(input.resumeCheckpoint!==undefined&&!/^[a-f0-9]{64}$/.test(input.resumeCheckpoint))fail('INVALID_INPUT','Use the original current checkpoint.',422);
 const title=input.op==='edit'?str(input.title,'Task title',{min:1,max:120}):null;
 const instructions=input.op==='edit'?str(input.instructions,'Current instructions',{min:1,max:8000,multiline:true}):null;
 if(instructions&&Buffer.byteLength(instructions)>16000)fail('INVALID_INPUT','Keep this update within 16 KB. The original request remains intact.',422);
 if(input.op!=='progress'&&input.progress!==undefined)fail('INVALID_INPUT','Structured progress belongs only in its progress control.',422);
 const progress=input.op==='progress'?checkedProgress(input.progress):null;
 if(input.op!=='correct-association'&&input.association!==undefined)fail('INVALID_INPUT','Association evidence belongs only in its correction control.',422);
 const association=input.op==='correct-association'?checkedAssociationIntent(input.association):null;
 const fingerprint=hash([input.op,input.items,title,instructions,input.confirmActive===true,...(input.confirmResume!==undefined||input.resumeCheckpoint!==undefined?[input.confirmResume===true,input.resumeCheckpoint||null]:[]),...(progress?[progress]:[]),...(association?[association]:[])]);
 return store.tx(()=>{
  const live=person(store,member.id);if(live.role!=='owner')fail('NOT_ALLOWED','Only the owner may change tasks.',403);
  const current=input.items.map(i=>taskControlView(store,member,i.id,{full:true}));
  if(['progress','complete','archive','restore'].includes(input.op))for(const v of current)assertTaskAssociation(store,v.id);
  const prior=store.db.prepare('SELECT * FROM task_control_receipts WHERE member_id=? AND client_id=?').get(member.id,input.clientId);
  if(prior){if(prior.fingerprint!==fingerprint)fail('CLIENT_ID_REUSED','That retry key belongs to a different task control.');return {...JSON.parse(prior.reply),replayed:true};}
  if(current.some((v,i)=>v.revision!==input.items[i].revision))fail('TASK_CHANGED','A task changed. Review its current status before saving.');
  if(input.op==='correct-association')assertAssociationCorrection(store,live,current[0].id,association);
  if(input.op==='clear-completed'&&current.some(v=>v.state!=='done'||v.archived))fail('NOT_COMPLETED','Clear completed applies only to the selected currently completed tasks.');
  if(input.op==='archive'&&current.some(v=>v.archived&&v.executionStop?.state==='stop-requested')||input.op==='restore'&&current.some(v=>!v.archived&&v.executionStop?.state!=='stop-requested'))fail('TASK_CHANGED','This task visibility already changed. Refresh the list.');
  if(current.some(v=>!['done','failed'].includes(v.state)&&(input.op==='archive'||input.op==='edit'&&instructions!==v.instructions))&&input.confirmActive!==true)fail('CONFIRM_ACTIVE','This task is still active. Confirm the change. Archive pauses pickup and follow-ups; native cancellation remains unconfirmed, and the original claim is retained.');
  if(input.op==='progress')assertProgressRevision(store,current[0].id,progress);
  if(input.op==='complete'){
   if(current.some(v=>v.archived||['done','failed','handed-off'].includes(v.state)))fail('TASK_CHANGED','Complete the current active original step; do not reopen completed, archived or handed-off work.');
   if(current.some(v=>store.db.prepare("SELECT 1 FROM work_blockers WHERE item_id=? AND state NOT IN ('resolved','superseded') LIMIT 1").get(v.id)))fail('BLOCKER_UNRESOLVED','This task still has an unresolved Action Inbox blocker. Owner completion does not verify recovery.');
  }
  const t=store.clock().toISOString(),events=[];
  for(const v of current){
   const r=store.messageRow(v.id);let eventText,notify=false,execution=null;
   if(input.op==='correct-association'){
    eventText='Task association corrected by '+member.name+'. This original assignment is its own task. The historical relationship, assignee, instructions, state, claims, reports and sibling history are retained. No worker was started.\nReason: '+association.reason;
   }else if(input.op==='edit'){
    const old=store.db.prepare('SELECT * FROM task_edits WHERE message_id=?').get(v.id);
    notify=!v.archived&&v.executionStop?.state!=='stop-requested'&&instructions!==(old?.instructions??r.text)&&!['done','failed','handed-off'].includes(v.state);
    store.db.prepare(`INSERT INTO task_edits(message_id,revision,title,instructions,member_id,at) VALUES(?,1,?,?,?,?) ON CONFLICT(message_id) DO UPDATE SET revision=revision+1,title=excluded.title,instructions=excluded.instructions,member_id=excluded.member_id,at=excluded.at`).run(v.id,title,instructions,member.id,t);
    eventText='Task edited by '+member.name+'.\nTitle: '+title+'\nCurrent instructions:\n'+instructions+'\n\nThe original request, assignee and work status are retained.';
   }else if(input.op==='progress'){
    eventText='Task progress updated by '+member.name+'.\nCompleted: '+(progress.completed.join('; ')||'None recorded')+'\nCurrent: '+(progress.current||'Not recorded')+'\nNext: '+(progress.next||'Not recorded')+'\nBlocker: '+(progress.blocker||'None recorded')+'\nTask type: '+progress.type+'. This records owner-supplied milestones; it starts no work.';
   }else if(input.op==='complete'){
    execution=requestTaskStop(store,v,member.id,t);
    store.setState(v.id,store.messageRow(v.id).to_staffmor===1?null:store.messageRow(v.id).assignee_id,'done','owner','Owner marked the outcome complete; worker verification and native stop remain separate.',t);
    eventText='Outcome marked complete by '+member.name+'. The original worker has not confirmed this outcome. New pickup and follow-ups are paused for this task; native stop remains unconfirmed. The original claim, history, results and sibling tasks are retained. This task was not archived.';
   }else{
    const archived=input.op!=='restore';
    if(input.op==='restore')execution=approveTaskResume(store,v,input,t);
    else if(input.op==='archive')execution=requestTaskStop(store,v,member.id,t);
    store.db.prepare(`INSERT INTO task_visibility(member_id,message_id,revision,archived_at) VALUES(?,?,1,?) ON CONFLICT(member_id,message_id) DO UPDATE SET revision=revision+1,archived_at=excluded.archived_at`).run(member.id,v.id,archived?t:null);
    eventText=input.op==='archive'?'Archived from '+member.name+'’s Home view. Stop requested: local pickup and follow-ups are paused; native cancellation is unconfirmed. Original records and claim are retained. Restore asks the owner before continuing this checkpoint.':archived?'Completed task removed from Home; original history is retained.':input.confirmResume===true?'Restored after the owner’s explicit Yes for this checkpoint. Local admission is allowed; no native resume or new task was sent. Original work and claim are retained.':'Restored to Home without permission to resume. Any recorded Stop request remains in effect; no native work or new task was started.';
   }
   const eventId=newId('msg');
   store.db.prepare(`INSERT INTO messages(id,channel_id,author,kind,text,member_id,reply_to,task_id,created_at,context) VALUES(?,?,'owner','note',?,?,?,?,?,?)`).run(eventId,r.channel_id,eventText,member.id,r.id,input.op==='correct-association'?r.id:r.task_id||r.id,t,JSON.stringify({taskControl:{version:1,op:input.op,itemId:r.id,priorRevision:v.revision,...(association?{association}:{}),...(execution?{executionStop:execution}:{}),...(input.op==='restore'?{ownerResumeApproved:input.confirmResume===true,resumeCheckpoint:input.resumeCheckpoint}:{})}}));
   if(input.op==='correct-association')recordAssociationCorrection(store,{row:r,member:live,intent:association,eventId,at:t});
   if(input.op==='progress')recordTaskProgress(store,{messageId:v.id,progress,sourceMessageId:eventId,authorType:'owner',actorId:member.id,at:t});
   if(input.op==='complete')recordOwnerCompletion(store,v.id,eventId,t);
   if(notify)store.addNotice({messageId:eventId,seatId:r.assignee_id,staffmor:r.to_staffmor===1,stepId:r.id,t});
   events.push(eventId);
  }
  store.touch();
  const reply={format:'staffmor.task-control-receipt',version:1,op:input.op,ids:current.map(v=>v.id),eventIds:events,at:t,replayed:false,...(association?{associationCorrection:store.messageRow(current[0].id).association_correction}: {})};
  store.db.prepare('INSERT INTO task_control_receipts(member_id,client_id,fingerprint,reply,at) VALUES(?,?,?,?,?)').run(member.id,input.clientId,fingerprint,JSON.stringify(reply),t);
  return reply;
 });
}
