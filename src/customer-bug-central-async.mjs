import {randomUUID} from 'node:crypto';
import {checkedReport,exact,fail,utf8Bytes} from '../public/customer-bug-report-contract.mjs';
import {digest} from './customer-bug-reports.mjs';
import {checkedReportAuthority,checkedReportOperator} from './customer-bug-authority.mjs';

export const centralBugReportTables=namespace=>{
 if(!['public','staffmor_sandbox'].includes(namespace))throw new Error('An explicit owning-service storage namespace is required.');
 return {reports:`"${namespace}"."customer_bug_reports"`,tenants:`"${namespace}"."customer_bug_tenants"`,consents:`"${namespace}"."customer_bug_consents"`};
};
export function centralBugReportSchema(namespace) {
 const n=centralBugReportTables(namespace);
 return `CREATE TABLE IF NOT EXISTS ${n.tenants}(tenant TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS ${n.reports}(
 receipt_id TEXT PRIMARY KEY,tenant TEXT NOT NULL,actor_id TEXT NOT NULL,
 correlation_id TEXT NOT NULL,consent_id TEXT NOT NULL,digest TEXT NOT NULL,
 body TEXT NOT NULL,created BIGINT NOT NULL,triage TEXT NOT NULL DEFAULT 'queued',
 issue_key TEXT NOT NULL,owner_code TEXT,UNIQUE(tenant,correlation_id)
);`;
}
const receipt=r=>({receiptId:r.receipt_id,correlationId:r.correlation_id,state:'persisted'});
const page=input=>{exact(input,['before','limit'],[]);const {before=null,limit=20}=input;if(!Number.isSafeInteger(limit)||limit<1||limit>20)fail('REPORT_PAGE','Use a bounded queue page.');if(before!==null){exact(before,['created','receiptId']);if(!Number.isSafeInteger(before.created)||before.created<0||!/^bug_[a-f0-9-]{36}$/.test(before.receiptId))fail('REPORT_PAGE','Use the original queue cursor.');}return {before,limit};};

export class AsyncCentralBugReportIntake {
 constructor({db,namespace,authenticate,operator,clock=()=>Date.now()}) {
  if(typeof db?.transaction!=='function'||typeof db?.prepare!=='function'||typeof db?.lock!=='function'||typeof authenticate!=='function'||typeof operator!=='function')throw new Error('Current async storage and authenticated report/operator resolvers are required.');
  this.db=db;this.tables=centralBugReportTables(namespace);this.authenticate=authenticate;this.operator=operator;this.clock=clock;
 }
 async authority(context,report,db=this.db,locked=false){return checkedReportAuthority(await this.authenticate(context,{db,report,locked}),report,this.clock());}
 async receive(context,input) {
  const report=checkedReport(input),a=await this.authority(context,report),hash=digest(report),n=this.tables;
  return this.db.transaction(async db=>{
   const start=await this.authority(context,report,db,true);
   if(start.tenantId!==a.tenantId||start.id!==a.id||start.consent.id!==a.consent.id)fail('REPORT_AUTH','The report authorization changed.',403);
   await db.prepare(`INSERT INTO ${n.tenants}(tenant) VALUES(?) ON CONFLICT(tenant) DO NOTHING`).bind(a.tenantId).run();
   await db.lock(`SELECT tenant FROM ${n.tenants} WHERE tenant=?`,a.tenantId);
   let row=await db.prepare(`SELECT * FROM ${n.reports} WHERE tenant=? AND correlation_id=?`).bind(a.tenantId,report.correlationId).first();
   if(row&&(row.digest!==hash||row.actor_id!==a.id||row.consent_id!==a.consent.id))fail('REPORT_KEY_CONFLICT','Use the original approved report identity.',409);
   if(!row) {
    const count=await db.prepare(`SELECT count(*) AS n FROM ${n.reports} WHERE tenant=?`).bind(a.tenantId).first();
    if(Number(count.n)>=1000)fail('REPORT_CAPACITY','The report queue is full.',429);
    await db.prepare(`INSERT INTO ${n.reports}(receipt_id,tenant,actor_id,correlation_id,consent_id,digest,body,created,issue_key) VALUES(?,?,?,?,?,?,?,?,?)`).bind('bug_'+randomUUID(),a.tenantId,a.id,report.correlationId,a.consent.id,hash,JSON.stringify(report),this.clock(),digest([report.featureCode,report.application,report.error])).run();
    row=await db.prepare(`SELECT * FROM ${n.reports} WHERE tenant=? AND correlation_id=?`).bind(a.tenantId,report.correlationId).first();
   }
   const current=await this.authority(context,report,db,true);
   if(current.tenantId!==a.tenantId||current.id!==a.id||current.consent.id!==a.consent.id)fail('REPORT_AUTH','The report authorization changed.',403);
   return receipt(row);
  });
 }
 async queue(context,tenantId,input={}) {
  checkedReportOperator(await this.operator(context,{db:this.db,tenantId,locked:false}),tenantId);const {before,limit}=page(input),n=this.tables;
  const rows=(await this.db.prepare(`SELECT * FROM ${n.reports} WHERE tenant=? AND (created<? OR (created=? AND receipt_id<?)) ORDER BY created DESC,receipt_id DESC LIMIT ?`).bind(tenantId,before?.created??Number.MAX_SAFE_INTEGER,before?.created??Number.MAX_SAFE_INTEGER,before?.receiptId??'',limit).all()).results;
  const result={reports:rows.map(r=>({...receipt(r),report:checkedReport(JSON.parse(r.body)),created:Number(r.created),issueKey:r.issue_key,ownerCode:r.owner_code,triage:r.triage})),nextBefore:rows.length===limit?{created:Number(rows.at(-1).created),receiptId:rows.at(-1).receipt_id}:null};
  if(utf8Bytes(result)>256*1024)fail('REPORT_TOO_LARGE','Use a smaller manual queue page.',413);
  checkedReportOperator(await this.operator(context,{db:this.db,tenantId,locked:false}),tenantId);return result;
 }
 async triage(context,tenantId,input) {
  checkedReportOperator(await this.operator(context,{db:this.db,tenantId,locked:false}),tenantId);exact(input,['receiptId','state','ownerCode']);
  if(!/^bug_[a-f0-9-]{36}$/.test(input.receiptId)||!['queued','triaged'].includes(input.state)||input.ownerCode!==null&&!/^[a-z][a-z0-9_-]{0,39}$/.test(input.ownerCode))fail('REPORT_TRIAGE','Use a manual triage state and generic owner code.');
  return this.db.transaction(async db=>{
   checkedReportOperator(await this.operator(context,{db,tenantId,locked:true}),tenantId);
   const row=await db.lock(`SELECT * FROM ${this.tables.reports} WHERE tenant=? AND receipt_id=?`,tenantId,input.receiptId);if(!row)fail('REPORT_NOT_FOUND','The report is not available.',404);
   await db.prepare(`UPDATE ${this.tables.reports} SET triage=?,owner_code=? WHERE tenant=? AND receipt_id=?`).bind(input.state,input.ownerCode,tenantId,input.receiptId).run();
   checkedReportOperator(await this.operator(context,{db,tenantId,locked:true}),tenantId);return {...receipt(row),triage:input.state,ownerCode:input.ownerCode};
  });
 }
}
