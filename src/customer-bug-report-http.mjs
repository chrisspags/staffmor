import {CustomerBugReports} from './customer-bug-reports.mjs';
import {BugReportError,BOUNDS} from '../public/customer-bug-report-contract.mjs';
import {InputError} from './validate.mjs';
export function customerBugRoutes({workspace,viewerOf,personal,readJson,application,transportFor=null,initializeSchema=false}){
 const services=new Map();
 const forStore=store=>{
  if(!services.has(store.id))services.set(store.id,new CustomerBugReports({db:store.db,tenantId:store.id,application,initializeSchema,clock:()=>store.clock().getTime(),
   humanActive:id=>{try{const m=store.requireActiveMember(id);return m.role==='owner'&&m.id===store.ownerMember()?.id;}catch{return false;}},
   authorize:viewer=>{
    if(viewer?.member){const member=store.requireActiveMember(viewer.member.id);return {id:member.id,kind:'human',tenantId:store.id,active:true};}
    const seat=viewer?.seatId&&store.seat(viewer.seatId);return seat?.enabled?{id:seat.id,kind:'agent',tenantId:store.id,active:true}:null;
   },delegate:id=>{const s=store.seat(id);return s?.enabled?{id:s.id,kind:'agent',tenantId:store.id,active:true}:null;},transport:null}));
  const service=services.get(store.id);
  service.transport=transportFor?.(store)||null;
  return service;
 };
 const call=async(m,req,method,owner=false)=>{
  if(owner)personal(req);const store=workspace.get(m[1]),context=viewerOf(req,store);
  try{const service=forStore(store),input=method==='options'?null:await readJson(req,BOUNDS.envelopeBytes);return {body:method==='options'?{...service.options(context),application}:await service[method](context,input)};}
  catch(e){if(e instanceof BugReportError)throw new InputError(e.message,{code:e.code,status:e.status});throw e;}
 };
 return [
  ['GET',/^\/api\/orgs\/([^/]+)\/bug-reports\/options$/,(m,r)=>call(m,r,'options')],
  ['POST',/^\/api\/orgs\/([^/]+)\/bug-reports\/preview$/,(m,r)=>call(m,r,'preview',true)],
  ['POST',/^\/api\/orgs\/([^/]+)\/bug-reports\/consent$/,(m,r)=>call(m,r,'consent',true)],
  ['POST',/^\/api\/orgs\/([^/]+)\/bug-reports\/revoke$/,(m,r)=>call(m,r,'revoke',true)],
  ['POST',/^\/api\/orgs\/([^/]+)\/bug-reports$/,(m,r)=>call(m,r,'submit')],
  ['POST',/^\/api\/orgs\/([^/]+)\/bug-reports\/status$/,(m,r)=>call(m,r,'status')],
  ['POST',/^\/api\/orgs\/([^/]+)\/bug-reports\/deliver$/,(m,r)=>call(m,r,'deliver')],
 ];
}
