import {createCustomerBugTransport} from './customer-bug-report-transport.mjs';
import {checkedReportAuthority} from './customer-bug-authority.mjs';
import {exact,fail,utf8Bytes} from '../public/customer-bug-report-contract.mjs';

async function boundedResult(response){
 if(!response?.body?.getReader)fail('REPORT_TRANSPORT','The report acknowledgement is unavailable.',502);
 const reader=response.body.getReader();let bytes=0;const parts=[];
 try{for(;;){const r=await reader.read();if(r.done)break;bytes+=r.value.byteLength;if(bytes>512){await reader.cancel();fail('REPORT_TRANSPORT','The report acknowledgement is too large.',502);}parts.push(r.value);}}finally{reader.releaseLock();}
 const joined=new Uint8Array(bytes);let at=0;for(const p of parts){joined.set(p,at);at+=p.byteLength;}
 let result;try{result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(joined));}catch{fail('REPORT_TRANSPORT','The report acknowledgement is invalid.',502);}
 if(response.status!==200&&response.status!==201){
  const code=result?.error?.code;
  if(code==='REPORT_CONSENT_EXPIRED')fail(code,'Review and approve a fresh exact preview.',403);
  if(code==='REPORT_CONSENT_REVOKED')fail(code,'Sending permission was revoked. Review a fresh preview.',403);
  if(['REPORT_AUTH','UNAUTHENTICATED','REVOKED','DENIED','DESKTOP_REPLACED','NOT_ACTIVATED'].includes(code))fail('REPORT_AUTH','Use this office’s current authorized connection.',403);
  fail('REPORT_TRANSPORT','The report permission could not be confirmed.',502);
 }return result;
}
export function createHostedBugReportAdapter({authenticatedRequest,ownerMemberId,clock=()=>Date.now()}={}){
 if(typeof authenticatedRequest!=='function'||typeof ownerMemberId!=='function')return null;
 const revoke=async({consentId},{signal}={})=>{
  if(!/^consent_[a-f0-9-]{36}$/.test(consentId||''))fail('REPORT_CONSENT','Use the original preview.',403);
  const r=await boundedResult(await authenticatedRequest({method:'POST',path:'/api/support/v1/functional-report-consents/revoke',body:{consentId},signal}));
  exact(r,['consentId','state']);if(r.consentId!==consentId||r.state!=='revoked')fail('REPORT_TRANSPORT','The sending-permission acknowledgement is invalid.',502);return r;
 };
 const transport=createCustomerBugTransport({path:'/api/support/v1/functional-reports',clock,authenticatedRequest:async request=>{
  const a=checkedReportAuthority(request.assertCurrent(),request.body,clock()),owner=ownerMemberId();
  if(!/^mem_[A-Za-z0-9_-]{8,100}$/.test(owner||'')||a.consent.humanId!==owner)fail('REPORT_AUTH','The original consent owner context is required.',403);
  const approval={report:request.body,consentId:a.consent.id,actor:{id:a.id,kind:a.kind},ownerMemberId:owner,expires:a.consent.expires};
  if(utf8Bytes(approval)>8192)fail('REPORT_TOO_LARGE','The exact-preview approval envelope is too large.',413);
  const result=await boundedResult(await authenticatedRequest({method:'POST',path:'/api/support/v1/functional-report-consents',body:approval,signal:request.signal,assertCurrent:request.assertCurrent}));
  exact(result,['consentId','state','expires']);if(result.consentId!==a.consent.id||result.state!=='approved'||result.expires!==a.consent.expires)fail('REPORT_TRANSPORT','The exact-preview approval could not be confirmed.',502);
  try{request.assertCurrent();if(ownerMemberId()!==owner)fail('REPORT_AUTH','The original consent owner context changed.',403);}
  catch(e){await revoke({consentId:a.consent.id},{signal:AbortSignal.timeout(5000)}).catch(()=>{});throw e;}
  const reply=await authenticatedRequest({method:request.method,path:request.path,body:request.body,headers:{'X-Staffmor-Report-Consent':a.consent.id},signal:request.signal,assertCurrent:request.assertCurrent});
  if(reply?.status!==200&&reply?.status!==201)await boundedResult(reply);
  return reply;
 }});
 return {...transport,revoke};
}
