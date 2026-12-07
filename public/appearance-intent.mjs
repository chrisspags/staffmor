export function createAppearanceIntent({initial,journal=null,presets,key,save,load,keep=()=>true,changed=()=>{}}) {
 const clone=v=>structuredClone(v);
 let confirmed=clone(initial),generation=0,latest=null,active=null,phase='idle',message='',running=false;
 const valid=i=>i&&Number.isSafeInteger(i.generation)&&typeof i.clientId==='string'&&Object.hasOwn(presets,i.preset);
 if(journal?.version===1&&valid(journal.latest)){
  generation=journal.latest.generation;latest=clone(journal.latest);
  if(valid(journal.active)&&Number.isSafeInteger(journal.active.baseRevision))active=clone(journal.active);
  phase=active?'held':'failed';message='This color choice is not confirmed. Try again to finish the original save.';
 }
 function snapshot(){return{confirmed:clone(confirmed),value:latest?{...clone(confirmed),...presets[latest.preset],preset:latest.preset}:clone(confirmed),phase,message,pending:Boolean(latest||active),active:active?clone(active):null,latest:latest?clone(latest):null};}
 function record(){return latest||active?{version:1,latest:clone(latest||active),active:active?clone(active):null}:null;}
 function emit(){const stored=keep(record());changed(snapshot());return stored!==false;}
 function observe(value){if(value&&Number.isSafeInteger(value.revision)&&value.revision>=confirmed.revision)confirmed=clone(value);changed(snapshot());}
 async function run(recover=false){
  if(running||phase==='held'&&!recover||!latest&&!active)return;
  running=true;
  if(!active)active={...clone(latest),baseRevision:confirmed.revision};
  phase='saving';message='Saving office colors…';
  if(!emit()){phase='held';message='This color choice could not be kept safely. Your office colors are not confirmed.';running=false;changed(snapshot());return;}
  const request=clone(active);
  try{
   const out=await save({clientId:request.clientId,baseRevision:request.baseRevision,preset:request.preset});
   if(!out?.appearance||!Number.isSafeInteger(out.appearance.revision))throw new Error('The appearance result could not be confirmed.');
   if(out.appearance.revision>=confirmed.revision)confirmed=clone(out.appearance);
   active=null;
   if(latest?.generation===request.generation){
    const matches=confirmed.preset===request.preset&&['frame','accent','highlight'].every(k=>confirmed[k]?.toUpperCase()===presets[request.preset][k].toUpperCase());
    if(matches){latest=null;phase='saved';message='Office colors saved.';}
    else{phase='failed';message='The original save completed, but office colors changed afterward. Your preview is kept; try again to apply it to the current office.';}
   }else{phase='saving';message='Saving your latest color choice…';}
   emit();
  }catch(error){
   const definitive=Number.isInteger(error.status)&&error.status>=400&&error.status<500;
   if(definitive){
    if(error.code==='APPEARANCE_CHANGED'){
     try{const value=await load();if(value?.revision>=confirmed.revision)confirmed=clone(value);}catch{}
    }
    active=null;
    if(latest?.generation!==request.generation&&error.status!==403){phase='saving';message='Saving your latest color choice…';}
    else{phase='failed';message=error.code==='APPEARANCE_CHANGED'?'Office colors changed in another window. Your preview is kept; try again against the current office colors.':'Office colors couldn’t be saved. Your preview is only in this window.';}
   }else{phase='held';message='The original save could not be confirmed. Your preview is only in this window; try again to check that same save.';}
   emit();
  }finally{
   running=false;
   if(latest&&!active&&phase==='saving')void run();
  }
 }
 function choose(preset){
  if(!Object.hasOwn(presets,preset))return;
  latest={generation:++generation,preset,clientId:key()};
  if(!active){phase='saving';message='Saving office colors…';}
  emit();void run();
 }
 function retry(){if(running)return;if(!active&&latest)latest={...latest,clientId:key()};phase='saving';void run(true);}
 return{snapshot,observe,choose,retry};
}
