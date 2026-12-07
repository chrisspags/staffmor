const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
const identifier=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(x);
const refusal=new Map([[400,new Set(['EXPLICIT_CONFIGURATION_REQUIRED','INVALID_REVISION','INVALID_ID'])],[403,new Set(['OWNER_CONFIGURATION_REQUIRED'])],[409,new Set(['STALE_LEARNING_POLICY','IDEMPOTENCY_CONFLICT'])]]);
const authority='capture-and-proposal-only';
export function createLearningCaptureChoice({scope,read,write,load,save,current,changed=()=>{},makeId}){
 if(!identifier(scope?.orgId)||!identifier(scope?.ownerId)||typeof current!=='function')throw Error('Learning choice scope required.');
 let value=null,phase='idle',pending=null,attempted=false,error=null,flight=null,ticket=0;
 const snapshot=()=>({phase,value:value&&{...value},pending:pending&&{...pending},error});
 const notify=()=>{if(current())changed(snapshot());};
 const journal=(command,sent)=>({version:1,orgId:scope.orgId,ownerId:scope.ownerId,command,attempted:command?sent:false});
 const validCommand=x=>exact(x,['clientId','expectedRevision','enabled','intent'])&&identifier(x.clientId)&&Number.isSafeInteger(x.expectedRevision)&&x.expectedRevision>=0&&typeof x.enabled==='boolean'&&x.intent==='configure-learning-capture';
 try{const prior=load();if(prior!==null&&prior!==undefined){
  if(!exact(prior,['version','orgId','ownerId','command','attempted'])||prior.version!==1||prior.orgId!==scope.orgId||prior.ownerId!==scope.ownerId||typeof prior.attempted!=='boolean'||prior.command!==null&&!validCommand(prior.command))throw Error('Original choice could not be checked.');
  if(prior.command){pending={...prior.command};attempted=prior.attempted;phase='uncertain';error='Your original choice still needs confirmation.';}
 }}catch{phase='blocked';error='This window could not check its saved choice.';}
 function retain(command,sent=attempted){try{return save(journal(command,sent))===true;}catch{return false;}}
 function status(x){if(!exact(x,['enabled','revision','authority'])||typeof x.enabled!=='boolean'||!Number.isSafeInteger(x.revision)||x.revision<0||x.authority!==authority)throw Error('Learning status could not be checked.');return {enabled:x.enabled,revision:x.revision,authority};}
 async function check(){
  if(!current()||flight)return flight;if(phase==='blocked'&&!pending)return null;
  const own=++ticket;if(!pending){phase='checking';error=null;notify();}
  flight=(async()=>{try{const result=status(await Promise.resolve().then(()=>read()));if(current()&&own===ticket){value=result;if(!pending){phase='ready';error=null;}notify();}else if(own===ticket&&!pending)phase='idle';return result;
   }catch{if(own===ticket){if(!pending)phase=current()?'failed':'idle';error=pending?'Your original choice still needs confirmation.':'Learning status could not be checked. Try again.';notify();}return null;
   }finally{flight=null;}})();return flight;
 }
 async function dispatch(){
  if(!pending||!current()||flight)return null;
  const firstAttempt=!attempted;
  if(!retain(pending,true)){phase='blocked';error='This window could not save the original choice. Nothing new was sent.';notify();return null;}
  attempted=true;const command={...pending},own=++ticket;phase='saving';error=null;notify();
  flight=(async()=>{try{
   const result=await Promise.resolve().then(()=>write(command));
   if(!current()||own!==ticket){if(own===ticket){phase='uncertain';error='Your original choice still needs confirmation.';}return null;}
   if(!result||result.orgId!==scope.orgId||result.ownerId!==scope.ownerId||result.enabled!==command.enabled||result.revision!==command.expectedRevision+1||result.authorizationRef!==command.clientId||result.authority!==authority)throw Error('Uncertain original receipt.');
   if(!retain(null)){phase='blocked';error='Your choice was saved, but this window could not keep its receipt. Check the original choice.';notify();return null;}
   pending=null;attempted=false;phase='checking';error=null;notify();
   value=status(await Promise.resolve().then(()=>read()));
   if(!current()||own!==ticket){if(own===ticket)phase='idle';return null;}
   phase='ready';error=null;notify();return value;
  }catch(e){if(own===ticket){
   if(!current()){phase=pending?'uncertain':'idle';error=pending?'Your original choice still needs confirmation.':null;}
   else if(firstAttempt&&refusal.has(e?.status)&&typeof e.code==='string'&&refusal.get(e.status).has(e.code)&&retain(null)){pending=null;attempted=false;phase='failed';error='The original choice was refused. Check the current status before choosing again.';value=null;}
   else if(pending){phase='uncertain';error='Your choice may have been saved. Check the original choice to confirm it.';}
   else{phase='failed';value=null;error='Your choice was saved, but current learning status could not be checked. Try again.';}
   notify();}return null;
  }finally{flight=null;}})();return flight;
 }
 return {snapshot,check,
  ensure(){return phase==='idle'?check():null;},
  choose(enabled){
   if(!current()||flight||pending||phase!=='ready'||!value||typeof enabled!=='boolean'||enabled===value.enabled)return null;
   const command={clientId:makeId(),expectedRevision:value.revision,enabled,intent:'configure-learning-capture'};
   if(!validCommand(command))throw Error('Invalid learning choice.');pending=command;return dispatch();
  },
  retry(){return pending?dispatch():check();},
 };
}
