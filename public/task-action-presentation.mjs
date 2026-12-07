import {taskLifecycle} from './task-lifecycle-view.mjs';
const ns='http://www.w3.org/2000/svg';
const shapes={
 edit:['M13.5 4.5 19.5 10.5','M4 20l4.5-1 12-12a2.1 2.1 0 0 0-3-3l-12 12L4 20Z'],
 complete:['m5 12 4 4L19 6'],
 archive:['M4 8h16v12H4Z','M3 4h18v4H3Z','M9 12h6'],
 approve:['m5 12 4 4L19 6'],
 deny:['m6 6 12 12','M18 6 6 18'],
 chat:['M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-6 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z'],
 scheduled:['M12 7v5l3 2'],
 recurring:['M20 7a9 9 0 0 0-15-3L2 7','M2 2v5h5','M4 17a9 9 0 0 0 15 3l3-3','M22 22v-5h-5']
};
function icon(kind){const svg=document.createElementNS(ns,'svg');for(const [k,v]of Object.entries({viewBox:'0 0 24 24',width:'20',height:'20',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v);if(kind==='scheduled'){const c=document.createElementNS(ns,'circle');c.setAttribute('cx','12');c.setAttribute('cy','12');c.setAttribute('r','9');svg.append(c)}for(const d of shapes[kind]||[]){const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p)}return svg}
const labels={edit:'Edit task',complete:'Mark task complete',archive:'Archive task',approve:'Approve this request',deny:'Deny this request',chat:'Chat about this request'};
export function taskQuietSince(item){
 const c=item?.claim,control=item?.taskControl||item;
 if(isRoutine(item))return null;
 if(item?.ending&&typeof item.ending==='object')return ['working','waiting-for-assistant'].includes(item.state)&&item.paused!==true&&control?.archived!==true&&control?.executionStop?.state!=='stop-requested'&&typeof item.ending.quietSince==='string'?item.ending.quietSince:null;
 if(item?.state!=='working'||item.paused===true||control?.archived===true||control?.executionStop||!c||c.active!==true||c.expired!==true)return null;
 const at=[item.lastReport?.createdAt,c.claimedAt].map(x=>typeof x==='string'?Date.parse(x):NaN).filter(Number.isFinite);
 return at.length?new Date(Math.max(...at)).toISOString():null;
}
export const isRoutine=item=>item?.progress?.type==='recurring';
const UNIT={m:6e4,h:36e5,d:864e5,w:6048e5};
export const routineEvery=v=>{const m=/^([1-9][0-9]{0,2})([mhdw])$/.exec(typeof v==='string'?v:'');return m?Number(m[1])*UNIT[m[2]]:null;};
export function routineEveryWords(v){
 const m=/^([1-9][0-9]{0,2})([mhdw])$/.exec(typeof v==='string'?v:'');if(!m)return '';
 const n=Number(m[1]),word={m:['minute','minutes'],h:['hour','hours'],d:['day','days'],w:['week','weeks']}[m[2]];
 return n===1?'every '+word[0]:'every '+n+' '+word[1];
}
export function taskRoutine(item,now=Date.now()){
 if(!isRoutine(item))return null;
 const p=item.progress,r=item.lastReport,t=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?Date.parse(x):null;
 const every=routineEvery(p.every),lastAt=t(r?.createdAt),since=lastAt??t(item.claim?.claimedAt)??t(item.updatedAt);
 const failedWhy=r&&p.sourceMessageId===r.id&&typeof p.blocker==='string'?p.blocker.trim():'';
 const given=t(p.nextAt),due=given!==null&&(since===null||given>since)?given:every&&since!==null?since+every:null;
 const grace=every?Math.min(every/4,36e5):15*6e4,late=due!==null&&now>due+grace;
 const iso=x=>x===null?null:new Date(x).toISOString();
 return {status:failedWhy?'failed':late?'late':'healthy',every,everyText:routineEveryWords(p.every),lastAt:iso(lastAt),lastText:typeof r?.text==='string'?r.text:'',failedWhy,dueAt:iso(due),nextAt:due!==null&&now<=due+grace?iso(due):null};
}
const quietWords=iso=>{const d=new Date(iso),time=d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});return d.toDateString()===new Date().toDateString()?time:d.toLocaleDateString([],{month:'short',day:'numeric'})+', '+time;};
export function taskStateLabel(item){
 if(item?.ending?.closedAt)return 'Closed';
 const lifecycle=taskLifecycle(item);if(lifecycle)return lifecycle.label;
 const control=item?.taskControl||item;
 if(control?.archived)return 'Archived';
 if(['done','completed','shipped'].includes(item?.state))return item.state==='shipped'?'Shipped':'Completed';
 if(item?.state==='failed')return 'Could not finish';
 if(control?.executionStop?.state==='stop-requested')return 'Stop requested';
 const blocker=item?.blocker||item?.ownerRequestStatus||control?.ownerRequestStatus,d=blocker?.decision;
 if(['needs-owner','blocked'].includes(item?.state)&&d){
  if(d.handoffError)return 'Decision recorded · handoff unavailable';
  if(d.authorityActive===false)return 'Decision recorded · authority unavailable';
  if(blocker.state==='checking')return 'Checking original recovery';
  return ({approve:'Approved · recovery not verified',deny:'Declined · on hold',chat:'Discussion requested · still blocked'})[d.decision]||'Decision recorded · still blocked';
 }
 if(item?.state==='needs-owner'&&typeof item.answer?.text==='string'&&item.answer.text)return 'Answered · waiting for '+(item.assignee?.name||'the agent');
 const routine=taskRoutine(item);if(routine)return routine.status==='failed'?'Routine · last run failed':routine.status==='late'?'Routine · late':'Routine';
 const quiet=taskQuietSince(item);if(quiet)return (item?.ending?'Gone quiet since ':'No report since ')+quietWords(quiet);
 return ({working:'In progress','needs-owner':'Needs your answer','waiting-for-assistant':'Waiting for assignee',waiting:'Waiting',ready:'Ready',planned:'Planned','handed-off':'Handed off',simulated:'Simulated',blocked:'Blocked'})[item?.state]||'Status not recorded';
}
export function actionIconButton({h,kind,onActivate,id,disabled=false,busy=false,unavailableReason='',describedBy='',label=labels[kind],showLabel=false,visibleLabel=({edit:'Edit',complete:'Complete',archive:'Archive',approve:'Approve',deny:'Deny',chat:'Chat'})[kind]}){
 if(!labels[kind]||typeof label!=='string')return null;
 const unavailable=disabled||busy||typeof onActivate!=='function';
 const activate=unavailable?undefined:event=>{event.preventDefault();event.stopPropagation();onActivate(event);};
 return h('button',{type:'button',class:'task-action-icon tai-'+kind+(showLabel?' tai-with-label':''),id,'aria-label':label,...(describedBy?{'aria-describedby':describedBy}:{}),'aria-busy':String(!!busy),disabled:unavailable,title:unavailable&&unavailableReason?label+' — '+unavailableReason:label,onclick:activate},
  icon(kind),showLabel?h('span',{class:'tai-label'},visibleLabel):null,h('span',{class:'tai-tooltip','aria-hidden':'true'},busy?'Checking…':unavailable&&unavailableReason?unavailableReason:label));
}
export function renderTaskActions({h,itemId,title='',onEdit,onComplete,onArchive,canEdit=false,canComplete=false,canArchive=false,pending=false,completeUnavailableReason='',showLabels=false,instance='card'}){
 if(!/^msg_[A-Za-z0-9_-]+$/.test(itemId||''))return null;
 const name=typeof title==='string'&&title.trim()?' '+title.trim():'';
 const suffix=(instance==='card'?'':String(instance).replace(/[^A-Za-z0-9_-]/g,'').slice(0,40)+'-')+itemId;
 const reasonId='task-complete-reason-'+suffix;
 const explain=(!canComplete||typeof onComplete!=='function')&&completeUnavailableReason;
 return h('div',{class:'task-actions-presentation'},h('div',{class:'task-action-set',role:'group','aria-label':'Actions for'+(name||' this task'),'data-task-action-id':itemId},
  actionIconButton({h,kind:'edit',id:'task-edit-open-'+suffix,label:'Edit'+(name||' task'),onActivate:typeof onEdit==='function'?()=>onEdit(itemId):undefined,disabled:!canEdit,busy:pending,showLabel:showLabels}),
  actionIconButton({h,kind:'complete',id:'task-complete-open-'+suffix,label:'Mark'+(name||' task')+' complete',onActivate:typeof onComplete==='function'?()=>onComplete(itemId):undefined,disabled:!canComplete,busy:pending,unavailableReason:completeUnavailableReason,describedBy:explain?reasonId:'',showLabel:showLabels}),
  actionIconButton({h,kind:'archive',id:'task-archive-open-'+suffix,label:'Archive'+(name||' task'),onActivate:typeof onArchive==='function'?()=>onArchive(itemId):undefined,disabled:!canArchive,busy:pending,showLabel:showLabels})),
  explain?h('p',{id:reasonId,class:'task-action-availability'},completeUnavailableReason):null);
}
export function renderInboxActions({h,itemId,onApprove,onDeny,onChat,canAnswer=false,pending=false}){
 if(!/^msg_[A-Za-z0-9_-]+$/.test(itemId||''))return null;
 return h('div',{class:'task-action-set task-inbox-action-set',role:'group','aria-label':'Decision for this original request','data-inbox-action-id':itemId},
  actionIconButton({h,kind:'deny',onActivate:onDeny,disabled:!canAnswer,busy:pending}),
  actionIconButton({h,kind:'approve',onActivate:onApprove,disabled:!canAnswer,busy:pending}),
  actionIconButton({h,kind:'chat',onActivate:onChat,disabled:!canAnswer,busy:pending}));
}
export function renderTaskKind({h,kind}){
 if(!['scheduled','recurring'].includes(kind))return null;
 return h('span',{class:'task-kind'},icon(kind),h('span',{},kind==='scheduled'?'Scheduled':'Recurring'));
}
export function renderArchiveFeedback({h,message,error='',onUndo,onDismiss,pending=false,undoDisabled=false}){
 if(typeof message!=='string'||!message.trim())return null;
 return h('section',{class:'task-archive-feedback'+(error?' has-error':''),'aria-label':'Task archive update'},
  h('div',{class:'taf-copy'},h('p',{role:'status'},message),error?h('p',{class:'taf-error',role:'alert'},error):null),
  typeof onUndo==='function'?h('button',{type:'button',class:'btn taf-undo',onclick:onUndo,disabled:undoDisabled,'aria-label':'Undo archive; an explicit resume choice may be required'},'Undo'):null,
  typeof onDismiss==='function'?h('button',{type:'button',class:'btn taf-dismiss',onclick:onDismiss,'aria-label':'Dismiss archive update'},'×'):null);
}
export function renderCompletedArchiveControl({h,count=null,verified=false,loading=false,pending=false,onArchiveAll,error='',onRetry}){
 const known=verified&&Number.isSafeInteger(count)&&count>=0;
 const enabled=known&&count>0&&!loading&&!pending&&typeof onArchiveAll==='function';
 const state=loading?'Checking completed tasks…':!known?'Completed tasks could not be verified.':count===0?'No completed tasks to archive.':count+' completed '+(count===1?'task':'tasks');
 return h('section',{class:'completed-archive-control','aria-label':'Archive completed tasks'},
  h('div',{class:'cac-copy'},h('p',{role:'status'},state),known&&count>0?h('p',{class:'cac-note'},'Move completed tasks out of Progress. They stay in Task archive for restoration.'):null,error?h('p',{class:'cac-error',role:'alert'},error):null),
  h('button',{type:'button',class:'btn cac-archive',disabled:!enabled,'aria-busy':String(!!pending),onclick:enabled?event=>{event.preventDefault();event.stopPropagation();onArchiveAll();}:undefined},icon('archive'),pending?'Archiving…':'Archive all completed tasks'),
  (!known||error)&&!loading&&typeof onRetry==='function'?h('button',{type:'button',class:'btn cac-retry',onclick:onRetry},'Try again'):null);
}
export async function animateArchiveExit(node){
 if(!node?.isConnected)return{animated:false};
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||typeof node.animate!=='function')return{animated:false,reducedMotion:true};
 const s=getComputedStyle(node),height=node.getBoundingClientRect().height;
 const clip={boxSizing:'border-box',minHeight:'0px',overflow:'hidden'};
 const animation=node.animate([{...clip,height:height+'px',opacity:1,transform:'translateX(0)',marginBlockStart:s.marginBlockStart,marginBlockEnd:s.marginBlockEnd,paddingBlockStart:s.paddingBlockStart,paddingBlockEnd:s.paddingBlockEnd},{...clip,height:'0px',opacity:0,transform:'translateX(12px)',marginBlockStart:'0px',marginBlockEnd:'0px',paddingBlockStart:'0px',paddingBlockEnd:'0px'}],{duration:150,easing:'ease-out',fill:'none'});
 try{await animation.finished;return{animated:true,durationMs:150}}catch{return{animated:false,disposed:true}}finally{animation.cancel()}
}
