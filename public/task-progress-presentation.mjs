const clean = value => typeof value === 'string' ? value.trim() : '';
export function taskFirstLine(value, limit=180) {
 const first=clean(value).split(/\r?\n/).find(line=>line.trim())?.trim()||'';
 const chars=Array.from(first);return chars.length<=limit?first:chars.slice(0,limit-1).join('').trimEnd()+'…';
}
export function taskTheme(item) {
 return ['claude','chatgpt'].includes(item?.assignee?.platform)?item.assignee.platform:'office';
}
export function recordedTaskProgress(item) {
 const p=item?.progress,rows=p?.steps,completion=item?.completion||item?.taskControl?.completion;
 if(item?.state==='done'){
  const owner=completion?.ownerMarked===true,worker=completion?.workerReportedOutcome===true;
  return {mode:'complete',done:1,total:1,label:owner&&!worker?'Marked done by you':'Task completed',report:clean(owner?completion.ownerMessageId:p?.sourceMessageId),revision:clean(owner?completion.ownerAt:p?.revision)||clean(item.updatedAt)};
 }
 if(Array.isArray(rows)&&rows.length&&rows.every(s=>clean(s?.id)&&typeof s.completed==='boolean')&&new Set(rows.map(s=>s.id)).size===rows.length){
  const done=rows.filter(s=>s.completed).length;
  return {mode:'steps',done,total:rows.length,label:done+' of '+rows.length+' recorded steps complete',report:clean(p.sourceMessageId),revision:clean(p.revision)||clean(p.updatedAt)};
 }
 if(clean(p?.sourceMessageId)&&Array.isArray(p.completed)&&p.completed.every(s=>typeof s==='string')){
  const completed=p.completed.filter(s=>s.trim()).length;
  return {mode:'milestones',completed,label:completed+' completed '+(completed===1?'milestone':'milestones')+' reported; total not recorded',current:clean(p.current),report:p.sourceMessageId,revision:clean(p.revision)||clean(p.updatedAt)};
 }
 return {mode:'unknown',label:'Progress not yet reported; total not recorded',report:'',revision:''};
}
const last=new Map();
export function renderTaskProgress({h,item,scope='',className=''}) {
 const p=recordedTaskProgress(item),key=JSON.stringify([scope,item?.conversationId||item?.channelId||null,item?.id||null]);
 const signature=JSON.stringify([p.mode,p.done,p.total,p.completed,p.report,p.revision]);
 const prior=last.get(key),updated=!!prior&&prior!==signature&&!!p.report;
 last.set(key,signature);if(last.size>160)last.delete(last.keys().next().value);
 const attrs={class:'task-progress-presentation '+className,'data-task-theme':taskTheme(item),'data-progress-mode':p.mode,'data-progress-updated':String(updated),'data-progress-source':p.report||null};
 const meter=['steps','complete'].includes(p.mode)?h('progress',{class:'tpp-meter',max:p.total,value:p.done,'aria-label':'Task progress','aria-valuetext':p.label}):h('div',{class:'tpp-meter tpp-indeterminate',role:'progressbar','aria-label':'Task progress','aria-valuetext':p.label},
  p.mode==='milestones'&&p.completed?h('span',{class:'tpp-milestone-marks','aria-hidden':'true'},Array.from({length:Math.min(p.completed,20)},()=>h('span',{}))):null);
 return h('div',attrs,meter,h('span',{class:'tpp-caption'},['steps','complete'].includes(p.mode)?p.label:p.mode==='milestones'?p.completed+' '+(p.completed===1?'milestone':'milestones')+' recorded · total not recorded':'Awaiting a progress report'));
}
