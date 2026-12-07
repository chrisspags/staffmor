import {taskDeliveryUncertainty} from './task-delivery-uncertainty.mjs';
import {InputError, obj, str} from './validate.mjs';
import {projectTaskAssociation} from './task-association-corrections.mjs';
import {railTaskLines,readDoing} from './task-plans.mjs';
import {railCurrent,latestActivityAt} from './rail-current.mjs';
import {createShippedBuilder} from './shipped-current.mjs';
import {approvedOwnerItems} from './owner-items.mjs';
const shippedBuilders = new WeakMap();
function shippedFor(store) {
  let b = shippedBuilders.get(store);
  if (!b) {
    b = createShippedBuilder({
      extraStamp: () => {
        try { return store.db.prepare('SELECT total_changes() AS n').get().n + ':' + store.db.prepare('PRAGMA data_version').get().data_version; }
        catch { return null; }
      },
      loadExtra: async () => {
        let done = [], prio = [];
        try { done = store.db.prepare(`SELECT d.message_id AS id,substr(m.text,1,240) AS title,s.name AS assigneeName,d.updated_at AS completedAt FROM deliveries d JOIN messages m ON m.id=d.message_id LEFT JOIN seats s ON s.id=m.assignee_id WHERE d.state='done' ORDER BY d.updated_at DESC LIMIT 100`).all(); } catch { done = []; }
        try { prio = store.db.prepare(`SELECT p.id,p.title,p.status,p.updated_at AS updatedAt,s.name AS seatName FROM priority_work p LEFT JOIN seats s ON s.id=p.seat_id`).all(); } catch { prio = []; }
        const approved = approvedOwnerItems(store, { limit: 500 });
        return { doneTasks: done, priorityWork: prio, ownerItems: approved };
      },
    });
    shippedBuilders.set(store, b);
    b.start().catch(() => {});
  }
  return b;
}

const CLOSED = new Set(['done','failed','handed-off']);
const PICKED = new Set(['working','needs-owner']);
const STOP = new Set('a an and are as at be build by do for from has have in into is it its of on one or our please seconds the their this to updatewith we with you your now fast freshinput'.split(' '));
const META = `id,channel_id,kind,assignee_id,task_id,handoff_of,reply_to`;
const time = x => typeof x === 'string' && Number.isFinite(Date.parse(x)) ? Date.parse(x) : null;
const latest = (a,b) => (time(b.created_at)||0)-(time(a.created_at)||0) || b.seq-a.seq;
const titleOf = r => String(r.edited_title || r.text || '').split('\n').map(x=>x.replace(/^\s*#{1,6}\s*/, '').trim()).find(Boolean)?.slice(0,240) || 'Untitled task';
const actorOf = (store,viewer) => store.coordination.actor(viewer);
const by = (rows,key) => new Map(rows.map(r=>[r[key],r]));

export function titleWords(text) {
  return new Set((String(text).normalize('NFKC').replace(/@[\p{L}\p{N}_-]+/gu,' ').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[])
    .filter(w=>w.length>1&&!STOP.has(w)).slice(0,60));
}
export function matchTitles(a,b) {
  const x=titleWords(a),y=titleWords(b),common=[...x].filter(w=>y.has(w));
  const sports=new Set(['nba','nfl','mlb','nhl']);
  const sx=[...x].filter(w=>sports.has(w)),sy=[...y].filter(w=>sports.has(w));
  if(sx.length&&sy.length&&!sx.some(w=>sy.includes(w)))return null;
  const union=new Set([...x,...y]).size,score=union?common.length/union:0;
  return common.length>=3&&score>=0.45?{score:Number(score.toFixed(3)),common}:null;
}

export function readOpenTasks(store,viewer) {
  const actor=actorOf(store,viewer),hidden=JSON.stringify([...store.hiddenFor(viewer)]);
  const memberId=actor.memberId||store.ownerMember()?.id||'';
  const rows=store.db.prepare(`SELECT m.id,m.seq,m.channel_id,m.kind,m.assignee_id,m.task_id,m.handoff_of,m.reply_to,
    substr(m.text,1,2048) AS text,m.created_at,e.title AS edited_title,
    d.state AS delivery_state,d.updated_at AS delivery_at,d.reported_by,
    c.claimed_at,c.lease_until,
    (SELECT created_at FROM messages WHERE seq=(SELECT max(seq) FROM messages INDEXED BY messages_replies_by_kind
      WHERE reply_to=m.id AND kind='report')) AS last_report_at
    FROM deliveries d INDEXED BY team_open_delivery_candidates
    JOIN messages m ON m.id=d.message_id
    LEFT JOIN claims c ON c.message_id=m.id AND c.ended_at IS NULL
    LEFT JOIN task_edits e ON e.message_id=m.id
    LEFT JOIN task_visibility v ON v.message_id=m.id AND v.member_id=?
    WHERE d.state NOT IN ('done','failed','handed-off') AND m.assignee_id IS NOT NULL
      AND m.channel_id NOT IN (SELECT value FROM json_each(?)) AND v.archived_at IS NULL
    ORDER BY d.updated_at DESC,m.seq DESC`).all(memberId,hidden);
  const metadata=by(rows,'id');let frontier=rows;
  for(let depth=0;depth<32&&frontier.length;depth++){
    const ids=[...new Set(frontier.flatMap(r=>[r.reply_to,r.handoff_of]).filter(id=>id&&!metadata.has(id)))];
    if(!ids.length)break;
    frontier=store.db.prepare(`SELECT ${META} FROM messages WHERE id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(ids));
    for(const r of frontier)metadata.set(r.id,r);
  }
  const corrections=by(store.db.prepare('SELECT * FROM task_association_corrections WHERE message_id IN (SELECT value FROM json_each(?))').all(JSON.stringify([...metadata.keys()])),'message_id');
  const local={db:{prepare(sql){
    if(sql==='SELECT * FROM task_association_corrections WHERE message_id=?')return {get:id=>corrections.get(id)};
    if(sql==='SELECT * FROM messages WHERE id=?')return {get:id=>metadata.get(id)};
    throw new Error('Unexpected canonical association query');
  }}};
  const projected=rows.map(r=>{try{return projectTaskAssociation(local,r);}catch{return {...r,association_unverified:true};}});
  const roots=[...new Set(projected.flatMap(r=>[r.task_id||r.id,r.id]))];
  const stops=by(store.db.prepare('SELECT * FROM task_execution_stops WHERE task_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(roots)),'task_id');
  const retired=new Set(store.db.prepare(`SELECT item_id AS id FROM task_ends WHERE closed_at IS NOT NULL AND item_id IN (SELECT value FROM json_each(?)) UNION SELECT message_id AS id FROM task_owner_completions WHERE message_id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(roots),JSON.stringify(roots)).map(r=>r.id));
  return projected.filter(r=>{
    const ambiguous=r.kind==='assignment'&&r.task_id&&r.task_id!==r.id&&!r.handoff_of&&!r.association_correction;
    if(ambiguous)r.association_unverified=true;
    return !retired.has(r.id)&&!retired.has(r.task_id||r.id)&&!CLOSED.has(r.delivery_state) && !(stops.get(ambiguous?r.id:(r.task_id||r.id))?.state==='stop-requested');
  });
}

function taskView(r,nowMs) {
  if(!r)return null;
  const claimed=time(r.claimed_at),lease=time(r.lease_until);
  const active=claimed!==null&&lease!==null&&lease>nowMs&&!r.association_unverified;
  return {id:r.id,taskId:r.association_unverified?r.id:(r.task_id||r.id),channelId:r.channel_id,title:titleOf(r),assigneeId:r.assignee_id,
    state:active?(r.delivery_state==='needs-owner'?'needs-you':'held'):r.claimed_at?'stale':PICKED.has(r.delivery_state)?'reported':'assigned',
    since:active?r.claimed_at:r.created_at,lastReportAt:r.last_report_at||null,claimed:active,
    deliveryState:r.delivery_state,associationVerified:!r.association_unverified};
}

const activityHeld=new WeakMap();
export function latestActivityMaps(store){
  if(store.db.isTransaction){
    return {newestMsg:new Map(store.db.prepare('SELECT speaker_seat_id AS seatId, max(created_at) AS at FROM messages WHERE speaker_seat_id IS NOT NULL GROUP BY speaker_seat_id').all().map(r=>[r.seatId,r.at])),newestReport:new Map(store.db.prepare("SELECT speaker_seat_id AS seatId, max(created_at) AS at FROM messages WHERE speaker_seat_id IS NOT NULL AND kind='report' GROUP BY speaker_seat_id").all().map(r=>[r.seatId,r.at]))};
  }
  const stamp=store.db.prepare('SELECT total_changes() AS n').get().n+':'+store.db.prepare('PRAGMA data_version').get().data_version;
  const held=activityHeld.get(store);
  if(held&&held.stamp===stamp)return held;
  const newestMsg=new Map(store.db.prepare('SELECT speaker_seat_id AS seatId, max(created_at) AS at FROM messages WHERE speaker_seat_id IS NOT NULL GROUP BY speaker_seat_id').all().map(r=>[r.seatId,r.at]));
  const newestReport=new Map(store.db.prepare("SELECT speaker_seat_id AS seatId, max(created_at) AS at FROM messages WHERE speaker_seat_id IS NOT NULL AND kind='report' GROUP BY speaker_seat_id").all().map(r=>[r.seatId,r.at]));
  const value={stamp,newestMsg,newestReport};activityHeld.set(store,value);return value;
}

const FILLER_WORK = /^(working|working now|active|busy|live|online|running|awaiting work|in progress|replied|picked up|on it|got it|sure|ok|okay|yes|done|checking|looking)[.!?…\s]*$/i;
function cleanWorkSummary(raw) {
  let s = String(raw || '')
    .replace(/^\[(?:Automatic|Mirrored from desktop[^\]]*)\]\s*/i, '')
    .replace(/^(?:@[A-Za-z0-9_-]+\s+)+/, '')
    .replace(/^(?:got it|on it|understood|roger|sure thing|copy that|picking this up|picking up)\s*[—–\-:.,!]+\s*/i, '')
    .replace(/[*`#_~]+/g, '')
    .split(/\n+/)
    .map(l => l.trim())
    .find(l => l && !/^[-•*]?\s*\d+[.)]\s*$/.test(l)) || '';
  s = s.replace(/\s+/g, ' ').trim();
  if (!s || FILLER_WORK.test(s)) return null;
  const sent = s.match(/^(.{18,92}?[.!?])(?:\s|$)/);
  if (sent) s = sent[1].replace(/\.$/, '').trim();
  if (s.length > 92) s = s.slice(0, 91).replace(/\s+\S*$/, '').trim() + '…';
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : null;
}

const workContextHeld = new WeakMap();
function liveWorkContextMaps(store, nowMs) {
  const build = () => {
    const activeWatch = new Map();
    try {
      const rows = store.db.prepare(
        "SELECT owner_seat_id, source, title, next_action, state, channel_id, source_message_id, created_at, updated_at FROM work_watches WHERE state IN ('watching', 'woken', 'escalated') ORDER BY CASE WHEN source != 'owner-auto' THEN 0 ELSE 1 END, updated_at DESC LIMIT 60",
      ).all();
      for (const r of rows) {
        if (!r.owner_seat_id || activeWatch.has(r.owner_seat_id)) continue;
        activeWatch.set(r.owner_seat_id, r);
      }
    } catch {}

    const pickupBySeat = new Map();
    const recentSeatMsg = new Map();
    const closedThreads = new Set();
    try {
      const sinceIso = new Date(nowMs - 25 * 60e3).toISOString();
      const rows = store.db.prepare(
        'SELECT speaker_seat_id, channel_id, id, reply_to, substr(text, 1, 360) AS text, context, created_at FROM messages WHERE speaker_seat_id IS NOT NULL AND created_at >= ? ORDER BY seq DESC LIMIT 160',
      ).all(sinceIso);
      for (const r of rows) {
        if (/^\[Automatic\]\s+/i.test(String(r.text || '').trim())) continue;
        let phase = null;
        if (r.context) {
          try { phase = JSON.parse(r.context)?.turnPhase || null; } catch {}
        }
        const tKey = r.speaker_seat_id + ':' + r.channel_id + ':' + (r.reply_to || r.id);
        if (phase === 'final' || !phase) {
          closedThreads.add(tKey);
          if (phase === 'final' && !pickupBySeat.has(r.speaker_seat_id)) pickupBySeat.set(r.speaker_seat_id, { open: false, at: r.created_at, phase: 'final' });
        } else if ((phase === 'pickup' || phase === 'progress') && !closedThreads.has(tKey) && !pickupBySeat.has(r.speaker_seat_id)) {
          const line = cleanWorkSummary(r.text);
          pickupBySeat.set(r.speaker_seat_id, { open: true, at: r.created_at, phase, text: line, channelId: r.channel_id, messageId: r.id });
        }
        if (!recentSeatMsg.has(r.speaker_seat_id)) {
          const line = cleanWorkSummary(r.text);
          if (line) recentSeatMsg.set(r.speaker_seat_id, { text: line, at: r.created_at, channelId: r.channel_id });
        }
      }
    } catch {}

    const ownerDmBySeat = new Map();
    try {
      const dmSince = new Date(nowMs - 2 * 3600e3).toISOString();
      const rows = store.db.prepare(
        "SELECT c.seat_id AS seatId, m.id, m.channel_id, substr(m.text, 1, 280) AS text, m.created_at FROM messages m JOIN channels c ON c.id = m.channel_id WHERE c.kind = 'direct' AND c.seat_id IS NOT NULL AND m.author = 'owner' AND m.created_at >= ? ORDER BY m.seq DESC LIMIT 80",
      ).all(dmSince);
      for (const r of rows) {
        if (!r.seatId || ownerDmBySeat.has(r.seatId)) continue;
        const line = cleanWorkSummary(r.text);
        if (line) ownerDmBySeat.set(r.seatId, { text: line, at: r.created_at, channelId: r.channel_id });
      }
    } catch {}

    return { activeWatch, pickupBySeat, recentSeatMsg, ownerDmBySeat };
  };
  if (store.db.isTransaction) return build();
  const bucket = Math.floor(nowMs / 15000);
  const stamp = store.db.prepare('SELECT total_changes() AS n').get().n + ':' + store.db.prepare('PRAGMA data_version').get().data_version + ':' + bucket;
  const held = workContextHeld.get(store);
  if (held && held.stamp === stamp) return held.value;
  const value = build();
  workContextHeld.set(store, { stamp, value });
  return value;
}

export function teamHolds(store,viewer) {
  const actor=actorOf(store,viewer),nowMs=store.clock().getTime();
  const tasks=readOpenTasks(store,viewer),seats=store.db.prepare('SELECT id,name,job FROM seats WHERE enabled=1 ORDER BY position,id').all();
  const grouped=new Map();for(const r of tasks){if(!grouped.has(r.assignee_id))grouped.set(r.assignee_id,[]);grouped.get(r.assignee_id).push(r);}
  const {newestMsg,newestReport}=latestActivityMaps(store);
  const {activeWatch,pickupBySeat,recentSeatMsg,ownerDmBySeat}=liveWorkContextMaps(store,nowMs);
  const agents=seats.map(s=>{
    const owned=(grouped.get(s.id)||[]).sort(latest),views=owned.map(r=>taskView(r,nowMs));
    const held=views.filter(r=>r.claimed).sort((a,b)=>(time(b.since)||0)-(time(a.since)||0));
    const pending=views.filter(r=>r.state==='assigned');
    const needsYou=views.filter(r=>r.deliveryState==='needs-owner');
    const unverified=views.some(r=>r.state==='stale'||r.state==='reported');
    const observation=store.currentAgentActivity(s.id,nowMs);
    const observedAt=time(observation.observedAt),fresh=observedAt!==null&&observedAt<=nowMs&&!observation.stale;
    const hookRunning=observation.state==='working'&&fresh,ready=observation.state==='ready'&&!observation.stale&&(fresh||observation.provider==='antigravity');
    const watch=activeWatch.get(s.id)||null;
    const explicitWatch=watch&&watch.source!=='owner-auto'?watch:null;
    const pickup=pickupBySeat.get(s.id)||null;
    const pickupAt=pickup?.open?time(pickup.at):null;
    const obsStopped=observation.state==='idle'||(observation.provider==='antigravity'&&observation.state==='ready'&&!observation.stale);
    const obsStopAt=observation.provider==='antigravity'?time(observation.lastActiveAt):observedAt;
    const hookStoppedAfterPickup=Boolean(pickupAt&&obsStopAt&&obsStopped&&obsStopAt>pickupAt);
    const activePickup=Boolean(pickup?.open&&!hookStoppedAfterPickup);
    const explicitWatchRunning=Boolean(watch&&watch.source!=='owner-auto'&&['watching','woken'].includes(watch.state));
    const running=hookRunning||activePickup||explicitWatchRunning;
    const task=held.find(r=>r.deliveryState==='needs-owner')||held[0]||(!running?needsYou[0]||pending[0]:null)||null;
    if(task){task.running=running&&task.claimed;task.deliveryUncertainty=taskDeliveryUncertainty(store,{taskId:task.taskId,stepId:task.id,channelId:task.channelId,assigneeId:task.assigneeId,verified:task.associationVerified});}
    if(task)Object.assign(task,railTaskLines(store,{taskId:task.taskId,seatId:s.id}));
    const doing=readDoing(store,s.id,nowMs);
    const lastReportAt=owned.map(r=>r.last_report_at).filter(Boolean).sort().at(-1)||null;
    const newestMessageAt=newestMsg.get(s.id)||null, newestReportAt=newestReport.get(s.id)||null;
    const activityObservedForLatest=observation.provider==='antigravity'?(observation.lastActiveAt||null):(observation.observedAt||null);
    const latestAt=latestActivityAt({lastReportAt:newestReportAt||lastReportAt,doingAt:doing?.at||null,observedAt:activityObservedForLatest,messageAt:newestMessageAt});
    const rail=railCurrent({running,ready,needsYouCount:needsYou.length,held,needsYou,pending,latestAt});
    const state=observation.state==='waiting'&&fresh?'needs-you':rail.state;
    const railTask=state==='needs-you'?(needsYou[0]||task):rail.task;
    const dmAsk=ownerDmBySeat.get(s.id)||null;
    const recentOwn=recentSeatMsg.get(s.id)||null;
    let workSummary=null,workSource=null;
    if(state==='working'||state==='needs-you'){
      const agLine=observation.focus?cleanWorkSummary(observation.focus):null;
      const watchLine=explicitWatch?cleanWorkSummary(explicitWatch.title||explicitWatch.next_action):null;
      const doingLine=doing?cleanWorkSummary(doing.text):null;
      const doingFresh=Boolean(doingLine&&doing?.at&&time(doing.at)!==null&&nowMs-time(doing.at)<10*60e3);
      const taskLine=railTask?cleanWorkSummary(railTask.stepLine||railTask.taskTitle||railTask.title):null;
      const pickupLine=activePickup&&pickup?.text?pickup.text:null;
      const dmLine=dmAsk?.text||null;
      const ownLine=recentOwn?.text||null;
      if(doingFresh){workSummary=doingLine;workSource='doing';}
      else if(agLine){workSummary=agLine;workSource='antigravity';}
      else if(watchLine){workSummary=watchLine;workSource='watch';}
      else if(doingLine){workSummary=doingLine;workSource='doing';}
      else if(taskLine){workSummary=taskLine;workSource='task';}
      else if(pickupLine){workSummary=pickupLine;workSource='pickup';}
      else if(dmLine){workSummary=dmLine;workSource='dm';}
      else if(ownLine){workSummary=ownLine;workSource='recent';}
    }
    const startedAt=state==='working'?(observation.startedAt||(activePickup?pickup.at:null)||(explicitWatchRunning?explicitWatch.created_at:null)||railTask?.since||observation.observedAt||null):null;
    const duplicates=[];for(let i=0;i<views.length;i++)for(let j=i+1;j<views.length;j++){
      const match=matchTitles(views[i].title,views[j].title);if(match)duplicates.push({firstId:views[i].id,secondId:views[j].id,match});
    }
    return {seatId:s.id,name:s.name,job:s.job,state,task:railTask,additionalHeld:held.slice(1),assignedCount:rail.state==='assigned'?pending.length:0,
      needsYouCount:needsYou.length,lastReportAt,latestAt,newestMessageAt,newestReportAt,newestStatusAt:observation.observedAt||null,superseded:rail.superseded||false,
      activityState:running?'working':ready?'ready':'unknown',doing:doing?.text||null,doingAt:doing?.at||null,
      workSummary,workSource,startedAt,
      observation:{state:observation.state,observedAt:observation.observedAt||null,stale:Boolean(observation.stale)},duplicates};
  });
  const resourceRows=store.db.prepare('SELECT resource_id,display_name,state,holder_seat_id,acquired_at,lease_until FROM coordination_resources ORDER BY resource_id').all();
  const waiting=store.db.prepare("SELECT resource_id,seat_id,requested_at,state FROM coordination_waiters WHERE state IN ('waiting','blocked') ORDER BY sequence").all();
  const resources=resourceRows.map(r=>({id:r.resource_id,name:r.display_name,
    state:r.holder_seat_id?(r.state==='needs-recovery'||time(r.lease_until)===null||time(r.lease_until)<=nowMs?'stale':'recorded-hold'):'not-recorded',
    label:r.holder_seat_id?'Recorded hold':'Not recorded',holderSeatId:r.holder_seat_id||null,since:r.acquired_at||null,
    waiters:waiting.filter(w=>w.resource_id===r.resource_id).map(w=>({seatId:w.seat_id,since:w.requested_at,state:w.state}))}));
  return {version:1,orgId:store.id,actorScope:actor.scope,serverAsOf:new Date(nowMs).toISOString(),agents,resources,
    counts:{working:agents.filter(x=>x.state==='working').length,assigned:agents.filter(x=>x.state==='assigned').length,needsYou:agents.filter(x=>x.state==='needs-you').length},
    limits:{machineHolds:'Structured observations only; CPU CLAIM posts do not establish a reservation or verified availability.'}};
}

export function similarOpenTasks(store,viewer,{text,assigneeId,channelId}, {excludeId=null}={}) {
  actorOf(store,viewer);str(text,'The draft',{min:1,max:100000});
  if(channelId&&!store.visible(viewer,store.channel(channelId)))throw new InputError('That conversation is unavailable.',{status:403,code:'NOT_ALLOWED'});
  if(assigneeId&&!store.requireSeat(assigneeId).enabled)throw new InputError('Choose an enabled assignee.');
  const draft=String(text).split('\n').map(x=>x.trim()).find(Boolean)||'';
  const observations=new Map();
  return readOpenTasks(store,viewer).filter(r=>r.id!==excludeId&&!r.association_unverified).flatMap(r=>{
    const match=matchTitles(draft,titleOf(r));if(!observations.has(r.assignee_id))observations.set(r.assignee_id,store.currentAgentActivity(r.assignee_id,store.clock().getTime()));const o=observations.get(r.assignee_id),at=time(o.observedAt),task=taskView(r,store.clock().getTime());return match?[{...task,running:task.claimed&&o.state==='working'&&at!==null&&at<=store.clock().getTime()&&!o.stale,sameAssignee:r.assignee_id===assigneeId,match}]:[];
  }).sort((a,b)=>b.match.score-a.match.score||a.id.localeCompare(b.id)).slice(0,10);
}

export function assignmentHints(store,viewer,input,out) {
  if(!input.assigneeId||input.replyTo||input.handoffOf)return {};
  try{return {similarOpenTasks:similarOpenTasks(store,viewer,input,{excludeId:out.message?.id}),similarityState:'checked'};}
  catch{return {similarOpenTasks:[],similarityState:'unavailable'};}
}

export function teamHoldsRoutes({workspace,viewerOf,readJson,readCall=null,scope=(store,viewer,data)=>data}) {
  return [
    ['GET',/^\/api\/orgs\/([^/]+)\/team-holds$/,async(m,req)=>{const store=workspace.get(m[1]);const viewer=viewerOf(req,store);const data=readCall?await readCall(store,'teamHolds',[viewer]):teamHolds(store,viewer);return {body:scope(store,viewer,data)};}],
    ['GET',/^\/api\/orgs\/([^/]+)\/shipped-current$/,async(m,req,url)=>{const store=workspace.get(m[1]);const viewer=viewerOf(req,store);actorOf(store,viewer);const all=await shippedFor(store).current();const parsedUrl=url instanceof URL?url:(req?.url?new URL(req.url,'http://127.0.0.1'):null);const rawLimit=parsedUrl?.searchParams?.get('limit');const limit=rawLimit!=null?Math.max(1,Math.min(5000,Math.floor(Number(rawLimit)||0))):0;return {body:{version:1,items:limit>0?all.slice(0,limit):all}};}],
    ['POST',/^\/api\/orgs\/([^/]+)\/assign-check$/,async(m,req)=>{
      const store=workspace.get(m[1]),viewer=viewerOf(req,store);actorOf(store,viewer);
      const input=obj(await readJson(req,16384),'The assignment draft',['text','assigneeId','channelId'],['text','assigneeId','channelId']);
      return {body:{version:1,orgId:store.id,similarOpenTasks:similarOpenTasks(store,viewer,input)}};
    }],
  ];
}
