import {renderTaskActions,taskStateLabel} from './task-action-presentation.mjs';
export function createConversationProgressView({h,changed,onSelectTask,onOpenOriginal,onTaskControl,project=null,plan=null,update=null}) {
 let conversationId=null,expanded=false,restoreKey=null,allUpdates=false,shownFor=null;const saved=new Map();
 const text=(v,max=180)=>{const s=typeof v==='string'?v.trim():'';return s.length>max?s.slice(0,max-1)+'…':s};
 const taskLabel=taskStateLabel;
 const at=v=>{const d=new Date(v);return v&&Number.isFinite(d.getTime())?h('time',{datetime:d.toISOString()},new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(d)):null};
 const newest=rows=>rows.toSorted((a,b)=>String(b.at||'').localeCompare(String(a.at||'')));
 const button=(copy,onclick,attrs={})=>h('button',{type:'button',class:'ctp-link',...attrs,onclick},copy);
 const capture=()=>{const root=document.querySelector('.conversation-task-progress');if(!root||root.dataset.conversationId!==conversationId)return;const body=root.querySelector('.ctp-body');saved.set(root.dataset.taskId||'',{top:body?.scrollTop||0,disclosures:[...root.querySelectorAll('details[open][data-ctp-disclosure]')].map(n=>n.dataset.ctpDisclosure)});if(saved.size>40)saved.delete(saved.keys().next().value)};
 function render(data,{loading=false,error=null,conversationId:scopeId=data?.conversationId||(loading?conversationId:null),onRetry,open=null}={}) {
  capture();if(scopeId!==conversationId){conversationId=scopeId||null;expanded=false;allUpdates=false;saved.clear()}
  const openKey=open&&conversationId?conversationId+':'+open:null;if(openKey!==shownFor){shownFor=openKey;if(openKey)expanded=true}
  const valid=data?.format==='staffmor.conversation-tasks'&&data.version===1&&data.conversationId===conversationId&&typeof conversationId==='string';
  const items=valid&&Array.isArray(data.items)?data.items.filter(t=>t?.conversationId===conversationId&&typeof t.id==='string'):[];
  const task=valid&&data.selectedTask?.conversationId===conversationId&&typeof data.selectedTask.id==='string'?data.selectedTask:null;
  if(!task&&!items.length)return error?h('div',{class:'conversation-task-read-error',role:'status'},h('p',{},text(error,260)||'Task progress could not be checked. The conversation is kept.'),typeof onRetry==='function'?button('Check task progress',onRetry):null):null;
  const choices=task&&!items.some(t=>t.id===task.id)?[task,...items]:items;
  const taskId=task?.id||'',key=conversationId+':'+taskId,remember=saved.get(taskId),mobile=window.matchMedia('(max-width:820px)').matches;
  const title=text(task?.title,120)||'Choose a task',bodyId='ctp-body-'+(conversationId||'unavailable'),headingId='ctp-heading-'+(conversationId||'unavailable');
  const select=choices.length?h('label',{class:'ctp-select'},h('span',{},'Task in this conversation'),h('select',{'aria-label':'Task in this conversation',disabled:loading?'':null,value:taskId,onchange:e=>{capture();onSelectTask?.(e.target.value,conversationId)}},!task?h('option',{value:''},'Choose a task'):null,choices.map(t=>h('option',{value:t.id,selected:t.id===taskId?'':null},text(t.title,120)||'Untitled task')))):null;
  const details=(id,copy,content)=>h('details',{class:'ctp-details','data-ctp-disclosure':id,open:remember?.disclosures.includes(id)?'':null},h('summary',{},copy),content);
  let content;
  if(error)content=h('div',{},h('p',{class:'ctp-notice',role:'status'},text(error,260)||'Task progress could not be checked. The conversation is kept.'),typeof onRetry==='function'?button('Check task progress',onRetry):null);
  else if(!valid)content=h('p',{class:'ctp-notice',role:'status'},loading?'Checking task progress…':'Task progress is unavailable. The conversation is kept.');
  else if(!task)content=h('p',{class:'ctp-notice',role:'status'},items.length?'Choose a task to see its recorded progress.':'No linked tasks are recorded in this conversation.');
  else {
   const lines=newest((Array.isArray(task.updates)?task.updates:[]).filter(u=>u?.id&&u.kind!=='note')).map(u=>({u,line:typeof update==='function'?update(u,conversationId):{text:text(u.text,160)}})).filter(x=>x.line&&x.line.text);
   const shown=allUpdates?lines:lines.slice(0,6);
   content=h('div',{class:'ctp-task-detail of of-panel'},
    loading?h('p',{class:'ctp-checking',role:'status'},'Checking this task…'):null,
    typeof project==='function'?project(task,conversationId):h('p',{class:'ctp-task-title'},title),
    typeof plan==='function'?plan(task,conversationId):null,
    lines.length?h('section',{class:'of-panel-updates','aria-label':'Updates'},h('h3',{},'Updates'),
     h('ol',{},shown.map(({u,line})=>h('li',{'data-task-update':u.id},
      h('button',{type:'button',class:'of-panel-update',onclick:()=>onOpenOriginal?.({channelId:conversationId,messageId:u.id}),title:'Open in the conversation'},
       h('span',{class:'of-panel-update-by'},line.who?h('b',{},line.who):null,line.who&&line.word?' '+line.word:line.word||null,u.at?h('span',{class:'of-panel-update-at'},' · ',at(u.at)):null),
       h('span',{class:'of-panel-update-text'},line.text))))),
     lines.length>6?h('button',{type:'button',class:'of-panel-more',onclick:()=>{capture();allUpdates=!allUpdates;changed?.();}},allUpdates?'Show fewer':'All '+lines.length+' updates'):null):null,
    typeof onTaskControl==='function'&&task.taskControl?details('manage','Manage task',h('div',{class:'ctp-task-actions'},
     h('p',{class:'ctp-action-note',id:'ctp-actions-'+task.id},task.taskControl.archived?'Restoring asks whether this task may continue.':'Archive keeps history and requests a stop for this task only.'),
     h('div',{class:'ctp-action-buttons'},renderTaskActions({h,itemId:task.id,title:task.title,instance:'rail',canEdit:true,canComplete:!task.taskControl.archived&&!['done','failed','handed-off'].includes(task.state),canArchive:!task.taskControl.archived,onEdit:()=>onTaskControl(task,'edit'),onComplete:()=>onTaskControl({...task,id:task.currentStepId||task.id},'complete'),onArchive:()=>onTaskControl(task,'archive')}),button('Update progress',()=>onTaskControl(task,'progress'),{id:'ctp-progress-'+task.id}),task.taskControl.archived?button('Restore task',()=>onTaskControl(task,'restore'),{id:'ctp-restore-'+task.id}):task.taskControl.executionStop?.state==='stop-requested'?button('Continue?',()=>onTaskControl(task,'restore'),{id:'ctp-restore-'+task.id}):null))):null);
  }
  const toggle=()=>{capture();expanded=!expanded;changed?.();requestAnimationFrame(()=>document.getElementById(expanded?'ctp-select-'+conversationId:'ctp-toggle-'+conversationId)?.focus({preventScroll:true}))};
  select?.querySelector('select')?.setAttribute('id','ctp-select-'+conversationId);
  const root=h('aside',{class:'conversation-task-progress','data-conversation-id':conversationId,'data-task-id':taskId,'aria-label':'Conversation task progress',onkeydown:e=>{
   if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.keyCode===229)return;
   const disclosure=e.target.closest?.('details[open]');if(disclosure){disclosure.open=false;e.preventDefault();e.stopPropagation();disclosure.querySelector('summary')?.focus();return}
   if(mobile&&expanded){e.preventDefault();e.stopPropagation();expanded=false;changed?.();requestAnimationFrame(()=>document.getElementById('ctp-toggle-'+conversationId)?.focus({preventScroll:true}))}
  }},
   h('header',{class:'ctp-desktop-head'},h('h2',{id:headingId},'Task')),
   h('button',{type:'button',class:'ctp-mobile-toggle',id:'ctp-toggle-'+conversationId,'aria-expanded':expanded?'true':'false','aria-controls':bodyId,onclick:toggle},h('span',{},h('span',{class:'ctp-eyebrow'},'Task progress'),h('strong',{},title)),h('span',{class:'ctp-toggle-state'},task?taskLabel(task):'Choose',h('span',{'aria-hidden':'true'},expanded?'⌃':'⌄'))),
   h('div',{class:'ctp-body',id:bodyId,hidden:mobile&&!expanded?'':null},task?null:select,content));
  if(restoreKey!==key||remember){restoreKey=key;queueMicrotask(()=>{if(root.isConnected){const body=root.querySelector('.ctp-body');body.scrollTop=remember?.top||0}})}
  return root;
 }
 return {render,capture,get selectedConversationId(){return conversationId},get expanded(){return expanded}};
}
