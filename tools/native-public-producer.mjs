import {PublicRetention} from '../src/native-public-retention.mjs';
import {streamDigest} from '../src/agent-streams.mjs';
import {binding,sameBinding,projectVisible,visibleDigest,encodePage,refuse,INITIAL_ITEMS,INCREMENTAL_ITEMS} from '../src/native-public-protocol.mjs';
const terminal=s=>['completed','failed','interrupted','declined','observed'].includes(s);
export function createOriginalPublicProducer({originalBinding,authorizeOriginal,sharedBudget}){
 const b=binding(originalBinding);
 if(typeof authorizeOriginal!=='function'||!(sharedBudget instanceof PublicRetention))refuse('ORIGINAL_HOST_SHARED_AUTHORITY_REQUIRED');
 const retained=sharedBudget,identity=streamDigest(b),metaKey='export:'+identity,key=id=>'visible:'+streamDigest([identity,id]),changeKey=n=>'change:'+identity+':'+n;
 let closed=false;
 if(retained.get(metaKey))refuse('ORIGINAL_EXPORT_ALREADY_PRESENT');
 const admitted=retained.commit([{key:metaKey,body:{type:'export',identity,binding:b,next:0,floor:0,served:0}}]);
 const authorized=()=>admitted&&!closed&&authorizeOriginal(b)===true;
 const status=()=>({available:authorized(),history:'partial',retention:retained.stats(),reason:!authorized()?'REVOKED':retained.stopped?'HOST_CAPACITY':null});
 const base=after=>({format:'staffmor.native-public-page',version:1,binding:b,after,through:after,history:'partial',more:false,stopped:retained.stopped,reason:retained.stopped?'HOST_CAPACITY':null,items:[]});
 return {
  binding:b,
  recordVisible(value){
   if(!authorized())return {state:'unavailable',reason:'REVOKED'};
   if(retained.stopped)return {state:'stopped',reason:'HOST_CAPACITY'};
   const item=projectVisible(value),old=retained.get(key(item.id)),digest=visibleDigest(item);
   if(old){
    if(item.position!==old.position)refuse('PUBLIC_POSITION_CHANGED');
    if(item.revision<old.revision)refuse('PUBLIC_REVISION_REGRESSION');
    if(item.revision===old.revision){if(digest!==old.digest)refuse('PUBLIC_REVISION_REUSED');return {state:'duplicate'};}
    if(old.terminal&&!terminal(item.status))refuse('PUBLIC_TERMINAL_REGRESSION');
   }
   const meta=retained.get(metaKey);if(meta.next===Number.MAX_SAFE_INTEGER)refuse('PUBLIC_REVISION_EXHAUSTED');
   const n=meta.next+1,originalAt=old?.firstAt||item.at,visible={...item,at:originalAt};
   const changes=[{key:key(item.id),nonterminal:!terminal(item.status),body:{type:'visible',identity,binding:b,itemId:item.id,position:item.position,firstAt:originalAt,revision:item.revision,digest,terminal:terminal(item.status)}},{key:changeKey(n),body:{type:'change',identity,change:n,item:visible}},{key:metaKey,body:{...meta,next:n}}];
   if(!retained.commit(changes))return {state:'stopped',reason:'HOST_CAPACITY'};
   return {state:'recorded',change:n};
  },
  readPage({binding:requested,after=0,limit=after===0?INITIAL_ITEMS:INCREMENTAL_ITEMS}){
   if(!sameBinding(b,requested)||!Number.isSafeInteger(after)||after<0||!Number.isSafeInteger(limit)||limit<1||limit>(after===0?INITIAL_ITEMS:INCREMENTAL_ITEMS))refuse('PUBLIC_READ_SCOPE');
   const out=base(after),meta=retained.get(metaKey);
   if(!authorized()){out.stopped=true;out.reason='REVOKED';return encodePage(out);}
   if(after>meta.next)refuse('PUBLIC_CURSOR');
   if(after!==0&&after<meta.floor){out.stopped=true;out.reason='CURSOR_RETIRED';return encodePage(out);}
   let rows=retained.values().filter(r=>r.type==='change'&&r.identity===identity&&r.change>after).sort((a,c)=>a.change-c.change);
   if(after===0)rows=rows.slice(-limit);
   for(const row of rows.slice(0,limit)){
    const candidate={...out,through:row.change,items:[...out.items,{change:row.change,item:row.item}]};
    try{encodePage(candidate);}catch(e){if(e.code!=='PUBLIC_PAGE_BYTES')throw e;break;}
    out.through=candidate.through;out.items=candidate.items;
   }
   out.more=rows.length>out.items.length;
   if(!retained.commit([{key:metaKey,body:{...meta,served:Math.max(meta.served,out.through)}}],{drain:true}))return encodePage({...base(after),stopped:true,reason:'HOST_CAPACITY'});
   return encodePage(out);
  },
  acknowledge({binding:requested,through}){
   if(!authorized()||!sameBinding(b,requested))refuse('PUBLIC_ACK_SCOPE');
   const meta=retained.get(metaKey);if(!Number.isSafeInteger(through)||through<meta.floor||through>meta.served)refuse('PUBLIC_ACK_CURSOR');
   const removals=retained.values().filter(r=>r.type==='change'&&r.identity===identity&&r.change<=through).map(r=>({key:changeKey(r.change),remove:true}));
   if(!retained.commit([...removals,{key:metaKey,body:{...meta,floor:through}}],{drain:true}))return {state:'stopped',reason:'HOST_CAPACITY'};
   return {state:'acknowledged',through};
  },
  status,close(){closed=true;retained.retire(r=>r.identity===identity);}
 };
}
