import {createHash,randomUUID} from 'node:crypto';
import {InputError,clientId as retryId,str,obj} from './validate.mjs';
import {Assignments} from './coordination-assignments.mjs';

export const RESOURCE_LEASE_MS=90_000;
export const COORDINATION_SQL=`
CREATE TABLE coordination_resources (
 resource_id TEXT PRIMARY KEY, resource_type TEXT NOT NULL, display_name TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0, generation INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'free' CHECK(state IN ('free','held','needs-recovery')),
 holder_seat_id TEXT REFERENCES seats(id), holder_task_id TEXT REFERENCES messages(id),
 holder_claim_id TEXT REFERENCES claims(claim_id), holder_request_id TEXT,
 source_receipt_ref TEXT, operation_scope TEXT, release_condition TEXT,
 acquired_at TEXT, heartbeat_at TEXT, lease_until TEXT, updated_at TEXT NOT NULL, actionable_request_id TEXT
);
CREATE TABLE coordination_waiters (
 sequence INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT NOT NULL UNIQUE,
 resource_id TEXT NOT NULL REFERENCES coordination_resources(resource_id),
 seat_id TEXT NOT NULL REFERENCES seats(id), original_task_id TEXT NOT NULL REFERENCES messages(id),
 task_claim_id TEXT REFERENCES claims(claim_id), requested_at TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('waiting','cancelled','acquired','blocked')),
 dependency_refs_json TEXT NOT NULL, source_receipt_ref TEXT NOT NULL,
 operation_scope TEXT NOT NULL, release_condition TEXT NOT NULL
);
CREATE UNIQUE INDEX coordination_one_wait ON coordination_waiters(resource_id,seat_id,original_task_id) WHERE state IN ('waiting','blocked');
CREATE TABLE coordination_commands (
 scope TEXT NOT NULL, client_id TEXT NOT NULL, operation TEXT NOT NULL,
 request_digest TEXT NOT NULL, result_json TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(scope,client_id)
);
CREATE TABLE coordination_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, resource_id TEXT NOT NULL REFERENCES coordination_resources(resource_id),
 resource_revision INTEGER NOT NULL,event_type TEXT NOT NULL,actor_seat_id TEXT,
 request_id TEXT,generation INTEGER NOT NULL,at TEXT NOT NULL,body_free_delta_json TEXT NOT NULL
);
CREATE TABLE coordination_outbox (
 event_id INTEGER NOT NULL REFERENCES coordination_events(seq),target_seat_id TEXT NOT NULL REFERENCES seats(id),
 resource_id TEXT NOT NULL REFERENCES coordination_resources(resource_id),purpose TEXT NOT NULL,
 request_id TEXT NOT NULL REFERENCES coordination_waiters(request_id),
 state TEXT NOT NULL CHECK(state IN ('pending','accepted','uncertain','superseded')),
 attempt_id TEXT,transport_id TEXT,receipt_ref TEXT,acceptance_kind TEXT,created_at TEXT NOT NULL,
 PRIMARY KEY(event_id,target_seat_id,purpose)
);
CREATE UNIQUE INDEX coordination_one_pending ON coordination_outbox(target_seat_id,resource_id) WHERE state='pending';
CREATE TABLE coordination_settings (
 id INTEGER PRIMARY KEY CHECK(id=1),mode TEXT NOT NULL CHECK(mode IN ('shadow','enforced')),
 coordinator_seat_id TEXT REFERENCES seats(id),guard_receipt_ref TEXT
);
INSERT INTO coordination_settings(id,mode) VALUES(1,'shadow');
`;
const bad=(message,status=409,code='COORDINATION_CONFLICT')=>new InputError(message,{status,code});
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const digest=value=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const integer=(v,label)=>{if(!Number.isSafeInteger(v)||v<0)throw bad(label+' must be a current nonnegative integer.',422,'INVALID_INPUT');return v;};
const text=(v,label,max=300)=>str(v,label,{min:1,max});
export class Coordination {
 constructor(store){this.s=store;this.db=store.db;this.assignments=new Assignments(this);this.guardPort=null;}
 bindGuard(port){if(!port||typeof port.readOriginalState!=='function')throw bad('An original owning-host guard reader is required.',422,'INVALID_INPUT');this.guardPort=port;}
 authority(){
  const settings=this.db.prepare('SELECT * FROM coordination_settings WHERE id=1').get();
  const held=()=>({bound:false,reason:settings.mode==='shadow'?'SHADOW_MODE':'ORIGINAL_GUARD_CORRESPONDENCE_REQUIRED',machineUse:false});
  if(settings.mode!=='enforced'||!settings.guard_receipt_ref||!this.guardPort)return held();
  let proof;try{proof=this.guardPort.readOriginalState({orgId:this.s.id});}catch{return held();}
  if(!proof||typeof proof.then==='function'||proof.orgId!==this.s.id||proof.complete!==true||proof.receiptRef!==settings.guard_receipt_ref||!Number.isSafeInteger(proof.readThrough)||proof.readThrough<0||!Number.isFinite(Date.parse(proof.checkedAt))||this.s.clock().getTime()-Date.parse(proof.checkedAt)>5000||Date.parse(proof.checkedAt)>this.s.clock().getTime()||!Array.isArray(proof.resources))return held();
  const rows=this.db.prepare('SELECT * FROM coordination_resources ORDER BY resource_id').all();
  if(proof.resources.length!==rows.length||new Set(proof.resources.map(x=>x.resourceId)).size!==rows.length)return held();
  for(const r of rows){const p=proof.resources.find(x=>x.resourceId===r.resource_id);
   if(!p||p.state!==r.state||p.revision!==r.revision||p.generation!==r.generation||p.seatId!==r.holder_seat_id||p.taskId!==r.holder_task_id||p.claimId!==r.holder_claim_id||p.requestId!==r.holder_request_id||r.state==='needs-recovery'||r.state==='held'&&Date.parse(r.lease_until)<=this.s.clock().getTime())return held();
  }
  return {bound:true,reason:null,machineUse:false,receiptRef:proof.receiptRef,readThrough:proof.readThrough,checkedAt:proof.checkedAt};
 }
 admission(id,input,viewer){
  const a=this.actor(viewer,{worker:true});obj(input,'The admission',['requestId','generation','expectedRevision','taskClaimId'],['requestId','generation','expectedRevision','taskClaimId']);
  return this.s.tx(()=>{const r=this.resource(id);this.revision(r,input.expectedRevision);this.holder(r,a,input);
   if(r.state!=='held'||Date.parse(r.lease_until)<=this.s.clock().getTime()||r.holder_claim_id!==input.taskClaimId)throw bad('Use the current held original task/claim and unexpired generation.',423,'RESOURCE_UNAVAILABLE');
   this.task(r.holder_task_id,a.seatId,viewer,input.taskClaimId,true);
   const authority=this.authority();return {orgId:this.s.id,resourceId:id,requestId:r.holder_request_id,seatId:a.seatId,originalTaskId:r.holder_task_id,taskClaimId:r.holder_claim_id,revision:r.revision,generation:r.generation,leaseUntil:r.lease_until,authority,admitted:authority.bound,machineUse:authority.bound};
  });
 }
 now(){return this.s.clock().toISOString();}
 actor(viewer,{worker=false,owner=false}={}){
  const v=this.s.viewerOf(viewer);
  if(v.seatId){const seat=this.s.requireSeat(v.seatId);if(!seat.enabled||owner)throw bad('This operation needs the office owner.',403,'NOT_ALLOWED');return {scope:'seat:'+seat.id,seatId:seat.id};}
  if(v.member){const m=this.s.requireActiveMember(v.member.id);if(worker||(owner&&m.role!=='owner'))throw bad('This operation needs an authenticated assigned agent or office owner.',403,'NOT_ALLOWED');return {scope:'member:'+m.id,memberId:m.id,owner:m.role==='owner'};}
  throw bad('An authenticated agent or office owner is required.',403,'NOT_ALLOWED');
 }
 seed(){const t=this.now();for(const [id,type,name] of [['mini-heavy-cpu','cpu','Mini heavy CPU'],['mini-browser','browser','Mini browser']])this.db.prepare('INSERT OR IGNORE INTO coordination_resources(resource_id,resource_type,display_name,updated_at) VALUES(?,?,?,?)').run(id,type,name,t);}
 resource(id){const r=this.db.prepare('SELECT * FROM coordination_resources WHERE resource_id=?').get(id);if(!r)throw bad('That resource was not found.',404,'NOT_FOUND');return r;}
 visibleTask(id,viewer){let m;try{m=this.s.workStep(id);}catch{throw bad('That work is unavailable to this actor.',403,'NOT_ALLOWED');}if(!this.s.visible(viewer,this.s.channel(m.channel_id)))throw bad('That work is unavailable to this actor.',403,'NOT_ALLOWED');return m;}
 task(id,seatId,viewer,claimId=null,requireClaim=false){
  if(!this.s.requireSeat(seatId).enabled)throw bad('Only a currently enabled assigned agent can reserve for this work.',403,'NOT_ALLOWED');
  const m=this.visibleTask(id,viewer),d=this.db.prepare('SELECT * FROM deliveries WHERE message_id=?').get(id);
  if(m.to_staffmor||m.assignee_id!==seatId)throw bad('Only the original assigned agent can reserve for this work.',403,'NOT_ALLOWED');
  if(!d||['done','failed','handed-off'].includes(d.state))throw bad('This original work is closed or handed off.');
  const c=claimId?this.db.prepare('SELECT * FROM claims WHERE claim_id=?').get(claimId):null;
  if(requireClaim||claimId){if(!c||c.message_id!==id||c.ended_at||Date.parse(c.lease_until)<=this.s.clock().getTime()||!c.client_id.startsWith(seatId+':'))throw bad('Use this assigned agent’s current original work claim.');}
  return {m,d,c};
 }
 dependencies(refs,viewer){
  if(!Array.isArray(refs)||refs.length>20)throw bad('List at most twenty original dependencies.',422,'INVALID_INPUT');
  return refs.map(ref=>{
   obj(ref,'The dependency',['kind','id','slot','version']);
   if(ref.kind==='work'){this.visibleTask(ref.id,viewer);return {kind:'work',id:ref.id};}
   if(ref.kind==='answer'){
    const m=this.s.messageRow(ref.id);if(!m||!this.s.visible(viewer,this.s.channel(m.channel_id)))throw bad('That dependency is unavailable.',403,'NOT_ALLOWED');
    const pending=this.s.inbox().pending.some(r=>r.requestId===ref.id);
    const answered=this.db.prepare("SELECT 1 FROM inbox_history WHERE request_id=? AND disposition='completed'").get(ref.id);
    if(!pending&&!answered)throw bad('Use the exact original pending or answered request.',403,'NOT_ALLOWED');return {kind:'answer',id:ref.id};
   }
   if(ref.kind==='priority'){
    integer(ref.slot,'Priority slot');integer(ref.version,'Priority version');const p=this.db.prepare('SELECT * FROM priorities WHERE slot=?').get(ref.slot);
    if(!p||p.version!==ref.version)throw bad('That original priority version changed.');return {kind:'priority',slot:ref.slot,version:ref.version};
   }
   throw bad('Dependencies must reference original work, Answer inbox requests or priorities.',422,'INVALID_INPUT');
  });
 }
 eligible(w){
  try{const task=this.task(w.original_task_id,w.seat_id,{seatId:w.seat_id},w.task_claim_id,false);if(task.d.state==='needs-owner')return false;}catch{return false;}
  for(const d of JSON.parse(w.dependency_refs_json)){
   if(d.kind==='work'){let m;try{m=this.visibleTask(d.id,{seatId:w.seat_id});}catch{return false;}if(this.db.prepare('SELECT state FROM deliveries WHERE message_id=?').get(m.id)?.state!=='done')return false;}
   else if(d.kind==='answer'){const m=this.s.messageRow(d.id);if(!m||!this.s.visible({seatId:w.seat_id},this.s.channel(m.channel_id))||!this.db.prepare("SELECT 1 FROM inbox_history WHERE request_id=? AND disposition='completed'").get(d.id))return false;}
   else {const p=this.db.prepare('SELECT * FROM priorities WHERE slot=?').get(d.slot);if(!p||p.version!==d.version||!this.db.prepare('SELECT 1 FROM priority_completions WHERE slot=? AND version=? AND reopened_at IS NULL').get(d.slot,d.version))return false;}
  }
  return true;
 }
 next(id){return this.db.prepare("SELECT * FROM coordination_waiters WHERE resource_id=? AND state IN ('waiting','blocked') ORDER BY sequence").all(id).find(w=>this.eligible(w))||null;}
 event(r,type,actor,requestId=null,delta={}){
  return Number(this.db.prepare('INSERT INTO coordination_events(resource_id,resource_revision,event_type,actor_seat_id,request_id,generation,at,body_free_delta_json) VALUES(?,?,?,?,?,?,?,?)').run(r.resource_id,r.revision,type,actor?.seatId||null,requestId,r.generation,this.now(),JSON.stringify(delta)).lastInsertRowid);
 }
 expire(r,actor){
  if(r.state==='held'&&Date.parse(r.lease_until)<=this.s.clock().getTime()){
   this.db.prepare("UPDATE coordination_resources SET state='needs-recovery',revision=revision+1,updated_at=? WHERE resource_id=?").run(this.now(),r.resource_id);
   r=this.resource(r.resource_id);this.event(r,'recovery-required',actor,r.holder_request_id);
  }return r;
 }
 wake(r,eventId){
  const w=r.state==='free'?this.next(r.resource_id):null;
  const requestId=w?.request_id||null;
  if(r.actionable_request_id===requestId)return;
  this.db.prepare("UPDATE coordination_outbox SET state='superseded' WHERE resource_id=? AND state='pending'").run(r.resource_id);
  this.db.prepare('UPDATE coordination_resources SET actionable_request_id=? WHERE resource_id=?').run(requestId,r.resource_id);
  if(w)this.db.prepare("INSERT INTO coordination_outbox(event_id,target_seat_id,resource_id,purpose,request_id,state,created_at) VALUES(?,?,?,'next-eligible',?,'pending',?)").run(eventId,w.seat_id,r.resource_id,w.request_id,this.now());
 }
 dependenciesChanged(){
  for(const r of this.db.prepare("SELECT * FROM coordination_resources WHERE state='free'").all()){
   const nextId=this.next(r.resource_id)?.request_id||null;
   if(nextId===r.actionable_request_id)continue;
   this.db.prepare('UPDATE coordination_resources SET revision=revision+1,updated_at=? WHERE resource_id=?').run(this.now(),r.resource_id);
   const changed=this.resource(r.resource_id),eventId=this.event(changed,'eligibility-changed',null,nextId);
   this.wake(changed,eventId);
  }
 }
 revision(r,expected){if(r.revision!==integer(expected,'Resource revision'))throw bad('The resource changed. Refresh its current revision.');}
 holder(r,a,p){if(r.holder_seat_id!==a.seatId||r.holder_request_id!==p.requestId||r.generation!==integer(p.generation,'Holder generation'))throw bad('Only the current exact holder and generation can change this reservation.');}
 command(id,action,p,viewer){
  const a=this.actor(viewer,{worker:action!=='recover',owner:action==='recover'});retryId(p.clientId,'The retry key');
  const allowed={wait:['originalTaskId','taskClaimId','sourceReceiptRef','operationScope','releaseCondition','dependencyRefs'],acquire:['requestId','taskClaimId'],heartbeat:['requestId','generation'],release:['requestId','generation','cleanupReceiptRef'],cancel:['requestId'],recover:['generation','reason','cleanupEvidenceRef','confirmNoActiveUse']}[action];
  if(!allowed)throw bad('That resource action is unavailable.',404,'NOT_FOUND');obj(p,'The command',['clientId','expectedRevision',...allowed],['clientId','expectedRevision']);
  const fingerprint=digest([id,action,p]);
  return this.s.tx(()=>{
   this.seed();const prior=this.db.prepare('SELECT * FROM coordination_commands WHERE scope=? AND client_id=?').get(a.scope,p.clientId);
   if(prior){if(prior.request_digest!==fingerprint)throw bad('This retry key belongs to another resource command.');this.resource(id);const saved=JSON.parse(prior.result_json),w=p.requestId?this.db.prepare('SELECT * FROM coordination_waiters WHERE request_id=?').get(p.requestId):p.originalTaskId?{original_task_id:p.originalTaskId}:null;
    if(w)this.visibleTask(w.original_task_id,viewer);for(const taskId of [saved.resource?.holder?.taskId,...(saved.resource?.waiters||[]).map(x=>x.taskId)])if(taskId)this.visibleTask(taskId,viewer);return {...saved,replayed:true};}
   let r=this.resource(id);this.revision(r,p.expectedRevision);r=this.expire(r,a);
   if(action==='wait'){
    this.task(p.originalTaskId,a.seatId,viewer,p.taskClaimId||null);const deps=this.dependencies(p.dependencyRefs||[],viewer);
    const active=this.db.prepare("SELECT * FROM coordination_waiters WHERE resource_id=? AND seat_id=? AND original_task_id=? AND state IN ('waiting','blocked')").get(id,a.seatId,p.originalTaskId);if(active)throw bad('Use the original waiting request for this resource and task.');
    const rid=randomUUID();this.db.prepare("INSERT INTO coordination_waiters(request_id,resource_id,seat_id,original_task_id,task_claim_id,requested_at,state,dependency_refs_json,source_receipt_ref,operation_scope,release_condition) VALUES(?,?,?,?,?,?,'waiting',?,?,?,?)").run(rid,id,a.seatId,p.originalTaskId,p.taskClaimId||null,this.now(),JSON.stringify(deps),text(p.sourceReceiptRef,'Source receipt',500),text(p.operationScope,'Operation scope'),text(p.releaseCondition,'Release condition'));
    this.db.prepare('UPDATE coordination_resources SET revision=revision+1,updated_at=? WHERE resource_id=?').run(this.now(),id);r=this.resource(id);const e=this.event(r,'wait',a,rid);this.wake(r,e);
    return this.saved(a,p.clientId,action,fingerprint,{requestId:rid,resource:this.view(r,viewer),replayed:false});
   }
   if(action==='acquire'){
    if(r.state!=='free')throw bad(r.state==='needs-recovery'?'This resource needs verified cleanup before another acquisition.':'This resource is in use.',423,'RESOURCE_UNAVAILABLE');
    const w=this.db.prepare('SELECT * FROM coordination_waiters WHERE request_id=? AND resource_id=?').get(p.requestId,id);
    if(!w||w.seat_id!==a.seatId||this.next(id)?.request_id!==w.request_id)throw bad('Only the next eligible original waiter can acquire.');
    const claim=p.taskClaimId||w.task_claim_id;this.task(w.original_task_id,a.seatId,viewer,claim,true);const t=this.now();
    this.db.prepare("UPDATE coordination_resources SET state='held',revision=revision+1,generation=generation+1,holder_seat_id=?,holder_task_id=?,holder_claim_id=?,holder_request_id=?,source_receipt_ref=?,operation_scope=?,release_condition=?,acquired_at=?,heartbeat_at=?,lease_until=?,updated_at=?,actionable_request_id=NULL WHERE resource_id=?").run(a.seatId,w.original_task_id,claim,w.request_id,w.source_receipt_ref,w.operation_scope,w.release_condition,t,t,new Date(Date.parse(t)+RESOURCE_LEASE_MS).toISOString(),t,id);
    this.db.prepare("UPDATE coordination_waiters SET state='acquired',task_claim_id=? WHERE request_id=?").run(claim,w.request_id);r=this.resource(id);this.event(r,'acquire',a,w.request_id);this.db.prepare("UPDATE coordination_outbox SET state='superseded' WHERE resource_id=? AND state='pending'").run(id);
   }else if(action==='heartbeat'){
    this.holder(r,a,p);if(r.state!=='held')throw bad('The expired reservation needs explicit cleanup reconciliation.',423,'RESOURCE_UNAVAILABLE');this.task(r.holder_task_id,a.seatId,viewer,r.holder_claim_id,true);const t=this.now();this.db.prepare('UPDATE coordination_resources SET heartbeat_at=?,lease_until=?,updated_at=? WHERE resource_id=?').run(t,new Date(Date.parse(t)+RESOURCE_LEASE_MS).toISOString(),t,id);r=this.resource(id);this.event(r,'renew',a,r.holder_request_id);
   }else if(action==='release'){
    this.holder(r,a,p);if(!['held','needs-recovery'].includes(r.state))throw bad('This reservation is no longer held.');const cleanup=text(p.cleanupReceiptRef,'Cleanup receipt',500);r=this.free(r);const e=this.event(r,'release',a,p.requestId,{cleanupReceiptRef:cleanup});this.wake(r,e);
   }else if(action==='cancel'){
    const w=this.db.prepare('SELECT * FROM coordination_waiters WHERE request_id=? AND resource_id=?').get(p.requestId,id);if(!w||w.seat_id!==a.seatId||!['waiting','blocked'].includes(w.state))throw bad('Cancel only your original waiting request.');
    this.db.prepare("UPDATE coordination_waiters SET state='cancelled' WHERE request_id=?").run(w.request_id);this.db.prepare('UPDATE coordination_resources SET revision=revision+1,updated_at=? WHERE resource_id=?').run(this.now(),id);r=this.resource(id);const e=this.event(r,'cancel',a,w.request_id);this.wake(r,e);
   }else if(action==='recover'){
    if(r.state!=='needs-recovery'||r.generation!==integer(p.generation,'Holder generation')||p.confirmNoActiveUse!==true)throw bad('Recovery requires the current stale generation and verified no active use.');
    const cleanup=text(p.cleanupEvidenceRef,'Verified cleanup evidence',500),reason=text(p.reason,'Recovery reason');const request=r.holder_request_id;r=this.free(r);const e=this.event(r,'recover',a,request,{cleanupEvidenceRef:cleanup,reason});this.wake(r,e);
   }
   return this.saved(a,p.clientId,action,fingerprint,{resource:this.view(r,viewer),replayed:false});
  });
 }
 saved(a,key,action,fingerprint,result){this.db.prepare('INSERT INTO coordination_commands(scope,client_id,operation,request_digest,result_json,created_at) VALUES(?,?,?,?,?,?)').run(a.scope,key,action,fingerprint,JSON.stringify(result),this.now());return result;}
 free(r){this.db.prepare("UPDATE coordination_resources SET state='free',revision=revision+1,holder_seat_id=NULL,holder_task_id=NULL,holder_claim_id=NULL,holder_request_id=NULL,source_receipt_ref=NULL,operation_scope=NULL,release_condition=NULL,acquired_at=NULL,heartbeat_at=NULL,lease_until=NULL,updated_at=? WHERE resource_id=?").run(this.now(),r.resource_id);return this.resource(r.resource_id);}
 view(r,viewer){
  const permitted=id=>{try{return Boolean(id&&this.s.visible(viewer,this.s.channel(this.s.messageRow(id)?.channel_id)));}catch{return false;}};
  const state=r.state==='held'&&Date.parse(r.lease_until)<=this.s.clock().getTime()?'needs-recovery':r.state;
  const waiting=this.db.prepare("SELECT * FROM coordination_waiters WHERE resource_id=? AND state IN ('waiting','blocked') ORDER BY sequence").all(r.resource_id);
  const preview=w=>({requestId:permitted(w.original_task_id)?w.request_id:null,seatId:permitted(w.original_task_id)?w.seat_id:null,taskId:permitted(w.original_task_id)?w.original_task_id:null,scope:permitted(w.original_task_id)?w.operation_scope:null,eligible:this.eligible(w),blockedReason:this.eligible(w)?null:'Original work or dependency is not currently eligible'});
  const next=this.next(r.resource_id);
  return {id:r.resource_id,type:r.resource_type,name:r.display_name,state,revision:r.revision,generation:r.generation,holder:r.holder_seat_id?{seatId:permitted(r.holder_task_id)?r.holder_seat_id:null,taskId:permitted(r.holder_task_id)?r.holder_task_id:null,requestId:permitted(r.holder_task_id)?r.holder_request_id:null,scope:permitted(r.holder_task_id)?r.operation_scope:null,releaseCondition:permitted(r.holder_task_id)?r.release_condition:null}:null,leaseUntil:r.lease_until,updatedAt:r.updated_at,waiters:waiting.filter(w=>permitted(w.original_task_id)).map(preview),next:next&&permitted(next.original_task_id)?preview(next):null};
 }
 read(viewer,{after=0,limit=50,id=null}={}){
  this.actor(viewer);integer(after,'Event cursor');integer(limit,'Limit');if(limit<1||limit>50)throw bad('Read at most fifty coordination events.',422,'INVALID_INPUT');
  return this.s.tx(()=>{this.seed();const rows=id?[this.resource(id)]:this.db.prepare('SELECT * FROM coordination_resources ORDER BY resource_id').all();
   const events=this.db.prepare('SELECT * FROM coordination_events WHERE seq>? ORDER BY seq LIMIT ?').all(after,limit);
   const mode=this.db.prepare('SELECT mode FROM coordination_settings WHERE id=1').get().mode;
   return {mode,enforced:mode==='enforced',authority:this.authority(),availabilityNotice:mode==='enforced'?'Verify current original guard correspondence before machine use.':'Reservations are in shadow mode. The existing safety guard still controls machine use.',serverAsOf:this.now(),resources:rows.map(r=>this.view(r,viewer)),cursor:events.at(-1)?.seq||after,hasMore:events.length===limit,events:events.map(e=>({seq:e.seq,resourceId:e.resource_id,revision:e.resource_revision,type:e.event_type,generation:e.generation,at:e.at}))};});
 }
 sweep(viewer){if(!viewer?.connector)throw bad('Only the existing authenticated connector can maintain leases.',403,'NOT_ALLOWED');return this.s.tx(()=>{this.seed();for(const r of this.db.prepare("SELECT * FROM coordination_resources WHERE state='held'").all())this.expire(r,null);return {serverAsOf:this.now()};});}
 connector(viewer){if(!viewer?.connector)throw bad('Only the existing authenticated connector can read or reconcile actionable events.',403,'NOT_ALLOWED');}
 dispatchable(e){
  const r=this.resource(e.resource_id),w=this.next(e.resource_id);
  return r.state==='free'&&w?.request_id===e.request_id&&w.seat_id===e.target_seat_id&&this.eligible(w)?{r,w}:null;
 }
 outbox(viewer){
  this.connector(viewer);
  return this.s.tx(()=>{
   if(!this.authority().bound)return [];
   return this.db.prepare("SELECT * FROM coordination_outbox WHERE state='pending' ORDER BY event_id LIMIT 50").all().filter(e=>{
    if(this.dispatchable(e))return true;
    this.db.prepare("UPDATE coordination_outbox SET state='superseded' WHERE event_id=? AND target_seat_id=? AND purpose=?").run(e.event_id,e.target_seat_id,e.purpose);return false;
   }).map(e=>({...e,originalRequestId:this.dispatchable(e).w.request_id,originalTaskId:this.dispatchable(e).w.original_task_id,resourceRevision:this.dispatchable(e).r.revision,deliveryKey:'coordination:'+this.s.id+':'+e.event_id+':'+e.target_seat_id+':'+e.purpose}));
  });
 }
 beginAttempt(p,viewer){
  this.connector(viewer);obj(p,'The dispatch',['eventId','targetSeatId','purpose'],['eventId','targetSeatId','purpose']);integer(p.eventId,'Event id');
  return this.s.tx(()=>{
   if(this.db.prepare('SELECT mode FROM coordination_settings WHERE id=1').get().mode!=='enforced')throw bad('The existing safety guard remains authoritative during shadow rollout.',423,'SHADOW_MODE');
   if(!this.authority().bound)throw bad('Current original owning-host guard correspondence is required before dispatch.',423,'ORIGINAL_GUARD_CORRESPONDENCE_REQUIRED');
   const e=this.db.prepare('SELECT * FROM coordination_outbox WHERE event_id=? AND target_seat_id=? AND purpose=?').get(p.eventId,p.targetSeatId,p.purpose);
   if(!e||e.state!=='pending')throw bad('This event is not pending; reconcile any original uncertain attempt first.');
   const current=this.dispatchable(e);if(!current)throw bad('The original event is no longer actionable.');
   const attemptId=randomUUID();this.db.prepare("UPDATE coordination_outbox SET state='uncertain',attempt_id=? WHERE event_id=? AND target_seat_id=? AND purpose=?").run(attemptId,e.event_id,e.target_seat_id,e.purpose);
   return {attemptId,eventId:e.event_id,targetSeatId:e.target_seat_id,purpose:e.purpose,originalRequestId:current.w.request_id,originalTaskId:current.w.original_task_id,resourceId:e.resource_id,resourceRevision:current.r.revision,deliveryKey:'coordination:'+this.s.id+':'+e.event_id+':'+e.target_seat_id+':'+e.purpose};
  });
 }
 receipt(p,viewer){
  this.connector(viewer);obj(p,'The transport receipt',['eventId','targetSeatId','purpose','attemptId','outcome','transportId','receiptRef','acceptanceKind'],['eventId','targetSeatId','purpose','attemptId','outcome','receiptRef']);integer(p.eventId,'Event id');
  if(!['accepted','not-delivered'].includes(p.outcome))throw bad('Reconcile with an actual accepted or confirmed not-delivered receipt.',422,'INVALID_INPUT');
  const receiptRef=text(p.receiptRef,'Original transport receipt',500);
  if(p.outcome==='accepted'){text(p.transportId,'Original transport identity',300);if(!['queue','accepted-active','started'].includes(p.acceptanceKind))throw bad('State the actual transport acceptance kind, not model read.',422,'INVALID_INPUT');}
  return this.s.tx(()=>{
   const e=this.db.prepare('SELECT * FROM coordination_outbox WHERE event_id=? AND target_seat_id=? AND purpose=?').get(p.eventId,p.targetSeatId,p.purpose);
   if(!e||e.attempt_id!==p.attemptId)throw bad('Reconcile the exact original attempt only.');
   if(e.state==='accepted'&&p.outcome==='accepted'&&e.transport_id===p.transportId&&e.receipt_ref===receiptRef&&e.acceptance_kind===p.acceptanceKind)return {state:'accepted',replayed:true,modelRead:false};
   if(e.state!=='uncertain')throw bad('This original attempt is no longer uncertain.');
   const state=p.outcome==='accepted'?'accepted':this.dispatchable(e)?'pending':'superseded';
   this.db.prepare('UPDATE coordination_outbox SET state=?,transport_id=?,receipt_ref=?,acceptance_kind=? WHERE event_id=? AND target_seat_id=? AND purpose=?').run(state,p.transportId||null,receiptRef,p.acceptanceKind||null,e.event_id,e.target_seat_id,e.purpose);
   return {state,replayed:false,modelRead:false};
  });
 }
 team(viewer){
  const a=this.actor(viewer),resources=this.read(viewer);
  const inbox=a.memberId?this.s.inbox({memberId:a.memberId}):{pending:[],pendingCount:0};
  const work=this.s.overview({viewer});
  const agents=this.s.db.prepare('SELECT id,name,job FROM seats WHERE enabled=1 ORDER BY position,id').all().map(seat=>{
   const current=this.s.currentAgentActivity(seat.id);
   const currentWork=[...work.inProgress,...work.needsOwner].filter(t=>t.assignee?.seatId===seat.id);
   return {seatId:seat.id,name:seat.name,job:seat.job,observedAvailability:current.state==='ready'?'available':current.state==='working'?'working':'unverified',observation:{state:current.state,observedAt:current.observedAt||null,stale:Boolean(current.stale),provider:current.provider||null},currentWork,resourceHeld:resources.resources.filter(r=>r.holder?.seatId===seat.id).map(r=>r.id),resourceWaiting:resources.resources.filter(r=>r.waiters.some(w=>w.seatId===seat.id)).map(r=>r.id)};
  });
  const assignments=this.assignments.list(viewer),byStep=new Map(assignments.map(r=>[r.stepId,r]));
  for(const items of Object.values(work))for(const item of items)if(byStep.has(item.id))item.assignment=byStep.get(item.id);
  return {version:1,orgId:this.s.id,memberId:a.memberId||null,presence:{version:2,freshForMs:this.s.activityView().freshForMs},resources,whatNeedsYou:{pending:inbox.pending,pendingCount:inbox.pendingCount},agents,work,assignments,serverAsOf:this.now(),assignmentCapability:{assign:false,accept:false,start:false,reason:resources.enforced?'Use the authenticated coordination tool with the current original work and availability revisions.':'Execution is not enabled. The existing safety guard remains authoritative.'}};
 }

}
