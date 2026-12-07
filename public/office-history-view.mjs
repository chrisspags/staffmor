import {createOfficePullRefresh} from './office-pull-refresh.js';
import {createResourceStatusView} from './resource-status-view.mjs';
const kinds = new Set(['owner','agent','tool','artifact','exchange','approval','turn','skill','steering','task','subtask','office','resource']);
const statuses = new Set(['active','completed','failed','interrupted','pending','accepted','unavailable','declined','observed']);
const id = value => typeof value === 'string' && /^[A-Za-z0-9_.:/-]{1,200}$/.test(value);
const labels = {owner:'Message recorded',agent:'Agent update',tool:'Tool activity',artifact:'Result recorded',exchange:'Team coordination',approval:'Decision recorded',turn:'Work update',skill:'Skill activity',steering:'Guidance recorded',task:'Task update',subtask:'Subtask update',office:'Office action',resource:'Resource activity'};
const officeSource=(s,orgId)=>s&&s.orgId===orgId&&id(s.itemId)&&id(s.channelId)&&['office','codex','claude-code'].includes(s.provider);
const resourceSource=(s,orgId)=>s&&s.orgId===orgId&&s.provider==='coordination'&&id(s.resourceId)&&Number.isSafeInteger(s.eventId)&&s.eventId>0&&Number.isSafeInteger(s.revision)&&s.revision>=0&&Number.isSafeInteger(s.generation)&&s.generation>=0&&(!s.original||s.original.provider==='office'&&officeSource(s.original,orgId));
const outcomes = {active:'In progress',completed:'Completed',failed:'Failed',interrupted:'Interrupted',pending:'Pending',accepted:'Accepted',unavailable:'Unavailable',declined:'Declined',observed:'Recorded'};
export const historyQueryKey = q => {const key=[q.search||'',q.type||'all',q.agentId||'',q.from||'',q.to||''];return JSON.stringify(q.personId||q.conversationId||q.taskId?[...key,q.personId||'',q.conversationId||'',q.taskId||'']:key);};
export const newestFirst = (a,b) => Date.parse(b.at)-Date.parse(a.at)||b.seq-a.seq;
export function checkedHistoryPage(page, {orgId, query, cursor, snapshot}) {
  if (!page || page.orgId!==orgId || page.queryKey!==historyQueryKey(query) || !id(page.snapshot) || snapshot&&page.snapshot!==snapshot || !Array.isArray(page.events) || page.events.length>100 || typeof page.hasMore!=='boolean' || page.hasMore&&(!id(page.nextCursor)||page.nextCursor===cursor) || !page.coverage || !['complete','partial','unavailable'].includes(page.coverage.state) || typeof page.coverage.label!=='string' || !['authorized-records','loaded-records','saved-reference'].includes(page.searchScope)) throw Error('Unverified Office page');
  const seen=new Set(); let prior=null;
  for(const e of page.events) {
    if(!e || !id(e.id) || seen.has(e.id) || !Number.isSafeInteger(e.seq) || e.seq<0 || !Number.isFinite(Date.parse(e.at)) || !kinds.has(e.kind) || !statuses.has(e.status) || e.visibility!=='public-projection' || typeof e.text!=='string' || e.text.length>1000000 || !(e.kind==='resource'?resourceSource(e.source,orgId):officeSource(e.source,orgId)) || prior&&newestFirst(prior,e)>0) throw Error('Unverified Office event');
    seen.add(e.id);prior=e;
  }
  return page;
}
export function mergeHistoryPage(previous, events) {
  const next=new Map(previous);
  for(const e of events) {
    const prior=next.get(e.id);
    if(prior&&JSON.stringify(prior)!==JSON.stringify(e))throw Error('A recorded event changed within this snapshot');
    next.set(e.id,e);
  }
  return next;
}
const safe = v => String(v??'').replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,'[private key omitted]').replace(/\b(?:sk-[A-Za-z0-9_-]+|sm_(?:dev|key)_[A-Za-z0-9_-]+|gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)\b/g,'[credential omitted]').replace(/\bBearer\s+[^\s,;"']+/gi,'Bearer [omitted]').replace(/\b([A-Za-z0-9_]*(?:TOKEN|PASSWORD|SECRET|API_KEY|ACCESS_KEY|AUTHORIZATION)[A-Za-z0-9_]*)\s*[:=]\s*(?:"[^"\n]*"|'[^'\n]*'|[^\s,;]+)/gi,'$1=[omitted]').replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,'[credential omitted]');
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=safe(text);if(cls)n.className=cls;return n;};
const button=(text,fn,cls)=>{const n=el('button',text,cls);n.type='button';n.addEventListener('click',fn);return n;};
function recordedExcerpt(e){const text=safe(e.summary||e.text).trim(),line=text.split(/\r?\n/).find(s=>s.trim())?.trim()||'';return line.length>180?line.slice(0,180).trimEnd()+'…':line;}
export function createOfficeHistory({orgId,scopeKey,loadPage,actors=[],people=actors,groups=[],tasks=[],openSource,scrollContainer=null,locale='en-US',timeZone,initialQuery={}}) {
  const root=el('section',null,'office-history');root.dataset.historyScope=scopeKey;root.setAttribute('aria-label','Office activity');
  const state={query:{search:'',type:'all',agentId:'',from:'',to:'',personId:'',conversationId:'',taskId:'',...initialQuery},events:new Map(),rows:new Map(),snapshot:null,cursor:null,hasMore:false,coverage:null,searchScope:null,busy:false,epoch:0,disposed:false};
  const dateFmt=new Intl.DateTimeFormat(locale,{month:'long',day:'numeric',year:'numeric',...(timeZone?{timeZone}:{})});
  const timeFmt=new Intl.DateTimeFormat(locale,{hour:'numeric',minute:'2-digit',...(timeZone?{timeZone}:{})});
  const zone=timeFmt.resolvedOptions().timeZone;
  const searchLabel=el('label',null,'oh-search-label'),search=el('input');search.type='search';search.maxLength=160;search.placeholder='Search your Office';search.value=state.query.search;search.setAttribute('aria-label','Search Office');searchLabel.append(el('span','Search Office','oh-sr-only'),search);
  const filters=el('div',null,'oh-filters'),typeLabel=el('label'),type=el('select');typeLabel.append(el('span','Show','oh-sr-only'));type.setAttribute('aria-label','Activity type');
  for(const [value,label]of [['all','All activity'],['chats','Conversations'],['tasks','Tasks'],['subtasks','Subtasks'],['agent-to-agent','Team coordination'],['resources','Resources']]){const o=el('option',label);o.value=value;type.append(o);}type.value=state.query.type;typeLabel.append(type);
  const moreFilters=el('details',null,'oh-more-filters'),filterSummary=el('summary','Filters'),fields=el('div',null,'oh-filter-fields');moreFilters.append(filterSummary,fields);
  const pickers={};
  function optionsFor(select,key,all,rows){const value=state.query[key]||(key==='personId'?state.query.agentId:'')||'',choices=[],seen=new Set();for(const row of rows){if(!id(row?.id)||seen.has(row.id))continue;seen.add(row.id);choices.push({id:row.id,name:row.name||row.title||'Untitled task'});}const stamp=JSON.stringify([value,choices]);if(select.dataset.options===stamp)return;select.dataset.options=stamp;const first=el('option',all);first.value='';select.replaceChildren(first);for(const choice of choices){const option=el('option',choice.name);option.value=choice.id;select.append(option);}if(value&&!seen.has(value)){const unavailable=el('option','Selected '+(key==='personId'?'person':key==='conversationId'?'group':'task')+' is unavailable');unavailable.value=value;unavailable.disabled=true;select.append(unavailable);}select.value=value;}
  function chooseField(key,label,all,rows){const lab=el('label',label),select=el('select');select.setAttribute('aria-label',label);optionsFor(select,key,all,rows);lab.append(select);fields.append(lab);pickers[key]=select;select.addEventListener('change',()=>setQuery({[key]:select.value,...(key==='personId'?{agentId:''}:{})}));return select;}
  const person=chooseField('personId','People','All people',people),group=chooseField('conversationId','Groups','All groups',groups),task=chooseField('taskId','Tasks','All tasks',tasks);
  if(state.query.agentId&&!state.query.personId)person.value=state.query.agentId;
  const fromLabel=el('label','From (UTC date)'),toLabel=el('label','To (UTC date)'),from=el('input'),to=el('input');from.type=to.type='date';from.value=state.query.from;to.value=state.query.to;fromLabel.append(from);toLabel.append(to);fields.append(fromLabel,toLabel);
  const clear=button('Clear filters',()=>setQuery({search:'',type:'all',agentId:'',from:'',to:'',personId:'',conversationId:'',taskId:''}),'oh-clear');fields.append(clear);
  const intro=el('header',null,'oh-intro'),order=el('span','Newest first','oh-order');intro.append(el('p','Messages and work you can access.','oh-deck'),order);
  const refresh=button('Check for updates',()=>refreshNow(),'oh-refresh');filters.append(searchLabel,typeLabel,moreFilters,refresh);
  const coverage=el('p',null,'oh-coverage'),coverageDisclosure=el('details',null,'oh-source-coverage'),coverageHead=el('summary','What’s included'),notice=el('p',null,'oh-notice');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');coverageDisclosure.append(coverageHead,coverage);fields.append(coverageDisclosure);
  const list=el('div',null,'oh-days');list.setAttribute('aria-label','Recorded office actions');
  const older=button('Load older',()=>load(true),'oh-older'),end=el('p',null,'oh-end'),footer=el('div',null,'oh-footer');footer.append(older,end);
  const resources=createResourceStatusView({actors});resources.node.hidden=true;
  root.append(intro,filters,notice,resources.node,list,footer);
  clear.hidden=!activeFilters();
  moreFilters.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing&&!e.defaultPrevented&&e.keyCode!==229&&moreFilters.open){e.preventDefault();e.stopPropagation();moreFilters.open=false;filterSummary.focus();}});
  coverageDisclosure.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing&&!e.defaultPrevented&&e.keyCode!==229&&coverageDisclosure.open){e.preventDefault();e.stopPropagation();coverageDisclosure.open=false;coverageHead.focus();}});
  const closeFiltersOutside=e=>{if(moreFilters.open&&!moreFilters.contains(e.target))moreFilters.open=false;};
  root.ownerDocument.addEventListener('pointerdown',closeFiltersOutside);
  let searchTimer,resourceTimer,resourceSnapshot=null,resourceCheckedAt=0;
  function resourceAge(){clearTimeout(resourceTimer);if(state.disposed||state.query.type!=='resources'||!resourceSnapshot)return;
    if(!root.isConnected||document.visibilityState==='hidden')return;
    resources.setSnapshot(resourceSnapshot,{authorityBound:resourceSnapshot.authority?.bound===true,elapsedMs:Math.max(0,performance.now()-resourceCheckedAt)});
    resourceTimer=setTimeout(resourceAge,1000);}
  function scroller(){return typeof scrollContainer==='function'?scrollContainer():scrollContainer||root.parentElement;}
  function anchor(){const host=scroller();if(!host)return null;const top=host.getBoundingClientRect().top;const row=[...list.querySelectorAll('[data-history-event]')].find(n=>n.getBoundingClientRect().bottom>top);return {host,row,offset:row?row.getBoundingClientRect().top-top:0,top:host.scrollTop};}
  function restore(saved){if(!saved||!saved.host.isConnected)return;saved.host.scrollTop=saved.top;if(saved.row?.isConnected)saved.host.scrollTop+=saved.row.getBoundingClientRect().top-saved.host.getBoundingClientRect().top-saved.offset;}
  function rowFor(e){
    if(state.rows.has(e.id))return state.rows.get(e.id);
    const row=el('li',null,'oh-event');row.dataset.historyEvent=e.id;row.dataset.historySeq=e.seq;
    const excerpt=recordedExcerpt(e),top=el('div',null,'oh-event-top'),action=el('h3',excerpt||e.actionLabel||labels[e.kind]),time=el('time',timeFmt.format(new Date(e.at)));time.dateTime=e.at;time.title=new Date(e.at).toISOString();top.append(action);
    const meta=el('div',null,'oh-meta'),actor=el('span',e.actorName||actors.find(a=>a.id===e.source.seatId)?.name||(e.kind==='owner'?'Office owner':e.source.provider==='office'?'Agent not recorded':e.source.provider==='codex'?'Codex':'Claude Code'));
    const activity=el('span',e.actionLabel==='Message recorded'?(e.kind==='owner'?'Message':e.kind==='agent'?'Agent message':labels[e.kind]):e.actionLabel||labels[e.kind],'oh-action');
    const outcome=el('span',outcomes[e.status],'oh-outcome');outcome.dataset.state=e.status;meta.append(actor,activity,time);if(e.status!=='observed')meta.append(outcome);
    const details=el('details',null,'oh-details'),head=el('summary','Details'),body=el('div',null,'oh-detail-body'),text=el('p',e.text,'oh-full-text');
    const stamp=el('p',dateFmt.format(new Date(e.at))+' · '+timeFmt.format(new Date(e.at))+' · '+zone,'oh-exact-time');
    const original=e.kind==='resource'?e.source.original:e.source;
    const source=button(original?'Open original':'No original message link',()=>{if(original&&typeof openSource==='function')openSource({...original},{eventId:e.id,query:{...state.query},restore:()=>row.querySelector('summary')?.focus({preventScroll:true})});},'oh-source');source.disabled=!original||typeof openSource!=='function';
    const taskLink=original?.taskId?button('Open task',()=>{if(typeof openSource==='function')openSource({...original},{eventId:e.id,query:{...state.query},openTask:true,restore:()=>row.querySelector('summary')?.focus({preventScroll:true})});},'oh-source'):null;
    body.append(stamp,text,el('p',outcomes[e.status],'oh-record-status'),source,...(taskLink?[taskLink]:[]));details.append(head,body);row.append(top,meta,details);state.rows.set(e.id,row);return row;
  }
  function paint(){
    const fragment=document.createDocumentFragment();let day='',ol;
    for(const e of [...state.events.values()].sort(newestFirst)){
      const next=dateFmt.format(new Date(e.at));if(day!==next){day=next;const group=el('section',null,'oh-day'),heading=el('h2',day);ol=el('ol');group.append(heading,ol);fragment.append(group);}ol.append(rowFor(e));
    }
    list.replaceChildren(fragment);
    coverage.textContent=state.coverage?safe(state.coverage.label+(state.coverage.detail?' '+state.coverage.detail:'')):'Checking recorded source coverage…';
    if(state.coverage?.state!=='complete')coverage.dataset.limited='true';else delete coverage.dataset.limited;
    const scope={ 'authorized-records':'Search covers the authorized recorded sources.', 'loaded-records':'Search covers loaded records only.', 'saved-reference':'Search covers this saved reference only.' }[state.searchScope]||'';
    end.textContent=state.hasMore?scope:state.events.size?'End of this available record. '+scope:scope;
    older.hidden=!state.hasMore;older.disabled=state.busy;refresh.disabled=state.busy;
    if(!state.events.size&&!state.busy)notice.textContent='No recorded activity matches these filters.';
  }
  async function load(append=false,{keep=false}={}){
    if(state.disposed||append&&state.busy)return;const epoch=append?state.epoch:++state.epoch;
    const query={...state.query},cursor=append?state.cursor:null,snapshot=append?state.snapshot:null,saved=append||keep?anchor():null;
    state.busy=true;root.setAttribute('aria-busy','true');refresh.disabled=older.disabled=true;notice.textContent=append?'Loading older activity…':'Loading recorded activity…';
    resources.node.hidden=query.type!=='resources';
    if(!append&&!keep){state.events.clear();state.rows.clear();state.snapshot=state.cursor=null;state.coverage=null;state.hasMore=false;list.replaceChildren();older.hidden=true;coverage.textContent='Checking recorded source coverage…';end.textContent='';resourceSnapshot=null;clearTimeout(resourceTimer);if(query.type==='resources')resources.unavailable('Checking resource status…');}
    try{
      if(query.from&&query.to&&query.from>query.to)throw Object.assign(Error('Choose a To date on or after From.'),{code:'DATE_RANGE'});
      const page=checkedHistoryPage(await loadPage({orgId,scopeKey,query,cursor,snapshot}),{orgId,query,cursor,snapshot});
      if(state.disposed||epoch!==state.epoch)return;
      if(query.type==='resources'){if(!page.currentResources)throw Error('Resource status is unavailable');resourceSnapshot=page.currentResources;resourceCheckedAt=performance.now();resources.setSnapshot(resourceSnapshot,{authorityBound:resourceSnapshot.authority?.bound===true});resourceAge();}
      if(append&&page.events.length&&state.events.size){const oldest=[...state.events.values()].sort(newestFirst).at(-1);const additions=page.events.filter(e=>!state.events.has(e.id));if(additions.some(e=>newestFirst(oldest,e)>0))throw Error('An older page included a newer event');}
      if(!append)state.rows.clear();state.events=mergeHistoryPage(append?state.events:new Map(),page.events);state.snapshot=page.snapshot;state.cursor=page.nextCursor||null;state.hasMore=page.hasMore;state.coverage=page.coverage;state.searchScope=page.searchScope;state.busy=false;
      paint();notice.textContent=state.events.size?state.events.size+' recorded '+(state.events.size===1?'action':'actions')+' shown.'+(state.coverage?.state!=='complete'?' Limited sources · details in Filters.':''):'No recorded activity matches these filters.';restore(saved);
    }catch(e){
      if(state.disposed||epoch!==state.epoch)return;
      state.busy=false;
      if(query.type==='resources'){resourceSnapshot=null;clearTimeout(resourceTimer);resources.unavailable();}
      if(['FORBIDDEN','REVOKED'].includes(e?.code)){state.events.clear();state.rows.clear();list.replaceChildren();state.hasMore=false;older.hidden=true;coverage.textContent='This Office activity is not available with your current access.';end.textContent='';notice.textContent='Access changed. Earlier rows have been removed.';}
      else {if(!append)coverage.textContent='Source coverage has not been verified.';notice.textContent=e?.code==='DATE_RANGE'?e.message:append?'Older activity could not be loaded. Shown records and your reading position are kept.':keep?'Office updates could not be checked. Earlier shown records are kept. Check for updates to try again.':'Activity could not be loaded. Check for updates to try again.';}
      restore(saved);
    }finally{if(epoch===state.epoch&&!state.disposed){state.busy=false;root.removeAttribute('aria-busy');refresh.disabled=false;older.disabled=false;}}
  }
  function activeFilters(){return Number(Boolean(state.query.search))+Number(state.query.type!=='all')+Number(Boolean(state.query.personId||state.query.agentId))+Number(Boolean(state.query.conversationId))+Number(Boolean(state.query.taskId))+Number(Boolean(state.query.from))+Number(Boolean(state.query.to));}
  function setQuery(patch){clearTimeout(searchTimer);state.query={...state.query,...patch};search.value=state.query.search;type.value=state.query.type;person.value=state.query.personId||state.query.agentId;for(const key of ['conversationId','taskId'])pickers[key].value=state.query[key];filterSummary.textContent='Filters'+(activeFilters()?` (${activeFilters()})`:'');clear.hidden=!activeFilters();from.value=state.query.from;to.value=state.query.to;return load(false);}
  function refreshNow(){clearTimeout(searchTimer);if(state.busy)return;return load(false,{keep:state.events.size>0});}
  const pull=createOfficePullRefresh({app:root,isPhone:()=>window.matchMedia('(max-width:820px)').matches,
    getScope:()=>JSON.stringify([scopeKey,historyQueryKey(state.query),state.epoch]),getFeed:()=>root,getReading:scroller,getEdge:()=>'top',
    getBusy:()=>state.busy,blocked:()=>state.disposed||!root.isConnected,
    onRefresh:()=>void refreshNow(),onChange:()=>{const v=pull.view;if(v)notice.textContent=v.state==='armed'?'Release to refresh Office':'Pull down to refresh Office';}});
  search.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>setQuery({search:search.value.trim()}),250);});
  type.addEventListener('change',()=>setQuery({type:type.value}));from.addEventListener('change',()=>setQuery({from:from.value}));to.addEventListener('change',()=>setQuery({to:to.value}));
  return {node:root,updateChoices({people=actors,groups=[],tasks=[]}={}){optionsFor(person,'personId','All people',people);optionsFor(group,'conversationId','All groups',groups);optionsFor(task,'taskId','All tasks',tasks);},load:refreshNow,setQuery,loadOlder:()=>load(true),get query(){return {...state.query};},get loadedCount(){return state.events.size;},dispose(){state.disposed=true;state.epoch++;pull.dispose();clearTimeout(searchTimer);clearTimeout(resourceTimer);root.ownerDocument.removeEventListener('pointerdown',closeFiltersOutside);state.events.clear();state.rows.clear();resources.dispose();root.replaceChildren();}};
}
