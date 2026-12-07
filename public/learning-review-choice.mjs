const clone=x=>structuredClone(x);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const refusal=new Map([[400,new Set(['EXPLICIT_CONFIGURATION_REQUIRED','INVALID_REVIEWERS','INVALID_POLICY_EXPIRY','INVALID_ID'])],[403,new Set(['OWNER_CONFIGURATION_REQUIRED','NOT_AUTHORIZED'])],[409,new Set(['STALE_REVIEW_POLICY','IDEMPOTENCY_CONFLICT'])]]);
export function createLearningReviewChoice({scope,read,write,load,save,current,changed=()=>{},makeId,clock=Date.now}){
 if(!id(scope?.orgId)||!id(scope?.ownerId)||!id(scope?.channelId)||typeof current!=='function')throw Error('Review choice scope required.');
 let value=null,phase='idle',pending=null,attempted=false,error=null,flight=null,ticket=0;
 const snapshot=()=>clone({phase,value,pending,error});
 const notify=()=>{if(current())changed(snapshot());};
 const validCommand=x=>exact(x,['clientId','expectedRevision','enabled','intent','reviewers','expiresAt'])&&id(x.clientId)&&Number.isSafeInteger(x.expectedRevision)&&x.expectedRevision>=0&&typeof x.enabled==='boolean'&&x.intent==='configure-learning-review'&&Array.isArray(x.reviewers)&&x.reviewers.length>0&&x.reviewers.length<=8&&x.reviewers.every(id)&&new Set(x.reviewers).size===x.reviewers.length&&same(x.reviewers,x.reviewers.toSorted())&&Number.isSafeInteger(x.expiresAt)&&x.expiresAt>0;
 const journal=(command,sent)=>({version:1,...scope,command:command&&clone(command),attempted:command?sent:false});
 const retain=(command,sent=attempted)=>{try{return save(journal(command,sent))===true;}catch{return false;}};
 try{const prior=load();if(prior!==null&&prior!==undefined){
  if(!exact(prior,['version','orgId','ownerId','channelId','command','attempted'])||prior.version!==1||prior.orgId!==scope.orgId||prior.ownerId!==scope.ownerId||prior.channelId!==scope.channelId||typeof prior.attempted!=='boolean'||prior.command!==null&&!validCommand(prior.command))throw Error('Original choice could not be checked.');
  if(prior.command){pending=clone(prior.command);attempted=prior.attempted;phase='uncertain';error='Your original review choice still needs confirmation.';}
 }}catch{phase='blocked';error='This window could not check its saved review choice.';}
 function status(x){
  if(!x||x.orgId!==scope.orgId||x.ownerId!==scope.ownerId||x.channelId!==scope.channelId||x.scope?.orgId!==scope.orgId||!['team','private'].includes(x.scope.kind)||x.scope.kind==='team'&&x.scope.teamId!==scope.orgId||x.scope.kind==='private'&&x.scope.ownerId!==scope.ownerId||x.authority!=='independent-evaluation-only'||!Number.isSafeInteger(x.revision)||x.revision<0||typeof x.enabled!=='boolean'||!Array.isArray(x.reviewers)||!x.reviewers.length||!x.reviewers.every(r=>id(r.id)&&typeof r.name==='string')||new Set(x.reviewers.map(r=>r.id)).size!==x.reviewers.length)throw Error('Review status could not be checked.');
  if(x.policy!==null&&(!x.policy||x.policy.revision!==x.revision||typeof x.policy.enabled!=='boolean'||!Array.isArray(x.policy.reviewers)||!x.policy.reviewers.every(id)||!Number.isSafeInteger(x.policy.expiresAt)))throw Error('Review status could not be checked.');
  return clone(x);
 }
 function receiptMatches(r,c){return r&&r.ownerId===scope.ownerId&&r.scope?.orgId===scope.orgId&&same(r.scope,value?.scope)&&r.actionId===c.clientId&&r.revision===c.expectedRevision+1&&r.enabled===c.enabled&&r.expiresAt===c.expiresAt&&same(r.reviewers,c.reviewers);}
 function acknowledge(){
  if(!retain(null)){phase='blocked';error='Your choice was saved, but this window could not keep its receipt. Check the original choice.';notify();return false;}
  pending=null;attempted=false;phase='ready';error=null;notify();return true;
 }
 async function check(){
  if(!current()||flight)return flight;if(phase==='blocked'&&!pending)return null;
  const own=++ticket;if(!pending){phase='checking';error=null;notify();}
  flight=(async()=>{try{const x=status(await Promise.resolve().then(()=>read(pending?.clientId||null)));if(current()&&own===ticket){value=x;if(pending&&receiptMatches(x.originalReceipt,pending))acknowledge();else if(!pending){phase='ready';error=null;}notify();}else if(own===ticket&&!pending)phase='idle';return x;
   }catch{if(own===ticket){if(!pending)phase=current()?'failed':'idle';error=pending?'Your original review choice still needs confirmation.':'Review status could not be checked. Try again.';notify();}return null;
   }finally{flight=null;}})();return flight;
 }
 async function dispatch(){
  if(!pending||!current()||flight)return null;
  const firstAttempt=!attempted;
  if(!retain(pending,true)){phase='blocked';error='This window could not save the original review choice. Nothing new was sent.';notify();return null;}
  attempted=true;const command=clone(pending),own=++ticket;phase='saving';error=null;notify();
  flight=(async()=>{try{
   const r=await Promise.resolve().then(()=>write(command));
   if(!current()||own!==ticket){if(own===ticket){phase='uncertain';error='Your original review choice still needs confirmation.';}return null;}
   if(!receiptMatches(r,command))throw Error('Uncertain original receipt.');
   if(!acknowledge())return null;
   value=status(await Promise.resolve().then(()=>read(null)));
   if(!current()||own!==ticket){if(own===ticket)phase='idle';return null;}
   phase='ready';error=null;notify();return value;
  }catch(e){if(own===ticket){
   if(!current()){phase=pending?'uncertain':'idle';error=pending?'Your original review choice still needs confirmation.':null;}
   else if(firstAttempt&&refusal.has(e?.status)&&typeof e.code==='string'&&refusal.get(e.status).has(e.code)&&retain(null)){pending=null;attempted=false;phase='failed';error='The original review choice was refused. Check current status before choosing again.';value=null;}
   else if(pending){phase='uncertain';error='Your review choice may have been saved. Check the original choice to confirm it.';}
   else{phase='failed';value=null;error='Your choice was saved, but current review status could not be checked. Try again.';}
   notify();}return null;
  }finally{flight=null;}})();return flight;
 }
 return {snapshot,check,ensure(){return phase==='idle'||phase==='uncertain'?check():null;},
  choose({enabled,reviewers,expiresAt}){
   if(!current()||flight||pending||phase!=='ready'||!value)return null;
   const command={clientId:makeId(),expectedRevision:value.revision,enabled,intent:'configure-learning-review',reviewers:reviewers.toSorted(),expiresAt};
   if(!validCommand(command)||expiresAt<=clock()||expiresAt>clock()+30*86400000||command.reviewers.some(r=>!value.reviewers.some(x=>x.id===r))){error='Choose at least one current reviewer and a future expiry within 30 days.';notify();return null;}
   pending=command;return dispatch();
  },
  async retry(){if(!pending)return check();const result=await check();if(!pending)return result;if(!result||!current())return null;if(pending.expiresAt<=clock()){phase='uncertain';error='The original review choice expired without a confirmed receipt. It has not been replaced.';notify();return null;}return dispatch();},
 };
}
