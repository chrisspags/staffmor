const clone=v=>structuredClone(v);
const ids=v=>Array.isArray(v)&&v.length<=100&&v.every(x=>typeof x==='string'&&x.length>0)&&new Set(v).size===v.length;
const revision=v=>Number.isSafeInteger(v)&&v>=0;
const same=(a,b)=>JSON.stringify(a.toSorted())===JSON.stringify(b.toSorted());
const refusal=new Map([[403,'NOT_ALLOWED'],[409,'ASSIGNMENT_CONFLICT'],[422,'INVALID_INPUT']]);
export function delegationOptions(org,seatId){
 const seats=(org?.seats||[]).filter(s=>s.enabled===true),seat=seats.find(s=>s.id===seatId);
 const rooms=(org?.channels||[]).filter(c=>c.kind==='room'&&seat&&
  (!seat.sharedOnly||!c.private&&!c.conversation)&&(!c.private||c.seatIds?.includes(seat.id)));
 return {seats,rooms};
}
export function checkedDelegation(value,orgId){
 const g=value?.coordinator;
 if(value?.orgId!==orgId||!revision(g?.revision)||(g.seatId!==null&&typeof g.seatId!=='string')||!ids(g.channelIds)||!ids(g.targetSeatIds))return null;
 return clone(g);
}
export function createDelegationIntent({orgId,active,load,save,keep,key,journal=null,changed=()=>{}}){
 let current=null,draft={seatId:'',channelIds:[],targetSeatIds:[]},review=null,pending=null,phase='closed',message='',busy=false,ticket=0;
 const valid=p=>p&&typeof p.clientId==='string'&&revision(p.expectedRevision)&&typeof p.seatId==='string'&&p.seatId.length>0&&ids(p.channelIds)&&p.channelIds.length&&ids(p.targetSeatIds)&&p.targetSeatIds.length&&p.sourceReceiptRef==='owner-window-delegation:'+p.clientId;
 if(journal?.version===1&&valid(journal.request)&&journal.attempted===true){pending=clone(journal);draft=clone(pending.request);phase='held';message='The original grant is not confirmed. Check that same save before making another change.';}
 else if(journal){phase='blocked';message='The saved grant could not be verified. No new grant will be sent from this record.';}
 const state=()=>({current:clone(current),draft:clone(draft),review:clone(review),pending:clone(pending),phase,message,busy});
 const emit=()=>{if(active())changed(state());};
 async function refresh(){
  if(!active()||busy||phase==='blocked')return;
  const n=++ticket;busy=true;if(!pending&&!review)phase='loading';message='Checking coordinator access…';emit();
  try{const g=checkedDelegation(await load(),orgId);if(!active()||n!==ticket)return;if(!g)throw new Error('Owner coordinator access could not be verified.');
   current=g;if(!pending&&!review){draft={seatId:g.seatId||'',channelIds:g.channelIds,targetSeatIds:g.targetSeatIds};phase='editing';message='Choose one coordinator and the rooms and agents they may coordinate.';}
  }catch(e){if(active()&&n===ticket){message=e.message;phase=pending?'held':'failed';}}
  finally{busy=false;emit();}
 }
 function edit(next){if(!active()||busy||pending||!current||phase==='blocked')return;draft={seatId:next.seatId,channelIds:[...next.channelIds],targetSeatIds:[...next.targetSeatIds]};review=null;phase='editing';emit();}
 function prepare(org){
  if(!active()||busy||pending||!current)return false;
  const options=delegationOptions(org,draft.seatId);
  if(!options.seats.some(s=>s.id===draft.seatId)||!ids(draft.channelIds)||!draft.channelIds.length||draft.channelIds.some(id=>!options.rooms.some(r=>r.id===id))||!ids(draft.targetSeatIds)||!draft.targetSeatIds.length||draft.targetSeatIds.some(id=>!options.seats.some(s=>s.id===id))){message='Choose an enabled coordinator, at least one available room and at least one target agent.';emit();return false;}
  const clientId=key();review={clientId,expectedRevision:current.revision,seatId:draft.seatId,channelIds:[...draft.channelIds],targetSeatIds:[...draft.targetSeatIds],sourceReceiptRef:'owner-window-delegation:'+clientId};phase='review';message='Review this exact access before saving.';emit();return true;
 }
 async function send(){
  if(!active()||busy||!pending)return;
  const first=!pending.attempted,request=clone(pending.request);
  pending.attempted=true;
  if(keep(clone(pending))!==true){phase='held';message='This grant could not be kept safely. Nothing was sent; keep this window open.';emit();return;}
  busy=true;phase='saving';message='Saving this reviewed grant…';emit();
  try{const r=await save(request);
   if(!revision(r?.revision)||r.revision!==request.expectedRevision+1||r.seatId!==request.seatId||!ids(r.channelIds)||!same(r.channelIds,request.channelIds)||!ids(r.targetSeatIds)||!same(r.targetSeatIds,request.targetSeatIds)||r.executionEnabled!==false)throw new Error('The original grant result could not be confirmed.');
   current={revision:r.revision,seatId:r.seatId,channelIds:r.channelIds,targetSeatIds:r.targetSeatIds};pending=null;review=null;keep(null);phase='saved';message='Coordinator access saved. The resource safety guard is unchanged.';
  }catch(e){
   const definitive=first&&typeof e.message==='string'&&e.message.trim()&&refusal.has(e.status)&&refusal.get(e.status)===e.code;
   if(definitive){pending=null;review=null;keep(null);phase='failed';message=e.message+' Refresh access before reviewing another change.';current=null;}
   else{phase='held';message='The original grant is not confirmed. Check that same save; no new grant has been created.';}
  }finally{busy=false;emit();}
 }
 async function confirm(){if(!active()||busy||pending||!review)return;pending={version:1,request:clone(review),attempted:false};await send();}
 function back(){if(active()&&!busy&&!pending){review=null;phase='editing';emit();}}
 return {state,refresh,edit,prepare,confirm,retry:send,back};
}

export function renderDelegation({h,intent,org}){
 const s=intent.state(),options=delegationOptions(org,s.draft.seatId),disabled=s.busy||Boolean(s.pending),name=id=>org.seats.find(x=>x.id===id)?.name||id,room=id=>org.channels.find(x=>x.id===id)?.name||id;
 const change=(kind,id,checked)=>intent.edit({...s.draft,[kind]:checked?[...s.draft[kind],id]:s.draft[kind].filter(x=>x!==id)});
 const checklist=(kind,rows,label)=>h('fieldset',null,h('legend',null,label),h('div',{class:'btn-row'},rows.map(r=>h('label',{class:'btn quiet'},
  h('input',{type:'checkbox',name:kind,value:r.id,checked:s.draft[kind].includes(r.id),disabled,onchange:e=>change(kind,r.id,e.target.checked)}),r.name))));
 return h('section',{class:'panel coordinator-delegation','aria-labelledby':'coordinator-delegation-head'},
  h('h2',{id:'coordinator-delegation-head'},'Coordinator access'),
  s.phase==='closed'?h('button',{class:'btn',type:'button',onclick:()=>intent.refresh()},'Choose coordinator access'):[
   h('p',{role:'status',class:'hint'},s.message),
   s.current&&!s.review&&!s.pending?h('form',{class:'delegation-form',onsubmit:e=>{e.preventDefault();intent.prepare(org);}},
    h('label',null,'Coordinator ',h('select',{name:'coordinator',required:true,value:s.draft.seatId,disabled,onchange:e=>intent.edit({seatId:e.target.value,channelIds:[],targetSeatIds:s.draft.targetSeatIds})},
     h('option',{value:''},'Choose one agent'),options.seats.map(x=>h('option',{value:x.id},x.name)))),
    checklist('channelIds',options.rooms,'Allowed rooms'),checklist('targetSeatIds',options.seats,'Target agents'),
    h('button',{class:'btn primary',type:'submit',disabled},'Review access')):null,
   s.review||s.pending?(()=>{const p=s.pending?.request||s.review;return h('div',{'data-delegation-review':p.clientId},
    h('p',null,h('strong',null,'Coordinator: '),name(p.seatId)),h('p',null,'Rooms: '+p.channelIds.map(room).join(', ')),h('p',null,'Target agents: '+p.targetSeatIds.map(name).join(', ')),
    h('details',null,h('summary',null,'Grant details'),h('p',null,'Current revision: '+p.expectedRevision),h('p',null,'Coordinator ID: '+p.seatId),h('p',null,'Room IDs: '+p.channelIds.join(', ')),h('p',null,'Target IDs: '+p.targetSeatIds.join(', ')),h('p',null,'Original owner action: '+p.sourceReceiptRef)),
    s.pending?h('button',{class:'btn',type:'button',disabled:s.busy,onclick:()=>intent.retry()},'Check the same save'):[h('button',{class:'btn primary',type:'button',onclick:()=>intent.confirm()},'Save coordinator access'),h('button',{class:'btn quiet',type:'button',onclick:()=>intent.back()},'Edit scope')]);})():null,
   !s.pending&&!s.review?h('button',{class:'btn quiet',type:'button',disabled:s.busy,onclick:()=>intent.refresh()},'Refresh access'):null]);
}
