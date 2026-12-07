import {serviceUrlFrom} from './service.mjs';
import {fail,utf8Bytes} from '../public/customer-bug-report-contract.mjs';

const paths=new Set([
  '/api/support/v1/functional-report-consents',
  '/api/support/v1/functional-report-consents/revoke',
  '/api/support/v1/functional-reports',
  '/api/support/v1/functional-reports/status',
]);
export function createActivatedBugReportRequest({desktop,store,baseUrl,fetchImpl=fetch}){
  if(!desktop||typeof desktop.bearer!=='function'||typeof desktop.activatedOrgId!=='function'||!store||typeof store.ownerMember!=='function'||typeof fetchImpl!=='function'||!baseUrl||serviceUrlFrom({STAFFMOR_SERVICE_URL:baseUrl})!==baseUrl)return null;
  const orgId=store.id,token=desktop.bearer(),ownerId=store.ownerMember()?.id;
  if(!/^sm_dsk_[a-f0-9]{64}$/.test(token||'')||desktop.activatedOrgId()!==orgId||!ownerId)return null;
  const current=()=>{
    const owner=store.ownerMember();
    if(store.id!==orgId||desktop.activatedOrgId()!==orgId||desktop.bearer()!==token||owner?.id!==ownerId)fail('REPORT_AUTH','This office’s original reporting connection changed.',403);
    store.requireActiveMember(ownerId);
  };
  return async input=>{
    if(input?.method!=='POST'||!paths.has(input.path)||Object.keys(input.headers||{}).some(k=>k!=='X-Staffmor-Report-Consent'))fail('REPORT_TRANSPORT','Use the original reporting service route.',502);
    const nonce=input.headers?.['X-Staffmor-Report-Consent'];
    if(nonce!==undefined&&!/^consent_[a-f0-9-]{36}$/.test(nonce))fail('REPORT_CONSENT','Keep the original exact preview.',403);
    if(utf8Bytes(input.body)>8192)fail('REPORT_TOO_LARGE','The exact report request is too large.',413);
    const signal=input.signal?AbortSignal.any([input.signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000);
    signal.throwIfAborted();current();input.assertCurrent?.();
    const response=await fetchImpl(baseUrl+input.path,{method:'POST',redirect:'error',signal,headers:{Accept:'application/json','Content-Type':'application/json',Authorization:'Bearer '+token,...(nonce?{'X-Staffmor-Report-Consent':nonce}:{})},body:JSON.stringify(input.body)});
    try{signal.throwIfAborted();current();input.assertCurrent?.();}
    catch(e){await response?.body?.cancel().catch(()=>{});throw e;}
    return response;
  };
}
