import {taskLifecycle} from './task-lifecycle-view.mjs';
import {focusText} from './focus-text.mjs';
import {renderTaskProgress} from './task-progress-presentation.mjs';
const clean = value => typeof value === 'string' ? value.trim() : '';
const date = value => Number.isFinite(Date.parse(value));
const el = (tag, cls, text) => {const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const append = (parent,...children) => {for(const child of children.flat())if(child)parent.append(child);return parent;};
export function taskDeliveryState(item, now=Date.now()) {
  const d=item?.delivery||item, claim=d?.claim;
  const expired=claim?.expired===true || (claim?.active===true&&date(claim.leaseUntil)&&Date.parse(claim.leaseUntil)<=now);
  const terminal={done:'completed',completed:'completed',failed:'failed',cancelled:'cancelled'}[d?.state]||null;
  if(item?.completion?.ownerMarked&&!item.completion.workerReportedOutcome)return {kind:'completed',label:'Marked done by you',detail:'You marked this task done. The assigned agent has not sent a final report yet.'};
  if(terminal)return {kind:terminal,label:{completed:'Completed',failed:'Needs attention',cancelled:'Cancelled'}[terminal],detail:terminal==='completed'?'Completion recorded for this task.':terminal==='failed'?'The task has a recorded failure. Review the details below.':'This task was cancelled. Its original record is kept.'};
  const lifecycle=taskLifecycle(item);if(lifecycle)return lifecycle;
  if(d?.state==='needs-owner')return {kind:'blocked',label:'Needs your answer',detail:clean(item.request?.text)||'An answer is needed before this task can continue.'};
  if(d?.state==='simulated')return {kind:'unknown',label:'Simulation only',detail:'This record does not confirm that real work has begun.'};
  if(item?.progress?.type==='recurring'&&d?.state==='working')return {kind:'active',label:'Routine',detail:'Runs on its own schedule. Its last and next run are in Tasks, under Routines.'};
  if(expired)return {kind:'stale',label:'Needs a fresh update',detail:'The last update is out of date. This task has not been confirmed complete.'};
  if(d?.state==='working'&&claim?.active===true&&date(claim.leaseUntil))return {kind:'active',label:'Working',detail:'Reported by the assigned agent. Further steps appear when they are recorded.'};
  if(d?.state==='working')return {kind:'unknown',label:'Working reported',detail:'The agent reported work in progress. Current activity has not been confirmed.'};
  if(item?.state==='blocked')return {kind:'blocked',label:'Blocked',detail:clean(item.blocker)||'A blocker is recorded. A next step has not been confirmed.'};
  if(['queued','pending','waiting-for-assistant'].includes(d?.state))return {kind:'pending',label:'Waiting to start',detail:'Saved for the assigned agent. Work has not been confirmed.'};
  return {kind:'unknown',label:'Status not confirmed',detail:'There is no current task status available. The original record is kept.'};
}
export function checkedTaskSteps(progress) {
  const rows=progress?.steps;
  if(!Array.isArray(rows)||!rows.length)return null;
  const ids=new Set();
  for(const row of rows){if(!clean(row.id)||ids.has(row.id)||typeof row.completed!=='boolean'||!clean(row.title))return null;ids.add(row.id);}
  return rows.map(row=>({id:row.id,title:row.title,completed:row.completed,current:row.current===true&&!row.completed,next:row.next===true&&!row.completed&&row.current!==true,at:date(row.at)?row.at:null,detail:clean(row.detail)}));
}
export function taskVerbatimExcerpt(value,limit=120) {
 const first=clean(value).split(/\r?\n/).find(line=>line.trim())?.trim()||'';
 const chars=Array.from(first);if(chars.length<=limit)return first;
 let excerpt=chars.slice(0,Math.max(1,limit-1)).join('');
 const boundary=excerpt.lastIndexOf(' ');if(boundary>limit*.6)excerpt=excerpt.slice(0,boundary);
 return excerpt.trimEnd()+'…';
}
export function taskDeliveryTitle(item,provided,who='Assigned agent') {
 const candidates=[provided,item?.displayTitle,item?.title,item?.summary];
 for(const value of candidates){const text=clean(value);if(text&&text.length<=120&&!/\n/.test(text))return text;}
 const original=clean(item?.task||item?.text);
 return taskVerbatimExcerpt(original)||'Task for '+who;
}
function timestamp(value,formatTime){if(!date(value))return null;const t=el('time','td-time',formatTime(value));t.dateTime=value;t.title=new Date(value).toISOString();return t;}
function disclosure(label,key,children,cls='') {const d=el('details','td-disclosure '+cls);d.dataset.deliveryKey=key;const s=el('summary',null,label);s.dataset.deliveryFocus=key;append(d,s,el('div','td-disclosure-body'));append(d.lastChild,...children);return d;}
function safeNode(node){return node instanceof Node?node:null;}
function eventList(events,formatTime){const list=el('ol','td-events');for(const event of events){
 const row=el('li','td-event');if(event.id)row.dataset.eventId=event.id;else row.dataset.reportedSummary='true';
 append(row,el('span','td-event-pin'));const body=el('div','td-event-body');
 const excerpt=taskVerbatimExcerpt(event.text||event.summary,180);
 append(body,append(el('div','td-event-label'),el('strong',null,excerpt||event.label),timestamp(event.at,formatTime)));
 if(event.summary&&event.summary!==excerpt)append(body,el('p','td-event-summary',event.summary));
 if(event.text)append(body,disclosure(event.summaryOnly?'Read reported summary':'Read original update',event.id?'event:'+event.id:'summary:'+event.at,[el('p','td-original',event.text)]));
 append(row,body);append(list,row);
 }return list;}
export function createTaskDeliveryRenderer({formatTime=iso=>new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(iso))}={}) {
 const cache=new Map();
 return function renderTaskDelivery({item,scopeKey,displayTitle,assigneeLabel,originalNode,contextNode,sourceNode,events=[],now=Date.now(),recordState='ready',retry}) {
  if(!item?.id)throw new TypeError('Original task ID is required');
  const id=JSON.stringify([scopeKey||null,item.id]);let root=cache.get(id);if(!root){root=el('article','task-delivery');root.dataset.taskId=item.id;cache.set(id,root);if(cache.size>30)cache.delete(cache.keys().next().value);}
  const open=new Set([...root.querySelectorAll('details[open][data-delivery-key]')].map(x=>x.dataset.deliveryKey));
  const focusedNode=root.contains(document.activeElement)?document.activeElement:null;
  const focused=focusedNode?.dataset.deliveryFocus;
  const selection=focusedNode&&typeof focusedNode.selectionStart==='number'?[focusedNode.selectionStart,focusedNode.selectionEnd,focusedNode.selectionDirection]:null;
  const head=el('header','td-heading');const who=clean(assigneeLabel)||clean(item.assignee?.name)||'Assigned agent';
  append(head,el('p','td-eyebrow','Task · '+who),el('h3','td-title',taskDeliveryTitle(item,displayTitle,who)));
  const state=taskDeliveryState(item,now);root.dataset.state=state.kind;
  const status=el('section','td-status');status.setAttribute('aria-label','Current task status');
  append(status,append(el('div','td-status-label'),el('span','td-status-dot'),el('strong',null,state.label)),el('p',null,state.detail));
  const reportedAt=item.delivery?.updatedAt||item.updatedAt;
  if(date(reportedAt))append(status,append(el('p','td-last-report'),el('span',null,'Last reported '),timestamp(reportedAt,formatTime)));
  const main=el('div','td-main');const journey=el('section','td-journey');append(journey,el('h4',null,'How close is delivery?'));
  if(recordState!=='ready'){
   const messages={loading:['Checking progress','Your task stays here while its latest record loads.'],unavailable:['Progress unavailable','This view could not load current progress. No result is inferred.'],permission:['Progress is private','This signed-in account cannot read these updates.']};
   const [title,body]=messages[recordState]||messages.unavailable;const notice=el('div','td-empty');notice.setAttribute('role','status');append(notice,el('strong',null,title),el('p',null,body));
   if(typeof retry==='function'&&recordState==='unavailable'){const b=el('button','td-action','Try again');b.type='button';b.onclick=retry;b.dataset.deliveryFocus='retry';append(notice,b);}append(journey,notice);
  }else{
   append(journey,renderTaskProgress({h:(tag,attrs,...children)=>{const n=el(tag);for(const [key,value]of Object.entries(attrs||{})){if(value==null)continue;if(key==='class')n.className=value;else n.setAttribute(key,String(value));}append(n,...children);return n;},item,scope:scopeKey||'',className:'td-progress'}));
   const steps=checkedTaskSteps(item.progress);
   if(steps){const done=steps.filter(x=>x.completed).length;append(journey,el('p','td-count',`${done} of ${steps.length} recorded steps complete`));
    const list=el('ol','td-stops');const completedList=el('ol','td-stops');for(const [i,step] of steps.entries()){const li=el('li','td-stop');li.dataset.stepState=step.completed?'completed':step.current?'current':'pending';
     append(li,el('span','td-stop-number',step.completed?'✓':String(i+1)),append(el('div'),el('strong',null,step.title),el('span','td-step-state',step.completed?'Completed':step.current?'Current step':step.next?'Next recorded step':'Incomplete'),timestamp(step.at,formatTime)));
     if(step.detail)append(li.lastChild,disclosure('Step details','step:'+step.id,[el('p','td-original',step.detail)]));append(step.completed?completedList:list,li);
    }append(journey,list);if(completedList.childElementCount)append(journey,disclosure(`${done} completed ${done===1?'step':'steps'}`,'completed-steps',[completedList]));
   }else if(item.progress?.sourceMessageId){const p=item.progress;for(const [title,copy]of [['Completed',p.completed.join('; ')||'No completed milestones recorded.'],['Current',p.current||'Not recorded.'],['Next',p.next||'Not recorded.'],...(p.blocker?[['Blocker',p.blocker]]:[])])append(journey,append(el('section','td-stop'),el('h4',null,title),el('p',null,copy)));append(journey,el('p','td-last-report',p.authorType==='owner'?'Updated by owner':'Reported by assigned worker'),timestamp(p.updatedAt,formatTime));
   }else{const p=el('p','td-unknown-copy');append(p,el('strong',null,'Delivery progress hasn’t been reported'),el('span',null,'Completed work, the current step and what’s left will appear here when they’re recorded.'));append(journey,p);}
  }
  const report=item.lastReport;
  const sourceEvents=events.length?events:report?[{id:report.id||null,at:report.createdAt||report.at,label:'Latest update',text:report.text,summaryOnly:!report.id}]:[];
  const ordered=(recordState==='ready'?sourceEvents:[]).filter(x=>(clean(x?.id)||x.summaryOnly===true)&&clean(x.label)&&date(x.at)).toSorted((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  if(ordered.length){append(journey,append(el('div','td-section-label'),el('h4',null,'Latest updates'),el('span','td-count',String(ordered.length))));append(journey,eventList(ordered,formatTime));}
  const aside=el('aside','td-record');append(aside,el('h4',null,'Task record'));
  append(aside,disclosure('Original instructions','instructions',[safeNode(originalNode)||el('p','td-original',clean(item.task)||clean(item.text)||'Original instructions unavailable.')]));
  if(contextNode&&recordState!=='permission')append(aside,disclosure('Activity & details','activity',[safeNode(contextNode)]));
  if(sourceNode)append(aside,safeNode(sourceNode));
  append(aside,el('p','td-record-note','The original request and its updates stay together.'));
  append(main,journey,aside);root.replaceChildren(head,status,main);
  for(const d of root.querySelectorAll('[data-delivery-key]'))if(open.has(d.dataset.deliveryKey))d.open=true;
  if(focusedNode)queueMicrotask(()=>{if(!root.isConnected)return;const target=focusedNode.isConnected?focusedNode:[...root.querySelectorAll('[data-delivery-focus]')].find(n=>n.dataset.deliveryFocus===focused);focusText(target,{preventScroll:true},{preserveActive:true});if(target===focusedNode&&selection)target.setSelectionRange(...selection);});
  return root;
 };
}
