import {checkedProjectAssignment,fileProjectTask} from './task-projects.mjs';
import {createHash, randomUUID} from 'node:crypto';
import {InputError, obj, str, clientId} from './validate.mjs';
import {ACTIVITY_FRESH_MS} from './activity.mjs';

export const ASSIGNMENT_SQL = `
CREATE TABLE coordination_delegation (
 id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL DEFAULT 0,
 seat_id TEXT REFERENCES seats(id),channel_ids_json TEXT NOT NULL DEFAULT '[]',
 target_seat_ids_json TEXT NOT NULL DEFAULT '[]',owner_member_id TEXT REFERENCES members(id),
 source_receipt_ref TEXT,updated_at TEXT
);
INSERT INTO coordination_delegation(id) VALUES(1);
CREATE TABLE coordination_assignments (
 id TEXT PRIMARY KEY,source_step_id TEXT NOT NULL UNIQUE REFERENCES messages(id),
 step_id TEXT NOT NULL UNIQUE REFERENCES messages(id),task_id TEXT NOT NULL REFERENCES messages(id),
 target_seat_id TEXT NOT NULL REFERENCES seats(id),actor_scope TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,notice_id TEXT REFERENCES notices(id),
 availability_json TEXT NOT NULL,priority_refs_json TEXT NOT NULL,dependency_refs_json TEXT NOT NULL,
 resource_ids_json TEXT NOT NULL,scope_ref_json TEXT NOT NULL,
 created_at TEXT NOT NULL,accepted_at TEXT,claim_id TEXT REFERENCES claims(claim_id),
 binding_json TEXT,start_json TEXT
);
`;
const conflict = (message, status=409, code='ASSIGNMENT_CONFLICT') => new InputError(message,{status,code});
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v==='object' ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])) : v;
const hash = v => createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const receipt = v => Object.fromEntries(Object.entries(v).filter(([key])=>key!=='history'));
const identity = v => ({provider:v.provider,sessionId:v.sessionId,turnId:v.turnId});
const text = (v,label,max=300) => str(v,label,{min:1,max});
const revision = v => {if(!Number.isSafeInteger(v)||v<0)throw conflict('Use the current assignment revision.',422,'INVALID_INPUT');return v;};

export class Assignments {
 constructor(coordination){this.c=coordination;this.s=coordination.s;this.db=this.s.db;}
 now(){return this.c.now();}
 enforced(){if(this.db.prepare('SELECT mode FROM coordination_settings WHERE id=1').get().mode!=='enforced')throw conflict('Assignment execution is not enabled. The existing safety guard remains authoritative.',423,'SHADOW_MODE');}
 delegation(){return this.db.prepare('SELECT * FROM coordination_delegation WHERE id=1').get();}
 grant(p,viewer){
  const actor=this.c.actor(viewer,{owner:true});
  obj(p,'Coordinator delegation',['clientId','expectedRevision','seatId','channelIds','targetSeatIds','sourceReceiptRef'],['clientId','expectedRevision','seatId','channelIds','targetSeatIds','sourceReceiptRef']);
  return this.command(actor,'delegate',p,()=>{
   const old=this.delegation();if(old.revision!==revision(p.expectedRevision))throw conflict('The coordinator delegation changed.');
   for(const [value,label] of [[p.channelIds,'channels'],[p.targetSeatIds,'targets']])if(!Array.isArray(value)||value.length>100||new Set(value).size!==value.length)throw conflict('List distinct authorized '+label+'.',422,'INVALID_INPUT');
   if(p.seatId!==null){const seat=this.s.requireSeat(p.seatId);if(!seat.enabled||!p.channelIds.length||!p.targetSeatIds.length)throw conflict('Choose an enabled coordinator and explicit channels and targets.',422,'INVALID_INPUT');}
   else if(p.channelIds.length||p.targetSeatIds.length)throw conflict('Revoked delegation has no channels or targets.',422,'INVALID_INPUT');
   for(const id of p.channelIds){const channel=this.s.channel(id);if(!channel||channel.kind!=='room'||!this.s.visible(viewer,channel)||!this.s.visible({seatId:p.seatId},channel))throw conflict('That delegation channel is unavailable.',403,'NOT_ALLOWED');}
   for(const id of p.targetSeatIds)if(!this.s.requireSeat(id).enabled)throw conflict('Delegate only to enabled targets.',403,'NOT_ALLOWED');
   this.db.prepare('UPDATE coordination_delegation SET revision=revision+1,seat_id=?,channel_ids_json=?,target_seat_ids_json=?,owner_member_id=?,source_receipt_ref=?,updated_at=? WHERE id=1')
    .run(p.seatId,JSON.stringify(p.channelIds),JSON.stringify(p.targetSeatIds),actor.memberId,text(p.sourceReceiptRef,'Original owner authorization',500),this.now());
   return {revision:old.revision+1,seatId:p.seatId,channelIds:p.channelIds,targetSeatIds:p.targetSeatIds,executionEnabled:false};
  });
 }
 authority(viewer,step,targetId){
  const actor=this.c.actor(viewer),channel=this.s.channel(step.channel_id);
  if(!this.s.visible(viewer,channel)||!this.s.visible({seatId:targetId},channel)||!this.s.requireSeat(targetId).enabled)throw conflict('This original work or target is unavailable.',403,'NOT_ALLOWED');
  if(actor.owner)return actor;
  const g=this.delegation();
  if(!actor.seatId||g.seat_id!==actor.seatId||!JSON.parse(g.channel_ids_json).includes(step.channel_id)||!JSON.parse(g.target_seat_ids_json).includes(targetId))throw conflict('The owner has not delegated this original work and target to this coordinator.',403,'NOT_ALLOWED');
  return actor;
 }
 privileged(r,viewer){
  const a=this.c.actor(viewer);if(a.owner||a.seatId===r.target_seat_id)return true;
  try{this.authority(viewer,this.s.messageRow(r.step_id),r.target_seat_id);return true;}catch{return false;}
 }
 authorizeHandoff(viewer,step,targetId){this.authority(viewer,step,targetId);this.enforced();if(this.s.activeClaim(step.id))throw conflict('Release the original claim explicitly before coordinator reassignment.');}
 available(seatId){
  const now=this.s.clock().getTime(),o=this.s.availability.get(seatId),bound=o&&this.s.sessions.get(o.provider+':'+o.sessionId),connection=this.s.connectionView(seatId);
  const state=this.s.currentAgentActivity(seatId);
  if(!o||o.source!=='thread-read'||o.state!=='available'||o.acceptsDirectInput!==true||!bound||bound.seatId!==seatId||now-bound.at>=600000||state.state!=='ready'||state.stale||connection.state!=='reachable'||now-Date.parse(o.observedAt)>=connection.freshForMs)return null;
  const proof={seatId,provider:o.provider,sessionId:o.sessionId,source:o.source,observedAt:o.observedAt,expiresAt:new Date(Date.parse(o.observedAt)+connection.freshForMs).toISOString(),acceptsDirectInput:true};
  return {...proof,revision:hash(proof)};
 }
 step(id,viewer){
  const m=this.c.visibleTask(id,viewer),d=this.db.prepare('SELECT * FROM deliveries WHERE message_id=?').get(id);
  if(!d||['done','failed','handed-off'].includes(d.state))throw conflict('Use the latest open original work step.');
  return {m,d};
 }
 taskRevision(m,d){
  const claim=this.s.activeClaim(m.id),links=this.priorityRefs(m);
  return hash([m.id,m.assignee_id,m.to_staffmor,d,claim||null,links,this.dependencyRefs(m.id)]);
 }
 priorityRefs(m){
  return this.db.prepare('SELECT slot,priority_version,message_id FROM priority_work WHERE message_id=? OR message_id=? ORDER BY slot,id').all(m.id,m.task_id||m.id).map(p=>({slot:p.slot,version:p.priority_version}));
 }
 dependencyRefs(stepId){
  return this.db.prepare("SELECT dependency_refs_json FROM coordination_waiters WHERE original_task_id=? AND state IN ('waiting','blocked','acquired') ORDER BY sequence").all(stepId).flatMap(w=>JSON.parse(w.dependency_refs_json));
 }
 dependencies(p,viewer,targetId){
  this.c.dependencies(p,viewer);
  for(const ref of p){
   if(ref.kind==='work'){const task=this.c.visibleTask(ref.id,{seatId:targetId});if(this.db.prepare('SELECT state FROM deliveries WHERE message_id=?').get(task.id)?.state!=='done')throw conflict('Original work dependencies are not complete.',423,'DEPENDENCY_BLOCKED');}
   else if(ref.kind==='answer'){const m=this.s.messageRow(ref.id);if(!m||!this.s.visible({seatId:targetId},this.s.channel(m.channel_id))||!this.db.prepare("SELECT 1 FROM inbox_history WHERE request_id=? AND disposition='completed'").get(ref.id))throw conflict('An original answer is still required.',423,'DEPENDENCY_BLOCKED');}
   else if(!this.db.prepare('SELECT 1 FROM priority_completions WHERE slot=? AND version=? AND reopened_at IS NULL').get(ref.slot,ref.version))throw conflict('The original priority dependency is not complete.',423,'DEPENDENCY_BLOCKED');
  }
 }
 priorities(refs){for(const p of refs)if(this.db.prepare('SELECT version FROM priorities WHERE slot=?').get(p.slot)?.version!==p.version)throw conflict('The owner priority version changed.');}
 command(actor,operation,p,run,reconcileReplay=null){
  clientId(p.clientId,'The retry key');const digest=hash([operation,p]);
  return this.s.tx(()=>{
   const old=this.db.prepare('SELECT * FROM coordination_commands WHERE scope=? AND client_id=?').get(actor.scope,p.clientId);
   if(old){if(old.request_digest!==digest)throw conflict('This retry key belongs to another command.');const saved=JSON.parse(old.result_json);return {...(reconcileReplay?reconcileReplay(saved):saved),replayed:true};}
   const result=run();this.c.saved(actor,p.clientId,operation,digest,result);return {...result,replayed:false};
  });
 }
 assign(p,viewer){
  obj(p,'The assignment',['clientId','taskId','expectedTaskRevision','targetSeatId','observedAvailabilityRevision','scopeRef','via','projectId','project'],['clientId','taskId','expectedTaskRevision','targetSeatId','observedAvailabilityRevision','scopeRef']);
  checkedProjectAssignment(p);
  const original=this.c.visibleTask(p.taskId,viewer),actor=this.authority(viewer,original,p.targetSeatId);
  if(actor.seatId&&!['codex','claude-code'].includes(p.via))throw conflict('The coordinator must name its actual supported app.',422,'INVALID_INPUT');
  this.enforced();
  return this.command(actor,'assign',p,()=>{
   const {m,d}=this.step(p.taskId,viewer);
   this.authority(viewer,m,p.targetSeatId);
   if(this.taskRevision(m,d)!==p.expectedTaskRevision)throw conflict('The original work revision changed.');
   if(this.s.activeClaim(m.id))throw conflict('The original claim must be explicitly released before assignment.');
   if(d.state==='needs-owner')throw conflict('The original work still needs an answer.',423,'DEPENDENCY_BLOCKED');
   const proof=this.available(p.targetSeatId);if(!proof||proof.revision!==p.observedAvailabilityRevision)throw conflict('Current target availability is not verified.',423,'AVAILABILITY_UNVERIFIED');
   if(this.db.prepare("SELECT 1 FROM messages m JOIN claims c ON c.message_id=m.id WHERE m.assignee_id=? AND c.ended_at IS NULL LIMIT 1").get(p.targetSeatId)||this.db.prepare("SELECT 1 FROM coordination_assignments a JOIN deliveries d ON d.message_id=a.step_id WHERE a.target_seat_id=? AND d.state NOT IN ('done','failed','handed-off') LIMIT 1").get(p.targetSeatId))throw conflict('This worker already has an unresolved assignment or claim.');
   obj(p.scopeRef,'The original scope',['channelId','resourceIds'],['channelId','resourceIds']);
   if(p.scopeRef.channelId!==m.channel_id||!Array.isArray(p.scopeRef.resourceIds)||p.scopeRef.resourceIds.length>2||new Set(p.scopeRef.resourceIds).size!==p.scopeRef.resourceIds.length||p.scopeRef.resourceIds.some(id=>!['mini-heavy-cpu','mini-browser'].includes(id)))throw conflict('Bind the original channel and required resources.',422,'INVALID_INPUT');
   const priorities=this.priorityRefs(m),deps=this.dependencyRefs(m.id);this.priorities(priorities);this.dependencies(deps,viewer,p.targetSeatId);
   const resources=[...new Set([...p.scopeRef.resourceIds,...this.db.prepare("SELECT resource_id FROM coordination_waiters WHERE original_task_id=? AND state IN ('waiting','blocked','acquired')").all(m.id).map(r=>r.resource_id)])];
   let step=m;
   if(m.assignee_id!==p.targetSeatId||m.to_staffmor){
    const posted=this.s.post({projectId:p.projectId??null,project:p.project??null,channelId:m.channel_id,clientId:'coord-handoff-'+randomUUID(),text:m.text,assigneeId:p.targetSeatId,handoffOf:m.id,via:actor.seatId?p.via:null,speakerSeatId:actor.seatId||null,memberId:actor.memberId||null,viewer,coordinatorHandoff:Boolean(actor.seatId)});
    step=this.s.messageRow(posted.message.id);
   }
   if(step.id===m.id)fileProjectTask(this.s,step,p,{allowFile:true});
   const notice=this.db.prepare('SELECT * FROM notices WHERE message_id=? AND step_id=? AND seat_id=? AND to_staffmor=0').get(step.id,step.id,p.targetSeatId);
   if(!notice)throw conflict('The existing target route supplied no original notice.');
   const id=randomUUID();this.db.prepare('INSERT INTO coordination_assignments(id,source_step_id,step_id,task_id,target_seat_id,actor_scope,notice_id,availability_json,priority_refs_json,dependency_refs_json,resource_ids_json,scope_ref_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id,m.id,step.id,m.task_id||m.id,p.targetSeatId,actor.scope,notice.id,JSON.stringify(proof),JSON.stringify(priorities),JSON.stringify(deps),JSON.stringify(resources),JSON.stringify(p.scopeRef),this.now());
   return {assignment:this.view(this.row(id,viewer),viewer)};
  });
 }
 row(id,viewer){
  const r=this.db.prepare('SELECT * FROM coordination_assignments WHERE id=?').get(id);
  if(!r)throw conflict('That assignment is unavailable.',404,'NOT_FOUND');
  this.c.visibleTask(r.step_id,viewer);this.c.actor(viewer);return r;
 }
 fromWork(p,viewer){
  obj(p,'Existing worker assignment',['clientId','taskId','claimId','expectedTaskRevision','scopeRef'],['clientId','taskId','claimId','expectedTaskRevision','scopeRef']);
  const actor=this.c.actor(viewer,{worker:true});this.enforced();
  return this.command(actor,'from-work',p,()=>{
   const {m,d,c}=this.c.task(p.taskId,actor.seatId,viewer,p.claimId,true);
   if(this.taskRevision(m,d)!==p.expectedTaskRevision)throw conflict('The original work revision changed.');
   const existing=this.db.prepare('SELECT * FROM coordination_assignments WHERE step_id=?').get(m.id);
   if(existing){if(existing.claim_id!==c.claim_id||hash(JSON.parse(existing.scope_ref_json))!==hash(p.scopeRef))throw conflict('Reconcile the existing original assignment claim and scope.');return {assignment:this.view(existing,viewer)};}
   obj(p.scopeRef,'The original scope',['channelId','resourceIds'],['channelId','resourceIds']);
   if(p.scopeRef.channelId!==m.channel_id||!Array.isArray(p.scopeRef.resourceIds)||p.scopeRef.resourceIds.length>2||new Set(p.scopeRef.resourceIds).size!==p.scopeRef.resourceIds.length||p.scopeRef.resourceIds.some(id=>!['mini-heavy-cpu','mini-browser'].includes(id)))throw conflict('Bind the original channel and required resources.',422,'INVALID_INPUT');
   const notice=this.db.prepare('SELECT * FROM notices WHERE message_id=? AND step_id=? AND seat_id=? AND to_staffmor=0').get(m.id,m.id,actor.seatId);
   if(!notice)throw conflict('The original assignment has no exact target notice.');
   const resources=[...new Set([...p.scopeRef.resourceIds,...this.db.prepare("SELECT resource_id FROM coordination_waiters WHERE original_task_id=? AND state IN ('waiting','blocked','acquired')").all(m.id).map(r=>r.resource_id)])];
   const id=randomUUID(),observation={seatId:actor.seatId,source:'original-assigned-worker-claim',observedAt:c.claimed_at,expiresAt:c.lease_until,revision:null,current:false,availabilityVerified:false};
   this.db.prepare('INSERT INTO coordination_assignments(id,source_step_id,step_id,task_id,target_seat_id,actor_scope,notice_id,availability_json,priority_refs_json,dependency_refs_json,resource_ids_json,scope_ref_json,created_at,accepted_at,claim_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id,m.id,m.id,m.task_id||m.id,actor.seatId,actor.scope,notice.id,JSON.stringify(observation),JSON.stringify(this.priorityRefs(m)),JSON.stringify(this.dependencyRefs(m.id)),JSON.stringify(resources),JSON.stringify(p.scopeRef),m.created_at,c.claimed_at,c.claim_id);
   return {assignment:this.view(this.row(id,viewer),viewer)};
  });
 }
 worker(r,viewer){const a=this.c.actor(viewer,{worker:true});if(a.seatId!==r.target_seat_id)throw conflict('Only the assigned original agent can accept or start this work.',403,'NOT_ALLOWED');this.c.task(r.step_id,a.seatId,viewer);return a;}
 accept(id,p,viewer){
  obj(p,'Worker acceptance',['clientId','expectedAssignmentRevision','via'],['clientId','expectedAssignmentRevision','via']);
  if(!['codex','claude-code'].includes(p.via))throw conflict('Name the actual supported app accepting this original work.',422,'INVALID_INPUT');
  const actor=this.worker(this.row(id,viewer),viewer);this.enforced();
  return this.command(actor,'accept:'+id,p,()=>{
   const r=this.row(id,viewer);this.worker(r,viewer);
   if(r.revision!==revision(p.expectedAssignmentRevision)||r.accepted_at)throw conflict('This assignment changed or was already accepted.');
   this.priorities(JSON.parse(r.priority_refs_json));this.dependencies(JSON.parse(r.dependency_refs_json),viewer,actor.seatId);
   const existing=this.s.activeClaim(r.step_id);
   if(existing&&(existing.ended_at||Date.parse(existing.lease_until)<=this.s.clock().getTime()||!existing.client_id.startsWith(actor.seatId+':')||existing.via!==p.via))throw conflict('Another or expired original claim needs reconciliation.');
   const claim=existing||this.s.claim({messageId:r.step_id,clientId:'coord-accept-'+randomUUID(),via:p.via,worker:this.s.requireSeat(actor.seatId).name,viewer}).claim;
   const claimId=existing?.claim_id||claim.claimId;
   this.db.prepare('UPDATE coordination_assignments SET revision=revision+1,accepted_at=?,claim_id=? WHERE id=?').run(this.now(),claimId,id);
   return {assignment:this.view(this.row(id,viewer),viewer)};
  });
 }
 renewBinding(id,p,viewer){return this.bind(id,p,viewer,{renewal:true});}
 bind(id,p,viewer,{renewal=false}={}){
  this.c.connector(viewer);obj(p,'Original task binding',['clientId','expectedAssignmentRevision','noticeId','provider','sessionId','turnId','sourceReceiptRef'],['clientId','expectedAssignmentRevision','noticeId','provider','sessionId','turnId','sourceReceiptRef']);this.enforced();
  return this.command({scope:'connector'},(renewal?'renew-binding:':'bind:')+id,p,()=>{
   const r=this.db.prepare('SELECT * FROM coordination_assignments WHERE id=?').get(id);if(!r)throw conflict('That assignment is unavailable.',404,'NOT_FOUND');
   if(r.revision!==revision(p.expectedAssignmentRevision)||!r.accepted_at||(renewal?!r.binding_json:r.binding_json))throw conflict('Use the current accepted original assignment revision and explicit renewal action.');
   const previous=r.binding_json?JSON.parse(r.binding_json):null;
   const ref={provider:p.provider,sessionId:text(p.sessionId,'Original session',200),turnId:text(p.turnId,'Original turn',200)};
   if(renewal&&(ref.provider!==previous.provider||ref.sessionId!==previous.sessionId||[previous,...(previous.history||[])].some(old=>old.turnId===ref.turnId)))throw conflict('Renew only the same original session with a new, never previously bound current turn.');
   const n=this.db.prepare('SELECT n.*,o.delivery FROM notices n LEFT JOIN notice_outcomes o ON o.notice_id=n.id WHERE n.id=?').get(p.noticeId);
   if(!n||n.id!==r.notice_id||n.step_id!==r.step_id||n.seat_id!==r.target_seat_id||n.delivery!=='started')throw conflict('Queue or unrelated notice acceptance cannot bind task start.');
   this.currentTurn(r,ref);
   this.priorities(JSON.parse(r.priority_refs_json));this.dependencies(JSON.parse(r.dependency_refs_json),{seatId:r.target_seat_id},r.target_seat_id);
   const binding={...ref,noticeId:n.id,stepId:r.step_id,...(renewal?{history:[...(previous.history||[]),receipt(previous)]}:{}),evidenceKind:'authenticated-connector-started-notice-and-turn',sourceReceiptRef:text(p.sourceReceiptRef,'Original connector mapping receipt',500),at:this.now()};
   this.db.prepare('UPDATE coordination_assignments SET revision=revision+1,binding_json=? WHERE id=?').run(JSON.stringify(binding),id);
   return {assignmentId:id,revision:r.revision+1,binding};
  },saved=>{
   const r=this.db.prepare('SELECT * FROM coordination_assignments WHERE id=?').get(id);
   if(!r||r.revision!==saved.revision)throw conflict('This renewal receipt was superseded; read the current assignment before continuing.');
   this.currentTurn(r,saved.binding);return saved;
  });
 }
 currentTurn(r,ref){
  if(!['codex','claude'].includes(ref.provider))throw conflict('Use the original provider.',422,'INVALID_INPUT');
  const b=this.s.sessions.get(ref.provider+':'+ref.sessionId),a=this.s.activity.get(r.target_seat_id),now=this.s.clock().getTime();
  if(!b||b.seatId!==r.target_seat_id||now-b.at>=600000||!a||a.provider!==ref.provider||a.sessionId!==ref.sessionId||a.turnId!==ref.turnId||a.state!=='working'||now-Date.parse(a.observedAt)>ACTIVITY_FRESH_MS.working||this.s.currentAgentActivity(r.target_seat_id).state!=='working')throw conflict('The current original assigned session and turn are not verified.',423,'TASK_BINDING_UNVERIFIED');
  const {c}=this.c.task(r.step_id,r.target_seat_id,{seatId:r.target_seat_id},r.claim_id,true);
  if(c.via!==(ref.provider==='claude'?'claude-code':ref.provider))throw conflict('The current provider does not match the original worker acceptance.');
 }
 renewStart(id,p,viewer){return this.start(id,p,viewer,{renewal:true});}
 start(id,p,viewer,{renewal=false}={}){
  obj(p,'Worker start',['clientId','claimId','originalTaskSessionRef','resourceGenerations','sourceReceiptRef','expectedAssignmentRevision'],['clientId','claimId','originalTaskSessionRef','resourceGenerations','sourceReceiptRef',...(renewal?['expectedAssignmentRevision']:[])]);
  const actor=this.worker(this.row(id,viewer),viewer);this.enforced();
  return this.command(actor,(renewal?'renew-start:':'start:')+id,p,()=>{
   const r=this.row(id,viewer);this.worker(r,viewer);
   if(!r.accepted_at||r.claim_id!==p.claimId||(renewal?!r.start_json:r.start_json)||!r.binding_json||((renewal||p.expectedAssignmentRevision!==undefined)&&r.revision!==revision(p.expectedAssignmentRevision)))throw conflict('Use the current accepted original claim, connector binding and explicit renewal action.');
   const previous=r.start_json?JSON.parse(r.start_json):null;
   obj(p.originalTaskSessionRef,'Original task session',['provider','sessionId','turnId'],['provider','sessionId','turnId']);
   const binding=JSON.parse(r.binding_json);
   if(renewal&&(previous.binding.provider!==binding.provider||previous.binding.sessionId!==binding.sessionId||previous.binding.turnId===binding.turnId))throw conflict('The connector must first renew the original session to a new current turn.');
   if(hash(p.originalTaskSessionRef)!==hash(identity(binding)))throw conflict('This start belongs to another session or turn.');
   this.currentTurn(r,p.originalTaskSessionRef);this.priorities(JSON.parse(r.priority_refs_json));this.dependencies(JSON.parse(r.dependency_refs_json),viewer,actor.seatId);
   const ids=JSON.parse(r.resource_ids_json);if(!Array.isArray(p.resourceGenerations)||p.resourceGenerations.length!==ids.length||new Set(p.resourceGenerations.map(x=>x?.resourceId)).size!==ids.length)throw conflict('Bind every required original resource reservation.');
   for(const ref of p.resourceGenerations){obj(ref,'Resource generation',['resourceId','generation','requestId'],['resourceId','generation','requestId']);const resource=this.c.resource(ref.resourceId);
    if(!ids.includes(ref.resourceId)||resource.state!=='held'||resource.holder_seat_id!==actor.seatId||resource.holder_task_id!==r.step_id||resource.holder_claim_id!==r.claim_id||resource.holder_request_id!==ref.requestId||resource.generation!==ref.generation||Date.parse(resource.lease_until)<=this.s.clock().getTime())throw conflict('The exact original resource holder and generation are required.',423,'RESOURCE_UNAVAILABLE');
   }
   const started={evidenceKind:'assigned-worker-report',actorSeatId:actor.seatId,claimId:r.claim_id,binding:receipt(binding),resourceGenerations:p.resourceGenerations,...(renewal?{history:[...(previous.history||[]),receipt(previous)]}:{}),sourceReceiptRef:text(p.sourceReceiptRef,'Original worker start receipt',500),at:this.now()};
   this.db.prepare('UPDATE coordination_assignments SET revision=revision+1,start_json=? WHERE id=?').run(JSON.stringify(started),id);
   return {assignment:this.view(this.row(id,viewer),viewer)};
  },saved=>{
   const r=this.row(id,viewer);this.worker(r,viewer);
   if(r.revision!==saved.assignment.revision)throw conflict('This renewal receipt was superseded; read the current assignment before continuing.');
   this.currentTurn(r,saved.assignment.start.binding);
   return {assignment:this.view(r,viewer)};
  });
 }
 view(r,viewer){
  const d=this.db.prepare('SELECT * FROM deliveries WHERE message_id=?').get(r.step_id),n=this.db.prepare('SELECT * FROM notice_outcomes WHERE notice_id=?').get(r.notice_id);
  const latest=this.db.prepare("SELECT id,text,via,created_at,state FROM (SELECT m.*,d.state FROM messages m JOIN deliveries d ON d.message_id=m.reply_to WHERE m.kind='report' AND m.reply_to=? ORDER BY m.seq DESC LIMIT 1)").get(r.step_id);
  const claim=this.s.activeClaim(r.step_id),start=r.start_json?JSON.parse(r.start_json):null,observation=this.available(r.target_seat_id);
  let state='assigned-awaiting-delivery',nextActor='connector';
  if(n?.delivery){state='delivered-awaiting-acceptance';nextActor=r.target_seat_id;}
  if(n?.uncertain_at&&!n?.delivery){state='delivery-uncertain';nextActor='connector';}
  if(n?.declined_at){state='delivery-blocked';nextActor='connector';}
  if(r.accepted_at){state='accepted-awaiting-resource-or-start';nextActor=r.target_seat_id;}
  if(start){state='working-with-start-evidence';nextActor=r.target_seat_id;}
  if(d?.state==='needs-owner'){state='blocked-with-next-actor';nextActor='owner';}
  if(d?.state==='handed-off'){state='superseded-original-step';nextActor=null;}
  if(['done','failed'].includes(d?.state)){state=latest?(d.state==='done'?'done-with-result':'failed-with-reason'):'closed-without-result-receipt';nextActor=null;}
  if(!['done','failed','needs-owner','handed-off'].includes(d?.state)){
   let currentStart=true;if(start)try{if(!r.binding_json||hash(identity(start.binding))!==hash(identity(JSON.parse(r.binding_json))))throw conflict('The original worker start needs renewal.');this.currentTurn(r,start.binding);}catch{currentStart=false;}
   if(r.accepted_at&&(!claim||claim.claim_id!==r.claim_id||Date.parse(claim.lease_until)<=this.s.clock().getTime()||!currentStart)){state='stale-unverified';nextActor=r.target_seat_id;}
  }
  const detailed=this.privileged(r,viewer),savedObservation=JSON.parse(r.availability_json),binding=r.binding_json?JSON.parse(r.binding_json):null;
  return {id:r.id,revision:r.revision,originalTaskId:r.task_id,sourceStepId:r.source_step_id,stepId:r.step_id,targetSeatId:r.target_seat_id,noticeId:r.notice_id,state,nextActor,createdAt:r.created_at,
   availability:detailed?{...savedObservation,current:Boolean(observation&&observation.revision===savedObservation.revision)}:{source:savedObservation.source,observedAt:savedObservation.observedAt,expiresAt:savedObservation.expiresAt,current:Boolean(observation&&observation.revision===savedObservation.revision)},
   delivery:n?{kind:n.delivery||null,deliveredAt:n.delivered_at||null,uncertainAt:n.uncertain_at||null,refusedAt:n.declined_at||null}:null,
   acceptance:r.accepted_at?{actorSeatId:r.target_seat_id,...(detailed?{claimId:r.claim_id,via:this.db.prepare('SELECT via FROM claims WHERE claim_id=?').get(r.claim_id)?.via||null}:{}),at:r.accepted_at,evidenceKind:'authenticated-assigned-worker'}:null,
   binding:detailed?binding:binding?{evidenceKind:binding.evidenceKind,at:binding.at}:null,start:detailed?start:start?{evidenceKind:start.evidenceKind,actorSeatId:start.actorSeatId,at:start.at}:null,result:latest?{id:latest.id,text:latest.text,via:latest.via,at:latest.created_at,state:latest.state}:null,
   requiredResourceIds:JSON.parse(r.resource_ids_json),modelRead:false};
 }
 read(id,viewer){return this.view(this.row(id,viewer),viewer);}
 list(viewer){this.c.actor(viewer);return this.db.prepare('SELECT * FROM coordination_assignments ORDER BY created_at DESC,id LIMIT 100').all().filter(r=>this.s.visible(viewer,this.s.channel(this.s.messageRow(r.step_id)?.channel_id))).map(r=>this.view(r,viewer));}
 inspect(viewer){
  const actor=this.c.actor(viewer),work=this.s.overview({viewer}),g=this.delegation();
  return {orgId:this.s.id,serverAsOf:this.now(),executionEnabled:this.db.prepare('SELECT mode FROM coordination_settings WHERE id=1').get().mode==='enforced',
   coordinator:actor.owner?{revision:g.revision,seatId:g.seat_id,channelIds:JSON.parse(g.channel_ids_json),targetSeatIds:JSON.parse(g.target_seat_ids_json)}:{authorized:g.seat_id===actor.seatId},
   agents:this.db.prepare('SELECT id FROM seats WHERE enabled=1 ORDER BY position,id').all().map(r=>{const proof=this.available(r.id),detailed=actor.owner||actor.seatId===r.id||g.seat_id===actor.seatId&&JSON.parse(g.target_seat_ids_json).includes(r.id);return {seatId:r.id,availability:detailed?proof:proof?{source:proof.source,observedAt:proof.observedAt,expiresAt:proof.expiresAt}:null};}),
   tasks:[...work.inProgress,...work.needsOwner].map(t=>{const m=this.s.workStep(t.id),d=this.db.prepare('SELECT * FROM deliveries WHERE message_id=?').get(t.id);return {stepId:m.id,taskId:m.task_id||m.id,channelId:m.channel_id,assigneeId:m.assignee_id,revision:this.taskRevision(m,d),state:d.state,priorityRefs:this.priorityRefs(m),claim:t.claim};}),assignments:this.list(viewer)};
 }
}
