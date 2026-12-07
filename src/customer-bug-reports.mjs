import {createHash,randomUUID} from 'node:crypto';
import {checkedReport,checkedSubmission,exact,fail,NOTICE,NOTICE_VERSION,FEATURES,STEPS,BEHAVIORS,CATEGORIES,ERROR_CODES,BOUNDS,utf8Bytes} from '../public/customer-bug-report-contract.mjs';
export const BUG_REPORT_SQL=`
CREATE TABLE IF NOT EXISTS customer_bug_consents (
 id TEXT PRIMARY KEY,tenant TEXT NOT NULL,human_id TEXT NOT NULL,delegate_id TEXT,
 body TEXT NOT NULL,digest TEXT NOT NULL,approved INTEGER NOT NULL DEFAULT 0,
 revoked INTEGER NOT NULL DEFAULT 0,expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS customer_bug_reports (
 receipt_id TEXT PRIMARY KEY,tenant TEXT NOT NULL,actor_id TEXT NOT NULL,
 correlation_id TEXT NOT NULL,consent_id TEXT NOT NULL,digest TEXT NOT NULL,
 body TEXT NOT NULL,created INTEGER NOT NULL,triage TEXT NOT NULL DEFAULT 'queued',
 issue_key TEXT NOT NULL,owner_code TEXT,transport_state TEXT NOT NULL DEFAULT 'not-connected',
 attempts INTEGER NOT NULL DEFAULT 0,next_attempt INTEGER NOT NULL DEFAULT 0,
 central_receipt TEXT,UNIQUE(tenant,correlation_id)
);
CREATE INDEX IF NOT EXISTS customer_bug_queue ON customer_bug_reports(tenant,created,receipt_id);
CREATE INDEX IF NOT EXISTS customer_bug_family ON customer_bug_reports(tenant,issue_key);
`;
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=prefix=>prefix+'_'+randomUUID();
const consentKey=value=>{if(typeof value!=='string'||!/^consent_[a-f0-9-]{36}$/.test(value))fail('REPORT_CONSENT','Use the original report preview.',403);return value;};
const receiptKey=value=>{if(typeof value!=='string'||!/^bug_[a-f0-9-]{36}$/.test(value))fail('REPORT_NOT_FOUND','Use the original report receipt.',404);return value;};
export class CustomerBugReports {
 constructor({db,tenantId,authorize,application,delegate=()=>null,humanActive=()=>true,transport=null,clock=()=>Date.now(),initializeSchema=true}){
  if(!db||!tenantId||!application||typeof authorize!=='function')throw new Error('An authenticated tenant store is required.');
  if(transport!==null&&typeof transport.send!=='function')throw new Error('A verified typed transport is required.');
  this.db=db;this.tenant=tenantId;this.authorize=authorize;this.application=application;this.delegate=delegate;this.humanActive=humanActive;this.transport=transport;this.clock=clock;
  if(initializeSchema)db.exec(BUG_REPORT_SQL);
  else {try{db.prepare('SELECT receipt_id FROM customer_bug_reports LIMIT 0').all();db.prepare('SELECT id FROM customer_bug_consents LIMIT 0').all();}catch{fail('REPORT_SCHEMA','The report migration is not installed.',503);}}
 }
 actor(context,human=false){const a=this.authorize(context);if(!a||a.active!==true||a.tenantId!==this.tenant||!a.id||!['human','agent'].includes(a.kind)||human&&a.kind!=='human')fail('REPORT_AUTH','Current tenant-scoped report authority is required.',403);return a;}
 transaction(fn){this.db.exec('BEGIN IMMEDIATE');try{const value=fn();this.db.exec('COMMIT');return value;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 options(context){this.actor(context);return {notice:NOTICE,noticeVersion:NOTICE_VERSION,features:FEATURES,steps:STEPS,behaviors:BEHAVIORS,categories:CATEGORIES,errorCodes:ERROR_CODES,bounds:BOUNDS,transportConnected:typeof this.transport?.send==='function'};}
 preview(context,input){
  const a=this.actor(context,true);exact(input,['report','delegateSeatId'],['report']);const report=checkedReport(input.report);if(report.application.version!==this.application.version||report.application.build!==this.application.build)fail('REPORT_VERSION','Use this application’s actual version and build.');report.correlationId=randomUUID();const delegateId=input.delegateSeatId??null;
  if(delegateId!==null){if(typeof delegateId!=='string'||delegateId.length>80)fail('REPORT_DELEGATE','Choose a current agent in this tenant.',403);const d=this.delegate(delegateId);if(!d||!d.active||d.tenantId!==this.tenant||d.kind!=='agent'||d.id!==delegateId)fail('REPORT_DELEGATE','Choose a current agent in this tenant.',403);}
  return this.transaction(()=>{
   this.db.prepare('DELETE FROM customer_bug_consents WHERE tenant=? AND (expires<=? OR revoked=1) AND id NOT IN (SELECT consent_id FROM customer_bug_reports WHERE tenant=?)').run(this.tenant,this.clock(),this.tenant);
   if(this.db.prepare('SELECT count(*) AS n FROM customer_bug_consents WHERE tenant=? AND expires>? AND revoked=0').get(this.tenant,this.clock()).n>=32)fail('REPORT_CAPACITY','Too many pending previews. Cancel or wait for expiry.',429);
   const body=JSON.stringify(report),consentId=id('consent'),expires=this.clock()+15*60*1000;
   this.db.prepare('INSERT INTO customer_bug_consents(id,tenant,human_id,delegate_id,body,digest,expires) VALUES(?,?,?,?,?,?,?)').run(consentId,this.tenant,a.id,delegateId,body,digest(report),expires);
   return {consentId,report,notice:NOTICE,noticeVersion:NOTICE_VERSION,expires,approved:false,bytes:utf8Bytes({report,consentId})};
  });
 }
 consent(context,input){
  const a=this.actor(context,true);exact(input,['consentId','approved']);consentKey(input.consentId);if(typeof input.approved!=='boolean')fail('REPORT_CONSENT','Choose explicitly whether to send.',403);
  return this.transaction(()=>{const c=this.db.prepare('SELECT * FROM customer_bug_consents WHERE id=? AND tenant=?').get(input.consentId,this.tenant);if(!c||c.human_id!==a.id)fail('REPORT_CONSENT','This preview is unavailable.',403);if(c.revoked)fail('REPORT_CONSENT_REVOKED','Sending permission was revoked.',403);if(c.expires<=this.clock())fail('REPORT_CONSENT_EXPIRED','This preview expired.',403);this.db.prepare('UPDATE customer_bug_consents SET approved=?,revoked=? WHERE id=?').run(input.approved?1:0,input.approved?0:1,c.id);return {consentId:c.id,approved:input.approved,revoked:!input.approved,noticeVersion:NOTICE_VERSION};});
 }
 revoke(context,input){const a=this.actor(context,true);exact(input,['consentId']);consentKey(input.consentId);const c=this.db.prepare('SELECT * FROM customer_bug_consents WHERE id=? AND tenant=?').get(input.consentId,this.tenant);if(!c||c.human_id!==a.id)fail('REPORT_AUTH','This consent is not available.',403);this.db.prepare('UPDATE customer_bug_consents SET revoked=1,approved=0 WHERE id=?').run(c.id);const result={consentId:c.id,revoked:true};if(typeof this.transport?.revoke!=='function')return result;
  return this.transport.revoke({consentId:c.id},{signal:AbortSignal.timeout(5000)}).then(()=>({...result,centralRevocationState:'acknowledged'}),()=>({...result,centralRevocationState:'pending'}));
 }
 permission(a,c,hash){if(!c||c.tenant!==this.tenant||(hash!==null&&c.digest!==hash)||a.kind==='human'&&(c.human_id!==a.id||c.delegate_id!==null)||a.kind==='agent'&&c.delegate_id!==a.id)fail('REPORT_CONSENT','Current approval of this exact report for this actor is required.',403);if(!this.humanActive(c.human_id))fail('REPORT_AUTH','The original consent owner is no longer authorized.',403);if(c.revoked)fail('REPORT_CONSENT_REVOKED','Sending permission was revoked.',403);if(c.expires<=this.clock())fail('REPORT_CONSENT_EXPIRED','This preview expired.',403);if(!c.approved)fail('REPORT_CONSENT','Explicit approval of this report is required.',403);}
 receipt(row,replayed=false){return {receiptId:row.receipt_id,correlationId:row.correlation_id,state:'persisted',queued:true,triage:row.triage,centralState:row.transport_state,centralReceiptId:row.central_receipt||null,replayed};}
 status(context,input){const a=this.actor(context);exact(input,['correlationId']);if(typeof input.correlationId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.correlationId))fail('REPORT_CORRELATION','Use the original report correlation ID.');const r=this.db.prepare('SELECT * FROM customer_bug_reports WHERE tenant=? AND actor_id=? AND correlation_id=?').get(this.tenant,a.id,input.correlationId);if(!r)return {state:'not-found',correlationId:input.correlationId};let consentAvailable=true;try{this.permission(a,this.db.prepare('SELECT * FROM customer_bug_consents WHERE id=?').get(r.consent_id),r.digest);}catch(e){if(!['REPORT_CONSENT','REPORT_CONSENT_EXPIRED','REPORT_CONSENT_REVOKED'].includes(e.code))throw e;consentAvailable=false;}return {...this.receipt(r),consentAvailable};}
 submit(context,input){
  const a=this.actor(context),clean=checkedSubmission(input),hash=digest(clean.report);
  return this.transaction(()=>{
   const c=this.db.prepare('SELECT * FROM customer_bug_consents WHERE id=?').get(clean.consentId);this.permission(a,c,null);
   const old=this.db.prepare('SELECT * FROM customer_bug_reports WHERE tenant=? AND correlation_id=?').get(this.tenant,clean.report.correlationId);
   if(old){if(old.digest!==hash||old.actor_id!==a.id)fail('REPORT_KEY_CONFLICT','This correlation ID belongs to a different report.',409);if(old.consent_id!==clean.consentId)fail('REPORT_CONSENT','Use the original approved report preview.',403);this.permission(a,c,hash);return this.receipt(old,true);}
   this.permission(a,c,hash);if(this.db.prepare('SELECT count(*) AS n FROM customer_bug_reports WHERE tenant=?').get(this.tenant).n>=1000)fail('REPORT_CAPACITY','The report queue is full; no report was omitted.',429);
   const receiptId=id('bug');const family=digest([clean.report.featureCode,clean.report.application,clean.report.error]);
   this.db.prepare('INSERT INTO customer_bug_reports(receipt_id,tenant,actor_id,correlation_id,consent_id,digest,body,created,issue_key,transport_state) VALUES(?,?,?,?,?,?,?,?,?,?)').run(receiptId,this.tenant,a.id,clean.report.correlationId,c.id,hash,JSON.stringify(clean.report),this.clock(),family,this.transport?'queued':'not-connected');
   return this.receipt(this.db.prepare('SELECT * FROM customer_bug_reports WHERE receipt_id=?').get(receiptId));
  });
 }
 list(context,input={}){this.actor(context,true);exact(input,['before','limit'],[]);const {before=null,limit=20}=input;if(!Number.isSafeInteger(limit)||limit<1||limit>20)fail('REPORT_PAGE','Use a bounded queue page.');if(before!==null){exact(before,['created','receiptId']);if(!Number.isSafeInteger(before.created)||before.created<0||!/^bug_[a-f0-9-]{36}$/.test(before.receiptId))fail('REPORT_PAGE','Use the original queue cursor.');}const rows=this.db.prepare('SELECT * FROM customer_bug_reports WHERE tenant=? AND (created<? OR (created=? AND receipt_id<?)) ORDER BY created DESC,receipt_id DESC LIMIT ?').all(this.tenant,before?.created??Number.MAX_SAFE_INTEGER,before?.created??Number.MAX_SAFE_INTEGER,before?.receiptId??'',limit);return {reports:rows.map(r=>({...this.receipt(r),report:JSON.parse(r.body),issueKey:r.issue_key,ownerCode:r.owner_code,created:r.created})),nextBefore:rows.length===limit?{created:rows.at(-1).created,receiptId:rows.at(-1).receipt_id}:null};}

 triage(context,input){this.actor(context,true);exact(input,['receiptId','state','ownerCode']);receiptKey(input.receiptId);if(!['queued','triaged','resolved'].includes(input.state)||input.ownerCode!==null&&(typeof input.ownerCode!=='string'||!/^[a-z][a-z0-9_-]{0,39}$/.test(input.ownerCode)))fail('REPORT_TRIAGE','Use a manual triage state and generic owner code.');const r=this.db.prepare('SELECT * FROM customer_bug_reports WHERE receipt_id=? AND tenant=?').get(input.receiptId,this.tenant);if(!r)fail('REPORT_NOT_FOUND','The report is not available.',404);this.db.prepare('UPDATE customer_bug_reports SET triage=?,owner_code=? WHERE receipt_id=? AND tenant=?').run(input.state,input.ownerCode,r.receipt_id,this.tenant);return this.receipt({...r,triage:input.state});}
 deliveryAuthority(context,receiptId,report){
  const a=this.actor(context),r=this.db.prepare('SELECT * FROM customer_bug_reports WHERE receipt_id=? AND tenant=?').get(receiptId,this.tenant);
  if(!r||r.actor_id!==a.id||r.digest!==digest(checkedReport(report)))fail('REPORT_AUTH','Current report authority is required.',403);
  const c=this.db.prepare('SELECT * FROM customer_bug_consents WHERE id=?').get(r.consent_id);this.permission(a,c,r.digest);
  return Object.freeze({active:true,tenantId:this.tenant,id:a.id,kind:a.kind,application:Object.freeze({...this.application}),consent:Object.freeze({id:c.id,humanId:c.human_id,digest:c.digest,noticeVersion:NOTICE_VERSION,approved:true,revoked:false,expires:c.expires})});
 }
 async deliver(context,input){
  const a=this.actor(context);exact(input,['receiptId']);receiptKey(input.receiptId);let r=this.db.prepare('SELECT * FROM customer_bug_reports WHERE receipt_id=? AND tenant=?').get(input.receiptId,this.tenant);if(!r||r.actor_id!==a.id)fail('REPORT_AUTH','This receipt is not available.',403);
  this.permission(a,this.db.prepare('SELECT * FROM customer_bug_consents WHERE id=?').get(r.consent_id),r.digest);
  if(!this.transport)return this.receipt(r);if(r.transport_state==='acknowledged')return this.receipt(r,true);
  if(r.attempts>=5||r.next_attempt>this.clock())return this.receipt(r,true);
  this.db.prepare('UPDATE customer_bug_reports SET attempts=attempts+1,next_attempt=? WHERE receipt_id=?').run(this.clock()+Math.min(60000,1000*2**r.attempts),r.receipt_id);
  try{
   let timer;const signal=AbortSignal.timeout(5000);let reply;try{reply=await Promise.race([this.transport.send(JSON.parse(r.body),{signal,authority:report=>this.deliveryAuthority(context,r.receipt_id,report)}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Support attempt timed out.')),5000);})]);}finally{clearTimeout(timer);}
   const current=this.actor(context);this.permission(current,this.db.prepare('SELECT * FROM customer_bug_consents WHERE id=?').get(r.consent_id),r.digest);
   exact(reply,['receiptId','correlationId','state']);if(reply.correlationId!==r.correlation_id||reply.state!=='persisted'||!/^bug_[a-f0-9-]{36}$/.test(reply.receiptId)||utf8Bytes(reply)>512)fail('REPORT_TRANSPORT','The support receipt could not be verified.',502);
   this.db.prepare("UPDATE customer_bug_reports SET transport_state='acknowledged',central_receipt=? WHERE receipt_id=?").run(reply.receiptId,r.receipt_id);
  }catch(e){if(['REPORT_AUTH','REPORT_CONSENT','REPORT_CONSENT_EXPIRED','REPORT_CONSENT_REVOKED'].includes(e.code))throw e; }
  r=this.db.prepare('SELECT * FROM customer_bug_reports WHERE receipt_id=?').get(r.receipt_id);return this.receipt(r);
 }
}
export class CentralBugReportIntake {
 constructor({db,authenticate,operator,clock=()=>Date.now()}){if(typeof authenticate!=='function'||typeof operator!=='function')throw new Error('Trusted customer and support authority are required.');this.db=db;this.authenticate=authenticate;this.operator=operator;this.clock=clock;db.exec(BUG_REPORT_SQL);}
 receive(context,input){const report=checkedReport(input),a=this.authenticate(context);if(!a?.active||!a.tenantId||!a.id||a.approvedDigest!==digest(report)||a.application?.version!==report.application.version||a.application?.build!==report.application.build)fail('REPORT_AUTH','Authenticated consented report authority is required.',403);const hash=digest(report);this.db.exec('BEGIN IMMEDIATE');try{const old=this.db.prepare('SELECT * FROM customer_bug_reports WHERE tenant=? AND correlation_id=?').get(a.tenantId,report.correlationId);if(old&&(old.digest!==hash||old.actor_id!==a.id))fail('REPORT_KEY_CONFLICT','This correlation ID belongs to a different report.',409);if(!old){if(this.db.prepare('SELECT count(*) AS n FROM customer_bug_reports WHERE tenant=?').get(a.tenantId).n>=1000)fail('REPORT_CAPACITY','The report queue is full.',429);this.db.prepare('INSERT INTO customer_bug_reports(receipt_id,tenant,actor_id,correlation_id,consent_id,digest,body,created,issue_key) VALUES(?,?,?,?,?,?,?,?,?)').run(id('bug'),a.tenantId,a.id,report.correlationId,'central-verified-consent',hash,JSON.stringify(report),this.clock(),digest([report.featureCode,report.application,report.error]));}const row=old||this.db.prepare('SELECT * FROM customer_bug_reports WHERE tenant=? AND correlation_id=?').get(a.tenantId,report.correlationId);this.db.exec('COMMIT');return {receiptId:row.receipt_id,correlationId:row.correlation_id,state:'persisted'};}catch(e){this.db.exec('ROLLBACK');throw e;}}

 queue(context,tenantId,input={}){const a=this.operator(context);if(!a?.active||!a.tenantIds?.includes(tenantId))fail('REPORT_AUTH','Current support access to this tenant is required.',403);return new CustomerBugReports({db:this.db,tenantId,application:{},authorize:()=>({active:true,kind:'human',id:a.id,tenantId})}).list(null,input);}
 triage(context,tenantId,input){const a=this.operator(context);if(!a?.active||!a.tenantIds?.includes(tenantId))fail('REPORT_AUTH','Current support access to this tenant is required.',403);return new CustomerBugReports({db:this.db,tenantId,application:{},authorize:()=>({active:true,kind:'human',id:a.id,tenantId})}).triage(null,input);}
}
