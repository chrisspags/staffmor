const token=x=>typeof x==='string'&&/^[A-Za-z0-9_.:/-]{1,200}$/.test(x);
const kinds=new Set(['owner','agent','tool','artifact','exchange','approval','turn','skill','steering','thinking','task','subtask']);
const contextKey=c=>c?.history?JSON.stringify([true,c.filter||'all',c.agentId||null,c.dateFrom||null,c.dateTo||null]):JSON.stringify([c?.channelId,c?.taskId||null]);
const statuses=new Set(['active','completed','failed','interrupted','pending','accepted','unavailable','declined','observed']);
export function checkedStream(v,context,after){
 if(!v||v.format!=='staffmor.agent-stream'||v.version!==1||!token(v.orgId)||contextKey(v.context)!==contextKey(context)||v.after!==after||!Number.isSafeInteger(v.through)||v.through<after||!Array.isArray(v.events)||v.events.length>40||!Array.isArray(v.sources)||v.sources.length>100)throw new Error('The selected activity reply could not be verified.');
 let seq=after;for(const e of v.events){if(!token(e.logicalId)||!Number.isSafeInteger(e.seq)||e.seq<=seq||!kinds.has(e.kind)||!statuses.has(e.status)||typeof e.text!=='string'||e.text.length>6000||!e.source||e.source.orgId!==v.orgId||!token(e.source.itemId)||!token(e.source.channelId)||!['office','codex','claude-code'].includes(e.source.provider))throw new Error('The original event identity could not be verified.');seq=e.seq;}
 if(seq>v.through||(!context.history&&seq!==v.through))throw new Error('The replay cursor could not be verified.');
 for(const s of v.sources)if(!['office','codex','claude-code'].includes(s.provider)||!['connected','history-only','partial-history','unavailable'].includes(s.state)||![true,false].includes(s.live)||![true,false].includes(s.steering))throw new Error('The source capability could not be verified.');
 return v;
}
export function mergeStream(previous,events){
 const next=new Map(previous);for(const e of events){const old=next.get(e.logicalId);if(!old||e.seq>old.seq)next.set(e.logicalId,{...e,firstSeq:old?.firstSeq??e.seq,firstAt:old?.firstAt??e.at});}
 return next;
}
const element=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const provider=p=>p==='codex'?'Codex':p==='claude-code'?'Claude Code':'Office';
export function createAgentTimeline({read,steer,getDraft,renderFiles=null,sourceHref=null,uuid=()=>crypto.randomUUID(),interval=3000,visible=()=>document.visibilityState!=='hidden'}){
 const panels=new Map();
 let closed=false;
 const wake=()=>{for(const state of panels.values()){clearTimeout(state.timer);state.timer=null;if(visible())state.activate(true);}};
 document.addEventListener('visibilitychange',wake);
 window.addEventListener('online',wake);
 function panel(context,{label='Task activity',orgId=null}={}){
  const key=JSON.stringify([orgId,context]);if(panels.has(key)){const prior=panels.get(key);panels.delete(key);panels.set(key,prior);queueMicrotask(prior.activate);return prior.node;}
  if(panels.size>=12){for(const [k,s] of panels){if(panels.size<12)break;if(!s.node.isConnected&&!s.node.open&&!s.busy){s.epoch++;s.wakePending=false;clearTimeout(s.timer);s.timer=null;panels.delete(k);}}}
  const node=element('details',null,'agent-timeline');node.dataset.streamContext=key;node.dataset.live='agent-timeline:'+key;
  const summary=element('summary',label),status=element('p','Open to check original sources.','hint'),sourceList=element('div',null,'stream-sources'),list=element('ol',null,'stream-events'),controls=element('div',null,'stream-controls');
  list.setAttribute('aria-label','Original messages and agent activity');list.tabIndex=0;
  const select=element('select');select.setAttribute('aria-label','Original task session for steering');
  const send=element('button','Steer selected session with composer draft','btn quiet');send.type='button';send.disabled=true;
  const receipt=element('p',null,'hint');receipt.setAttribute('role','status');
  const check=element('button','Check sources','btn quiet');check.type='button';
  controls.append(select,send,check,receipt);node.append(summary,status,sourceList,list,controls);
  const state={node,events:new Map(),cursor:0,sources:[],busy:false,epoch:0,timer:null,request:null,rows:new Map(),wakePending:false,activationScheduled:false};panels.set(key,state);
  let immediate=false;
  const schedule=()=>{clearTimeout(state.timer);state.timer=null;if(!closed&&visible()&&node.open&&node.isConnected)state.timer=setTimeout(update,immediate?30:interval);};
  const capabilities=()=>{
   const old=select.value;select.replaceChildren();
   for(const s of state.sources.filter(s=>s.sessionId)){const o=element('option',provider(s.provider)+' · '+s.taskId+' · '+(s.active?'active':'inactive'));o.value=s.sessionId;select.append(o);}
   if([...select.options].some(x=>x.value===old))select.value=old;
   const chosen=state.sources.find(s=>s.sessionId===select.value);send.disabled=!!state.request||!chosen?.steering;
  };
  const paint=()=>{
   sourceList.replaceChildren(...state.sources.map(s=>element('p',provider(s.provider)+' · '+s.state+' · history '+s.history+(s.reason?' · '+s.reason:''),'hint')));
   const atBottom=list.scrollHeight-list.clientHeight-list.scrollTop<20,top=list.scrollTop;const box=list.getBoundingClientRect();const anchor=[...list.children].find(n=>n.getBoundingClientRect().bottom>box.top);const anchorTop=anchor?.getBoundingClientRect().top;let position=0;
   const taskNewestFirst=Boolean(context.taskId&&!context.history);
   for(const e of [...state.events.values()].sort((a,b)=>taskNewestFirst?(Date.parse(b.at)-Date.parse(a.at)||b.seq-a.seq):(Date.parse(a.firstAt)-Date.parse(b.firstAt)||a.firstSeq-b.firstSeq))){
    let row=state.rows.get(e.logicalId);
    if(!row){row=element('li');const meta=element('small',null,'hint'),body=e.kind==='thinking'?element('details'):element('div');if(e.kind==='thinking')body.append(element('summary','User-visible thinking'));const text=element('pre');body.append(text);const provenance=element('details');provenance.append(element('summary','Original source'),element('pre'));row.append(meta,body,provenance);state.rows.set(e.logicalId,row);}
    if(list.children[position]!==row)list.insertBefore(row,list.children[position]||null);position++;
    row.firstChild.textContent=provider(e.source.provider)+' · '+e.kind+' · '+e.status+(e.source.taskId?' · Task '+e.source.taskId:' · Original chat')+' · '+new Date(taskNewestFirst?e.at:e.firstAt).toLocaleString()+(e.partial?' · partial':'');
    row.children[1].querySelector('pre').textContent=e.text;
    let files=row.querySelector('.stream-files');if(!files){files=element('div',null,'stream-files');row.append(files);}files.replaceChildren();if(renderFiles){const rendered=renderFiles(e);if(rendered)files.append(rendered);}else for(const f of e.files||[]){const a=element('a','Download '+f.name);a.href='/api/orgs/'+encodeURIComponent(e.source.orgId)+'/attachments/'+encodeURIComponent(f.id);a.setAttribute('download',f.name);files.append(a);if(f.preview||['image/png','image/jpeg','image/webp','image/gif'].includes(f.mime)){const preview=element('details'),head=element('summary','Preview '+f.name);preview.append(head);preview.addEventListener('toggle',()=>{if(preview.open&&!preview.querySelector('img')){const img=element('img');img.alt=f.name;img.loading='lazy';img.src=a.href+(f.preview?'?variant=preview':'');preview.append(img);}});files.append(preview);}}
    let returnLink=row.querySelector('.stream-return');if(!returnLink){returnLink=element('a','Return to original conversation','stream-return');row.append(returnLink);}returnLink.href=sourceHref?sourceHref(e.source):'#/org/'+encodeURIComponent(e.source.orgId)+'/channel/'+encodeURIComponent(e.source.channelId)+(e.source.taskId?'/thread/'+encodeURIComponent(e.source.taskId):'/'+encodeURIComponent(e.source.itemId));
    row.children[2].querySelector('pre').textContent=Object.entries(e.source).map(([k,v])=>k+': '+v).join('\n');
   }
   if(taskNewestFirst&&top<20)list.scrollTop=0;else if(!taskNewestFirst&&atBottom)list.scrollTop=list.scrollHeight;else list.scrollTop=top+(anchor?anchor.getBoundingClientRect().top-anchorTop:0);
   capabilities();
  };
  async function update(){
   if(closed||!visible()||state.busy||!node.open||!node.isConnected)return;state.busy=true;const epoch=state.epoch;
   try{
    const v=checkedStream(await read(context,state.cursor,orgId),context,state.cursor);
    if(epoch!==state.epoch||!node.isConnected||!node.open)return;
    if(orgId&&v.orgId!==orgId)throw new Error('Office context changed.');
    state.events=mergeStream(state.events,v.events);state.cursor=v.through;state.sources=v.sources;paint();status.textContent=context.history?(state.events.size?`${state.events.size} matching records${v.more?' · loading more…':''}`:v.more?'Checking matching history…':'No records match these filters.'):(v.more?'More original history is available.':'Original sources checked. Native history may be partial.');
    immediate=v.more;
   }catch(e){if(epoch===state.epoch&&e?.code!=='ACTIVITY_HIDDEN'){status.textContent='Activity unavailable. Your original conversation and draft are kept.';state.sources=[];state.events.clear();state.cursor=0;state.rows.clear();list.replaceChildren();sourceList.replaceChildren();capabilities();}}
   finally{state.busy=false;if(state.wakePending){state.wakePending=false;if(!closed&&visible()&&node.open&&node.isConnected)queueMicrotask(update);else schedule();}else schedule();}
  }
  select.addEventListener('change',capabilities);check.addEventListener('click',update);
  send.addEventListener('click',async()=>{
   const source=state.sources.find(s=>s.sessionId===select.value),text=getDraft(context);
   if(!source?.steering||!text?.trim()) {receipt.textContent='Choose an active original task session and write guidance in the existing composer.';return;}
   if(!state.request)state.request={context:{channelId:source.channelId||context.channelId,taskId:source.taskId},sessionId:source.sessionId,turnId:source.turnId,generation:source.generation,clientId:uuid(),text};
   send.disabled=true;
   try{const out=await steer(state.request);if(!['accepted','pending','unavailable'].includes(out?.state)||out.clientId!==state.request.clientId)throw new Error('Unverified receipt');receipt.textContent=out.state==='accepted'?'Accepted by the selected original turn. Your composer draft is retained.':out.state==='pending'?'Pending confirmation from the selected runtime. Your draft is retained; no duplicate was sent.':'Unavailable. Nothing was sent to a different session. Your draft is retained.';if(out.state!=='pending')state.request=null;}
   catch{receipt.textContent='Outcome unconfirmed. The original request and draft are retained; nothing is automatically resent.';}
   capabilities();
  });
  state.activate=(recover=false)=>{if(!closed&&visible()&&node.open&&node.isConnected){if(state.busy){if(recover)state.wakePending=true;}else if(!state.activationScheduled){state.activationScheduled=true;queueMicrotask(()=>{state.activationScheduled=false;void update();});}}};
  node.addEventListener('toggle',()=>{clearTimeout(state.timer);if(node.open)state.activate();else state.epoch++;});
  queueMicrotask(state.activate);
  return node;
 }
 return {panel,close(){closed=true;document.removeEventListener('visibilitychange',wake);window.removeEventListener('online',wake);for(const s of panels.values()){s.epoch++;s.wakePending=false;clearTimeout(s.timer);}panels.clear();}};
}
export function relayStreamClient(transport,{wait=ms=>new Promise(r=>setTimeout(r,ms)),visible=()=>typeof document==='undefined'||document.visibilityState!=='hidden'}={}){
 const pendingReads=new Map(),steers=new Map();
 const hidden=()=>{throw Object.assign(new Error('Activity reads paused while this window is hidden.'),{code:'ACTIVITY_HIDDEN'});};
 async function result(id,dispatch=false,passive=false){if(passive&&!visible())hidden();let r;if(dispatch)r=await transport.retry(id);else try{r=await transport.actionStatus(id);}catch{if(passive&&!visible())hidden();r=await transport.retry(id);}for(let i=0;i<12&&['queued','delivered'].includes(r.status);i++){if(passive&&!visible())hidden();await wait(500);if(passive&&!visible())hidden();r=await transport.actionStatus(id);}if(r.status==='rejected')throw new Error('Native activity refused.');if(r.status!=='applied')throw new Error('Native activity is pending.');return r.reply?.stream;}
 return {
  async read(context,after){if(!visible())hidden();const key=JSON.stringify([context,after]);let id=pendingReads.get(key);const fresh=!id;if(!id){id=transport.prepare({format:'staffmor.device-action',version:1,type:'agent-stream',op:'read',context,after});pendingReads.set(key,id);}const out=await result(id,fresh,true);pendingReads.delete(key);return out;},
  async steer(input){let id=steers.get(input.clientId);if(!id){const {clientId,...fields}=input;id=transport.prepare({format:'staffmor.device-action',version:1,type:'agent-stream',op:'steer',...fields});steers.set(clientId,id);}const out=await result(id);return {...out,clientId:input.clientId};}
 };
}
