import {createHash} from 'node:crypto';
import {newId,isId} from './ids.mjs';
import {InputError,obj,str,clientId as checkClientId} from './validate.mjs';
import {requestTaskStop,approveTaskResume,readTaskStop} from './task-execution-stop.mjs';
import {taskControlView} from './task-controls.mjs';
import {turnScope} from './task-ends.mjs';
export const TASK_PLANS_SQL=`CREATE TABLE IF NOT EXISTS task_plans (
 task_id TEXT PRIMARY KEY REFERENCES messages(id), title TEXT NOT NULL, done_line TEXT NOT NULL, steps TEXT NOT NULL,
 planned_by TEXT, planned_at TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, source_message_id TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS task_plan_marks (
 task_id TEXT PRIMARY KEY REFERENCES messages(id), unplanned_at TEXT, unplanned_seat TEXT, asked_at TEXT, asked_message_id TEXT,
 continued_at TEXT, continue_count INTEGER NOT NULL DEFAULT 0, continue_message_id TEXT, continued_rev INTEGER, idle_continues INTEGER NOT NULL DEFAULT 0,
 paused_at TEXT, paused_by TEXT, paused_message_id TEXT, resumed_at TEXT, resumed_message_id TEXT, corrected_at TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS task_plan_folds (
 task_id TEXT PRIMARY KEY REFERENCES messages(id), under_task_id TEXT, folded_at TEXT NOT NULL, restored_at TEXT, reason TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS task_standing (task_id TEXT PRIMARY KEY REFERENCES messages(id), standing INTEGER NOT NULL DEFAULT 0, set_by TEXT, set_at TEXT);
CREATE TABLE IF NOT EXISTS seat_doing (seat_id TEXT PRIMARY KEY, text TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS task_plan_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS task_pause_turns (
 task_id TEXT NOT NULL, seat_id TEXT NOT NULL, provider TEXT, session_id TEXT, turn_id TEXT, at TEXT NOT NULL, ended_at TEXT, ended_by TEXT, PRIMARY KEY (task_id, seat_id)
);`;
export const REFUSE_WORDS=title=>'Add this as a step on “'+title+'”, or ask the owner.';
export const PAUSE_WORDS=name=>'Paused by '+name+': stop and don’t start new work.';
const DONE_FALLBACK='The request is met as written.';
const DOING_FRESH_MS=12*3600e3;
const fail=(code,message,status=409)=>{throw new InputError(message,{code,status});};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const clip=(s,n)=>{s=String(s??'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s;};
const firstLine=s=>String(s||'').split(/\r?\n/).map(x=>x.replace(/^\s*#{1,6}\s*/,'').trim()).find(Boolean)||'Untitled task';
const norm=s=>String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const OPEN=['working','waiting-for-assistant','needs-owner'];

export const isHumanRoot=r=>Boolean(r)&&r.task_id==null&&r.kind==='assignment'&&r.author!=='assistant';
const plannable=r=>isHumanRoot(r)&&r.author==='owner';

export function foldAgentRoots(db,clock){
 const t=clock().toISOString();
 db.prepare("INSERT OR IGNORE INTO task_plan_meta(key,value) VALUES('since',?)").run(t);
 const rows=db.prepare(`SELECT m.id,m.channel_id,m.speaker_seat_id,m.created_at FROM messages m JOIN deliveries d ON d.message_id=m.id
  WHERE m.task_id IS NULL AND m.kind='assignment' AND m.author='assistant' AND NOT EXISTS (SELECT 1 FROM task_plan_folds f WHERE f.task_id=m.id)`).all();
 const held=db.prepare(`SELECT DISTINCT coalesce(s.task_id,s.id) AS root FROM messages s JOIN deliveries d ON d.message_id=s.id JOIN messages r ON r.id=coalesce(s.task_id,s.id)
  WHERE s.assignee_id=? AND s.channel_id=? AND s.created_at<=? AND (d.state IN ('working','waiting-for-assistant','needs-owner') OR d.updated_at>=?)
  AND r.task_id IS NULL AND r.kind='assignment' AND r.author<>'assistant' LIMIT 2`);
 const put=db.prepare('INSERT OR IGNORE INTO task_plan_folds(task_id,under_task_id,folded_at,reason) VALUES(?,?,?,?)');
 let n=0,under=0;
 db.exec('BEGIN');
 try{for(const r of rows){
  const h=r.speaker_seat_id?held.all(r.speaker_seat_id,r.channel_id,r.created_at,r.created_at):[];
  const u=h.length===1?h[0].root:null;
  n+=put.run(r.id,u,t,u?'agent-started; its agent held this one person’s task':'agent-started; no plain link to a person’s task').changes;if(u)under++;
 }db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
 if(n)console.error('[staffmor] task plans: '+n+' agent-started task'+(n===1?'':'s')+' kept as agent notes ('+under+' under a person’s task); Restore in History › Agent notes puts them back');
 return n;
}
export function foldedRoots(db){
 try{return new Set(db.prepare('SELECT task_id FROM task_plan_folds WHERE restored_at IS NULL').all().map(r=>r.task_id));}catch{return new Set();}
}

const lineOf=l=>l.replace(/^\s*(?:[-*>+]\s+)+/,'').replace(/\*\*|__|`/g,'').trim();
function stepFrom(s){
 const parts=s.split(/\s+[·|]\s+|\s+—\s+(?=(?:owner|done)\s*:)/i).map(x=>x.trim()).filter(Boolean);
 const out={text:clip(parts[0]||'',200),owner:'',done:''};
 for(const p of parts.slice(1)){const d=/^done(?:\s+when)?\s*:\s*(.*)$/i.exec(p);if(d){out.done=clip(d[1],200);continue;}if(!out.owner)out.owner=clip(p.replace(/^owner\s*:\s*/i,''),60);}
 return out.text?out:null;
}
export function parsePlan(text){
 const lines=String(text||'').split(/\r?\n/).map(lineOf),i=lines.findIndex(l=>/^plan\s*:/i.test(l));
 if(i<0)return null;
 const title=clip(lines[i].replace(/^plan\s*:\s*/i,''),120);if(!title)return null;
 let doneLine='',steps=[],started=false;
 for(const l of lines.slice(i+1)){
  let m;
  if(!doneLine&&(m=/^done(?:\s+when)?\s*:\s*(.+)$/i.exec(l))){doneLine=clip(m[1],200);continue;}
  if((m=/^(?:step\s*)?(\d{1,2})\s*[.):]\s+(.+)$/i.exec(l))){const s=stepFrom(m[2]);if(s)steps.push(s);started=true;if(steps.length>=20)break;continue;}
  if(started&&l)break;
 }
 return steps.length?{title,doneLine:doneLine||DONE_FALLBACK,steps}:null;
}
export function parseUpdates(text){
 const out=[];
 for(const l of String(text||'').split(/\r?\n/).map(lineOf)){
  let m;
  if((m=/^step\s+(\d{1,2})\s+(?:is\s+)?(?:done|finished|completed?)\b\s*[:.\-–—]?\s*(.*)$/i.exec(l)))out.push({op:'done',n:Number(m[1]),note:clip(m[2],200)||null});
  else if((m=/^add(?:ed)?\s+step\s*:\s*(.+)$/i.exec(l))){const s=stepFrom(m[1]);if(s)out.push({op:'add',...s});}
  else if((m=/^(?:(?:now\s+)?on|starting|working\s+on)\s+step\s+(\d{1,2})\b\s*[:.\-–—]?\s*(.*)$/i.exec(l))||(m=/^step\s+(\d{1,2})\s+(?:is\s+)?(?:started|underway|in\s+progress)\b\s*[:.\-–—]?\s*(.*)$/i.exec(l)))out.push({op:'on',n:Number(m[1]),note:clip(m[2],200)||null});
  if(out.length>=40)break;
 }
 return out;
}
function resolveOwner(store,root,planner,said){
 const w=String(said||'').replace(/^@/,'').trim(),k=w.toLowerCase();
 const me=()=>planner==='staffmor'?{kind:'staffmor',name:'Staffmor'}:{kind:'seat',seatId:planner,name:store.seat(planner)?.name||'Agent'};
 if(!k||['me','i','myself','self'].includes(k))return me();
 if(k==='staffmor')return {kind:'staffmor',name:'Staffmor'};
 const person=root.member_id?store.member?.(root.member_id):null,starter=person||store.ownerMember();
 if(['you','owner','the owner','person','the person','human','user','the user'].includes(k))return {kind:'person',memberId:starter.id,name:starter.name};
 const seat=store.db.prepare('SELECT id,name FROM seats WHERE lower(name)=? LIMIT 1').get(k);if(seat)return {kind:'seat',seatId:seat.id,name:seat.name};
 const m=store.db.prepare("SELECT id,name FROM members WHERE lower(name)=? AND state='active' LIMIT 1").get(k);if(m)return {kind:'person',memberId:m.id,name:m.name};
 return me();
}
export function isStandingTask(store,rootId){try{return Boolean(store.db.prepare('SELECT standing FROM task_standing WHERE task_id=?').get(rootId)?.standing);}catch{return false;}}
const planRow=(db,id)=>db.prepare('SELECT * FROM task_plans WHERE task_id=?').get(id);
const marksRow=(db,id)=>db.prepare('SELECT * FROM task_plan_marks WHERE task_id=?').get(id);
function mark(store,id,cols,t){
 const keys=Object.keys(cols);
 store.db.prepare(`INSERT INTO task_plan_marks(task_id,${keys.join(',')},updated_at) VALUES(?,${keys.map(()=>'?').join(',')},?)
  ON CONFLICT(task_id) DO UPDATE SET ${keys.map(k=>k+'=excluded.'+k).join(',')},updated_at=excluded.updated_at`).run(id,...keys.map(k=>cols[k]),t);
}
const stepsOf=row=>{try{const s=JSON.parse(row?.steps||'[]');return Array.isArray(s)?s:[];}catch{return [];}};
function mayPlan(store,root,planner){
 if(!planner)return false;const staff=planner==='staffmor',arg=staff?[]:[planner];
 return Boolean(store.db.prepare(`SELECT 1 FROM messages m JOIN deliveries d ON d.message_id=m.id WHERE (m.id=? OR m.task_id=?) AND ${staff?'m.to_staffmor=1':'m.assignee_id=?'} LIMIT 1`).get(root.id,root.id,...arg)
  ||store.db.prepare(`SELECT 1 FROM notices n JOIN messages m ON m.id=n.message_id WHERE (m.id=? OR m.task_id=?) AND ${staff?'n.to_staffmor=1':'n.seat_id=?'} LIMIT 1`).get(root.id,root.id,...arg));
}
export function recordPlanWords(store,{rootId,seatId,text,messageId,t}){
 if(!isId('msg',rootId))return null;
 const root=store.messageRow(rootId);if(!plannable(root)||!mayPlan(store,root,seatId))return null;
 const plan=parsePlan(text),ups=parseUpdates(text);if(!plan&&!ups.length)return null;
 const old=planRow(store.db,rootId);if(!plan&&!old)return null;
 let steps=stepsOf(old),title=old?.title,doneLine=old?.done_line,changed=false;
 if(plan){
  const prev=new Map(steps.map(s=>[norm(s.text),s]));
  steps=plan.steps.map((s,i)=>{const p=prev.get(norm(s.text));return {n:i+1,text:s.text,owner:resolveOwner(store,root,seatId,s.owner),done:s.done||'',state:p?.state==='done'?'done':'open',doneAt:p?.doneAt||null,note:p?.note||null,...(p?.onAt&&p.state!=='done'?{onAt:p.onAt}:{})};});
  title=plan.title;doneLine=plan.doneLine;changed=true;
 }
 for(const u of ups){
  if(u.op==='done'){const s=steps[u.n-1];if(s&&s.state!=='done'){s.state='done';s.doneAt=t;s.note=u.note;s.onAt=null;changed=true;}}
  else if(u.op==='on'){const s=steps[u.n-1];if(s&&s.state!=='done'&&!s.onAt){for(const o of steps)if(o.onAt)o.onAt=null;s.onAt=t;if(u.note)s.onNote=u.note;changed=true;}}
  else if(steps.length<30){steps.push({n:steps.length+1,text:u.text,owner:resolveOwner(store,root,seatId,u.owner),done:u.done||'',state:'open',doneAt:null,note:null});changed=true;}
 }
 if(!changed)return null;
 store.db.prepare(`INSERT INTO task_plans(task_id,title,done_line,steps,planned_by,planned_at,revision,source_message_id,updated_at) VALUES(?,?,?,?,?,?,1,?,?)
  ON CONFLICT(task_id) DO UPDATE SET title=excluded.title,done_line=excluded.done_line,steps=excluded.steps,revision=task_plans.revision+1,source_message_id=excluded.source_message_id,updated_at=excluded.updated_at`)
  .run(rootId,title,doneLine,JSON.stringify(steps),seatId,t,messageId,t);
 if(plan)mark(store,rootId,{unplanned_at:null,unplanned_seat:null},t);
 return planRow(store.db,rootId);
}
export function noteOwnerWord(store,{rootId,t}){
 const p=planRow(store.db,rootId);if(!p)return;
 const d=store.db.prepare('SELECT state FROM deliveries WHERE message_id=?').get(rootId);
 if(d?.state==='done')mark(store,rootId,{corrected_at:t},t);
}

export const PLAN_WORDS=['You plan this: write the steps, then start step 1.',
 'Reply in this task’s thread (or put it in your working report on this task) in this form:',
 'Plan: <short title>','Done when: <one line, from the request above>',
 '1. <step> · <owner: me, Staffmor, an agent’s name, or “you” for the person> · done: <how we know>','2. …',
 'As you go, in the thread or a report: “On step 2: <what you are doing>” when you start a step, “Step 1 done: <what changed>” and “Add step: <step> · <owner> · done: <line>”.',
 'Start step 1 now unless it needs the person. Keep going until the request above is met, then report this task done with the result checked line by line against the request.'].join('\n');
const ownerWord=o=>o?.kind==='person'?o.name+' (the person)':o?.name||'you';
const stepWords=(s,total)=>'step '+s.n+' of '+total+' · '+s.text+' · '+ownerWord(s.owner)+(s.done?' (done: '+s.done+')':'');
export function currentStep(steps){return steps.find(s=>s.state!=='done'&&s.onAt)||steps.find(s=>s.state!=='done')||null;}
export function planNoticeWords(store,n){
 try{
  if(n.author==='staffmor'&&n.context&&/"taskPlan(?:Note|Ask)"|"taskPause"/.test(n.context))return '';
  const rootId=n.task_id||n.message_id,root=rootId===n.message_id?store.messageRow(n.message_id):store.messageRow(rootId);
  if(!plannable(root))return '';
  const p=planRow(store.db,rootId);
  if(!p)return rootId===n.message_id||n.kind==='handoff'?PLAN_WORDS:'';
  if(rootId!==n.message_id&&n.kind!=='handoff'&&n.author!=='owner')return '';
  const steps=stepsOf(p),cur=currentStep(steps);
  return 'Task plan: '+p.title+'. Done when: '+p.done_line+'\n'+(cur?'Current '+stepWords(cur,steps.length)+'.':isStandingTask(store,rootId)?'All '+steps.length+' steps are checked. This is standing work: report progress (type: recurring) and carry on.':'All '+steps.length+' steps are checked: if the request is met, report this task done with the result checked line by line against it; if not, add the steps still needed and carry on.')
   +(rootId!==n.message_id?'\nThe request, as the person wrote it:\n'+clip(root.text,4000):'');
 }catch{return '';}
}
export const isPauseNotice=n=>n.author==='staffmor'&&typeof n.context==='string'&&n.context.includes('"taskPause"');
export function pauseOf(n){try{return JSON.parse(n.context).taskPause||null;}catch{return null;}}

function staffmorNote(store,{root,text,context,t}){
 const id=newId('msg');
 store.db.prepare(`INSERT INTO messages(id,channel_id,author,kind,text,reply_to,task_id,created_at,context) VALUES(?,?,'staffmor','message',?,?,?,?,?)`)
  .run(id,root.channel_id,text,root.id,root.id,t,JSON.stringify(context));
 return id;
}
function holders(store,rootId){
 return store.db.prepare(`SELECT m.id,m.assignee_id,m.to_staffmor,d.state FROM deliveries d CROSS JOIN messages m ON m.id=d.message_id
  WHERE d.state IN ('working','waiting-for-assistant','needs-owner') AND d.state NOT IN ('done','failed','handed-off')
  AND (m.id=? OR m.task_id=?) ORDER BY m.seq DESC`).all(rootId,rootId);
}
const holderName=(store,h)=>!h?null:h.to_staffmor===1?'Staffmor':store.seat(h.assignee_id)?.name||'Agent';
const promptWords=root=>'The request, as the person wrote it:\n'+(root.text.length>6000?root.text.slice(0,6000)+'\n…(the rest is in the task)':root.text);

export function onTurnEnd(store,{seatId,provider=null,sessionId=null,turnId=null,noticeIds=null,at}){
 const skip=new Set();if(!seatId)return skip;
 const staff=seatId==='staffmor';
 const rows=store.db.prepare(`SELECT d.message_id AS id,d.state,coalesce(m.task_id,m.id) AS root FROM deliveries d CROSS JOIN messages m ON m.id=d.message_id
  LEFT JOIN task_execution_stops s ON s.task_id=coalesce(m.task_id,m.id) AND s.state='stop-requested'
  LEFT JOIN task_progress p ON p.task_id=coalesce(m.task_id,m.id)
  WHERE d.state IN ('working','waiting-for-assistant') AND s.task_id IS NULL AND coalesce(json_extract(p.body,'$.type'),'')<>'recurring'
  AND ${staff?'m.to_staffmor=1':'m.to_staffmor=0 AND m.assignee_id=?'} ORDER BY m.seq DESC`).all(...(staff?[]:[seatId]));
 if(!rows.length)return skip;
 const scope=turnScope(store,{seatId,provider,sessionId,turnId,noticeIds}),seen=new Set();
 const asks=store.db.prepare("SELECT 1 FROM work_blockers WHERE item_id=? AND state NOT IN ('resolved','superseded') LIMIT 1");
 const ended=store.db.prepare('SELECT closed_at FROM task_ends WHERE item_id=?');
 const lastWord=store.db.prepare("SELECT max(created_at) AS at FROM messages WHERE task_id=? AND author='assistant'");
 store.tx(()=>{for(const r of rows){
  if(seen.has(r.root))continue;
  const root=store.messageRow(r.root);if(!plannable(root))continue;
  if(asks.get(r.id)||ended.get(r.id)?.closed_at||ended.get(r.root)?.closed_at)continue;
  const p=planRow(store.db,r.root),m=marksRow(store.db,r.root);
  if(!p){
   const given=scope.given.has(r.id)||(scope.from&&root.created_at>=scope.from);
   if(!given)continue;
   if(!m?.unplanned_at||(m.asked_at&&m.asked_at>m.unplanned_at))mark(store,r.root,{unplanned_at:at,unplanned_seat:seatId},at);
   skip.add(r.id);seen.add(r.root);continue;
  }
  const steps=stepsOf(p),cur=currentStep(steps);
  if(cur?.owner?.kind==='person')continue;
  const since=m?.continued_at||'',moved=!since||p.updated_at>since||(lastWord.get(r.root)?.at||'')>since;
  if(!moved)continue;
  const idle=m?.continued_rev===p.revision?(m.idle_continues||0)+1:0;
  if(idle>=3)continue;
  const other=cur&&cur.owner?.kind==='seat'&&cur.owner.seatId!==seatId?cur.owner.name:cur?.owner?.kind==='staffmor'&&!staff?'Staffmor':null;
  const text=(cur?'Continue: '+stepWords(cur,steps.length)+'.'+(other?' This step is '+other+'’s: hand the task to '+other+', or do it yourself if you can.':'')
   :isStandingTask(store,r.root)?'All '+steps.length+' steps are checked. This is standing work: report progress (type: recurring) and carry on.'
   :'All '+steps.length+' steps are checked. If the request below is met, report this task done with the result checked line by line against it. If not, add the steps still needed (Add step: …) and carry on.')
   +'\nDone when: '+p.done_line+'\n\n'+promptWords(root);
  const noteId=staffmorNote(store,{root,text,context:{taskPlanNote:{version:1,op:'continue',taskId:r.root,step:cur?.n||null}},t:at});
  store.addNotice({messageId:noteId,seatId:staff?null:seatId,staffmor:staff,stepId:r.id,t:at});
  mark(store,r.root,{continued_at:at,continue_count:(m?.continue_count||0)+1,continue_message_id:noteId,continued_rev:p.revision,idle_continues:idle},at);
  skip.add(r.id);seen.add(r.root);
 }});
 if(skip.size)store.touch();
 return skip;
}

export function applyTaskPlans(store,input){
 obj(input,'Task plans',['memberId','clientId','op','taskId','standing'],['clientId','op']);
 checkClientId(input.clientId,'The retry key');
 if(!['pause','resume','ask-again','restore','restore-all','standing'].includes(input.op))fail('INVALID_INPUT','Choose pause, resume, ask-again, restore, restore-all or standing.',422);
 if(input.op!=='restore-all'&&!isId('msg',input.taskId))fail('INVALID_INPUT','Name the task.',422);
 const member=store.requireActiveMember(input.memberId||store.ownerMember()?.id);
 if(member.role!=='owner'&&input.op!=='standing')fail('NOT_ALLOWED','Only the owner pauses, resumes or restores tasks.',403);
 const fingerprint=hash(['task-plans',input.op,input.taskId||null,input.op==='standing'?Boolean(input.standing):null]);
 return store.tx(()=>{
  const prior=store.db.prepare('SELECT * FROM task_control_receipts WHERE member_id=? AND client_id=?').get(member.id,input.clientId);
  if(prior){if(prior.fingerprint!==fingerprint)fail('CLIENT_ID_REUSED','That retry key belongs to a different change.');return {...JSON.parse(prior.reply),replayed:true};}
  const t=store.clock().toISOString();let out;
  if(input.op==='restore-all'){
   const n=store.db.prepare('UPDATE task_plan_folds SET restored_at=? WHERE restored_at IS NULL').run(t).changes;out={op:'restore-all',restored:n};
  }else{
   const row=store.messageRow(input.taskId);
   if(!row||!store.canSee(member,row.channel_id))fail('NOT_FOUND','That task is unavailable.',404);
   const root=store.messageRow(row.task_id||row.id);
   if(input.op==='restore'){
    const n=store.db.prepare('UPDATE task_plan_folds SET restored_at=? WHERE task_id=? AND restored_at IS NULL').run(t,root.id).changes;
    out={op:'restore',taskId:root.id,restored:n};
   }else out=planOp(store,member,root,input.op,t,input.standing);
  }
  store.touch();
  const reply={format:'staffmor.task-plans-receipt',version:1,at:t,...out,replayed:false};
  store.db.prepare('INSERT INTO task_control_receipts(member_id,client_id,fingerprint,reply,at) VALUES(?,?,?,?,?)').run(member.id,input.clientId,fingerprint,JSON.stringify(reply),t);
  return reply;
 });
}
function planOp(store,member,root,op,t,standingWanted=true){
 if(op==='standing'){
  if(member.role!=='owner'&&root.member_id!==member.id)fail('NOT_ALLOWED','Only the owner or the person who started this task marks it standing.',403);
  const standing=standingWanted!==false;
  store.db.prepare('INSERT INTO task_standing(task_id,standing,set_by,set_at) VALUES(?,?,?,?) ON CONFLICT(task_id) DO UPDATE SET standing=excluded.standing,set_by=excluded.set_by,set_at=excluded.set_at').run(root.id,standing?1:0,member.id,t);
  return {op,taskId:root.id,standing};
 }
 const closed=store.db.prepare('SELECT closed_at FROM task_ends WHERE item_id=?').get(root.id)?.closed_at;
 if(closed)return {op,taskId:root.id,done:false,why:'closed'};
 const m=marksRow(store.db,root.id),stop=readTaskStop(store,root.id),paused=Boolean(m?.paused_at&&stop&&!stop.dispatchAllowed);
 const open=holders(store,root.id),p=planRow(store.db,root.id),steps=stepsOf(p),cur=currentStep(steps);
 const tell=(noteId,stepOf)=>{for(const h of open)store.addNotice({messageId:noteId,seatId:h.to_staffmor===1?null:h.assignee_id,staffmor:h.to_staffmor===1,stepId:stepOf(h),t});};
 if(op==='pause'){
  if(paused)return {op,taskId:root.id,done:true,already:true};
  if(stop&&!stop.dispatchAllowed)return {op,taskId:root.id,done:false,why:'stopped'};
  if(!open.length)return {op,taskId:root.id,done:false,why:'not-open'};
  requestTaskStop(store,taskControlView(store,member,open[0].id),member.id,t);
  const noteId=staffmorNote(store,{root,text:PAUSE_WORDS(member.name),context:{taskPause:{version:1,taskId:root.id,state:'paused',by:member.name}},t});
  tell(noteId,()=>noteId);
  mark(store,root.id,{paused_at:t,paused_by:member.id,paused_message_id:noteId},t);
  for(const h of open){const seatId=h.to_staffmor===1?'staffmor':h.assignee_id,a=seatId&&store.activity?.get(seatId);
   if(a?.state==='working')store.db.prepare('INSERT OR REPLACE INTO task_pause_turns(task_id,seat_id,provider,session_id,turn_id,at,ended_at,ended_by) VALUES(?,?,?,?,?,?,NULL,NULL)').run(root.id,seatId,a.provider||null,a.sessionId||null,a.turnId||null,t);}
  return {op,taskId:root.id,done:true,messageId:noteId,told:open.length,pausing:pausingOf(store,root.id)};
 }
 if(op==='resume'){
  if(!paused)return {op,taskId:root.id,done:false,why:'not-paused'};
  approveTaskResume(store,{id:stop.stepId},{confirmResume:true,resumeCheckpoint:stop.checkpoint},t);
  const text=p?'Resumed: carry on from step '+(cur?cur.n:steps.length)+'.'+(cur?' '+stepWords(cur,steps.length)[0].toUpperCase()+stepWords(cur,steps.length).slice(1)+'.':' Every step is checked: report the result against the request, or add the steps still needed.')
   :'Resumed: carry on from where you stopped. Plan this task first if you have not.';
  const noteId=staffmorNote(store,{root,text,context:{taskPlanNote:{version:1,op:'resume',taskId:root.id,step:cur?.n||null}},t});
  tell(noteId,h=>h.id);
  mark(store,root.id,{paused_at:null,resumed_at:t,resumed_message_id:noteId},t);
  store.db.prepare("UPDATE task_pause_turns SET ended_at=?,ended_by='resume' WHERE task_id=? AND ended_at IS NULL").run(t,root.id);
  return {op,taskId:root.id,done:true,messageId:noteId,step:cur?.n||null,told:open.length};
 }
 if(paused)return {op,taskId:root.id,done:false,why:'paused'};
 if(p)return {op,taskId:root.id,done:false,why:'planned'};
 if(!open.length)return {op,taskId:root.id,done:false,why:'not-open'};
 const noteId=staffmorNote(store,{root,text:'Please plan this task now.\n'+PLAN_WORDS+'\n\n'+promptWords(root),context:{taskPlanAsk:{version:1,taskId:root.id}},t});
 tell(noteId,h=>h.id);
 mark(store,root.id,{asked_at:t,asked_message_id:noteId,unplanned_at:null},t);
 return {op,taskId:root.id,done:true,messageId:noteId,told:open.length};
}

export function pausingOf(store,rootId){try{return Boolean(store.db.prepare('SELECT 1 FROM task_pause_turns WHERE task_id=? AND ended_at IS NULL').get(rootId));}catch{return false;}}
export function pauseTurnSeen(store,{seatId,sessionId,turnId,terminal,at}){
 try{
  if(terminal)return store.db.prepare("UPDATE task_pause_turns SET ended_at=?,ended_by='turn-end' WHERE seat_id=? AND ended_at IS NULL AND (turn_id IS NULL OR ? IS NULL OR turn_id=?)").run(at,seatId,turnId,turnId).changes;
  if(!turnId)return 0;
  return store.db.prepare("UPDATE task_pause_turns SET ended_at=?,ended_by='next-turn' WHERE seat_id=? AND ended_at IS NULL AND turn_id IS NOT NULL AND turn_id!=? AND coalesce(session_id,'')=?").run(at,seatId,turnId,sessionId||'').changes;
 }catch{return 0;}
}
export function planSummaries(store,rootIds){
 const out=new Map();if(!rootIds.length)return out;
 let since=null;try{since=store.db.prepare("SELECT value FROM task_plan_meta WHERE key='since'").get()?.value||null;}catch{return out;}
 const ids=JSON.stringify([...new Set(rootIds)]);
 const plans=new Map(store.db.prepare('SELECT * FROM task_plans WHERE task_id IN (SELECT value FROM json_each(?))').all(ids).map(r=>[r.task_id,r]));
 const marks=new Map(store.db.prepare('SELECT * FROM task_plan_marks WHERE task_id IN (SELECT value FROM json_each(?))').all(ids).map(r=>[r.task_id,r]));
 const stops=new Map(store.db.prepare("SELECT task_id,state FROM task_execution_stops WHERE task_id IN (SELECT value FROM json_each(?))").all(ids).map(r=>[r.task_id,r.state]));
 for(const id of new Set(rootIds)){
  const root=store.messageRow(id);if(!plannable(root))continue;
  const p=plans.get(id),m=marks.get(id),paused=Boolean(m?.paused_at&&stops.get(id)==='stop-requested');
  const h=holders(store,id)[0]||null,holder=holderName(store,h)||(root.to_staffmor===1?'Staffmor':store.seat(root.assignee_id)?.name||'Staffmor');
  const pausing=paused&&pausingOf(store,id);
  const base={rootId:id,paused,pausing,canPause:Boolean(h)&&!paused&&stops.get(id)!=='stop-requested',holderName:holder,rev:hash([p?.revision||0,p?.updated_at||null,m?.updated_at||null,stops.get(id)||null,h?.id||null,pausing])};
  if(p){const steps=stepsOf(p),cur=currentStep(steps),checked=steps.filter(s=>s.state==='done').length;
   out.set(id,{...base,planned:true,planTitle:p.title,stepCount:steps.length,stepNumber:cur?.n||null,checked,whoseTurn:cur?(cur.owner?.kind==='person'?'You':cur.owner?.name||holder):holder,stepText:cur?.text||null});}
  else out.set(id,{...base,planned:false,unplanned:Boolean(m?.unplanned_at),asked:Boolean(m?.asked_at&&(!m.unplanned_at||m.asked_at>m.unplanned_at)),fresh:Boolean(since&&root.created_at>=since)});
 }
 return out;
}
export function readTaskPlan(store,{memberId=null,taskId}){
 const member=store.requireActiveMember(memberId||store.ownerMember().id);
 if(!isId('msg',taskId))fail('INVALID_INPUT','Name the task.',422);
 const row=store.messageRow(taskId);if(!row||!store.canSee(member,row.channel_id))fail('NOT_FOUND','That task is unavailable.',404);
 const root=store.messageRow(row.task_id||row.id),p=planRow(store.db,root.id),m=marksRow(store.db,root.id),stop=readTaskStop(store,root.id);
 const d=store.db.prepare('SELECT state,updated_at FROM deliveries WHERE message_id=?').get(root.id);
 const latest=store.db.prepare("SELECT m.id,d.state FROM messages m JOIN deliveries d ON d.message_id=m.id WHERE (m.id=? OR m.task_id=?) AND d.state!='handed-off' ORDER BY m.seq DESC LIMIT 1").get(root.id,root.id);
 const doneReport=latest?.state==='done'?store.db.prepare("SELECT id,text,created_at FROM messages WHERE reply_to=? AND kind='report' ORDER BY seq DESC LIMIT 1").get(latest.id):null;
 const steps=stepsOf(p),cur=currentStep(steps),h=holders(store,root.id)[0]||null;
 const notes=store.db.prepare("SELECT f.task_id,m.text,m.speaker_seat_id,m.created_at FROM task_plan_folds f JOIN messages m ON m.id=f.task_id WHERE f.under_task_id=? AND f.restored_at IS NULL ORDER BY m.seq").all(root.id);
 return {version:1,taskId:root.id,channelId:root.channel_id,human:isHumanRoot(root),standing:isStandingTask(store,root.id),prompt:root.text,
  title:p?.title||firstLine(root.text).slice(0,180),doneLine:p?.done_line||null,planned:Boolean(p),plannedBy:p?(p.planned_by==='staffmor'?'Staffmor':store.seat(p.planned_by)?.name||null):null,plannedAt:p?.planned_at||null,
  revision:p?.revision||0,steps:steps.map(s=>({n:s.n,text:s.text,owner:{kind:s.owner?.kind||'seat',name:s.owner?.kind==='person'?'You':s.owner?.name||'Agent'},done:s.done||null,state:s.state,doneAt:s.doneAt||null,note:s.note||null})),
  stepNumber:cur?.n||null,checked:steps.filter(s=>s.state==='done').length,state:latest?.state||d?.state||null,stepId:latest?.id||root.id,
  holder:holderName(store,h),paused:Boolean(m?.paused_at&&stop&&!stop.dispatchAllowed)?{at:m.paused_at,by:store.member?.(m.paused_by)?.name||null,pausing:pausingOf(store,root.id)}:null,
  stopped:Boolean(stop&&!stop.dispatchAllowed),unplanned:!p&&m?.unplanned_at?{at:m.unplanned_at}:null,askedAt:m?.asked_at||null,
  continued:m?.continued_at?{at:m.continued_at,count:m.continue_count,onThisRevision:m.continued_rev===(p?.revision||0)?(m.idle_continues||0)+1:0}:null,correctedAt:m?.corrected_at||null,
  result:doneReport?{id:doneReport.id,text:doneReport.text,at:doneReport.created_at}:null,
  ending:(()=>{try{const e=store.db.prepare('SELECT accepted_at,closed_at FROM task_ends WHERE item_id=?').get(latest?.id||root.id);return e?{acceptedAt:e.accepted_at||null,closedAt:e.closed_at||null}:null;}catch{return null;}})(),
  agentNotes:notes.map(n=>({id:n.task_id,title:firstLine(n.text).slice(0,180),by:store.seat(n.speaker_seat_id)?.name||'Agent',at:n.created_at}))};
}
export function agentNotes(store,{memberId=null,limit=100}={}){
 const member=store.requireActiveMember(memberId||store.ownerMember().id),hidden=store.hiddenFrom(member);
 const rows=store.db.prepare(`SELECT f.task_id,f.under_task_id,f.folded_at,f.reason,m.text,m.channel_id,m.speaker_seat_id,m.created_at,d.state FROM task_plan_folds f
  JOIN messages m ON m.id=f.task_id JOIN deliveries d ON d.message_id=f.task_id WHERE f.restored_at IS NULL ORDER BY m.seq DESC`).all();
 const items=rows.filter(r=>!hidden.has(r.channel_id)&&store.canSee(member,r.channel_id));
 return {version:1,total:items.length,items:items.slice(0,Math.min(500,Math.max(1,limit))).map(r=>({id:r.task_id,channelId:r.channel_id,title:firstLine(r.text).slice(0,180),by:store.seat(r.speaker_seat_id)?.name||'Agent',
  at:r.created_at,state:r.state,under:r.under_task_id?{id:r.under_task_id,title:firstLine(store.messageRow(r.under_task_id)?.text).slice(0,180)}:null}))};
}
export function taskStarters(store){
 const now=store.clock(),midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()).toISOString();
 const rows=store.db.prepare(`SELECT m.author,d.state,(m.created_at>=?) AS today,(f.task_id IS NOT NULL AND f.restored_at IS NULL) AS folded,count(*) AS n FROM messages m JOIN deliveries d ON d.message_id=m.id
  LEFT JOIN task_plan_folds f ON f.task_id=m.id WHERE m.task_id IS NULL AND m.kind='assignment' GROUP BY 1,2,3,4`).all(midnight);
 const who=a=>a==='owner'?'person':a==='assistant'?'agent':'product';
 const add=(o,k,s,n)=>{(o[k]||={})[s]=(o[k][s]||0)+n;};
 const all={},today={};let folded=0,planned=0;
 for(const r of rows){add(all,who(r.author),r.state,r.n);if(r.today)add(today,who(r.author),r.state,r.n);if(r.folded)folded+=r.n;}
 try{planned=store.db.prepare('SELECT count(*) AS n FROM task_plans').get().n;}catch{}
 const sum=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,Object.values(v).reduce((a,b)=>a+b,0)]));
 const out={format:'staffmor.task-starters',version:1,at:now.toISOString(),since:midnight,byStarter:all,totals:sum(all),today,todayTotals:sum(today),foldedAgentNotes:folded,planned};
 console.info('[staffmor] task starters: counted '+JSON.stringify({totals:out.totals,todayTotals:out.todayTotals,foldedAgentNotes:folded,planned}));
 return out;
}

export function recordDoing(store,viewer,input){
 obj(input,'What you are doing',['doing','seatId'],['doing']);
 const text=str(input.doing,'What you are doing',{min:0,max:160}).replace(/\s+/g,' ').trim();
 let seatId=viewer?.seatId||(viewer?.staffmor?'staffmor':null);
 if(viewer?.connector&&input.seatId!=null){if(!store.seat(input.seatId))fail('NOT_FOUND','That seat is not part of this organization.',404);seatId=input.seatId;}
 if(!seatId)fail('NOT_ALLOWED','Say what you are doing with your seat’s own key, or the office connector naming the seat.',403);
 const t=store.clock().toISOString();
 if(!text)store.db.prepare('DELETE FROM seat_doing WHERE seat_id=?').run(seatId);
 else store.db.prepare('INSERT INTO seat_doing(seat_id,text,at) VALUES(?,?,?) ON CONFLICT(seat_id) DO UPDATE SET text=excluded.text,at=excluded.at').run(seatId,text,t);
 store.touch();
 return {version:1,seatId,doing:text||null,at:t};
}
export function readDoing(store,seatId,nowMs){
 try{const r=store.db.prepare('SELECT text,at FROM seat_doing WHERE seat_id=?').get(seatId);const at=r?Date.parse(r.at):NaN;
  return r&&Number.isFinite(at)&&at<=nowMs&&nowMs-at<DOING_FRESH_MS?{text:r.text,at:r.at}:null;}catch{return null;}
}
export function railTaskLines(store,{taskId,seatId}){
 try{
  const root=store.messageRow(taskId);if(!root)return {};
  const p=planRow(store.db,root.id),title=p?.title||firstLine(root.text).slice(0,180);
  if(!p)return {taskTitle:title};
  const steps=stepsOf(p),cur=currentStep(steps),mine=(cur?.owner?.kind==='seat'&&cur.owner.seatId===seatId?cur:null)||steps.find(s=>s.state!=='done'&&s.owner?.kind==='seat'&&s.owner.seatId===seatId)||cur;
  return {taskTitle:title,stepLine:mine?'Step '+mine.n+' · '+mine.text:'All '+steps.length+' steps checked'};
 }catch{return {};}
}

export function refusalTitle(store,seatId){
 try{const r=seatId?store.db.prepare(`SELECT r.text,r.id FROM messages s JOIN deliveries d ON d.message_id=s.id JOIN messages r ON r.id=coalesce(s.task_id,s.id)
  WHERE ${seatId==='staffmor'?'s.to_staffmor=1':'s.assignee_id=?'} AND d.state IN ('working','waiting-for-assistant','needs-owner') AND r.kind='assignment' AND r.author='owner' ORDER BY s.seq DESC LIMIT 1`).get(...(seatId==='staffmor'?[]:[seatId])):null;
  if(!r)return 'a task a person started';const p=planRow(store.db,r.id);return clip(p?.title||firstLine(r.text),80);}catch{return 'a task a person started';}
}

export function taskPlanRoutes({workspace,viewerOf,readJson,personal,refuse,BODY_LIMIT}){
 return [
  ['GET',/^\/api\/orgs\/([^/]+)\/task-plans\/([^/]+)$/,(m,req)=>{personal(req);const store=workspace.get(m[1]);return {body:readTaskPlan(store,{taskId:m[2]})};}],
  ['GET',/^\/api\/orgs\/([^/]+)\/task-plans$/,(m,req,url)=>{personal(req);const store=workspace.get(m[1]);
   if(url?.searchParams?.get('view')!=='agent-notes')throw new InputError('Read one task (/task-plans/<id>) or ?view=agent-notes.',{status:422,code:'INVALID_INPUT'});
   return {body:agentNotes(store,{limit:Number(url.searchParams.get('limit')||100)})};}],
  ['POST',/^\/api\/orgs\/([^/]+)\/task-plans$/,async(m,req)=>{personal(req);const store=workspace.get(m[1]);const input=obj(await readJson(req,BODY_LIMIT),'Task plans',['clientId','op','taskId','standing'],['clientId','op']);
   return {body:applyTaskPlans(store,{...input,memberId:store.ownerMember().id})};}],
  ['GET',/^\/api\/orgs\/([^/]+)\/task-starters$/,(m,req)=>{const store=workspace.get(m[1]);const v=req.fromOwner?null:viewerOf(req,store,{connector:true});
   if(v&&!v.seatId&&!v.staffmor&&!v.connector)throw refuse(403,'NOT_ALLOWED',"Read the counts with the owner's window or a seat's own key.");return {body:taskStarters(store)};}],
  ['POST',/^\/api\/orgs\/([^/]+)\/doing$/,async(m,req)=>{const store=workspace.get(m[1]);const v=viewerOf(req,store,{connector:true});
   return {body:recordDoing(store,v,await readJson(req,4096))};}],
 ];
}
