import fs from 'node:fs';
import path from 'node:path';
const seatPattern=/^seat_[a-z2-7]{20}$/;
export function ownedContextReadPort({office,orgId,access,fetcher=fetch}) {
 const origin=new URL(office);
 if(origin.protocol!=='http:'||!['127.0.0.1','localhost'].includes(origin.hostname)||!origin.port||origin.username||origin.password||origin.search||origin.hash||origin.pathname!=='/'||!/^org_[a-z2-7]{20}$/.test(orgId)||!path.isAbsolute(access||''))throw Object.assign(new Error('Bind the original local office and own access folder.'),{code:'OWNED_CONTEXT_UNBOUND'});
 return async (seat,{workId=null,requests=[],receiptIds=[]}={})=>{
  if(seat!=='staffmor'&&!seatPattern.test(seat))throw new Error('Use a canonical original actor.');
  if(!Array.isArray(requests)||requests.length>8||requests.some(r=>r.orgId!==orgId||!/^chan_[a-z2-7]{20}$/.test(r.channelId)||!/^msg_[a-z2-7]{20}$/.test(r.messageId)))throw Object.assign(new Error('Use exact sources from the bound office.'),{code:'SOURCE_SCOPE_REFUSED'});
  if(!Array.isArray(receiptIds)||receiptIds.length>8||receiptIds.some(id=>typeof id!=='string'||!id||id.length>200||['__proto__','constructor','prototype'].includes(id)))throw new Error('Use bounded exact own receipt IDs.');
  const line=fs.readFileSync(path.join(access,seat+'.header'),'utf8');const header=/^Authorization: (Bearer \S+)\s*$/.exec(line);
  if(!header)throw new Error('The original own key file is unreadable.');
  const query=new URLSearchParams();if(workId)query.set('work',workId);for(const r of requests)query.append('source',r.channelId+':'+r.messageId);for(const id of receiptIds)query.append('receipt',id);
  const response=await fetcher(origin.origin+'/api/orgs/'+orgId+'/context/packet?'+query,{method:'GET',headers:{authorization:header[1]},redirect:'error',signal:AbortSignal.timeout(10000)});
  const body=await response.json();if(!response.ok)throw Object.assign(new Error(body.error?.message||'The original context read was refused.'),{code:body.error?.code||'OWNED_CONTEXT_REFUSED',status:response.status});
  return body;
 };
}
