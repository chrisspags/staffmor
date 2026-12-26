import {deliveryUncertaintyLabel} from './delivery-uncertainty.mjs';
export function createTeamWork({request,changed=()=>{}}){
 let org=null,data=null,error=null,flight=null,again=false,seq=0;
 // Only completed reads started for this exact revision can satisfy a nearby
 // fallback poll. Manual refresh, queued updates and retries always read.
 let confirmed = null;
 function recent(id, revision) {
  const age = confirmed ? Date.now() - confirmed.at : Infinity;
  return !!(revision && org === id && confirmed?.revision === revision && age >= 0 && age < 1000);
 }
 async function read(id, revision){if(id!==org){org=id;data=null;error=null;seq++;}if(flight){again=true;return flight;}
  confirmed = null;
  const at = Date.now();
  const ticket=seq;flight=(async()=>{try{const next=await request('GET','/api/orgs/'+encodeURIComponent(id)+'/team-holds');if(ticket===seq&&org===id){data=next;error=null;if(revision)confirmed={revision,at};}}
   catch(e){if(ticket===seq){data=null;error=e.message||'Team status unavailable';}}
   finally{flight=null;if(ticket===seq)changed();if(again){again=false;void read(org);}}})();return flight;
 }
 return {open(id){if(org!==id||!data&&!error&&!flight)void read(id);},event(id,revision){return read(id,revision);},recent,get(){return{org,data,error};}};
}
const clock=at=>at&&Number.isFinite(Date.parse(at))?new Date(at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):null;
const elapsedShort=at=>{
 const ms=at?Date.now()-Date.parse(at):NaN;
 if(!Number.isFinite(ms)||ms<0)return null;
 const min=Math.floor(ms/60000);
 if(min<1)return 'now';
 if(min<60)return min+'m';
 const hr=Math.floor(min/60),rem=min%60;
 return rem?hr+'h '+rem+'m':hr+'h';
};
export function teamRow(row,reply,{needsYou=false}={}){
 const s=reply?.agents?.find(s=>s.seatId===row.id);
 const state=needsYou||s?.state==='needs-you'?'you':s?.state==='working'?'working':s?.state==='assigned'?'assigned':s?.state==='recent'?'recent':s?.state==='free'?'free':'unknown';
 const summary=state==='working'||state==='you'?(s?.workSummary||s?.doing||null):null;
 const dur=state==='working'?elapsedShort(s?.startedAt):null;
 const workingLabel=dur?('Working · '+dur):'Working';
 return {...row,state,work:{task:null,summary,startedAt:s?.startedAt||null,deliveryUnconfirmed:false,since:null,status:state==='you'?'Needs you':state==='assigned'?'Assigned · not picked up yet':state==='recent'?('Last active'+(s?.latestAt?' · '+clock(s.latestAt):'')):state==='free'?(s?.doing||'Ready'):state==='working'?workingLabel:s?.observation?.stale?'Stale · status unverified':s?.doing||'',lastReportAt:s?.lastReportAt||null}};
}
export function holdLines(reply){return ['mini-heavy-cpu','mini-browser'].map(id=>{const r=reply?.resources?.find(x=>x.id===id),name=id==='mini-heavy-cpu'?'Mini heavy runs':'Mini browser',holder=reply?.agents?.find(s=>s.seatId===r?.holderSeatId)?.name;
 if(!r||!['recorded-hold','stale'].includes(r.state))return null;
 return {id,name,text:(holder||'Recorded holder')+(clock(r.since)?' since '+clock(r.since):'')+(r.state==='stale'?' · stale':'')+(r.waiters?.length?' · '+r.waiters.length+' waiting':'')};}).filter(Boolean);}
export function teamSummary(rows){const unique=[...new Map(rows.map(r=>[r.id,r])).values()];return '';}
export const assignmentStamp=(channel,d)=>JSON.stringify([channel.id,d.clientId,d.text,d.target,d.replyTo||null]);
export function assignmentHint(h,{match,ownerName,targetName,onAdd,onAnyway,blocked=false}){
 return h('div',{class:'team-assign-hint',role:'status'},h('p',null,h('strong',null,ownerName+' already has this: '),'“'+match.title+'”, '+(match.running===true?'working':match.claimed?'held · current turn unverified':'assigned, not picked up')+(clock(match.since)?' since '+clock(match.since):'')+'.'),h('div',{class:'team-assign-actions'},h('button',{type:'button',class:'btn primary',disabled:blocked,onclick:onAdd},'Add to '+ownerName+"’s task"),h('button',{type:'button',class:'btn',onclick:onAnyway},'Give it to '+targetName+' anyway')),blocked&&h('p',null,'Keep this assignment as written, or remove attachments and selected recipients/skills before adding its text to the existing task.'));
}

export function captureTeamScroll(root,scope){
 return {scope,rows:[...root.querySelectorAll('.of-rail')].filter(e=>e.id&&e.__teamWorkScope===scope).map(e=>({id:e.id,top:e.scrollTop,left:e.scrollLeft}))};
}
export function restoreTeamScroll(root,mark,scope){
 for(const e of root.querySelectorAll('.of-rail'))e.__teamWorkScope=scope;
 if(!mark||mark.scope!==scope)return;
 for(const row of mark.rows){const e=root.getElementById(row.id);if(!e||!e.classList.contains('of-rail'))continue;e.scrollTop=row.top;e.scrollLeft=row.left;}
}
