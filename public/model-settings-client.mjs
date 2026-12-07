const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
export function checkedModelSettings(v){
 if(!plain(v)||v.version!==1||!/^org_[a-z2-7]{20}$/.test(v.orgId||'')||!/^[a-f0-9]{64}$/.test(v.revision||'')||!plain(v.registry)||v.registry.format!=='staffmor.model-recommendations.v1'||!/^[a-f0-9]{64}$/.test(v.registry.contentHash||'')||typeof v.registry.revision!=='string'||!Array.isArray(v.registry.entries)||v.registry.entries.length!==2||!Array.isArray(v.office)||v.office.length!==2||!Array.isArray(v.seats)||v.seats.length>200||v.applicationAvailable!==false)throw Error('Current model preferences could not be verified.');
 for(const row of [...v.office,...v.seats]){
  if(!plain(row)||!plain(row.target)||!['office','seat'].includes(row.target.kind)||!['codex','claude-code'].includes(row.target.providerRoute)||row.target.kind==='seat'&&!/^seat_[a-z2-7]{20}$/.test(row.target.seatId||'')||!Number.isSafeInteger(row.revision)||row.revision<0||!plain(row.choice)||!['preserved-current','inherit-office','follow-recommended','pinned-custom'].includes(row.choice.mode)||row.effective!==null||row.application!=='pending')throw Error('The requested model scope could not be verified.');
 }
 return structuredClone(v);
}
export function createModelSettingsClient({scope,organization,allowed,read,save,changed,storage=null,newKey=()=>crypto.randomUUID()}){
 let identity=null,generation=0,value=null,busy=false,error='',notice='',pending=null,loaded=false;
 if(!storage){try{storage=globalThis.sessionStorage;}catch{}}
 const key=()=>identity&&'staffmor.model-choice:'+identity;
 function persist(){try{if(pending){storage.setItem(key(),JSON.stringify(pending));return JSON.parse(storage.getItem(key())||'null')?.clientId===pending.clientId;}storage.removeItem(key());return true;}catch{return false;}}
 function sync(){const s=scope();if(s===identity)return;identity=s;++generation;value=null;busy=false;error=notice='';pending=null;loaded=false;if(s){try{const p=JSON.parse(storage.getItem(key())||'null');if(p&&typeof p.clientId==='string'&&/^[a-f0-9]{64}$/.test(p.expectedRevision||'')&&plain(p.target)&&plain(p.choice))pending=p;}catch{}}}
 function current(s,g){return identity===s&&scope()===s&&generation===g&&allowed();}
 async function refresh(){sync();if(!identity||!allowed()||busy)return;const s=identity,g=generation;busy=true;error='';changed();try{const v=checkedModelSettings(await read());if(v.orgId!==organization())throw Error("This model preference belongs to another office.");if(!current(s,g))return;value=v;loaded=true;}catch(e){if(!current(s,g))return;error=e.message;}finally{if(identity===s&&generation===g){busy=false;changed();}}}
 async function commit(target,choice){sync();if(!identity||!allowed()||busy||!value)return;const s=identity,g=generation;
  if(!pending){pending={clientId:newKey(),expectedRevision:value.revision,target:structuredClone(target),choice:structuredClone(choice)};if(!persist()){pending=null;error='This window cannot retain the original save. No preference was sent.';changed();return;}}
  else if(JSON.stringify(pending.target)!==JSON.stringify(target)||JSON.stringify(pending.choice)!==JSON.stringify(choice)){error='Check the original save before choosing another setting.';changed();return;}
  busy=true;error=notice='';changed();try{
   const r=await save(structuredClone(pending));if(!current(s,g))return;
   if(r?.accepted?.version!==1||r.accepted.providerAction!==false||r.accepted.effective!==null||r.accepted.application!=='pending'||JSON.stringify(r.accepted.target)!==JSON.stringify(pending.target)||JSON.stringify(r.accepted.choice)!==JSON.stringify(pending.choice))throw Error('The original model preference receipt could not be verified.');
   const next=checkedModelSettings(r.current);if(next.orgId!==organization())throw Error("This model preference belongs to another office.");value=next;pending=null;persist();loaded=true;notice='Requested preference saved. Current agent models have not changed.';
  }catch(e){if(!current(s,g))return;if(['MODEL_SETTINGS_CHANGED','MODEL_COMMAND_CONFLICT','INVALID_INPUT','INVALID_MODEL_CHOICE','INVALID_MODEL_TARGET','INVALID_MODEL_REVISION'].includes(e.code)){pending=null;persist();error=e.message+' Read current settings before another save.';}else error=e.message+' The original save is unconfirmed; check that same save.';}
  finally{if(identity===s&&generation===g){busy=false;changed();}}
 }
 return {sync,refresh,commit,retry(){sync();if(pending)return commit(pending.target,pending.choice);return refresh();},view(){sync();return{identity,value,busy,error,notice,pending:pending?structuredClone(pending):null,loaded,available:Boolean(identity&&allowed())};}};
}
