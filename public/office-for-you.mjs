const MACHINE_BOOKING=/^\s*(?:@[A-Za-z][\w.-]*[\s,]+)*CPU\s+(?:CLAIM|RELEASE)\s+[A-Za-z][A-Za-z.-]*(?:\d+)?\s*:\s*\S/i;
export const machineBooking=m=>Boolean(m&&m.kind==='message'&&(m.authorKind==='agent'||m.author==='assistant')&&typeof m.text==='string'&&!/[\r\n]/.test(m.text)&&MACHINE_BOOKING.test(m.text));
const WORTH_A_LOOK=8;
const ownBy=memberId=>m=>Boolean(memberId&&m.memberId===memberId);
const ANSWER_MS=3*60*60*1000,ANSWERS_KEPT=3;
export const waitsOnHim=i=>Boolean(i)&&!i.archived&&!i.taskControl?.archived&&!(typeof i.answer?.text==='string'&&i.answer.text)&&(!i.blocker?.decision||i.blocker.canRecordAction===true);
export function forYou({messages,rows,memberId,name,channelId=null,now=Date.now(),own=ownBy(memberId)}){
 const list=(messages||[]).filter(m=>!machineBooking(m)),byId=new Map(list.map(m=>[m.id,m]));
 const waiting=new Set();for(const i of rows?.needsOwner||[])if(waitsOnHim(i)&&(channelId==null||i.channelId===channelId))waiting.add(i.request?.id||i.id);
 const first=String(name||'').trim().split(/\s+/)[0],named=first?new RegExp('(^|[^\\w@])@'+first.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\w-])','i'):null;
 const thread=m=>m.replyTo||m.id,replies=new Map();
 for(const m of list)if(m.replyTo)replies.set(m.replyTo,(replies.get(m.replyTo)||0)+1);
 const toMe=m=>!own(m)&&m.kind==='message'&&(m.replyToMine===true||m.namesMe===true||Boolean(named&&named.test(m.text||''))||Boolean(m.replyTo&&byId.has(m.replyTo)&&own(byId.get(m.replyTo))));
 const needs=new Set(),sent=new Set(),said=[],other=[];
 const age=m=>now-Date.parse(m.at||m.createdAt||'');
 for(const m of list){
  if(waiting.has(m.id)){needs.add(m.id);continue;}
  if(own(m))continue;
  if(m.kind==='note')continue;
  if(toMe(m)){said.push(m);continue;}
  if(m.kind==='report'||(!m.replyTo&&m.kind==='message'&&(replies.get(m.id)||0)>=2))other.push(m);
 }
 const newest=(a,b)=>(b.seq||0)-(a.seq||0);
 const lastOwn=new Map();for(const m of list)if(own(m))lastOwn.set(thread(m),Math.max(lastOwn.get(thread(m))||0,m.seq||0));
 const answered=new Map();
 for(const m of list){
  if(own(m)||m.kind==='note'||!m.replyTo||!byId.has(m.replyTo)||!own(byId.get(m.replyTo)))continue;
  if(!(age(m)<ANSWER_MS)||(lastOwn.get(m.replyTo)||0)>(m.seq||0))continue;
  if(!answered.has(m.replyTo))answered.set(m.replyTo,[]);answered.get(m.replyTo).push(m);
 }
 const answers=new Set();
 for(const [,replies] of [...answered].sort((a,b)=>Math.max(...b[1].map(m=>m.seq||0))-Math.max(...a[1].map(m=>m.seq||0))).slice(0,ANSWERS_KEPT))for(const m of replies)answers.add(m.id);
 const look=new Set([...said.sort(newest),...other.sort(newest)].slice(0,WORTH_A_LOOK).map(m=>m.id));
 let outside=0;for(const id of waiting)if(!byId.has(id))outside++;
 return {needs,look,sent,outside,answers};
}
export function rowAbout(m,{messages,root,answered=null,memberId,own=ownBy(memberId),taskTitle=()=>'',nameOf=()=>''}){
 if(!m?.replyTo)return null;
 root=root||(messages||[]).find(x=>x.id===m.replyTo)||null;
 const clip=(t,n)=>{const s=String(t||'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s;};
 if(m.taskId||(root&&(root.kind==='assignment'||root.kind==='handoff'))){
  const title=clip(taskTitle(m.taskId||m.replyTo)||(root?String(root.text||'').split('\n')[0]:''),72),to=own(m)?(m.recipients||[]).map(r=>r?.name).filter(Boolean):[];
  return (to.length?'To '+to.join(', ')+', on ':'On ')+(title?'task: '+title:'a task');
 }
 const target=answered||root;
 if(!target)return 'In a thread';
 const said=clip(target.text,72);
 return (own(target)?(own(m)?'On your message':'Replying to you'):'Replying to '+(nameOf(target)||'a message'))+(said?': “'+said+'”':'');
}
