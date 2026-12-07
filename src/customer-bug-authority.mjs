import {exact,fail,NOTICE_VERSION} from '../public/customer-bug-report-contract.mjs';
import {digest} from './customer-bug-reports.mjs';

export function checkedReportAuthority(value,report,now=Date.now()) {
 if(!value||typeof value!=='object')fail('REPORT_AUTH','Current authenticated report authority is required.',403);
 exact(value,['active','tenantId','id','kind','application','consent']);
 const identifier=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
 if(value.active!==true||!identifier(value.tenantId)||!identifier(value.id)||!['human','agent'].includes(value.kind))fail('REPORT_AUTH','Current tenant actor authority is required.',403);
 exact(value.application,['version','build']);exact(value.consent,['id','digest','noticeVersion','approved','revoked','expires','humanId'],['id','digest','noticeVersion','approved','revoked','expires']);
 const c=value.consent;
 if(!/^consent_[a-f0-9-]{36}$/.test(c.id)||c.humanId!==undefined&&!identifier(c.humanId)||c.digest!==digest(report)||c.noticeVersion!==NOTICE_VERSION||c.approved!==true||c.revoked!==false||!Number.isSafeInteger(c.expires)||c.expires<=now||value.application.version!==report.application.version||value.application.build!==report.application.build)fail('REPORT_AUTH','Current exact-preview consent is required.',403);
 return value;
}

export function checkedReportOperator(value,tenantId) {
 if(value?.active!==true||typeof value.id!=='string'||!Array.isArray(value.tenantIds)||!value.tenantIds.includes(tenantId))fail('REPORT_AUTH','Current support access to this tenant is required.',403);
 return value;
}
