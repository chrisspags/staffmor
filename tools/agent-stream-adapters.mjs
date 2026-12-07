import {isStaffmorName} from './codex-owned.mjs';
import {streamText,publicStreamEvent,streamDigest} from '../src/agent-streams.mjs';
import {BoundedNativeRetention,PUBLIC_TEXT_BYTES} from '../src/agent-stream-retention.mjs';
const fields=['provider','orgId','seatId','sessionId','taskId','channelId','claimId','turnId','generation'];
const token=x=>typeof x==='string'&&/^[A-Za-z0-9_.:/-]{1,200}$/.test(x);
const same=(a,b)=>a&&b&&fields.every(k=>a[k]===b[k]);
const canonical=d=>d&&fields.every(k=>token(d[k]))&&['codex','claude-code'].includes(d.provider)?Object.fromEntries(fields.map(k=>[k,d[k]])):null;
const bindingKey=d=>'binding:'+streamDigest(fields.map(k=>d[k]));
const itemKey=(d,id)=>'item:'+streamDigest([...fields.map(k=>d[k]),id]);
const terminal=s=>['completed','failed','interrupted','declined','observed'].includes(s);
const at=()=>new Date().toISOString();
const statusOf=s=>s==='completed'?'completed':s==='failed'?'failed':s==='interrupted'?'interrupted':s==='declined'?'declined':s==='inProgress'?'active':'observed';
function emitter(binding,item,{provider,kind,status,text,partial=false,parentId=null,order=0,extra={}}){
 return {generation:binding.generation,logicalId:provider+':'+binding.sessionId+':'+binding.turnId+':'+item,
  kind,status,text,partial,at:binding.at||at(),order,
  source:{provider,orgId:binding.orgId,channelId:binding.channelId,seatId:binding.seatId,sessionId:binding.sessionId,threadId:binding.sessionId,turnId:binding.turnId,taskId:binding.taskId,claimId:binding.claimId,itemId:item,...(parentId?{parentId}:{}),...extra}};
}
function rawCodexPublicItem(binding,item,order=0,statusOverride=null){
 if(!item?.id)return null;
 const itemStatus=statusOverride||item.status,base={provider:'codex',status:statusOf(itemStatus),order};
 if(item.type==='agentMessage')return emitter(binding,item.id,{...base,kind:'agent',text:item.text||'',partial:itemStatus==='inProgress'});
 if(item.type==='userMessage')return emitter(binding,item.id,{...base,kind:'owner',text:(item.content||[]).filter(c=>c.type==='text'||c.type==='inputText').map(c=>c.text||'').join('\n'),extra:item.clientId?{requestId:item.clientId}:{}});
 if(['commandExecution','mcpToolCall','dynamicToolCall'].includes(item.type)){
  const tool=item.type==='commandExecution'?'Shell command':streamText(item.tool||item.type),skill=item.type==='dynamicToolCall'&&['read_skill','apply_skill'].includes(item.tool);
  return emitter(binding,item.id,{...base,kind:skill?'skill':'tool',status:skill&&itemStatus==='inProgress'?'pending':base.status,text:skill?(itemStatus==='completed'&&item.success===true?'Skill invocation completed (following the skill is not inferred).':'Skill invocation pending or unconfirmed.'):'Tool: '+tool+(typeof item.command==='string'?'\n'+item.command:'')+(typeof item.aggregatedOutput==='string'?'\n'+item.aggregatedOutput:'')+((item.result?.content||item.contentItems||[]).filter(c=>['text','inputText'].includes(c?.type)).map(c=>'\n'+(c.text||'')).join(''))});
 }
 if(item.type==='fileChange')return emitter(binding,item.id,{...base,kind:'artifact',text:'File changes: '+(item.changes||[]).slice(0,20).map(c=>streamText(String(c.path||'file').split('/').at(-1))).join(', ')});
 if(['collabToolCall','collabAgentToolCall'].includes(item.type))return emitter(binding,item.id,{...base,kind:'exchange',text:(item.tool||'Agent exchange')+(item.prompt?'\n'+item.prompt:''),extra:{...(item.senderThreadId?{senderThreadId:item.senderThreadId}:{}),...(item.receiverThreadId||item.newThreadId?{receiverThreadId:item.receiverThreadId||item.newThreadId}:{}),...(Array.isArray(item.receiverThreadIds)?{receiverThreadIds:item.receiverThreadIds.slice(0,20)}:{})}});
 if(item.type==='reasoning')return emitter(binding,item.id,{...base,kind:'thinking',text:Array.isArray(item.summary)?item.summary.filter(x=>typeof x==='string').join('\n'):'Thinking status only. No user-visible summary was provided.'});
 return null;
}
export function codexPublicItem(binding,item,order=0,statusOverride=null){
 const raw=rawCodexPublicItem(binding,item,order,statusOverride);return raw?{...publicStreamEvent(raw),generation:binding.generation}:null;
}
function codexPublicItems(d,item,order=0,statusOverride=null){
 const first=codexPublicItem(d,item,order,statusOverride),out=first?[first]:[];
 if(item?.type==='collabAgentToolCall')for(const [thread,state]of Object.entries(item.agentsStates||{}))if(state.status==='completed')out.push(emitter(d,item.id+':child:'+thread,{provider:'codex',kind:'subtask',status:'completed',text:state.message||'The provider recorded this child agent as completed. No office parent-task completion is inferred.',parentId:item.id,order,extra:{receiverThreadId:thread}}));
 return out;
}

class Projection {
 constructor(listeners,retained=new BoundedNativeRetention()){if(!(retained instanceof BoundedNativeRetention))throw new TypeError('Use one shared native retention budget.');this.listeners=listeners;this.retained=retained;}
 admit(d){
  const binding=canonical(d);if(!binding)return false;
  const key=bindingKey(binding);if(this.retained.has(key))return !this.retained.stopped;
  return this.retained.put(key,{type:'binding',binding,history:'unavailable',inFlight:false});
 }
 retirement(valid){this.retained.retire(r=>r.binding&&!valid(r.binding));}
 binding(d){return this.retained.get(bindingKey(d));}
 history(d,value,inFlight=false){const r=this.binding(d);return !!r&&this.retained.put(bindingKey(d),{...r,history:value,inFlight},{nonterminal:inFlight});}
 item(d,id){return this.retained.get(itemKey(d,id));}
 emit(d,raw,input){
  if(!this.admit(d)||!raw||this.retained.stopped)return false;
  let safe;try{safe={...publicStreamEvent(raw),generation:d.generation};}catch{this.retained.markPartial();return false;}
  const key=itemKey(d,safe.source.itemId),old=this.retained.get(key);
  if(old?.terminal&&!terminal(safe.status))return false;
  const revision=streamDigest({...safe,at:null,order:0}),duplicate=old?.revisions.includes(revision);
  safe.at=old?.firstAt||safe.at;safe.order=old?.firstOrder??safe.order;
  const record={type:'item',binding:canonical(d),itemId:safe.source.itemId,kind:safe.kind,terminal:terminal(safe.status),firstAt:safe.at,firstOrder:safe.order,
   revisions:duplicate?old.revisions:[...(old?.revisions||[]),revision],event:safe,...(input!==undefined&&!terminal(safe.status)?{input}:{})};
  if(!this.retained.put(key,record,{nonterminal:!record.terminal}))return false;
  if(safe.partial)this.retained.markPartial();
  if(!duplicate)for(const fn of this.listeners)fn(safe);
  return !duplicate;
 }
 delta(d,id,delta,kind='agent',prefix=''){
  if(!this.admit(d)||this.retained.stopped||typeof delta!=='string')return;
  const old=this.item(d,id);if(old?.terminal||old?.retiredByTurn)return;
  const input=(old?.input||'')+delta;
  if(Buffer.byteLength(input,'utf8')>PUBLIC_TEXT_BYTES){this.retained.stop('public-fragment-capacity');return;}
  this.emit(d,emitter(d,id,{provider:d.provider,kind,status:'active',partial:true,text:prefix+input}),input);
 }
 summaryDelta(d,id,index,delta){
  if(!this.admit(d)||this.retained.stopped||typeof delta!=='string'||this.item(d,id)?.terminal||this.item(d,id)?.retiredByTurn)return;
  const key='block:'+streamDigest([...fields.map(k=>d[k]),id,index]),old=this.retained.get(key),input=(old?.input||'')+delta;
  if(Buffer.byteLength(input,'utf8')>PUBLIC_TEXT_BYTES){this.retained.stop('public-fragment-capacity');return;}
  if(!this.retained.put(key,{type:'block',binding:canonical(d),parentId:id,index,input},{nonterminal:true}))return;
  const text=this.retained.values().filter(r=>r.type==='block'&&same(r.binding,d)&&r.parentId===id).sort((a,b)=>a.index-b.index).map(r=>r.input).join('\n');
  this.emit(d,emitter(d,id,{provider:d.provider,kind:'thinking',status:'active',partial:true,text}));
 }
 finishItem(d,id){this.retained.retire(r=>r.type==='block'&&same(r.binding,d)&&r.parentId===id);}
 finishTurn(d){
  for(const r of this.retained.values())if(same(r.binding,d)&&((r.type==='item'&&!r.terminal)||r.type==='block')){
   const {input,...rest}=r;
   if(!this.retained.put(r.type==='item'?itemKey(d,r.itemId):'block:'+streamDigest([...fields.map(k=>d[k]),r.parentId,r.index]),{...rest,retiredByTurn:true},{nonterminal:true}))break;
   this.retained.markPartial();
  }
 }

 status(d){const s=this.retained.stats();return {history:s.stopped||s.partial?'partial':this.binding(d)?.history||'unavailable',retention:s,stopped:!!s.stopped};}
}

export function createCodexStreamPort({runtime,bindings,retention}){
 if(!runtime||typeof bindings!=='function')throw new TypeError('Use the existing owned runtime and original admitted turn bindings.');
 const listeners=new Set(),projection=new Projection(listeners,retention);let closed=false;
 const current=d=>{
  if(closed||!canonical(d)||d.provider!=='codex')return null;
  const b=bindings().find(b=>same(b,d)),s=b&&runtime.sessionFor(b.seatId);
  if(!projection.binding(d)?.sealed)return null;
  return b&&s?.threadId===b.sessionId&&!s.stop&&runtime.loaded.has(s.threadId)&&runtime.server&&!runtime.server.observeTransport?.().closed?b:null;
 };
 for(const d of bindings())if(d.provider==='codex'&&projection.admit(d)){const b=projection.binding(d);projection.retained.put(bindingKey(d),{...b,sealed:true});}
 const sweep=()=>projection.retirement(d=>d.provider!=='codex'||!!current(d));
 const emit=(d,e)=>projection.emit(d,e);
 const observeApproval=m=>{sweep();const p=m.params||{};for(const d of bindings())if(current(d)&&d.sessionId===p.threadId&&d.turnId===p.turnId&&/requestApproval$/.test(m.method))emit(d,emitter(d,'approval:'+m.id,{provider:'codex',kind:'approval',status:'pending',text:'Provider approval requested. No approval was granted by Staffmor.',extra:{requestId:String(m.id),...(p.itemId?{parentId:p.itemId}:{})}}));};
 const offApproval=runtime.onServerRequest?.(observeApproval);
 const off=runtime.onEvent(m=>{
  sweep();const p=m.params||{},turnId=p.turnId||p.turn?.id||p.request?.params?.turnId,threadId=p.threadId||p.request?.params?.threadId;
  for(const d of bindings().filter(d=>d.provider==='codex'&&d.sessionId===threadId&&d.turnId===turnId)){
   if(!current(d)||!projection.admit(d))continue;
   if(m.method==='staffmor/approvalDeclined'){const req=p.request,rp=req?.params||{};if(rp.threadId===d.sessionId&&rp.turnId===d.turnId)emit(d,emitter(d,'approval:'+req.id,{provider:'codex',kind:'approval',status:'declined',text:'The existing owning connector declined this approval request.',extra:{requestId:String(req.id)}}));}
   else if(m.method==='item/started'||m.method==='item/completed'){
    for(const e of codexPublicItems(d,p.item,0,p.item?.status||(m.method==='item/completed'?'completed':'inProgress')))emit(d,e);
    if(m.method==='item/completed'&&!projection.retained.stopped)projection.finishItem(d,p.item?.id);
   }
   else if(m.method==='item/agentMessage/delta'&&p.itemId)projection.delta(d,p.itemId,p.delta);
   else if(['item/commandExecution/outputDelta','item/fileChange/outputDelta'].includes(m.method)&&p.itemId)projection.delta(d,p.itemId,p.delta,'tool','Tool output:\n');
   else if(m.method==='item/reasoning/summaryTextDelta'&&p.itemId){
    const index=Number.isSafeInteger(p.summaryIndex)&&p.summaryIndex>=0?p.summaryIndex:0;
    projection.summaryDelta(d,p.itemId,index,p.delta);
   }else if(m.method==='turn/started'||m.method==='turn/completed'){
    const status=statusOf(p.turn?.status||(m.method==='turn/completed'?'completed':'inProgress'));
    emit(d,emitter(d,'turn:'+turnId,{provider:'codex',kind:'turn',status,text:'Turn '+status}));
    if(m.method==='turn/completed'&&!projection.retained.stopped)projection.finishTurn(d);
   }
  }
 });
 return {
  sessions:()=>bindings().filter(d=>d.provider==='codex'),subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},approval:observeApproval,
  async replay(d){
   sweep();if(!current(d)||!projection.admit(d)||projection.binding(d).history!=='unavailable'||projection.binding(d).attempted)return;
   const b=projection.binding(d);if(!projection.retained.put(bindingKey(d),{...b,attempted:true,inFlight:true},{nonterminal:true}))return;
   const original=canonical(current(d));
   try{
    const meta=await runtime.server.request('thread/read',{threadId:d.sessionId,includeTurns:false});
    if(!same(original,current(d))||meta?.thread?.id!==d.sessionId||!isStaffmorName(meta.thread.name))return;
    const page=await runtime.server.request('thread/items/list',{threadId:d.sessionId,turnId:d.turnId,limit:40,sortDirection:'desc'});
    if(!same(original,current(d))||!Array.isArray(page?.data)||page.data.length>40||page.data.some(e=>e.turnId!==d.turnId||!e.item?.id))return;
    if(!projection.history(d,'partial',true))return;
    for(const [i,entry]of [...page.data].reverse().entries()){
     if(projection.item(d,entry.item.id))continue;
     const start=entry.startedAtMs,time=Number.isSafeInteger(start)&&Number.isFinite(new Date(start).getTime())?new Date(start).toISOString():d.at;
     for(const e of codexPublicItems({...d,...(time?{at:time}:{})},entry.item,i,entry.item.status||(Number.isSafeInteger(entry.completedAtMs)?'completed':null)))emit(d,e);
     if(projection.retained.stopped)break;
    }
   }catch{ }
   finally{sweep();if(current(d)&&!projection.retained.stopped)projection.history(d,projection.binding(d)?.history||'unavailable',false);}
  },
  async status(d){
   sweep();const b=current(d),s=b&&runtime.sessionFor(d.seatId),state=runtime.threadState.get(d.sessionId),r=projection.status(d);
   return {live:!!b&&!r.stopped,history:r.history,active:!!b&&state?.activeTurnId===d.turnId&&state.status==='active',steering:!!b&&!r.stopped&&!s.contextJournal,retention:r.retention,
    reason:r.stopped?'Native intake stopped at bounded retention capacity. Unresolved work and emitted revision metadata are retained; visible history is partial.':!b?'The original owning runtime is not loaded.':s.contextJournal?'This session requires its existing protected-input journal; a bounded steer port is not bound.':'Replay includes only the original admitted turn. Native file previews and other app chats are unavailable.'};
  },
  async steer(d,input){
   if(!current(d)||projection.retained.stopped||runtime.sessionFor(d.seatId)?.contextJournal)return {unavailable:true};
   const {thread}=await runtime.server.request('thread/read',{threadId:d.sessionId,includeTurns:true});
   if(!current(d)||thread?.id!==d.sessionId||!isStaffmorName(thread.name)||!thread.turns?.some(t=>t.id===d.turnId&&t.status==='inProgress'))return {unavailable:true};
   const out=await runtime.server.request('turn/steer',{threadId:d.sessionId,expectedTurnId:input.expectedTurnId,clientUserMessageId:input.clientId,input:[{type:'text',text:input.text}]});
   return {accepted:out?.turnId===d.turnId,turnId:out?.turnId};
  },
  retentionBudget:projection.retained,retention:()=>projection.retained.stats(),
  close(){closed=true;off?.();offApproval?.();listeners.clear();projection.retained.retire(r=>r.binding.provider==='codex');}
 };
}

export function createClaudeStreamPort({session,bindings,retention}){
 const listeners=new Set(),projection=new Projection(listeners,retention);let closed=false;
 for(const d of bindings())if(d.provider==='claude-code'&&d.sessionId===session.sessionId)projection.admit(d);
 const valid=d=>!closed&&canonical(d)&&projection.binding(d)&&bindings().some(b=>same(b,d))&&session.sessionId===d.sessionId;
 const sweep=()=>projection.retirement(d=>d.provider!=='claude-code'||!closed&&bindings().some(b=>same(b,d))&&session.sessionId===d.sessionId);
 const emit=(d,e)=>projection.emit(d,e);
 const receive=m=>{
  sweep();for(const d of bindings().filter(d=>d.provider==='claude-code'&&valid(d)&&m.session_id===d.sessionId)){
   if(projection.retained.stopped)continue;
   const parent=m.parent_tool_use_id||null;
   if(m.type==='assistant'||m.type==='user')for(const [i,b]of(m.message?.content||[]).entries()){
    const id=b.id||m.message?.id&&m.message.id+':'+i||m.uuid&&m.uuid+':'+i;if(!id)continue;
    if(b.type==='text')emit(d,emitter(d,id,{provider:'claude-code',kind:m.type==='user'?'owner':'agent',status:'observed',text:b.text,parentId:parent}));
    if(b.type==='thinking'||b.type==='redacted_thinking')emit(d,emitter(d,id,{provider:'claude-code',kind:'thinking',status:'observed',text:'Thinking status observed. User-visible summary text is unavailable on this adapter.',parentId:parent}));
    if(b.type==='tool_use')emit(d,emitter(d,b.id,{provider:'claude-code',kind:b.name==='Agent'?'exchange':'tool',status:'active',text:'Tool: '+(b.name||''),parentId:parent}));
    if(b.type==='tool_result'){const output=typeof b.content==='string'?b.content:Array.isArray(b.content)?b.content.filter(c=>c?.type==='text'&&typeof c.text==='string').map(c=>c.text).join('\n'):'';emit(d,emitter(d,b.tool_use_id,{provider:'claude-code',kind:'tool',status:b.is_error?'failed':'completed',text:(b.is_error?'Tool failed.':'Tool completed.')+(output?'\n'+output:''),parentId:parent}));}
   }
   if(m.type==='stream_event'&&!parent){
    const e=m.event,b=projection.binding(d);
    if(e?.type==='message_start'&&token(e.message?.id))projection.retained.put(bindingKey(d),{...b,messageId:e.message.id});
    const id=projection.binding(d)?.messageId;
    if(e?.type==='content_block_delta'&&e.delta?.type==='text_delta'&&id&&Number.isSafeInteger(e.index)&&e.index>=0)projection.delta(d,id+':'+e.index,e.delta.text);
   }
   if(m.type==='result'){
    emit(d,emitter(d,m.uuid||'result:'+d.turnId,{provider:'claude-code',kind:'turn',status:m.is_error?'failed':m.subtype==='success'?'completed':'interrupted',text:m.is_error?'Turn failed.':m.subtype==='success'?'Turn completed.':'Turn interrupted.'}));
    if(!projection.retained.stopped)projection.finishTurn(d);
   }
  }
 };
 const off=session.subscribe?.(receive);
 return {
  sessions:()=>bindings().filter(d=>d.provider==='claude-code'),subscribe(f){listeners.add(f);return()=>listeners.delete(f);},
  async replay(d){
   sweep();if(!valid(d)||projection.retained.stopped||typeof session.getTurnMessages!=='function'||projection.binding(d)?.attempted)return;
   const b=projection.binding(d);if(!projection.retained.put(bindingKey(d),{...b,attempted:true,inFlight:true},{nonterminal:true}))return;
   try{const messages=await session.getTurnMessages({...d},{limit:40});if(!valid(d)||!Array.isArray(messages)||messages.length>40)return;projection.history(d,'partial',true);for(const m of messages){receive(m);if(projection.retained.stopped)break;}}
   catch{ }
   finally{sweep();if(valid(d)&&!projection.retained.stopped)projection.history(d,projection.binding(d)?.history||'unavailable',false);}
  },
  async status(d){
   sweep();const r=projection.status(d);return {live:!!valid(d)&&!r.stopped&&typeof session.subscribe==='function',history:valid(d)?r.history:'unavailable',active:!!valid(d)&&session.activeTurnId===d.turnId,steering:!!valid(d)&&!r.stopped&&typeof session.enqueueInput==='function',retention:r.retention,
    reason:r.stopped?'Native intake stopped at bounded retention capacity. Unresolved work and revision metadata remain retained; history is partial.':typeof session.getTurnMessages!=='function'?'Saved session history has no original admitted-turn mapping on this owning port. Cached original live events remain available.':'Original admitted-turn replay is partial; child output is complete blocks only, with no child token deltas.'};
  },
  async steer(d,input){if(!valid(d)||projection.retained.stopped||session.activeTurnId!==d.turnId||typeof session.enqueueInput!=='function')return {unavailable:true};await session.enqueueInput({type:'user',uuid:input.clientId,session_id:d.sessionId,parent_tool_use_id:null,message:{role:'user',content:input.text}},d.turnId);return {};},
  approval(m,d){if(valid(d))emit(d,emitter(d,'approval:'+m.id,{provider:'claude-code',kind:'approval',status:'pending',text:'Provider approval requested. Use the original provider approval control.',extra:{requestId:String(m.id)}}));},
  retentionBudget:projection.retained,retention:()=>projection.retained.stats(),close(){closed=true;off?.();listeners.clear();projection.retained.retire(r=>r.binding.provider==='claude-code');}
 };
}
export function combineStreamPorts(ports){
 const current=ports.filter(Boolean),budgets=new Set(current.map(p=>p.retentionBudget).filter(Boolean));
 if(budgets.size>1||current.some(p=>!p.retentionBudget))throw new TypeError('Combined native ports require one shared 512 KiB retention budget before subscribing.');
 return {sessions:()=>current.flatMap(p=>p.sessions()),subscribe(fn){const offs=current.map(p=>p.subscribe(fn));return()=>offs.forEach(f=>f());},
  replay(d){return current.find(p=>p.sessions().some(b=>same(b,d)))?.replay(d);},status(d){return current.find(p=>p.sessions().some(b=>same(b,d)))?.status(d)||{live:false,history:'unavailable',active:false,steering:false};},
  steer(d,input){return current.find(p=>p.sessions().some(b=>same(b,d)))?.steer(d,input)||{unavailable:true};},close(){current.forEach(p=>p.close());}};
}
