const id=value=>typeof value==='string'&&/^msg_[a-z0-9]+$/.test(value);
const time=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?Date.parse(value):null;
export function currentInboxTaskContext(item){
 const p=item?.progress,r=item?.request,asked=time(r?.createdAt||r?.at),updated=time(p?.updatedAt);
 if(!id(item?.id)||!id(r?.id)||!p||p.version!==1||p.stepId!==item.id||!id(p.taskId)||!id(p.sourceMessageId)||!/^[a-f0-9]{64}$/.test(p.revision||'')||!['owner','worker'].includes(p.authorType)||typeof p.actorId!=='string'||!p.actorId||asked===null||updated===null||updated<=asked)return null;
 if(!Array.isArray(p.completed)||p.completed.length>20||p.completed.some(x=>typeof x!=='string'||x.length>280)||typeof p.current!=='string'||p.current.length>280||typeof p.next!=='string'||p.next.length>280||typeof p.blocker!=='string'||p.blocker.length>500||!p.current.trim()&&!p.blocker.trim())return null;
 return {completed:[...p.completed],current:p.current,next:p.next,blocker:p.blocker,updatedAt:p.updatedAt,sourceMessageId:p.sourceMessageId,authorType:p.authorType};
}
export function hasCurrentOwnerRequestContext(item){return !!currentInboxTaskContext(item)&&(!item.blocker||item.blocker.code==='owner-help'&&item.blocker.actionKind==='owner-decision');}
export function renderRecordedInboxBlocker({h,item,renderBlocker,compact=false}){
 if(!item.blocker||typeof renderBlocker!=='function')return null;
 const original=renderBlocker(item,compact);
 return hasCurrentOwnerRequestContext(item)?h('details',{},h('summary',{},'Original blocker and decision record'),original):original;
}
export function renderInboxTaskContext({h,item,compact=false}){
 const p=currentInboxTaskContext(item);if(!p)return null;
 return h('div',{class:'request','data-inbox-current-context':p.sourceMessageId,'aria-label':'Current recorded task status'},
  h('b',{},'Current task status'),p.current?h('p',{class:'body'},p.current):null,
  p.blocker?h('p',{class:'body'},'Blocker: '+p.blocker):null,
  h('small',{class:'hint'},(p.authorType==='owner'?'Recorded by you':'Recorded by the assigned agent')+' · '+p.updatedAt.replace('T',' ').replace(/\.\d{3}Z$/,' UTC')),
  compact?null:h('details',{},h('summary',{},'Recorded milestones and original request'),
   p.completed.length?h('p',{class:'body'},'Completed: '+p.completed.join('; ')):null,p.next?h('p',{class:'body'},'Next: '+p.next):null,
   h('p',{class:'body'},'Original request: '+item.request.text),h('p',{class:'hint'},'The original request and owner controls remain active until its actual outcome is verified.')));
}
