import {checkedReport,exact,fail,utf8Bytes} from '../public/customer-bug-report-contract.mjs';
import {checkedReportAuthority} from './customer-bug-authority.mjs';
export function createCustomerBugTransport({authenticatedRequest,path,clock=()=>Date.now()}={}){
 if(typeof authenticatedRequest!=='function'||path===undefined)return null;
 if(typeof path!=='string'||path.length>256||!/^\/api\/[a-zA-Z0-9_/-]+$/.test(path)||path.includes('//')||path.includes('..'))throw new Error('A verified source-owned support route is required.');
 return {async send(input,{signal,authority}={}){
  const report=checkedReport(input);if(typeof authority!=='function')fail('REPORT_AUTH','Current server report authority is required.',403);
  const authorization=checkedReportAuthority(authority(report),report,clock());
  const assertCurrent=()=>{
   const current=checkedReportAuthority(authority(report),report,clock());
   if(current.tenantId!==authorization.tenantId||current.id!==authorization.id||current.kind!==authorization.kind||current.consent.id!==authorization.consent.id)fail('REPORT_AUTH','The report authorization changed.',403);
   return current;
  };
  const response=await authenticatedRequest({method:'POST',path,body:report,signal,authorization,assertCurrent});
  if(!response||response.status!==200&&response.status!==201||!response.body?.getReader)fail('REPORT_TRANSPORT','The support receipt is unavailable.',502);
  const reader=response.body.getReader();let bytes=0;const chunks=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>512)fail('REPORT_TRANSPORT','The support receipt exceeds its bound.',502);chunks.push(value);}}catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
  const data=new Uint8Array(bytes);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.byteLength;}
  let result;try{result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));}catch{fail('REPORT_TRANSPORT','The support receipt is invalid.',502);}
  exact(result,['receiptId','correlationId','state']);if(result.state!=='persisted'||result.correlationId!==report.correlationId||!/^bug_[a-f0-9-]{36}$/.test(result.receiptId)||utf8Bytes(result)>512)fail('REPORT_TRANSPORT','The support receipt is invalid.',502);
  return result;
 }};
}
