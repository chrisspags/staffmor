const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
const stable=(next,old)=>JSON.stringify(next)===JSON.stringify(old)?old:freeze(next);
export function createNativeProjection(){
 const listeners={workspace:new Set(),conversation:new Set(),office:new Set()};
 let views={workspace:null,conversation:null,office:null};
 const ports=Object.fromEntries(Object.keys(listeners).map(k=>[k,{getSnapshot:()=>views[k],subscribe:fn=>{listeners[k].add(fn);return()=>listeners[k].delete(fn);}}]));
 function publish(next){for(const k of Object.keys(listeners)){const value=stable(next[k],views[k]);if(value!==views[k]){views[k]=value;for(const fn of listeners[k])fn();}}}
 return {ports,publish};
}
export function nativeScopeAllowed(c){return Boolean(c.identity&&c.owner===true&&c.sameOffice&&c.channels?.length&&c.draftsCurrent);}
export function projectNativeViews(c,waiting={ids:[],state:'unknown'},floor=null){
 const allowed=nativeScopeAllowed(c),channels=allowed?c.channels:[],channel=channels.find(x=>x.id===c.channelId),selected=channel?.id||null;
 const canonical=selected?c.messages||[]:[],seen=new Set(),operations=new Map((c.outbox||[]).filter(x=>x.message?.id).map(x=>[x.message.id,x.clientId]));
 const rows=[];
 for(const m of canonical){if(m.channelId!==selected||typeof m.id!=='string'||!Number.isSafeInteger(m.seq)||m.seq<1||seen.has(m.id))continue;seen.add(m.id);rows.push({id:m.id,seq:m.seq,text:typeof m.text==='string'?m.text:'',author:m.who||'Teammate',mine:m.mine===true,revision:m.updatedAt??null,bodyComplete:m.bodyComplete===true,operationId:operations.get(m.id)||(m.mine===true&&typeof m.clientId==='string'?m.clientId:null),kind:m.kind??null,replyToId:m.replyTo,requiresTools:m.kind!=='message'||Boolean(m.taskControl||m.ownerDecision||m.workBlocker||m.request)});}
 rows.sort((a,b)=>a.seq-b.seq);
 const posted=new Set(canonical.map(m=>m.clientId).filter(Boolean));
 const jobs=selected?(c.outbox||[]).filter(x=>!posted.has(x.clientId)&&!seen.has(x.message?.id)):[];
 const pending=jobs.map(x=>({id:x.clientId,text:x.text,state:x.state==='confirmed'?'office-saved':x.state==='rejected'||x.sendOutcome==='rejected'?'not-applied':x.state==='sending'&&c.saved!==false&&!x.check?'device-saved':'outcome-unknown',canonicalId:x.message?.id||null,detail:x.error||(c.saved===false?'This window could not retain the original request. Keep it open.':x.state==='sending'?'The original request is not confirmed by the office.':'Check this original request without resending it.')}));
 const specialJobs=jobs.some(x=>x.replyTo||x.taskId||x.target||x.addressed||x.broadcast||x.attachments?.length||x.selectedSkillKeys?.length||x.selectedSkillsInvalid);
 const specialDraft=Boolean(c.draft?.replyTo||c.draft?.target||c.draft?.about||c.draft?.attachments?.length||c.draft?.mentions?.length||/@/.test(c.draft?.text||''));
 const supported=Boolean(allowed&&selected&&c.loaded&&c.routePlain&&!c.forceNative&&!c.historical&&!c.gaps?.length&&!c.newer&&rows.length===canonical.length&&rows.every(r=>r.bodyComplete&&(r.replyToId===null||typeof r.replyToId==='string'&&r.replyToId.length>0))&&!canonical.some(m=>m.attachments?.length)&&!specialJobs);
 const office=Boolean(channel?.kind==='room'&&!channel.conversation&&!channel.private&&!channel.staffmor);
 const officeEligible=Boolean(supported&&office&&rows.every(r=>['message','assignment','handoff','report'].includes(r.kind)));
 const dmEligible=Boolean(supported&&!office&&!channel?.staffmor&&!channel?.private&&!specialDraft&&c.messageLimit>=8000&&rows.every(r=>r.kind==='message'&&r.replyToId===null));
 const identity=allowed?c.identity:'',generation=selected?c.generation:null;
 const workspace={identity,available:allowed,selected,rooms:channels.filter(x=>x.kind==='room'&&!x.conversation&&!x.private&&!x.staffmor).map(x=>({id:x.id,name:x.name})),chats:channels.filter(x=>x.kind==='direct'||x.conversation).map(x=>({id:x.id,name:x.name})),inbox:allowed,tasks:allowed,chatTools:allowed};
 const conversation={identityKey:identity,channelId:selected,generation,title:channel?.name||'Choose a conversation',channels:channels.map(x=>({id:x.id,name:x.name,kind:x.kind,unread:Number.isSafeInteger(x.unread)?x.unread:0})),rows,pending,draft:selected?c.draft?.text||'':'',coverage:allowed?(c.coverage||[]).map(r=>({...r})):[],gapBeforeIds:allowed?[...(c.gaps||[])]:[],olderState:c.olderState||'unavailable',olderBefore:c.olderBefore??null,loading:c.loading||'waiting',online:Boolean(c.online),canView:allowed,canSend:Boolean(dmEligible&&c.online),persistenceWarning:c.saved===false,error:allowed?c.draft?.error||'':'',scopeSupported:dmEligible,arrivals:0};
 const officeView={visit:office?[identity,selected,generation].join(':'):'',channelId:office?selected:null,generation:office?generation:null,title:'Office',eligible:officeEligible,rows:office?rows:[],pending:office?pending:[],waitingIds:office?waiting.ids:[],waitingState:office?waiting.state:'unknown',unreadFromSeq:office?floor:null,olderState:conversation.olderState,online:conversation.online,loading:conversation.loading,persistenceWarning:conversation.persistenceWarning};
 return {workspace,conversation,office:officeView,mode:officeEligible?'office':dmEligible?'conversation':'fallback'};
}
export function nativeVisibleProof({identity,generation,channelId,route,ready,visible,rows,hidden,blocked,current}){
 if(hidden||blocked||!current||!identity||!generation||!channelId||ready?.route!==route||!Array.isArray(ready.coverage))return [];
 const accepted=new Set(rows.filter(r=>r.bodyComplete&&Number.isSafeInteger(r.seq)).map(r=>r.seq));
 return [...new Set(visible)].filter(seq=>accepted.has(seq)&&ready.coverage.some(r=>seq>r.afterSeq&&seq<=r.throughSeq));
}
