export function createDmPinState({scope,directory,replaceDirectory,act,changed,load,save,newId}) {
 let state=null;
 function enter(){const identity=scope();if(state?.identity===identity)return state;
  const kept=identity&&load?.(identity);state={identity,desired:new Map(),intent:kept?.op==='preferences'?kept:null,flight:false,error:'',version:0};return state;
 }
 const valid=d=>d&&typeof d.orgId==='string'&&typeof d.memberId==='string'&&Number.isSafeInteger(d.preferences?.revision)&&Array.isArray(d.preferences.pinned)&&Array.isArray(d.agents)&&Array.isArray(d.groups);
 const allowed=(d,key)=>[...d.agents,...d.groups].some(x=>x.key===key);
 function pinned(key){const s=enter(),d=directory();return s.error||!s.desired.has(key)?Boolean(d?.preferences.pinned.includes(key)):s.desired.get(key);}
 async function flush(retry=false){
  const s=enter(),d=directory();if(!s.identity||s.flight||!valid(d))return;
  if(s.intent&&!retry)return;
  if(!s.intent){const desired=[...s.desired].filter(([key,value])=>allowed(d,key)&&d.preferences.pinned.includes(key)!==value);if(!desired.length){s.desired.clear();changed();return;}
   const pins=new Set(d.preferences.pinned);for(const [key,value]of desired)value?pins.add(key):pins.delete(key);
   s.intent={op:'preferences',clientId:newId(),baseRevision:d.preferences.revision,pinned:[...pins],order:[...d.preferences.order],sort:d.preferences.sort};
  }
  const input=s.intent,origin={orgId:d.orgId,memberId:d.memberId};if(save?.(s.identity,input)!==true){s.error='Pin save could not be kept for retry. Your list is unchanged.';changed();return;}s.flight=true;s.error='';changed();
  try{
   const out=await act(input);if(state!==s||scope()!==s.identity)return;
   const fresh=out?.directory,current=directory();
   if(!valid(fresh)||fresh.orgId!==origin.orgId||fresh.memberId!==origin.memberId||!['PREFERENCES_SAVED','PREFERENCES_CHANGED'].includes(out.state)||out.state==='PREFERENCES_SAVED'&&(!Number.isSafeInteger(out.acceptedRevision)||out.acceptedRevision<=input.baseRevision||fresh.preferences.revision<out.acceptedRevision))throw Error('Pin save could not be verified.');
   if(fresh.preferences.revision>=current.preferences.revision)replaceDirectory(fresh);
   s.intent=null;save?.(s.identity,null);
   if(current.preferences.revision>fresh.preferences.revision){s.desired.clear();s.error='Pins changed on another device. The newer list is kept.';return;}
   if(out.state==='PREFERENCES_CHANGED'){s.desired.clear();s.error='Pins changed on another device. Review the current list and choose again.';}
   else for(const [key,value]of s.desired)if(directory().preferences.pinned.includes(key)===value)s.desired.delete(key);
  }catch(e){if(state!==s||scope()!==s.identity)return;s.error=e.message||'Pin could not be saved. Your list is kept.';}
  finally{if(state===s){s.flight=false;changed();if(!s.error&&!s.intent&&s.desired.size)queueMicrotask(()=>flush());}}
 }
 function toggle(key){const s=enter(),d=directory();if(!valid(d)||!allowed(d,key))return;if(s.intent&&!s.flight){s.error='Check the original pin save before changing it.';changed();return;}
  s.desired.set(key,!pinned(key));s.error='';changed();if(!s.flight)void flush();
 }
 return {pinned,toggle,retry:()=>flush(true),get busy(){return enter().flight},get error(){return enter().error},get retryable(){return Boolean(enter().intent&&!enter().flight)},adoptPending(input){const s=enter();if(!s.intent&&input?.op==='preferences'){s.intent=input;s.error='A previous pin save needs to be checked.';save?.(s.identity,input);}},get identity(){return enter().identity}};
}
