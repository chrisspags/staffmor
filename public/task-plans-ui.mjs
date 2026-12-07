const SVG='http://www.w3.org/2000/svg';
function icon(kind){
 const s=document.createElementNS(SVG,'svg');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'20',height:'20','aria-hidden':'true',focusable:'false'}))s.setAttribute(k,v);
 const add=(tag,attrs)=>{const n=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);s.append(n);};
 if(kind==='pause'){add('rect',{x:'6',y:'5',width:'4',height:'14',rx:'1',fill:'currentColor'});add('rect',{x:'14',y:'5',width:'4',height:'14',rx:'1',fill:'currentColor'});}
 else add('path',{d:'M8 5.5v13a1 1 0 0 0 1.53.85l10.2-6.5a1 1 0 0 0 0-1.7L9.53 4.65A1 1 0 0 0 8 5.5z',fill:'currentColor'});
 return s;
}
export function pauseButton(h,{taskId,paused,busy=false,onPause,onResume,place='row'}){
 const label=paused?'Resume task':'Pause task';
 return h('button',{type:'button',class:'tp-pause'+(paused?' is-paused':''),id:'task-pause-'+place+'-'+taskId,'aria-label':label,title:label,disabled:busy?'':null,
  onclick:e=>{e.stopPropagation();(paused?onResume:onPause)?.(taskId);}},icon(paused?'play':'pause'));
}
export function planWords(plan){
 if(!plan)return '';
 if(plan.paused)return plan.pausing?'Pausing… stops after its current step':'Paused';
 if(plan.planned)return plan.stepNumber?'Step '+plan.stepNumber+' of '+plan.stepCount+' · '+(plan.whoseTurn||plan.holderName):'All '+plan.stepCount+' steps checked';
 if(plan.unplanned)return plan.holderName+' hasn’t planned this yet';
 if(plan.asked)return 'Asked '+plan.holderName+' again';
 return plan.fresh?'Steps not written yet':'';
}
export function planLine(h,plan,{busy=false,onAskAgain}={}){
 const words=planWords(plan);if(!words)return null;
 return h('span',{class:'tp-line'+(plan.paused?' is-paused':plan.unplanned?' is-unplanned':'')},words,
  plan.unplanned&&!plan.paused?[' · ',h('button',{type:'button',class:'tp-ask',id:'task-ask-'+plan.rootId,disabled:busy?'':null,onclick:e=>{e.stopPropagation();onAskAgain?.(plan.rootId);}},'Ask again')]:null);
}
const stamp=at=>{const d=new Date(at);return at&&Number.isFinite(d.getTime())?d.toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'';};
export function renderTaskPlanView(h,{plan,busy=false,error=null,correcting=null,closing=false,onPause,onResume,onAskAgain,onAccept,onCorrect,onCorrectText,onCorrectCancel,onClose,onKeep}){
 if(!plan)return error?h('p',{class:'tp-error',role:'alert'},error):null;
 const done=plan.state==='done',ended=plan.ending?.acceptedAt||plan.ending?.closedAt,open=!done&&!['failed','handed-off'].includes(plan.state)&&!plan.ending?.closedAt;
 const close=()=>closing?[h('button',{type:'button',class:'tp-act is-confirm',id:'task-close-'+plan.taskId,disabled:busy?'':null,onclick:()=>onClose?.(plan)},'Close · nothing is deleted'),h('button',{type:'button',class:'tp-act',id:'task-keep-'+plan.taskId,onclick:()=>onKeep?.()},'Keep')]
  :h('button',{type:'button',class:'tp-act',id:'task-close-'+plan.taskId,disabled:busy?'':null,onclick:()=>onClose?.(plan)},'Close');
 const summary={rootId:plan.taskId,paused:Boolean(plan.paused),pausing:Boolean(plan.paused?.pausing),planned:plan.planned,stepNumber:plan.stepNumber,stepCount:plan.steps.length,whoseTurn:plan.steps.find(s=>s.n===plan.stepNumber)?.owner?.name,holderName:plan.holder||'Staffmor',unplanned:Boolean(plan.unplanned),asked:Boolean(plan.askedAt&&!plan.unplanned)};
 return h('section',{class:'tp-plan','aria-label':'Task steps','data-task-plan':plan.taskId},
  h('header',{class:'tp-head'},h('div',{class:'tp-head-text'},h('h3',{class:'tp-title'},plan.title),planLine(h,summary,{busy,onAskAgain})),
   open&&(plan.paused||!plan.stopped)?pauseButton(h,{taskId:plan.taskId,paused:Boolean(plan.paused),busy,onPause,onResume,place:'open'}):null),
  h('details',{class:'tp-prompt','data-ctp-disclosure':'prompt'},h('summary',{},'The request'),h('p',{class:'tp-prompt-text'},plan.prompt)),
  plan.doneLine?h('p',{class:'tp-done-line'},h('b',{},'Done when '),plan.doneLine):null,
  plan.steps.length?h('ol',{class:'tp-steps'},plan.steps.map(s=>h('li',{class:'tp-step'+(s.state==='done'?' is-done':s.n===plan.stepNumber?' is-current':''),'data-step':s.n},
   h('span',{class:'tp-check','aria-hidden':'true'}),
   h('span',{class:'tp-step-body'},h('span',{class:'tp-step-text'},h('span',{class:'visually-hidden'},s.state==='done'?'Done: ':s.n===plan.stepNumber?'Now: ':'To do: '),s.n+'. '+s.text),
    h('span',{class:'tp-step-meta'},s.owner.name+(s.done?' · done when '+s.done:'')))))):null,
  done&&plan.result?h('section',{class:'tp-result','aria-label':'Result'},h('h4',{},'Result'),h('p',{},plan.result.text),h('p',{class:'tp-muted'},stamp(plan.result.at))):null,
  done&&!ended?h('div',{class:'tp-actions'},
   h('button',{type:'button',class:'tp-act tp-accept',id:'task-accept-'+plan.taskId,disabled:busy?'':null,onclick:()=>onAccept?.(plan)},'Accept'),
   h('button',{type:'button',class:'tp-act',id:'task-correct-'+plan.taskId,'aria-expanded':String(correcting!=null),disabled:busy?'':null,onclick:()=>onCorrect?.(plan)},'Correct'),
   close()):
  open?h('div',{class:'tp-actions'},close()):null,
  correcting!=null?h('form',{class:'tp-correct',onsubmit:e=>{e.preventDefault();onCorrect?.(plan,true);}},
   h('label',{class:'visually-hidden',for:'task-correct-text-'+plan.taskId},'What is not right yet'),
   h('textarea',{id:'task-correct-text-'+plan.taskId,rows:'2',placeholder:'What is not right yet',value:correcting,oninput:e=>onCorrectText?.(e.target.value)}),
   h('div',{class:'tp-actions'},h('button',{type:'submit',class:'tp-act tp-accept',disabled:busy||!correcting.trim()?'':null},'Send'),h('button',{type:'button',class:'tp-act',onclick:()=>onCorrectCancel?.()},'Cancel'))):null,
  plan.ending?.acceptedAt?h('p',{class:'tp-muted'},'You accepted this · '+stamp(plan.ending.acceptedAt)):plan.ending?.closedAt?h('p',{class:'tp-muted'},'You closed this · '+stamp(plan.ending.closedAt)):null,
  plan.agentNotes?.length?h('details',{class:'tp-notes','data-ctp-disclosure':'agent-notes'},h('summary',{},'Agent notes · '+plan.agentNotes.length),h('ul',{},plan.agentNotes.map(n=>h('li',{},n.title,h('span',{class:'tp-muted'},' · '+n.by))))):null,
  error?h('p',{class:'tp-error',role:'alert'},error):null);
}
export function renderAgentNotes(h,{data,busy=false,error=null,onRestore,onRestoreAll,onOpen}){
 if(!data?.total&&!error)return null;
 return h('details',{class:'tp-agent-notes',id:'history-agent-notes'},
  h('summary',{},'Agent notes · '+(data?.total||0)),
  h('p',{class:'tp-muted'},'Tasks agents opened themselves. Kept here, not in Tasks. Restore puts one back.'),
  data?.items?.length?h('ul',{class:'tp-note-list'},data.items.map(n=>h('li',{class:'tp-note'},
   h('button',{type:'button',class:'tp-note-open',title:n.title,onclick:()=>onOpen?.(n)},h('span',{class:'tp-note-title'},n.title),h('span',{class:'tp-muted'},n.by+(n.under?' · under '+n.under.title:'')+' · '+stamp(n.at))),
   h('button',{type:'button',class:'tp-act',id:'agent-note-restore-'+n.id,disabled:busy?'':null,onclick:()=>onRestore?.(n)},'Restore')))):null,
  data?.items?.length>1?h('button',{type:'button',class:'tp-act',id:'agent-notes-restore-all',disabled:busy?'':null,onclick:()=>onRestoreAll?.()},'Restore all '+data.total):null,
  error?h('p',{class:'tp-error',role:'alert'},error):null);
}
