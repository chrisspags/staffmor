import {randomBytes} from 'node:crypto';
import {newId} from './ids.mjs';
import {InputError} from './validate.mjs';
import {addOwnerItem,clearOwnerItem} from './owner-items.mjs';

export const DECISIONS_SQL=`CREATE TABLE IF NOT EXISTS decision_guesses (
 id TEXT PRIMARY KEY, seat_id TEXT NOT NULL, client_id TEXT NOT NULL, product TEXT NOT NULL, question TEXT NOT NULL, qkey TEXT NOT NULL,
 options TEXT NOT NULL, why TEXT, task_id TEXT, same_as TEXT, batch_id TEXT, number INTEGER, dropped_at TEXT, created_at TEXT NOT NULL,
 UNIQUE (seat_id, client_id)
);
CREATE INDEX IF NOT EXISTS decision_guesses_open ON decision_guesses(batch_id, created_at);
CREATE TABLE IF NOT EXISTS decision_batches (
 id TEXT PRIMARY KEY, week TEXT NOT NULL UNIQUE, client_id TEXT NOT NULL, owner_item_id TEXT, created_at TEXT NOT NULL, closed_at TEXT, closed_by TEXT
);
CREATE TABLE IF NOT EXISTS decision_rulings (
 id TEXT PRIMARY KEY, batch_id TEXT NOT NULL, guess_id TEXT NOT NULL, number INTEGER NOT NULL, letter TEXT NOT NULL, product TEXT NOT NULL,
 question TEXT NOT NULL, chosen TEXT NOT NULL, his_words TEXT NOT NULL, message_id TEXT NOT NULL, at TEXT NOT NULL, superseded_at TEXT
);
CREATE INDEX IF NOT EXISTS decision_rulings_by_guess ON decision_rulings(guess_id, at);`;

const PER_PRODUCT=15,LETTERS='abcd';
const refuse=(code,message,status=400)=>new InputError(message,{status,code});
const rid=(p='drl')=>p+'_'+randomBytes(10).toString('hex');
const ensure=store=>{if(store.decisionsReady)return;store.db.exec(DECISIONS_SQL);store.decisionsReady=true;};
const flat=s=>String(s??'').replace(/\s+/g,' ').trim();
const qkeyOf=(product,q)=>flat(product).toLowerCase()+'|'+flat(q).toLowerCase().replace(/[^a-z0-9 ]+/g,'').replace(/\s+/g,' ').trim();
const ownerWho=store=>{const o=store.ownerMember();return o&&o.name&&o.name!=='Owner'?o.name:'The owner';};
const day=t=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});

export function decisionSettings(env=process.env){
 const n=(k,d,max)=>{const v=Number(env[k]);return Number.isInteger(v)&&v>=0&&v<=max?v:d;};
 return {on:env.STAFFMOR_DECISIONS!=='0',day:n('STAFFMOR_DECISIONS_DAY',1,6),hour:n('STAFFMOR_DECISIONS_HOUR',9,23)};
}
export function weekOf(now,{day,hour}){
 const d=new Date(now);d.setHours(hour,0,0,0);while(d.getDay()!==day)d.setDate(d.getDate()-1);if(d.getTime()>now)d.setDate(d.getDate()-7);
 const p=x=>String(x).padStart(2,'0');return {at:d.getTime(),week:d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())};
}

function rulingOf(store,guessId){return store.db.prepare('SELECT * FROM decision_rulings WHERE guess_id=? AND superseded_at IS NULL ORDER BY at DESC LIMIT 1').get(guessId)||null;}
function rulingView(r){return r&&{id:r.id,number:r.number,letter:r.letter,product:r.product,question:r.question,chosen:r.chosen,words:r.his_words,at:r.at,messageId:r.message_id};}
function guessView(store,g){
 const s=store.seat(g.seat_id),root=g.same_as||g.id;
 return {id:g.id,seat:s?s.name:null,seatId:g.seat_id,product:g.product,question:g.question,options:JSON.parse(g.options),why:g.why||null,taskId:g.task_id||null,
  sameAs:g.same_as||null,number:g.number||null,asked:Boolean(g.batch_id),dropped:Boolean(g.dropped_at),createdAt:g.created_at,ruling:rulingView(rulingOf(store,root))};
}

export function recordGuess(store,{seatId,input}){
 ensure(store);
 if(!seatId)throw refuse('NOT_ALLOWED','An agent records a decision with its own key.',403);
 const cid=String(input?.clientId||'').trim(),product=flat(input?.product),question=flat(input?.question),why=input?.why==null?null:flat(input.why);
 if(!/^[A-Za-z0-9._:-]{4,120}$/.test(cid))throw refuse('BAD_CLIENT_ID','Give a retry key of 4 to 120 letters, digits or . _ : -');
 if(product.length<2||product.length>60)throw refuse('BAD_PRODUCT','Name the product in 2 to 60 characters.');
 if(question.length<8||question.length>300)throw refuse('BAD_QUESTION','Ask the question in 8 to 300 characters.');
 if(why!=null&&why.length>300)throw refuse('BAD_WHY','Keep the reason under 300 characters.');
 const opts=Array.isArray(input?.options)?input.options.map(flat):[];
 if(opts.length<2||opts.length>4||opts.some(o=>o.length<1||o.length>200)||new Set(opts.map(o=>o.toLowerCase())).size!==opts.length)throw refuse('BAD_OPTIONS','Give 2 to 4 different options of up to 200 characters each.');
 const pk=input?.pick,pi=typeof pk==='number'?pk:typeof pk==='string'&&/^[a-d]$/i.test(pk.trim())?LETTERS.indexOf(pk.trim().toLowerCase()):opts.findIndex(o=>o.toLowerCase()===flat(pk).toLowerCase());
 if(!Number.isInteger(pi)||pi<0||pi>=opts.length)throw refuse('BAD_PICK','Say which option is your pick: its letter, its place from 0, or its words.');
 const options=[opts[pi],...opts.filter((_,i)=>i!==pi)];
 const taskId=input?.taskId==null?null:String(input.taskId);
 if(taskId&&!store.messageRow(taskId))throw refuse('BAD_TASK','That task is not here.',404);
 const prior=store.db.prepare('SELECT * FROM decision_guesses WHERE seat_id=? AND client_id=?').get(seatId,cid);
 if(prior)return {guess:guessView(store,prior),duplicate:true};
 const qkey=qkeyOf(product,question);
 const first=store.db.prepare('SELECT * FROM decision_guesses WHERE qkey=? AND same_as IS NULL AND dropped_at IS NULL ORDER BY created_at LIMIT 1').get(qkey);
 const ruled=first&&rulingOf(store,first.id);
 if(ruled)return {guess:null,duplicate:false,ruled:rulingView(ruled)};
 const id=rid('dgs'),t=store.clock().toISOString();
 store.db.prepare('INSERT INTO decision_guesses(id,seat_id,client_id,product,question,qkey,options,why,task_id,same_as,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
  .run(id,seatId,cid,product,question,qkey,JSON.stringify(options),why,taskId,first?first.id:null,t);
 return {guess:guessView(store,store.db.prepare('SELECT * FROM decision_guesses WHERE id=?').get(id)),duplicate:false};
}

export function listDecisions(store,{seatId=null,limit=200}={}){
 ensure(store);
 const open=store.db.prepare(`SELECT g.* FROM decision_guesses g WHERE g.dropped_at IS NULL AND NOT EXISTS (SELECT 1 FROM decision_rulings r WHERE r.guess_id=coalesce(g.same_as,g.id) AND r.superseded_at IS NULL)
  ORDER BY (g.seat_id=?) DESC, g.created_at LIMIT ?`).all(seatId||'',limit).map(g=>guessView(store,g));
 const rulings=store.db.prepare('SELECT r.*,g.seat_id,g.task_id FROM decision_rulings r JOIN decision_guesses g ON g.id=r.guess_id ORDER BY r.at DESC LIMIT ?').all(limit)
  .map(r=>({...rulingView(r),current:!r.superseded_at,seat:store.seat(r.seat_id)?.name||null,taskId:r.task_id||null,rule:ruleLine(store,r)}));
 return {open,rulings};
}
export function ruleLine(store,r){return r.product+': '+r.question+' → '+r.chosen+' ('+ownerWho(store)+', '+day(r.at)+': “'+r.his_words+'”)';}

export function compileWeek(store,{now=store.clock().getTime(),settings=decisionSettings()}={}){
 ensure(store);
 if(!settings.on)return null;
 const {at,week}=weekOf(now,settings);
 if(store.db.prepare('SELECT 1 FROM decision_batches WHERE week=?').get(week))return null;
 const cutoff=new Date(at).toISOString();
 return store.tx(()=>{
  const t=store.clock().toISOString(),open=store.db.prepare('SELECT * FROM decision_batches WHERE closed_at IS NULL').all();
  for(const b of open){
   const item=b.owner_item_id&&store.db.prepare('SELECT cleared_at,cleared_by FROM owner_items WHERE id=?').get(b.owner_item_id);
   const unanswered=`SELECT g.id FROM decision_guesses g WHERE g.batch_id=? AND NOT EXISTS (SELECT 1 FROM decision_rulings r WHERE r.guess_id=g.id)`;
   if(item?.cleared_by==='owner'){store.db.prepare(`UPDATE decision_guesses SET dropped_at=? WHERE id IN (${unanswered})`).run(t,b.id);store.db.prepare("UPDATE decision_batches SET closed_at=?,closed_by='owner-done' WHERE id=?").run(t,b.id);}
   else{store.db.prepare(`UPDATE decision_guesses SET batch_id=NULL,number=NULL WHERE id IN (${unanswered})`).run(b.id);store.db.prepare("UPDATE decision_batches SET closed_at=?,closed_by='next-week' WHERE id=?").run(t,b.id);clearOwnerItem(store,{source:'staffmor',clientId:b.client_id},'next-week');}
  }
  const rows=store.db.prepare('SELECT * FROM decision_guesses WHERE batch_id IS NULL AND same_as IS NULL AND dropped_at IS NULL AND created_at<? ORDER BY created_at').all(cutoff);
  const byProduct=new Map();
  for(const g of rows){const k=g.product.toLowerCase();if(!byProduct.has(k))byProduct.set(k,[]);const a=byProduct.get(k);if(a.length<PER_PRODUCT)a.push(g);}
  if(!byProduct.size)return null;
  const id=rid('dbt'),clientId='decisions:'+week;let n=0;const lines=[];
  for(const list of byProduct.values()){
   lines.push('',list[0].product);
   for(const g of list){
    n++;store.db.prepare('UPDATE decision_guesses SET batch_id=?,number=? WHERE id=?').run(id,n,g.id);
    const who=[...new Set([g.seat_id,...store.db.prepare('SELECT seat_id FROM decision_guesses WHERE same_as=?').all(g.id).map(x=>x.seat_id)])].map(s=>store.seat(s)?.name).filter(Boolean);
    lines.push(n+'. '+g.question+(who.length?' ('+who.join(', ')+')':''));
    JSON.parse(g.options).forEach((o,i)=>lines.push('   '+LETTERS[i]+') '+o));
   }
  }
  const text='Decisions waiting on you: reply to Staffmor’s message with this list, in your chat with Staffmor, like “1b 2a 3a”. (a) is the team’s pick.\n'+lines.join('\n');
  const r=addOwnerItem(store,{kind:'ask',source:'staffmor',clientId,text});
  store.db.prepare('INSERT INTO decision_batches(id,week,client_id,owner_item_id,created_at) VALUES(?,?,?,?,?)').run(id,week,clientId,r.item.id,t);
  const dm=store.openDirect({seatId:null}).channel,messageId=newId('msg');
  store.db.prepare(`INSERT INTO messages(id,channel_id,author,kind,text,reply_to,task_id,created_at,context) VALUES(?,?,'staffmor','message',?,NULL,NULL,?,?)`)
   .run(messageId,dm.id,'Decisions waiting on you: reply to this message with one message, like “1b 2a 3a”. (a) is the team’s pick.\n'+lines.join('\n'),t,JSON.stringify({decisionBatch:{version:1,batchId:id,week}}));
  store.touch();
  return {batchId:id,week,count:n,ownerItemId:r.item.id,messageId,text};
 });
}

const ANSWER=/^\s*(?:\d{1,3}\s*[a-d]\s*[,;.]?\s*)+$/i;
export function parseAnswer(text){
 const s=String(text||'');if(!ANSWER.test(s))return null;
 const out=[];for(const m of s.matchAll(/(\d{1,3})\s*([a-d])/gi))out.push({number:Number(m[1]),letter:m[2].toLowerCase()});
 return out.length?out:null;
}

export function applyOwnerAnswer(store,{text,messageId,channelId,replyTo=null,taskId=null,t}){
 const pairs=parseAnswer(text);if(!pairs)return null;
 const ask=replyTo?store.messageRow(replyTo):null;let tag=null;
 try{tag=ask&&ask.author==='staffmor'&&ask.context?JSON.parse(ask.context).decisionBatch:null;}catch{tag=null;}
 if(!tag||!tag.batchId)return null;
 ensure(store);
 const b=store.db.prepare('SELECT * FROM decision_batches WHERE id=?').get(tag.batchId);if(!b)return null;
 if(b.closed_at){
  store.db.prepare(`INSERT INTO messages(id,channel_id,author,kind,text,reply_to,task_id,created_at,context) VALUES(?,?,'staffmor','note',?,?,?,?,?)`)
   .run(newId('msg'),channelId,'That week is closed (the decisions of '+day(b.week+'T12:00:00')+'), so this ruled nothing.',replyTo,taskId,t,JSON.stringify({decisionAnswer:{version:1,batchId:b.id,ruled:[],closed:true}}));
  return {batchId:b.id,ruled:[],wrong:[],left:[],closed:true};
 }
 const ruled=[],wrong=[],told=new Map(),who=ownerWho(store),words=flat(text);
 for(const {number,letter} of pairs){
  const g=store.db.prepare('SELECT * FROM decision_guesses WHERE batch_id=? AND number=?').get(b.id,number);if(!g)continue;
  const options=JSON.parse(g.options),i=LETTERS.indexOf(letter);
  if(i>=options.length){wrong.push(number+letter+': '+number+' has only a-'+LETTERS[options.length-1]);continue;}
  const prior=rulingOf(store,g.id);if(prior&&prior.letter===letter)continue;
  if(prior)store.db.prepare('UPDATE decision_rulings SET superseded_at=? WHERE id=?').run(t,prior.id);
  const r={id:rid(),batch_id:b.id,guess_id:g.id,number,letter,product:g.product,question:g.question,chosen:options[i],his_words:words,message_id:messageId,at:t};
  store.db.prepare('INSERT INTO decision_rulings(id,batch_id,guess_id,number,letter,product,question,chosen,his_words,message_id,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
   .run(r.id,r.batch_id,r.guess_id,r.number,r.letter,r.product,r.question,r.chosen,r.his_words,r.message_id,r.at);
  ruled.push(r);
  for(const a of store.db.prepare('SELECT * FROM decision_guesses WHERE id=? OR same_as=?').all(g.id,g.id)){
   const note=who+(prior?' changed the ruling on “':' ruled on “')+g.question+'”: '+letter+') '+options[i]+'. In '+(who==='The owner'?'the owner’s':who+'’s')+' words: “'+words+'”. It stands from now on.';
   const task=a.task_id&&store.messageRow(a.task_id),root=task&&(task.task_id?store.messageRow(task.task_id)||task:task);
   let room=root?{id:root.channel_id}:null;
   if(!room)try{room=store.openDirect({seatId:a.seat_id}).channel;}catch{continue;}
   const id=newId('msg');
   store.db.prepare(`INSERT INTO messages(id,channel_id,author,kind,text,reply_to,task_id,created_at,context) VALUES(?,?,'staffmor','note',?,?,?,?,?)`)
    .run(id,room.id,note,root?root.id:null,root?root.id:null,t,JSON.stringify({decisionRuling:{version:1,rulingId:r.id,guessId:a.id}}));
   store.addNotice({messageId:id,seatId:a.seat_id,staffmor:false,stepId:root?root.id:id,t});
   told.set(a.seat_id,store.seat(a.seat_id)?.name||a.seat_id);
  }
 }
 if(!ruled.length&&!wrong.length)return null;
 const left=store.db.prepare('SELECT number FROM decision_guesses g WHERE batch_id=? AND NOT EXISTS (SELECT 1 FROM decision_rulings r WHERE r.guess_id=g.id) ORDER BY number').all(b.id).map(x=>x.number);
 if(!left.length){store.db.prepare("UPDATE decision_batches SET closed_at=?,closed_by='answered' WHERE id=?").run(t,b.id);clearOwnerItem(store,{source:'staffmor',clientId:b.client_id},'answered');}
 const say=(ruled.length?'Ruled: '+ruled.map(r=>r.number+r.letter+' “'+r.chosen+'”').join(', ')+'.':'')+(told.size?' Told '+[...told.values()].join(', ')+'.':'')
  +(wrong.length?' Not taken: '+wrong.join('; ')+'.':'')+(left.length?' Still open: '+left.join(', ')+'.':' Every decision this week is answered.');
 store.db.prepare(`INSERT INTO messages(id,channel_id,author,kind,text,reply_to,task_id,created_at,context) VALUES(?,?,'staffmor','note',?,?,?,?,?)`)
  .run(newId('msg'),channelId,say.trim(),replyTo||messageId,taskId,t,JSON.stringify({decisionAnswer:{version:1,batchId:b.id,ruled:ruled.map(r=>r.id)}}));
 return {batchId:b.id,ruled:ruled.map(r=>r.id),wrong,left};
}
