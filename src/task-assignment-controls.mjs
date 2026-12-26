import {createHash} from 'node:crypto';
import {isId} from './ids.mjs';
import {InputError,obj,str,clientId as checkClientId} from './validate.mjs';
import {assertTaskAssociation,taskAssociationIssue} from './task-progress.mjs';
import {readTaskStop,taskStopView} from './task-execution-stop.mjs';
import {projectTaskAssociation} from './task-association-corrections.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fail=(code,message,status=409)=>{throw new InputError(message,{code,status});};
const owner=(store,id)=>{const m=store.requireActiveMember(id||store.ownerMember()?.id);if(m.role!=='owner')fail('NOT_ALLOWED','Only the owner can assign tasks.',403);return m;};
function checkedAssignee(store,value){
 obj(value,'Assignee',['seatId','staffmor']);
 if(value.staffmor===true&&Object.keys(value).length===1)return {staffmor:true,name:'Staffmor'};
 if(Object.keys(value).length!==1||!isId('seat',value.seatId))fail('INVALID_INPUT','Choose an assignee.',422);
 const seat=store.seat(value.seatId);
 if(!seat||!seat.enabled)fail('ASSIGNEE_UNAVAILABLE','Choose an available member of this office.',409);
 return {seatId:seat.id,name:seat.name};
}
export function assignmentCatalog(store,member){
 const assignees=[{staffmor:true,name:'Staffmor'},...store.db.prepare('SELECT id FROM seats WHERE enabled=1 ORDER BY position,id').all().map(r=>{const s=store.seat(r.id);return {seatId:s.id,name:s.name};})];
 const channels=store.db.prepare("SELECT id,name FROM channels WHERE kind<>'direct' ORDER BY id").all().filter(c=>store.canSee(member,c.id));
 return {assignees,channels,revision:hash([store.id,member.id,member.role,assignees,channels])};
}
function latestLiveSteps(store,channelId,root){
 const steps=store.stepsIndexWhole()
  ?store.db.prepare("SELECT m.id,m.seq FROM messages m INDEXED BY messages_steps_by_task JOIN deliveries d ON d.message_id=m.id WHERE m.channel_id=? AND m.task_id=? AND d.state<>'handed-off' AND (m.kind IN ('assignment','handoff') OR m.assignee_id IS NOT NULL OR m.to_staffmor=1) ORDER BY m.seq DESC LIMIT 2").all(channelId,root)
  :store.db.prepare("SELECT m.id,m.seq FROM messages m INDEXED BY messages_by_conversation_task JOIN deliveries d ON d.message_id=m.id WHERE m.channel_id=? AND m.task_id=? AND d.state<>'handed-off' ORDER BY m.seq DESC LIMIT 2").all(channelId,root);
 const self=store.db.prepare("SELECT m.id,m.seq FROM messages m JOIN deliveries d ON d.message_id=m.id WHERE m.id=? AND m.channel_id=? AND d.state<>'handed-off'").get(root,channelId);
 const byId=new Map(steps.map(r=>[r.id,r]));if(self&&!byId.has(self.id))byId.set(self.id,self);
 return [...byId.values()].sort((a,b)=>b.seq-a.seq).slice(0,2);
}
function assignmentFromStep(store,member,root,r,d,claim,stop,blocked,archived){
 const direct=store.channel(r.channel_id)?.kind==='direct';
 const assignee=r.to_staffmor===1?{staffmor:true,name:'Staffmor'}:r.assignee_id?{seatId:r.assignee_id,name:store.seat(r.assignee_id)?.name||'Unavailable agent'}:null;
 const canReassign=d.state==='waiting-for-assistant'&&!claim&&!blocked&&!archived&&!stop&&!direct;
 return {taskId:root,stepId:r.id,revision:hash([store.id,member.id,root,r.id,r.assignee_id,r.to_staffmor,d.state,d.updated_at,claim||null,stop||null,blocked,archived]),assignee,canReassign,reason:canReassign?null:'This task cannot safely change assignee yet. Keep its current assignee while its work or request is unresolved.'};
}
export function assignmentRead(store,member,id){
 const original=store.messageRow(id);if(!original||!store.canSee(member,original.channel_id))fail('NOT_FOUND','That task was not found.',404);
 if(taskAssociationIssue(store,original))return {taskId:original.id,stepId:null,revision:hash([original.id,'association-unverified']),assignee:null,canReassign:false,reason:'Check the original task association before changing its assignee.'};
 assertTaskAssociation(store,id);
 const root=original.task_id||original.id;
 const rows=latestLiveSteps(store,original.channel_id,root);
 if(rows.length!==1)return {taskId:root,stepId:null,revision:hash([root,'ambiguous']),assignee:null,canReassign:false,reason:'Check the current task before changing its assignee.'};
 const r=store.messageRow(rows[0].id),d=store.db.prepare('SELECT * FROM deliveries WHERE message_id=?').get(r.id);
 const claim=store.db.prepare('SELECT claim_id,lease_until FROM claims WHERE message_id=? AND ended_at IS NULL').get(r.id);
 const stop=readTaskStop(store,r.id),blocked=!!store.db.prepare("SELECT 1 FROM work_blockers WHERE item_id=? AND state NOT IN ('resolved','superseded')").get(r.id);
 const archived=!!store.db.prepare('SELECT 1 FROM task_visibility WHERE member_id=? AND message_id IN (?,?) AND archived_at IS NOT NULL').get(member.id,root,r.id);
 return assignmentFromStep(store,member,root,r,d,claim,stop,blocked,archived);
}
// When the root itself has a live delivery and no other live step,
// it is the unique answer. Keep the bounded walk below for handoffs,
// ambiguous tasks, older files with incomplete indexes and single reads.
function singleStepRoots(store,roots){
 const found=new Map();
 if(roots.size<2||!store.stepsIndexWhole())return found;
 const ids=[...roots.values()].filter(r=>r.ids.includes(r.root)).map(r=>r.root);
 if(!ids.length)return found;
 const query=store.db.prepare(`SELECT r.* FROM messages r JOIN deliveries rd ON rd.message_id=r.id
  WHERE r.id IN (SELECT value FROM json_each(?)) AND rd.state<>'handed-off'
    AND NOT EXISTS (
      SELECT 1 FROM messages m INDEXED BY messages_steps_by_task JOIN deliveries d ON d.message_id=m.id
      WHERE m.channel_id=r.channel_id AND m.task_id=r.id AND m.id<>r.id AND d.state<>'handed-off'
        AND (m.kind IN ('assignment','handoff') OR m.assignee_id IS NOT NULL OR m.to_staffmor=1)
    )`);
 for(let i=0;i<ids.length;i+=400){
  for(const row of query.all(JSON.stringify(ids.slice(i,i+400))))found.set(row.id,row);
 }
 return found;
}
export function assignmentReads(store,member,rows){
 const out=new Map(),roots=new Map();
 const visible=new Map();
 const canSee=(ch)=>{if(!visible.has(ch))visible.set(ch,store.canSee(member,ch));return visible.get(ch);};
 for(const rowIn of rows){
  try{
   const original=projectTaskAssociation(store,rowIn);
   if(!original||!canSee(original.channel_id))fail('NOT_FOUND','That task was not found.',404);
   if(taskAssociationIssue(store,original)){out.set(original.id,{taskId:original.id,stepId:null,revision:hash([original.id,'association-unverified']),assignee:null,canReassign:false,reason:'Check the original task association before changing its assignee.'});continue;}
   const root=original.task_id||original.id,key=original.channel_id+'\n'+root;
   if(!roots.has(key))roots.set(key,{channelId:original.channel_id,root,ids:[]});
   roots.get(key).ids.push(original.id);
  }catch(e){out.set(rowIn?.id,e);}
 }
 const singles=singleStepRoots(store,roots),pending=new Map();
 for(const {channelId,root,ids} of roots.values()){
  const single=singles.get(root);
  const live=single?.channel_id===channelId?[single]:latestLiveSteps(store,channelId,root);
  if(live.length!==1){const v={taskId:root,stepId:null,revision:hash([root,'ambiguous']),assignee:null,canReassign:false,reason:'Check the current task before changing its assignee.'};for(const id of ids)out.set(id,v);}
  else pending.set(root+'\n'+ids.join(','),{root,stepId:live[0].id,ids});
 }
 const stepIds=[...new Set([...pending.values()].map(p=>p.stepId))];
 const rootsOfSteps=new Map(),stepRows=new Map(),deliveries=new Map(),claims=new Map(),stops=new Map(),blocked=new Set(),archived=new Set();
 const chunk=(list,fn)=>{for(let i=0;i<list.length;i+=400)fn(list.slice(i,i+400));};
 for(const row of singles.values())stepRows.set(row.id,projectTaskAssociation(store,row));
 chunk(stepIds.filter(id=>!stepRows.has(id)),(part)=>{for(const r of store.db.prepare('SELECT * FROM messages WHERE id IN ('+part.map(()=>'?').join(',')+')').all(...part))stepRows.set(r.id,projectTaskAssociation(store,r));});
 for(const p of pending.values()){const r=stepRows.get(p.stepId);if(r)rootsOfSteps.set(p.stepId,r.task_id||r.id);}
 const deliveryIds=[...new Set([...stepIds,...rootsOfSteps.values()])];
 chunk(deliveryIds,(part)=>{for(const d of store.db.prepare('SELECT * FROM deliveries WHERE message_id IN ('+part.map(()=>'?').join(',')+')').all(...part))deliveries.set(d.message_id,d);});
 chunk(stepIds,(part)=>{for(const c of store.db.prepare('SELECT claim_id,lease_until,message_id FROM claims WHERE message_id IN ('+part.map(()=>'?').join(',')+') AND ended_at IS NULL').all(...part))claims.set(c.message_id,{claim_id:c.claim_id,lease_until:c.lease_until});});
 chunk([...new Set(rootsOfSteps.values())],(part)=>{for(const srow of store.db.prepare('SELECT * FROM task_execution_stops WHERE task_id IN ('+part.map(()=>'?').join(',')+')').all(...part))stops.set(srow.task_id,srow);});
 chunk(stepIds,(part)=>{for(const b of store.db.prepare("SELECT item_id FROM work_blockers WHERE item_id IN ("+part.map(()=>'?').join(',')+") AND state NOT IN ('resolved','superseded')").all(...part))blocked.add(b.item_id);});
 chunk([...new Set([...stepIds,...[...pending.values()].map(p=>p.root)])],(part)=>{for(const vrow of store.db.prepare('SELECT message_id FROM task_visibility WHERE member_id=? AND message_id IN ('+part.map(()=>'?').join(',')+') AND archived_at IS NOT NULL').all(member.id,...part))archived.add(vrow.message_id);});
 for(const p of pending.values()){
  const r=stepRows.get(p.stepId),d=deliveries.get(p.stepId);
  const stopRoot=rootsOfSteps.get(p.stepId);
  const stop=isId('msg',p.stepId)&&stopRoot&&deliveries.has(stopRoot)?taskStopView(stops.get(stopRoot)):null;
  const v=assignmentFromStep(store,member,p.root,r,d,claims.get(p.stepId),stop,blocked.has(p.stepId),archived.has(p.root)||archived.has(p.stepId));
  for(const id of p.ids)out.set(id,v);
 }
 return out;
}
export function applyAssignmentControl(store,input,readControl){
 obj(input,'Task assignment',['memberId','clientId','op','items','title','instructions','assignee','channelId','assignmentRevision','projectId','project'],['clientId','op','items','title','instructions','assignee','assignmentRevision']);
 const member=owner(store,input.memberId);checkClientId(input.clientId,'The original request key');
 if(!['create','assign'].includes(input.op)||!Array.isArray(input.items)||input.items.length!==(input.op==='create'?0:1))fail('INVALID_INPUT','Choose the exact task revision.',422);
 if(!/^[a-f0-9]{64}$/.test(input.assignmentRevision||''))fail('INVALID_INPUT','Refresh the current assignment choices.',422);
 if(input.op==='assign'){obj(input.items[0],'Task revision',['id','revision'],['id','revision']);if(!isId('msg',input.items[0].id)||!/^[a-f0-9]{64}$/.test(input.items[0].revision))fail('INVALID_INPUT','Use the exact task revision.',422);if(input.channelId!==undefined)fail('INVALID_INPUT','An existing task stays in its original conversation.',422);}
 const title=str(input.title,'Task title',{min:1,max:120}),instructions=str(input.instructions,'Task instructions',{min:1,max:8000,multiline:true});
 if(Buffer.byteLength(instructions)>16000)fail('INVALID_INPUT','Keep instructions within 16 KB.',422);
 const fingerprint=hash([input.op,input.items,title,instructions,input.assignee,input.channelId||null,input.assignmentRevision,...(input.projectId!=null||input.project!=null?[input.projectId??null,input.project??null]:[])]);
 return store.tx(()=>{
  const live=owner(store,member.id);
  const current=input.op==='assign'?readControl(store,live,input.items[0].id,{full:true}):null;
  if(input.op==='create'&&(!isId('chan',input.channelId)||!store.canSee(live,input.channelId)||store.channel(input.channelId)?.kind==='direct'))fail('NOT_ALLOWED','Choose an authorized shared conversation.',403);
  const prior=store.db.prepare('SELECT * FROM task_control_receipts WHERE member_id=? AND client_id=?').get(member.id,input.clientId);
  if(prior){if(prior.fingerprint!==fingerprint)fail('CLIENT_ID_REUSED','That request ID belongs to a different change.');return {...JSON.parse(prior.reply),replayed:true};}
  const assignee=checkedAssignee(store,input.assignee),assignment=current?assignmentRead(store,live,current.id):null;
  if(current?(current.revision!==input.items[0].revision||assignment.revision!==input.assignmentRevision):assignmentCatalog(store,live).revision!==input.assignmentRevision)fail('TASK_CHANGED','The task or assignment choices changed. Review them before saving.');
  if(assignment&&!assignment.canReassign)fail('ASSIGNMENT_BUSY',assignment.reason);
  if(assignment&&(assignee.staffmor===true&&assignment.assignee?.staffmor===true||assignee.seatId&&assignee.seatId===assignment.assignee?.seatId))fail('INVALID_INPUT','This person is already assigned. Save a normal edit instead.',422);
  const channelId=current?.channelId||input.channelId;
  if(!store.visible(assignee.staffmor?{staffmor:true}:{seatId:assignee.seatId},store.channel(channelId)))fail('ASSIGNEE_UNAVAILABLE','That assignee cannot access this conversation. No access was changed.',403);
  const result=store.post({projectId:input.projectId??null,project:input.project??null,channelId,clientId:'task_assignment_'+hash([member.id,input.clientId]).slice(0,48),text:instructions,assigneeId:assignee.seatId||null,toStaffmor:assignee.staffmor===true,handoffOf:assignment?.stepId||null,memberId:member.id,viewer:{member:live}});
  const stepId=result.message.id,r=store.messageRow(stepId),taskId=r.task_id||stepId,t=store.clock().toISOString();
  store.db.prepare('INSERT INTO task_edits(message_id,revision,title,instructions,member_id,at) VALUES(?,1,?,?,?,?)').run(stepId,title,instructions,member.id,t);
  if(taskId!==stepId)store.db.prepare('INSERT INTO task_edits(message_id,revision,title,instructions,member_id,at) VALUES(?,1,?,?,?,?) ON CONFLICT(message_id) DO UPDATE SET revision=revision+1,title=excluded.title,instructions=excluded.instructions,member_id=excluded.member_id,at=excluded.at').run(taskId,title,instructions,member.id,t);
  const saved=readControl(store,live,stepId,{full:true});
  const reply={format:'staffmor.task-control-receipt',version:1,op:input.op,ids:input.items.map(i=>i.id),eventIds:[stepId],at:t,replayed:false,assignment:{orgId:store.id,channelId,taskId,stepId,previousStepId:assignment?.stepId||null,assignee,revision:saved.revision,requestId:input.clientId,requestedRevision:input.assignmentRevision},item:saved};
  store.db.prepare('INSERT INTO task_control_receipts(member_id,client_id,fingerprint,reply,at) VALUES(?,?,?,?,?)').run(member.id,input.clientId,fingerprint,JSON.stringify(reply),t);
  store.touch();return reply;
 });
}
