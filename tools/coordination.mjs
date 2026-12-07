#!/usr/bin/env node
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const REFUSALS=new Map([[403,'NOT_ALLOWED'],[404,'NOT_FOUND'],[409,'COORDINATION_CONFLICT'],[422,'INVALID_INPUT'],[423,'RESOURCE_UNAVAILABLE']]);
export const definitiveCoordinationRefusal=error=>error?.definitiveRefusal===true&&REFUSALS.has(error.status)&&REFUSALS.get(error.status)===error.code;
export function coordinationClient({office,orgId,authorization,request=fetch}) {
 const base=new URL('/api/orgs/'+encodeURIComponent(orgId)+'/coordination/',office);
 if(!['http:','https:'].includes(base.protocol)||!/^Bearer stk_\S+$/.test(authorization||''))throw new Error('Use the existing office URL and your original seat key.');
 async function api(path,body){
  let response;
  try{response=await request(new URL(path,base),{method:body?'POST':'GET',headers:{Authorization:authorization,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});}catch{throw new Error(body?'Coordination command receipt is uncertain. Retain the exact clientId/payload and reconcile before work.':'Coordination status could not be checked. Keep the current safety guard.');}
  const result=await response.json();
  if(!response.ok){
   const checked=result?.error&&typeof result.error.message==='string'&&result.error.message.trim()&&REFUSALS.has(response.status)&&REFUSALS.get(response.status)===result.error.code;
   throw Object.assign(new Error(result?.error?.message||'The coordination command has no confirmed result.'),{status:response.status,code:result?.error?.code,definitiveRefusal:Boolean(checked)});
  }
  return result;
 }
 return {
  read:()=>api('resources'),workload:()=>api('workload'),inspect:()=>api('inspect'),
  admission:(resourceId,payload)=>api('resources/'+encodeURIComponent(resourceId)+'/admission',payload),
  assign:payload=>api('assignments',payload),
  fromWork:payload=>api('assignments/from-work',payload),
  assignment:id=>api('assignments/'+encodeURIComponent(id)),
  accept:(id,payload)=>api('assignments/'+encodeURIComponent(id)+'/accept',payload),
  start:(id,payload)=>api('assignments/'+encodeURIComponent(id)+'/start',payload),
  binding:(id,payload)=>api('assignments/'+encodeURIComponent(id)+'/binding',payload),
  renewBinding:(id,payload)=>api('assignments/'+encodeURIComponent(id)+'/renew-binding',payload),
  renewStart:(id,payload)=>api('assignments/'+encodeURIComponent(id)+'/renew-start',payload),
  async command(resourceId,action,payload){
   if(!['wait','acquire','heartbeat','release','cancel','recover'].includes(action))throw new Error('Use a supported original resource action.');
   if(action==='acquire'||action==='heartbeat'){
    const status=await api('resources');
    if(status.mode!=='enforced'||status.enforced!==true||status.authority?.bound!==true)throw new Error('Resource tracking is in shadow mode or unbound; the existing safety guard still authorizes machine use.');
   }
   return api('resources/'+encodeURIComponent(resourceId)+'/'+action,payload);
  }
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const args=process.argv.slice(2),take=flag=>{const i=args.indexOf(flag);return i>=0?args[i+1]:null;};
  const header=fs.readFileSync(take('--header-file'),'utf8').trim();const match=/^Authorization:\s*(Bearer stk_\S+)$/i.exec(header);if(!match)throw new Error('Use your existing seat .header file; do not paste keys into commands.');
  const client=coordinationClient({office:take('--office'),orgId:take('--org'),authorization:match[1]});const operation=take('--operation')||'read';
  let result;
  if(['read','workload','inspect'].includes(operation))result=await client[operation]();
  else if(operation==='assignment')result=await client.assignment(take('--assignment'));
  else if(operation==='admission')result=await client.admission(take('--resource'),JSON.parse(fs.readFileSync(take('--payload-file'),'utf8')));
  else {const payload=JSON.parse(fs.readFileSync(take('--payload-file'),'utf8'));result=operation==='assign'?await client.assign(payload):operation==='from-work'?await client.fromWork(payload):['accept','start','binding','renew-binding','renew-start'].includes(operation)?await client[{'renew-binding':'renewBinding','renew-start':'renewStart'}[operation]||operation](take('--assignment'),payload):await client.command(take('--resource'),operation,payload);}
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
 }catch(error){process.stderr.write(error.message+'\n');process.exitCode=1;}
}
