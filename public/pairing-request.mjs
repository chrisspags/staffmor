export function pairingRequest({scope,kind,storage,key,send,current,onChange=()=>{},now=()=>Date.now()}) {
 const saved=storage.get(key);
 const refusals=new Set(['INVALID','NOT_ALLOWED','REVOKED','ACTION_ID_REUSED']);
 const restoredPhase=saved?.phase==='chooser'&&saved.request===null?'chooser':saved?.phase==='confirmed'?'confirmed'
  : saved?.phase==='expired'&&saved.terminal===true?'expired'
  : saved?.phase==='ready'&&Number.isFinite(Date.parse(saved.expiresAt))&&Date.parse(saved.expiresAt)<=now()?'expired'
  : saved?.phase==='failed'&&saved.terminal===true&&refusals.has(saved.reason)?'failed':'uncertain';
 let state=saved?.version===1&&saved.scope===scope&&saved.kind===kind&&(typeof saved.request?.clientId==='string'||restoredPhase==='chooser')
  ? {...saved,phase:restoredPhase,terminal:['confirmed','expired','failed'].includes(restoredPhase),pairing:null,message:restoredPhase==='chooser'?'':restoredPhase==='expired'?'This pairing code has expired.':restoredPhase==='failed'?'The office refused this original request. You can check it or explicitly start a new request.':'Check your original request to recover its code or status.'}
  : {version:1,scope,kind,phase:'chooser',request:null,memberId:null,pairing:null,terminal:false,reason:null,expiresAt:null,previousClientIds:[],message:''};
 let flight=false;
 const snapshot=()=>{
  if(state.phase==='ready'&&Date.parse(state.pairing?.expiresAt)<=now()){
   state.phase='expired';state.terminal=true;state.pairing=null;state.message='This pairing code has expired.';save();
  }
  return structuredClone(state);
 };
 function save(value=state){try{return storage.set(key,{version:1,scope,kind,phase:value.phase,request:value.request,memberId:value.memberId,
  terminal:value.terminal===true,reason:value.reason||null,expiresAt:value.expiresAt||null,
  previousClientIds:(value.previousClientIds||[]).filter(x=>typeof x==='string').slice(-8)})===true;}catch{return false;}}
 function publish(){if(current())onChange(snapshot());}
 async function run(){
  if(flight||!state.request||!current())return snapshot();
  if(!save()){state.phase='uncertain';state.terminal=false;state.message='This browser could not save the original request. No code was requested. Retry this same request.';publish();return snapshot();}
  flight=true;state.phase='requesting';state.terminal=false;state.message='';publish();
  try {
   const result=await send(structuredClone(state.request));
   if(result?.status==='applied'&&result.reply?.pairing){
    state.memberId=result.reply.memberId||state.memberId;state.pairing=result.reply.pairing;
    state.phase=state.pairing.state==='confirmed'?'confirmed':typeof state.pairing.code==='string'&&state.pairing.code&&Number.isFinite(Date.parse(state.pairing.expiresAt))
     ? Date.parse(state.pairing.expiresAt)>now()?'ready':'expired':'uncertain';
    state.expiresAt=Number.isFinite(Date.parse(state.pairing.expiresAt))?state.pairing.expiresAt:null;
    state.terminal=['confirmed','expired'].includes(state.phase);state.reason=null;
    state.message=state.phase==='confirmed'?(kind==='invite'?'Your teammate has joined.':'Your other app is paired.'):'The original code is not confirmed.';
   } else if(result?.status==='rejected') {
    state.memberId=result.reply?.memberId||state.memberId;
    state.reason=result.reason;
    state.phase=result.reason==='PAIR_ENDED'?'expired':refusals.has(result.reason)?'failed':'uncertain';
    state.terminal=state.phase==='expired'||state.phase==='failed';
    state.message=result.reply?.message||'The office refused this request.';state.pairing=null;
   } else {state.phase='uncertain';state.terminal=false;state.message='The original request did not return a confirmed result.';}
  } catch(error) {
   state.phase='uncertain';state.terminal=false;state.message=error.message||'The original request could not be checked.';
  } finally {flight=false;save();publish();}
  return snapshot();
 }
 return {snapshot,retry:run,newIntent(){
  if(flight||!current()||!state.terminal||!['confirmed','expired','failed'].includes(state.phase))return snapshot();
  const next={version:1,scope,kind,phase:'chooser',request:null,memberId:state.phase==='confirmed'?null:state.memberId,pairing:null,terminal:false,reason:null,expiresAt:null,
   previousClientIds:[...(state.previousClientIds||[]),state.request.clientId].slice(-8),message:''};
  if(!save(next)){state.message='This browser could not save a new request. Your original request is retained.';publish();return snapshot();}
  state=next;publish();return snapshot();
 },confirmMembership(){
  if(kind!=='invite'||!state.memberId||!current()||flight)return;
  state.phase='confirmed';state.terminal=true;state.pairing=null;state.message='Your teammate has joined.';save();publish();
 },async create(fields={}){
  if(flight||!current()||!['chooser','expired'].includes(state.phase))return snapshot();
  if(fields.clientId===state.request?.clientId||(state.previousClientIds||[]).includes(fields.clientId)){
   state.message='Use a new request only after choosing to create another code. Your original request is retained.';publish();return snapshot();
  }
  let payload;
  if(kind==='invite') {
   if(state.memberId||fields.memberId)payload={memberId:state.memberId||fields.memberId};
   else {const name=String(fields.name||'').trim(),contact=String(fields.contact||'').trim();
    if(!name||name.length>80||contact.length>120){state.message='Enter a name (up to 80 characters) and an optional contact (up to 120).';publish();return snapshot();}
    payload={name,contact};
   }
  } else payload={};
  if(typeof fields.clientId!=='string'||fields.clientId.length<8||fields.clientId.length>64)return snapshot();
  if(state.phase==='expired'&&state.request)state.previousClientIds=[...(state.previousClientIds||[]),state.request.clientId].slice(-8);
  state.request={clientId:fields.clientId,kind,...payload};
  state.phase='uncertain';state.terminal=false;state.reason=null;state.expiresAt=null;state.message='';return run();
 }};
}
