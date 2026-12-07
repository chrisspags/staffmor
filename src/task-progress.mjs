import {createHash} from 'node:crypto';
import {InputError,obj,str} from './validate.mjs';
import {projectTaskAssociation} from './task-association-corrections.mjs';
import {taskRoot} from './task-execution-stop.mjs';

export function TASK_PROGRESS_GUIDANCE(api){return [
 'Create or reuse one visible task for distinct substantial authorized work before starting. Re-read the permitted current work list; preserve its original conversation, task, assignee and sibling tasks. A task admission is not worker pickup. Do not create a duplicate to recover a retry or reconnect.',
 'After a real finite chunk, report concise completed/current/next/blocker milestones through the original held work claim. Read the current item from '+api+'/work and its taskProgress.revision, then include progress alongside the normal '+api+'/work/ITEM_ID/report body: {version:1,revision:CURRENT_PROGRESS_REVISION,type:"in-progress",completed:["Verified result"],current:"Actual current step",next:"Next authorized action",blocker:"Exact unresolved reason or empty"}. Preserve earlier verified milestones and their limits. On PROGRESS_CHANGED, re-read and reconcile newer contributions; never overwrite them with a stale revision.',
 'Use working only after actual pickup and useful work. Use needs-owner for an exact decision or supported recovery action; acknowledgment is not recovery. Complete the original task only after its requested outcome and verification are finished, not because a native turn ended or a handoff was posted. Never auto-archive: completed records stay available until the owner archives them.',
 'A recurring task (a routine: the same job run on a schedule or kept up continuously) uses type:"recurring" and remains on its connected conversation rail across completed cycles; report a finished cycle with state:"working" and actual milestones. To mark a task as a routine, or to report one run, one line in the report is enough: progress:{type:"recurring",every:"1d",nextAt:"NEXT_RUN_ISO_TIME"} (every: a number and m, h, d or w; nextAt when the next run is known; both optional), with no revision; a run that failed adds blocker:"why in one sentence", and the next good run sends blocker:"". The owner sees a routine with its last run and next run, and it is late only when a run is overdue by its own cadence. Only its authorized explicit end condition or owner ending completes it. A one-time scheduled task uses type:"scheduled"; this label does not create an automation. Ordinary unfinished work uses type:"in-progress". Do not invent an Ongoing category, elapsed-time percentage or native stop receipt.',
 'Owner-marked completion, original worker verification and requested/unconfirmed native stop are distinct. If the owner marks an active task complete, its same existing claim may report one honest final done/failed outcome while valid; it must not reopen, resume or dispatch that work. Do not stop or change a sibling task or the conversation. Keep raw instructions and technical evidence in Details; update visible progress only on a meaningful event, without repetitive chatter.'
 ].join('\n\n');}

export const TASK_PROGRESS_SQL=`
CREATE TABLE task_progress (
 task_id TEXT PRIMARY KEY REFERENCES messages(id), revision INTEGER NOT NULL,
 body TEXT NOT NULL, source_message_id TEXT NOT NULL REFERENCES messages(id),
 author_type TEXT NOT NULL CHECK(author_type IN ('owner','worker')),
 actor_id TEXT NOT NULL, step_id TEXT NOT NULL REFERENCES messages(id), updated_at TEXT NOT NULL
);
CREATE TABLE task_owner_completions (
 message_id TEXT PRIMARY KEY REFERENCES messages(id),
 owner_message_id TEXT NOT NULL REFERENCES messages(id), owner_at TEXT NOT NULL,
 worker_message_id TEXT REFERENCES messages(id), worker_at TEXT
);
`;
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=(code,message)=>{throw new InputError(message,{code,status:409});};
export function taskAssociationIssue(store,rowOrId){
 const row=typeof rowOrId==='string'?store.messageRow(rowOrId):projectTaskAssociation(store,rowOrId);
 if(!row?.task_id||row.task_id===row.id)return null;
 if(row.kind!=='assignment'){const root=store.messageRow(row.task_id);if(root&&root.channel_id===row.channel_id)return null;}
 return {version:1,code:'TASK_ASSOCIATION_CORRECTION_REQUIRED',itemId:row.id,storedTaskId:row.task_id,corrected:false};
}
export function assertTaskAssociation(store,messageId){
 if(taskAssociationIssue(store,messageId))fail('TASK_ASSOCIATION_CORRECTION_REQUIRED','This original assignment has an unverified task association. An audited owner correction is required before pickup or progress writes; sibling tasks remain unchanged.');
}
const EVERY=/^([1-9][0-9]{0,2})([mhdw])$/;
function routineFields(input,out){
 if(Object.hasOwn(input,'every')){const v=input.every;if(v!==null&&(typeof v!=='string'||!EVERY.test(v)))fail('INVALID_PROGRESS','"every" is a routine\'s cadence: a number and m, h, d or w, for example "1d".');out.every=v;}
 if(Object.hasOwn(input,'nextAt')){const v=input.nextAt;if(v!==null&&(typeof v!=='string'||v.length>40||!Number.isFinite(Date.parse(v))))fail('INVALID_PROGRESS','"nextAt" is the time of the routine\'s next run, as an ISO time.');out.nextAt=v===null?null:new Date(Date.parse(v)).toISOString();}
 if((Object.hasOwn(out,'every')||Object.hasOwn(out,'nextAt'))&&input.type!=='recurring')fail('INVALID_PROGRESS','"every" and "nextAt" belong to a recurring task (type:"recurring").');
 return out;
}
export function checkedProgress(input){
 if(input&&typeof input==='object'&&!Array.isArray(input)&&!Object.hasOwn(input,'revision')&&input.type==='recurring'){
  obj(input,'Task progress',['type','every','nextAt','blocker'],['type']);
  const out={partial:true,type:'recurring'};
  if(Object.hasOwn(input,'blocker'))out.blocker=str(input.blocker,'Blocker reason',{min:0,max:500,multiline:true});
  return routineFields(input,out);
 }
 obj(input,'Task progress',['version','revision','type','completed','current','next','blocker','every','nextAt'],['version','revision','type','completed','current','next','blocker']);
 if(input.version!==1||!/^[a-f0-9]{64}$/.test(input.revision||'')||!['in-progress','scheduled','recurring'].includes(input.type))fail('INVALID_PROGRESS','Use the current task progress revision and a supported task type.');
 if(!Array.isArray(input.completed)||input.completed.length>20)fail('INVALID_PROGRESS','Record at most 20 concise completed milestones.');
 const line=(v,name,max=280,multiline=false)=>str(v,name,{min:0,max,multiline});
 const completed=input.completed.map(v=>line(v,'Completed milestone')).filter(Boolean);
 if(completed.length!==input.completed.length||new Set(completed).size!==completed.length)fail('INVALID_PROGRESS','Keep completed milestones nonempty and distinct.');
 return routineFields(input,{version:1,revision:input.revision,type:input.type,completed,current:line(input.current,'Current step',280,true),next:line(input.next,'Next action',280,true),blocker:line(input.blocker,'Blocker reason',500,true)});
}
export function taskProgressView(store,messageId){
 if(taskAssociationIssue(store,messageId))return null;
 const root=taskRoot(store,messageId);if(!root)return null;
 const row=store.db.prepare('SELECT * FROM task_progress WHERE task_id=?').get(root);
 return progressFromRow(store.id,root,row);
}
function progressFromRow(orgId,root,row){const revision=hash([orgId,root,row?.revision||0]);return row?{...JSON.parse(row.body),revision,taskId:root,sourceMessageId:row.source_message_id,stepId:row.step_id,authorType:row.author_type,actorId:row.actor_id,updatedAt:row.updated_at,measuredPercentage:null}:{version:1,revision,taskId:root,type:'in-progress',completed:[],current:'',next:'',blocker:'',sourceMessageId:null,authorType:null,updatedAt:null,measuredPercentage:null};}
function completionFromRow(row){return row?{version:1,ownerMarked:true,ownerMessageId:row.owner_message_id,ownerAt:row.owner_at,workerReportedOutcome:!!row.worker_message_id,workerMessageId:row.worker_message_id||null,workerAt:row.worker_at||null,nativeStopConfirmed:false}:null;}
export function readTaskProgressMetadata(store,rows){
 rows=rows.map(r=>projectTaskAssociation(store,r));
 const roots=[...new Set(rows.map(r=>r.task_id||r.id))],ids=rows.map(r=>r.id),raw=new Map(),outcomes=new Map();
 for(let i=0;i<roots.length;i+=128){const part=roots.slice(i,i+128);for(const row of store.db.prepare(`SELECT * FROM task_progress WHERE task_id IN (${part.map(()=>'?').join(',')})`).all(...part))raw.set(row.task_id,row);}
 for(let i=0;i<ids.length;i+=128){const part=ids.slice(i,i+128);for(const row of store.db.prepare(`SELECT * FROM task_owner_completions WHERE message_id IN (${part.map(()=>'?').join(',')})`).all(...part))outcomes.set(row.message_id,row);}
 return {progress:new Map(rows.map(r=>[r.id,taskAssociationIssue(store,r)?null:progressFromRow(store.id,r.task_id||r.id,raw.get(r.task_id||r.id))])),completion:new Map(rows.map(r=>[r.id,completionFromRow(outcomes.get(r.id))]))};
}
export function assertProgressRevision(store,messageId,progress){
 const current=taskProgressView(store,messageId);
 if(current&&progress.partial)return current;
 if(!current||current.revision!==progress.revision)fail('PROGRESS_CHANGED','Task progress changed. Read its current milestones before saving.');
 return current;
}
export function recordTaskProgress(store,{messageId,progress,sourceMessageId,authorType,actorId,at}){
 const current=assertProgressRevision(store,messageId,progress);
 const base=progress.partial?current:progress,keep=(k)=>Object.hasOwn(progress,k)?progress[k]:current[k]??null;
 const body={version:1,type:progress.type,completed:base.completed,current:base.current,next:base.next,blocker:Object.hasOwn(progress,'blocker')?progress.blocker:current.blocker,
  ...(progress.type==='recurring'?{every:keep('every'),nextAt:keep('nextAt')}:{})};
 store.db.prepare(`INSERT INTO task_progress(task_id,revision,body,source_message_id,author_type,actor_id,step_id,updated_at)
 VALUES(?,1,?,?,?,?,?,?) ON CONFLICT(task_id) DO UPDATE SET revision=revision+1,body=excluded.body,source_message_id=excluded.source_message_id,author_type=excluded.author_type,actor_id=excluded.actor_id,step_id=excluded.step_id,updated_at=excluded.updated_at`).run(current.taskId,JSON.stringify(body),sourceMessageId,authorType,actorId,messageId,at);
 return taskProgressView(store,messageId);
}
export function ownerCompletionView(store,messageId){
 const row=store.db.prepare('SELECT * FROM task_owner_completions WHERE message_id=?').get(messageId);
 return completionFromRow(row);
}
export function recordOwnerCompletion(store,messageId,sourceMessageId,at){
 store.db.prepare('INSERT INTO task_owner_completions(message_id,owner_message_id,owner_at) VALUES(?,?,?)').run(messageId,sourceMessageId,at);
}
export function recordWorkerOutcome(store,messageId,sourceMessageId,at){
 store.db.prepare('UPDATE task_owner_completions SET worker_message_id=?,worker_at=? WHERE message_id=? AND worker_message_id IS NULL').run(sourceMessageId,at,messageId);
}
