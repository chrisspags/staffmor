import {createHash} from 'node:crypto';
import {newId} from './ids.mjs';
import {currentStep,isStandingTask} from './task-plans.mjs';
import {openTaskRows} from './task-projects.mjs';
import {addOwnerItem,clearOwnerItem} from './owner-items.mjs';

export const HOUR=3600e3;
export const KEEP_MOVING_SQL=`CREATE TABLE IF NOT EXISTS keep_moving_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, task_id TEXT NOT NULL, step_key TEXT, seat_id TEXT, act TEXT NOT NULL,
 code TEXT NOT NULL, reason TEXT NOT NULL, target TEXT, message_id TEXT, owner_item_id TEXT, model TEXT
);
CREATE INDEX IF NOT EXISTS keep_moving_log_by_task ON keep_moving_log(task_id,id);
CREATE TABLE IF NOT EXISTS keep_moving_state (
 task_id TEXT PRIMARY KEY, step_key TEXT NOT NULL, stalls INTEGER NOT NULL DEFAULT 0, last_act TEXT, last_act_at TEXT, last_code TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS keep_moving_model (night TEXT PRIMARY KEY, calls INTEGER NOT NULL DEFAULT 0);`;

export function keepMovingSettings(env=process.env){
 const n=(k,d)=>{const v=Number(env[k]);return Number.isFinite(v)&&v>0?v:d;};
 return {on:env.STAFFMOR_KEEP_MOVING!=='0',stallMs:n('STAFFMOR_KEEP_MOVING_STALL_MS',2*HOUR),firstMs:n('STAFFMOR_KEEP_MOVING_FIRST_MS',90000),tickMs:n('STAFFMOR_KEEP_MOVING_TICK_MS',HOUR),
  lead:env.STAFFMOR_KEEP_MOVING_LEAD||null,
  model:{on:env.STAFFMOR_KEEP_MOVING_MODEL_FALLBACK==='1',name:env.STAFFMOR_KEEP_MOVING_MODEL||'claude-haiku-4-5-20251001',cap:Math.floor(n('STAFFMOR_KEEP_MOVING_MODEL_CAP',5))}};
}

function ensure(store){if(store.keepMovingReady)return;store.db.exec(KEEP_MOVING_SQL);store.keepMovingReady=true;}
const clip=(s,n)=>{s=String(s??'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s;};
const firstLine=s=>String(s||'').split(/\r?\n/).map(x=>x.replace(/^\s*#{1,6}\s*/,'').trim()).find(Boolean)||'Untitled task';
const ago=ms=>ms<2*HOUR?Math.max(1,Math.round(ms/60000))+' min':ms<48*HOUR?Math.round(ms/HOUR)+'h':Math.round(ms/(24*HOUR))+' days';
const one=(store,sql,...a)=>{try{return store.db.prepare(sql).get(...a)||null;}catch{return null;}};
const stepsOf=row=>{try{const s=JSON.parse(row?.steps||'[]');return Array.isArray(s)?s:[];}catch{return [];}};
const stepKey=s=>s?s.n+':'+createHash('sha256').update(String(s.text)).digest('hex').slice(0,8):'unplanned';
const night=ms=>new Date(ms-12*HOUR).toISOString().slice(0,10);
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const WAITS=/\b(?:wait(?:s|ing)?\s+(?:on|for)|blocked\s+(?:on|by)|needs?|remaining|pending|until|once|verify|review|confirm|approve|answer|reply|sign[- ]off|go[- ]ahead)\b|\?|needs-owner/i;

const PLAN_LINE=/^\s*(?:plan\s*:|done when\s*:|\d{1,2}[.)]\s.*·|step\s+\d{1,2}\s+(?:done|on)\b|(?:on|now on|starting|working on)\s+step\s+\d)/i;
const WAIT_BEFORE='(?:wait(?:s|ing|ed)?\\s+(?:on|for)|blocked\\s+(?:on|by)|needs?|pending|until|once|asked)\\s+@?';
const WAIT_AFTER='\\s+(?:to\\s+)?(?:verify|review|confirm|approve|answer|reply|check|decide|sign[- ]off|ship)\\b';
const HIS_ANSWER='(?:approv(?:al|es?)|answers?|ok|okay|go-ahead|sign[- ]?offs?|signs\\s+off|decid(?:es?|ion)|call|word|repl(?:y|ies)|clicks?|review|check|input|ruling|confirm(?:s|ation)?|choice|picks?|says?|yes)\\b';
const OWNER_WORD=new RegExp(WAIT_BEFORE+'(?:the\\s+)?owner\\b(?=\\s*(?:$|[.,;:!?)\\]"”]|(?:to|for|before|and|or)\\b|[\'’]s\\s+'+HIS_ANSWER+'|'+HIS_ANSWER+'))'
 +'|\\b(?:the\\s+)?owner\\s+to\\s+(?:verify|review|confirm|approve|answer|reply|check|decide|sign[- ]off|ship)\\b|@owner\\b','i');
export function waitsOn(text,{others,ownerName}){
 const lines=String(text||'').split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!PLAN_LINE.test(l));
 const near=n=>new RegExp(WAIT_BEFORE+esc(n)+'\\b|\\b'+esc(n)+WAIT_AFTER,'i');
 const at=n=>new RegExp('@'+esc(n)+'\\b','i');
 const alias=s=>{const w=s.name.split(/\s+/);return w.length>1&&w.at(-1).length>=3?[s.name,w.at(-1)]:[s.name];};
 const names=ownerName&&ownerName!=='Owner'?[...new Set([ownerName.trim(),ownerName.trim().split(/\s+/)[0]])]:[];
 const unquoted=l=>l.replace(/“[^”]*”|"[^"]*"/g,' ');
 const own=l=>{const u=unquoted(l);return OWNER_WORD.test(u)||names.some(n=>near(n).test(u)||at(n).test(u));};
 const peers=new Map();let ownerLine=null,outside=null;
 for(const l of lines){
  if(!WAITS.test(l))continue;
  if(/needs-owner|\bneeds you\b/i.test(l)||own(l)){ownerLine=ownerLine||l;continue;}
  let named=others.filter(s=>alias(s).some(n=>at(n).test(l))||near(s.name).test(l));
  if(named.length)named=others.filter(s=>named.includes(s)||new RegExp('\\b'+esc(s.name)+'\\b').test(l));
  for(const s of named)if(!peers.has(s.id))peers.set(s.id,{seat:s,line:l});
  if(!named.length&&/\b(?:wait(?:s|ing)?\s+(?:on|for)|blocked\s+(?:on|by)|until|once)\b/i.test(l))outside=outside||l;
 }
 if(ownerLine)return {kind:'owner',line:ownerLine,why:'its last report waits on the owner'};
 if(peers.size===1){const [p]=peers.values();return {kind:'peer',seat:p.seat,line:p.line,why:'its last report waits on '+p.seat.name};}
 if(peers.size>1)return {kind:'unsettled',line:[...peers.values()][0].line,why:'its last report names '+peers.size+' agents'};
 if(outside)return {kind:'unsettled',line:outside,why:'it waits on something outside the team'};
 return null;
}

export function keepMovingPlan(store,{now=store.clock().getTime(),settings=keepMovingSettings()}={}){
 const owner=store.ownerMember();if(!owner)return [];
 const seats=new Map(store.db.prepare('SELECT id,name,enabled,reports_to FROM seats').all().map(s=>[s.id,s]));
 const out=[],seen=new Set();
 for(const i of openTaskRows(store)){
  const rootId=i.rootId||i.taskId||i.id;if(seen.has(rootId))continue;seen.add(rootId);
  try{out.push(decide(store,{rootId,item:i,owner,seats,now,settings}));}
  catch(e){out.push({taskId:rootId,act:'skip',code:'error',reason:'could not read it: '+(e.code||e.message)});}
 }
 return out;
}

function decide(store,{rootId,item,owner,seats,now,settings}){
 const root=store.messageRow(rootId),plan=one(store,'SELECT * FROM task_plans WHERE task_id=?',rootId);
 const d={taskId:rootId,title:clip(plan?.title||firstLine(root?.text),90),state:item.state};
 const skip=(code,reason)=>({...d,act:'skip',code,reason});
 const held=store.db.prepare(`SELECT m.id,m.assignee_id,m.to_staffmor,m.from_seat_id,d.state,d.updated_at FROM deliveries d CROSS JOIN messages m ON m.id=d.message_id
  WHERE d.state IN ('working','waiting-for-assistant','needs-owner') AND (m.id=? OR m.task_id=?) ORDER BY m.seq DESC`).all(rootId,rootId),h=held[0];
 if(!root||!h)return skip('no-holder','no open step holds it');
 if(h.to_staffmor===1||!h.assignee_id)return skip('staffmor','Staffmor holds it; the coordinator answers it');
 const holder=seats.get(h.assignee_id);Object.assign(d,{holderId:h.assignee_id,holder:holder?.name||'Agent',stepId:h.id});
 if(!holder||!holder.enabled)return skip('retired',d.holder+' is retired; the Tasks sweep puts it away');
 if(isStandingTask(store,rootId))return skip('standing','standing work; the owner ends it');
 if(one(store,"SELECT 1 FROM task_progress WHERE task_id=? AND json_extract(body,'$.type')='recurring'",rootId))return skip('recurring','recurring work reports on its own schedule');
 const marks=one(store,'SELECT paused_at,resumed_at FROM task_plan_marks WHERE task_id=?',rootId);
 if(marks?.paused_at&&!(marks.resumed_at>marks.paused_at))return skip('paused','paused by the owner');
 if(one(store,"SELECT 1 FROM task_execution_stops WHERE task_id=? AND state='stop-requested'",rootId))return skip('stopped','stopped by the owner');
 if(held.some(x=>x.state==='needs-owner')||item.state==='needs-owner')return skip('needs-owner','already waits on the owner in For you');
 if(one(store,"SELECT 1 FROM work_blockers b JOIN messages m ON m.id=b.item_id WHERE (m.id=? OR m.task_id=?) AND b.state NOT IN ('resolved','superseded') LIMIT 1",rootId,rootId))return skip('needs-owner','already waits on the owner in For you');
 let activity=null;try{activity=store.currentAgentActivity?.(h.assignee_id,now)||null;}catch{}
 const busy=activity?.state==='working';

 const steps=stepsOf(plan),cur=plan?currentStep(steps):null,key=stepKey(cur);
 Object.assign(d,{stepKey:key,step:cur?{n:cur.n,of:steps.length,text:cur.text,owner:cur.owner?.name||null}:null});
 const last=one(store,"SELECT id,text,created_at FROM messages WHERE (id=? OR task_id=? OR reply_to=?) AND author='assistant' AND speaker_seat_id=? ORDER BY seq DESC LIMIT 1",rootId,rootId,rootId,h.assignee_id);
 const posted=one(store,"SELECT max(created_at) AS at FROM messages WHERE (id=? OR task_id=? OR reply_to=?) AND author<>'staffmor'",rootId,rootId,rootId)?.at;
 const moved=Math.max(...[root.created_at,posted,plan?.updated_at,...held.map(x=>x.updated_at)].map(x=>Date.parse(x||'')||0));
 const asks=store.db.prepare('SELECT id,client_id,created_at FROM owner_items WHERE source=? AND client_id LIKE ? AND cleared_at IS NULL').all('seat','keep-moving:'+rootId+':%');
 const stillOpen=a=>{const m=/^(\d{1,2}:[0-9a-f]{8}):/.exec(a.client_id.slice(('keep-moving:'+rootId+':').length));return Boolean(m&&steps.some(s=>s.state!=='done'&&stepKey(s)===m[1]));};
 const stale=asks.filter(a=>(!a.client_id.startsWith('keep-moving:'+rootId+':'+key+':')&&!stillOpen(a))||(a.client_id.endsWith(':owner')&&moved>Date.parse(a.created_at)));
 if(stale.length)d.clearAsks=stale.map(a=>a.client_id);
 if(asks.some(a=>!stale.includes(a)&&a.client_id.startsWith('keep-moving:'+rootId+':'+key+':')))return skip('asked','waits on the owner’s answer in For you');
 const st=one(store,'SELECT * FROM keep_moving_state WHERE task_id=?',rootId),same=st?.step_key===key;
 const quiet=now-Math.max(moved,Date.parse(st?.last_act_at||'')||0);
 Object.assign(d,{lastReport:last?clip(last.text,160):null,quietFor:ago(now-moved)});
 if(quiet<settings.stallMs)return {...d,act:'wait',code:'moving',reason:'moved '+ago(now-moved)+' ago'};
 const stalls=Math.min((same?st.stalls:0)+1,4);d.stall=stalls;
 const others=[...seats.values()].filter(s=>s.enabled&&s.id!==h.assignee_id);
 let on=null;
 if(cur?.owner?.kind==='person')on={kind:'owner',line:cur.text,why:'step '+cur.n+' is '+(cur.owner.name||'the owner')+'’s'};
 else if(cur?.owner?.kind==='seat'&&cur.owner.seatId!==h.assignee_id&&seats.get(cur.owner.seatId)?.enabled)on={kind:'peer',seat:seats.get(cur.owner.seatId),line:cur.text,why:'step '+cur.n+' is '+seats.get(cur.owner.seatId).name+'’s'};
 else if(last)on=waitsOn(last.text,{others,ownerName:owner.name});
 const stepWords=cur?'step '+cur.n+' of '+steps.length+' · '+clip(cur.text,140):null;
 if(busy&&!(stalls===1&&(on?.kind==='peer'||on?.kind==='owner')))return skip('mid-turn',d.holder+' is mid-turn');
 if(stalls>=4)return {...d,act:'hold',code:'held',reason:'three stalls on this step already went to '+d.holder+', its lead and the owner; nothing more until the step changes'};
 if(stalls===3){
  return {...d,act:'owner-line',code:'stall-3',reason:'third stall on this step',clientId:'keep-moving:'+rootId+':'+key+':'+h.assignee_id+':owner',
   text:'Keep “'+d.title+'” going? '+d.holder+' hasn’t moved it in '+ago(now-moved)+(stepWords?' ('+stepWords+')':' (no plan yet)')+'.\nStaffmor (automatic) nudged '+d.holder+' and told its lead. Yes tells '+d.holder+' to keep going; No tells '+d.holder+' to put it away.'};
 }
 if(stalls===2){
  const lead=[h.from_seat_id,holder.reports_to,settings.lead].map(id=>id&&seats.get(id)).find(s=>s&&s.enabled&&s.id!==holder.id)||null;
  return {...d,act:'lead',code:'stall-2',reason:'second stall on this step',target:lead?.id||'staffmor',targetName:lead?.name||'Staffmor',
   text:d.holder+' hasn’t moved “'+d.title+'” in '+ago(now-moved)+', after Staffmor’s note. '+(stepWords?'It is on '+stepWords+'.':'No plan yet.')+(d.lastReport?' Last report: “'+d.lastReport+'”.':'')+' Unstick it in this thread: help '+d.holder+', take the step, or hand it on.'};
 }
 if(on?.kind==='owner')return {...d,act:'ask',code:'waits-on-owner',reason:on.why,clientId:'keep-moving:'+rootId+':'+key+':'+h.assignee_id+':ask',
  text:d.holder+' waits on you on “'+d.title+'”: “'+clip(on.line,200)+'”\nYes tells '+d.holder+' to go ahead; No tells '+d.holder+' to stop this step. Say more in the task’s thread. Asked by Staffmor (automatic) after '+ago(now-moved)+' with no move.'};
 if(on?.kind==='peer')return {...d,act:'route',code:'waits-on-peer',reason:on.why,target:on.seat.id,targetName:on.seat.name,
  text:d.holder+' is waiting on you on “'+d.title+'”: “'+clip(on.line,200)+'”. Answer in this task’s thread.'};
 const nudge={...d,act:'nudge',code:on?'unsettled':'stalled',reason:on?on.why+'; no rule names who, so its holder is nudged':'no update in '+ago(now-moved)+' and nothing blocking',target:h.assignee_id,targetName:d.holder,
  text:'Keep moving on “'+d.title+'”: no update in '+ago(now-moved)+'. '+(d.lastReport?'Your last report: “'+d.lastReport+'”. ':'You haven’t reported on it yet. ')
   +(stepWords?'Next: '+stepWords+'. Carry on, or say who it waits on (@Name, or the owner).':'Write your plan in this thread (Plan: · 1. step · owner · done: line), say “On step 1: …” and carry on, or say who it waits on (@Name, or the owner).')};
 if(on?.kind==='unsettled'){nudge.unsettled=clip(on.line,300);nudge.model=settings.model.on;}
 return nudge;
}

const PICK=/^(nudge|route:[^\n]{1,60}|ask|leave)$/i;
export async function callModel({model,prompt,env=process.env,fetchImpl=globalThis.fetch}){
 if(!env.ANTHROPIC_API_KEY)return {error:'no ANTHROPIC_API_KEY in the office’s environment'};
 const r=await fetchImpl('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':env.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01'},
  body:JSON.stringify({model,max_tokens:20,messages:[{role:'user',content:prompt}]}),signal:AbortSignal.timeout(20000)});
 const body=await r.json().catch(()=>null);
 if(!r.ok)return {error:'model call '+r.status+': '+clip(body?.error?.message||JSON.stringify(body),200)};
 const text=String(body?.content?.find?.(c=>c.type==='text')?.text||'').trim();
 return PICK.test(text)?{pick:text}:{error:'model answered outside the four choices: '+clip(text,80)};
}
const modelPrompt=(p,names)=>'A task in a team office has stalled. Answer with exactly one of: nudge | route:<agent name> | ask | leave.\n'
 +'nudge = remind its holder. route = ask the one agent it waits on. ask = it waits on the owner. leave = it waits on something outside the team; do nothing.\n'
 +'Agents: '+names.join(', ')+'.\nTask: '+p.title+'\nHolder: '+p.holder+'\nIts last report: '+(p.lastReport||'none')+'\nThe line that waits: '+p.unsettled;

export async function keepMovingPass(store,{dryRun=false,settings=keepMovingSettings(),model=callModel}={}){
 if(dryRun)return keepMovingPlan(store,{settings});
 ensure(store);
 const verdicts=new Map(),first=keepMovingPlan(store,{settings});
 if(settings.model.on)for(const p of first.filter(x=>x.model)){
  const n=night(store.clock().getTime()),used=one(store,'SELECT calls FROM keep_moving_model WHERE night=?',n)?.calls||0;
  if(used>=settings.model.cap){verdicts.set(p.taskId,{key:p.stepKey,error:'the model cap ('+settings.model.cap+' a night) is used'});continue;}
  store.db.prepare('INSERT INTO keep_moving_model(night,calls) VALUES(?,1) ON CONFLICT(night) DO UPDATE SET calls=calls+1').run(n);
  const names=store.db.prepare('SELECT name FROM seats WHERE enabled=1').all().map(s=>s.name);
  let v;try{v=await model({model:settings.model.name,prompt:modelPrompt(p,names)});}catch(e){v={error:'model call failed: '+(e.code||e.message)};}
  verdicts.set(p.taskId,{key:p.stepKey,...v});
 }
 return store.tx(()=>{
  const t=store.clock().toISOString(),plan=keepMovingPlan(store,{settings});
  for(const p of plan){const v=verdicts.get(p.taskId);if(v&&v.key===p.stepKey)applyVerdict(store,p,v,settings);
   store.db.exec('SAVEPOINT keep_moving_act');
   try{act(store,p,t);store.db.exec('RELEASE keep_moving_act');}
   catch(e){store.db.exec('ROLLBACK TO keep_moving_act');store.db.exec('RELEASE keep_moving_act');
    Object.assign(p,{act:'skip',code:'error',reason:'could not '+p.act+': '+(e.code?e.code+' ':'')+e.message,messageId:null,ownerItemId:null,clearAsks:undefined,cleared:undefined});
    console.error('[staffmor] keep moving: '+p.taskId+' '+p.reason);
    act(store,p,t);}
  }
  if(plan.some(p=>p.messageId||p.ownerItemId||p.cleared))store.touch();
  return plan;
 });
}
function applyVerdict(store,p,v,settings){
 p.modelSaid=v.pick||null;if(v.error){p.reason+='; model not used: '+v.error;return;}
 const pick=v.pick.toLowerCase();
 if(pick==='leave')Object.assign(p,{act:'hold',code:'model-leave',stall:4,reason:'the model ('+settings.model.name+') said it waits outside the team: “'+p.unsettled+'”'});
 else if(pick==='ask')Object.assign(p,{act:'ask',code:'model-ask',reason:'the model ('+settings.model.name+') said it waits on the owner',clientId:'keep-moving:'+p.taskId+':'+p.stepKey+':'+p.holderId+':ask',
  text:p.holder+' waits on you on “'+p.title+'”: “'+clip(p.unsettled,200)+'”\nYes tells '+p.holder+' to go ahead; No tells '+p.holder+' to stop this step. Say more in the task’s thread. Asked by Staffmor (automatic).'});
 else if(pick.startsWith('route:')){
  const name=v.pick.slice(6).trim().toLowerCase(),s=store.db.prepare('SELECT id,name FROM seats WHERE enabled=1').all().find(x=>x.name.toLowerCase()===name&&x.id!==p.holderId);
  if(s)Object.assign(p,{act:'route',code:'model-route',reason:'the model ('+settings.model.name+') said it waits on '+s.name,target:s.id,targetName:s.name,text:p.holder+' is waiting on you on “'+p.title+'”: “'+clip(p.unsettled,200)+'”. Answer in this task’s thread.'});
  else p.reason+='; the model named no agent here ('+clip(v.pick,40)+')';
 }
}

function act(store,p,t){
 for(const clientId of p.clearAsks||[])if(clearOwnerItem(store,{source:'seat',clientId},'keep-moving: moved on'))(p.cleared||=[]).push(clientId);
 const st=one(store,'SELECT * FROM keep_moving_state WHERE task_id=?',p.taskId);
 const log=(extra={})=>store.db.prepare('INSERT INTO keep_moving_log(at,task_id,step_key,seat_id,act,code,reason,target,message_id,owner_item_id,model) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
  .run(t,p.taskId,p.stepKey||null,p.holderId||null,p.act,p.code,p.reason,p.target||null,extra.messageId||null,extra.ownerItemId||null,p.modelSaid||null);
 const save=cols=>store.db.prepare(`INSERT INTO keep_moving_state(task_id,step_key,stalls,last_act,last_act_at,last_code,updated_at) VALUES(?,?,?,?,?,?,?)
  ON CONFLICT(task_id) DO UPDATE SET step_key=excluded.step_key,stalls=excluded.stalls,last_act=excluded.last_act,last_act_at=excluded.last_act_at,last_code=excluded.last_code,updated_at=excluded.updated_at`)
  .run(p.taskId,cols.step_key,cols.stalls,cols.last_act,cols.last_act_at,cols.last_code,t);
 if(p.act==='wait')return;
 if(p.act==='skip'){if(st?.last_code!==p.code){log();save({step_key:st?.step_key||p.stepKey||'',stalls:st?.stalls||0,last_act:st?.last_act||null,last_act_at:st?.last_act_at||null,last_code:p.code});}return;}
 if(p.act==='hold'){if(st?.last_code!==p.code)log();save({step_key:p.stepKey,stalls:p.stall||4,last_act:'hold',last_act_at:t,last_code:p.code});return;}
 const root=store.messageRow(p.taskId);let messageId=null,ownerItemId=null;
 if(p.act==='ask'||p.act==='owner-line'){
  const r=addOwnerItem(store,{kind:'ask',source:'seat',clientId:p.clientId,text:p.text,speakerSeatId:p.holderId});ownerItemId=r.item.id;
  if(r.duplicate){p.reason+='; already asked once ('+r.item.id+')';}
 }else{
  messageId=newId('msg');
  store.db.prepare(`INSERT INTO messages(id,channel_id,author,kind,text,reply_to,task_id,created_at,context) VALUES(?,?,'staffmor','note',?,?,?,?,?)`)
   .run(messageId,root.channel_id,p.text,p.taskId,p.taskId,t,JSON.stringify({keepMoving:{version:1,op:p.act,taskId:p.taskId,step:p.step?.n||null,stall:p.stall}}));
  const to=p.target&&p.target!=='staffmor'?p.target:null;
  store.addNotice({messageId,seatId:to,staffmor:!to,stepId:p.stepId,t});
 }
 Object.assign(p,{messageId,ownerItemId});
 log({messageId,ownerItemId});
 save({step_key:p.stepKey,stalls:p.stall,last_act:p.act,last_act_at:t,last_code:p.code});
}

export function keepMovingLog(store,taskId,limit=50){try{return store.db.prepare('SELECT * FROM keep_moving_log WHERE task_id=? ORDER BY id DESC LIMIT ?').all(taskId,limit);}catch{return [];}}
