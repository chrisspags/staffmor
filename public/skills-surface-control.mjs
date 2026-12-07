import {discoverSkillRecommendations} from './skill-recommendations.mjs';
import {focusText} from './focus-text.mjs';
import {createMultiSkillSelection} from './multi-skill-selection.mjs';
import {renderSkillsSurface,renderSkillsEntry,renderSelectedSkills,renderSkillUseAction} from './skills-surface.mjs';
import {createDialogScrollLock} from './dialog-scroll-lock.mjs';
import {attachPullToDismiss} from './sheet-dismiss.mjs';
import {prepareTopLayerDialog,closeTopLayer} from './dialog-polish.mjs';
import {recommendationsForDraft} from './skills-draft-context.mjs';
const catalogCache=new Map();
const SKILL_GROUPS={'specialized':'Specialists','engineering':'Engineering and quality','testing':'Engineering and quality','Technology and quality':'Engineering and quality','academic':'Learn and research','research':'Learn and research','Learn and explore':'Learn and research','design':'Design and creation','marketing':'Business and growth','support':'Business and growth','work-team':'Work and operations','Data and operations':'Work and operations','Project methods':'Work and operations','sports-analysis':'Sports analysis'};
const skillGroup=c=>SKILL_GROUPS[c]||(typeof c==='string'&&c.trim()&&c!=='Reviewed guides available for selection'?c:'More skills');
const SKILL_ALSO_IN={
 'skill_49df841d0ae33ca0':['Marketing'],
 'skill_a885f518e96a9b31':['Marketing'],
 'skill_d5ba8815bc20eb45':['Marketing'],
 'skill_d5f06717b1ca0aa1':['Marketing'],
 'skill_fef3885eacf7520b':['Marketing'],
 'skill_e5314468ddc1eb44':['Marketing'],
 'skill_b16da6a0152d5eed':['Marketing'],
 'skill_f645c8ba22c9555c':['Marketing'],
 'skill_527c9a9d941bbe8f':['Marketing'],
 'skill_a5611944fc50c0d3':['Marketing'],
 'skill_095d2f42bdd3ba61':['Marketing'],
 'skill_51a6d3a804250bbe':['Business and growth'],
 'skill_63a8f830cfe476db':['Business and growth'],
 'skill_9c5f72fb7848215c':['Business and growth'],
 'skill_10859037a5647bd1':['Business and growth','Work and operations'],
 'skill_a5bbdc335518c74c':['Sports analysis'],
 'skill_18e1282012649396':['Sports analysis'],
 'skill_61de5c327fe59260':['Sports analysis'],
 'skill_5d0d623f9123bba0':['Design and creation'],
 'skill_d1c13faa74f9ac37':['Design and creation'],
 'skill_8191761db128debb':['Design and creation'],
 'skill_262240649613b795':['Design and creation'],
 'skill_e117ad4323572d89':['Design and creation'],
 'skill_ee043ed337b26522':['Design and creation'],
 'skill_bfd34718ddb48a73':['Design and creation'],
 'skill_b8a19b8c6a0aa894':['Engineering and quality'],
 'skill_fd5cda1fcfcee6fb':['Engineering and quality'],
 'skill_7814d6e149601bcd':['Engineering and quality'],
 'skill_ad899f4012f244bd':['Engineering and quality','Work and operations'],
 'skill_0ba9750e1670d5f4':['Engineering and quality'],
 'skill_17639eecdde3ebce':['Engineering and quality'],
 'skill_12f757bea801a5e7':['Engineering and quality'],
 'skill_11f17a093dd4c0f9':['Engineering and quality'],
 'skill_fe1808779f9d1a59':['Engineering and quality'],
 'skill_3a3205a23c7c9857':['Engineering and quality'],
 'skill_c73f1e5a371c6e0e':['Engineering and quality'],
 'skill_5a42ff455ba295d9':['Learn and research'],
 'skill_2443b0cd911d2227':['Learn and research'],
 'skill_e3aa1bc920e55dec':['Learn and research'],
 'skill_bfa00d52b052ab3f':['Learn and research'],
 'skill_5574b878af9de2f5':['Create and play'],
 'skill_5c71eef4ea2f4e86':['Create and play'],
 'skill_52064f14f30580b5':['Work and operations'],
 'skill_73cc8e4c6ce24d74':['Work and operations'],
 'skill_6b28a29f67b647ec':['Work and operations'],
 'skill_82b71626e9080ae5':['Work and operations'],
 'skill_9b5d155ab5382296':['Work and operations'],
 'skill_44166ec1ccfe659e':['Work and operations'],
 'skill_5f2d470e615e6504':['Marketing','Design and creation'],
 'skill_100658d278feeeb9':['Business and growth','Engineering and quality'],
};
const skillGroups=(card,first)=>[...new Set([first,...(SKILL_ALSO_IN[card.key||card.guide?.id]||[])])];
export function createSkillsSurfaceControl({h:node,scope,catalogScope=scope,organization,composer,readPage,changed,plannedCards=[],recommendationScope=()=>null,recommendationContext=()=>null,onAddRole=null,now=()=>Date.now()}){
 const h=(tag,attrs,...kids)=>node(tag,Object.fromEntries(Object.entries(attrs||{}).filter(([,v])=>v!==false&&v!=null)),...kids.flat(Infinity).filter(v=>v!==false&&v!=null));
 let identity=null,entries=[],catalog=null,state='unknown',error='',query='',submitted=false,dialog=null,origin=null,record=null,recordKey=null,mode='draft';
 const adding=new Set();let searchGeneration=0,searchFlight=null,searchResults=null,searchState='idle',searchMessage='';
 const resetSearch=()=>{++searchGeneration;searchFlight=null;searchResults=null;searchState='idle';searchMessage='';};
 const lock=createDialogScrollLock();
 function close({immediate=false}={}){const target=dialog;dialog=null;lock.release();origin=null;if(target)closeTopLayer(target,()=>{try{target.close();}catch{}target.remove();},{immediate});}
 const available=key=>Boolean(record?.verified&&record.orgId===organization()&&recordKey===catalogScope()&&entries.some(e=>e.id===key&&e.reviewed===true));
 const selection=createMultiSkillSelection({scope,composer,available,changed:()=>{paint();changed();},closePicker:close});
 function adopt(){if(!identity||!record||recordKey!==catalogScope()||record.orgId!==organization())return;entries=record.entries;catalog=record.catalog;state=record.state;error=record.error;}
 function notify(){for(const listener of record?.listeners||[])listener();}
 const onCatalog=()=>{if(scope()&&recordKey===catalogScope()){adopt();paint();changed();}};
 function sync(){const id=scope(),key=id&&catalogScope();if(id!==identity){close();identity=id;query='';submitted=false;adding.clear();resetSearch();}
  if(key!==recordKey){record?.listeners.delete(onCatalog);recordKey=key;record=null;entries=[];catalog=null;state='unknown';error='';}
  if(key&&!record){record=catalogCache.get(key);if(!record||record.orgId!==organization()){record={orgId:organization(),entries:[],catalog:null,state:'unknown',error:'',verified:false,complete:false,checkedAt:0,pending:null,listeners:new Set()};catalogCache.set(key,record);if(catalogCache.size>16){const old=[...catalogCache].find(([k,v])=>k!==key&&!v.pending);if(old)catalogCache.delete(old[0]);}}record.listeners.add(onCatalog);}
  adopt();selection.sync();
 }
 async function refresh(){sync();if(!identity||!record)return;const current=record,key=recordKey,org=current.orgId;if(current.pending)return current.pending;
  const hadVerified=Boolean(current.verified&&current.entries.length);
  if(!hadVerified)current.state='loading';
  current.error='';
  const active=()=>catalogScope()===key&&organization()===org;
  current.pending=(async()=>{await Promise.resolve();let before=null,hash=null,rows=[],seen=new Set();try{
   for(let n=0;n<16;n++){
    const page=await readPage({op:'browse',before,limit:20});
    if(!active())return;
    if(!page||page.orgId!==org||page.format!=='staffmor.coordinator-catalog'||page.version!==1||!Array.isArray(page.entries)||page.entries.length>20||new TextEncoder().encode(JSON.stringify(page)).length>65536||!/^[a-f0-9]{64}$/.test(page.catalogSha256||'')||hash&&hash!==page.catalogSha256||!page.counts||!['total','reviewed','held'].every(k=>Number.isSafeInteger(page.counts[k])&&page.counts[k]>=0)||page.counts.total!==page.counts.reviewed+page.counts.held)throw Error('The current workspace catalog changed. Check availability again.');
    hash=page.catalogSha256;
    for(const e of page.entries){if(!/^skill_[a-f0-9]{16}$/.test(e.id||'')||typeof e.name!=='string'||!e.name.trim()||e.reviewed!==true||seen.has(e.id))throw Error('A reviewed guide identity could not be verified.');seen.add(e.id);rows.push(e);}
    if(page.next===null){
     current.catalog={version:page.catalogVersion,hash,counts:page.counts};
     current.entries=[...rows];
     current.verified=true;
     current.complete=true;
     current.checkedAt=now();
     current.state='ready';
     notify();
     return;
    }
    if(typeof page.next!=='string'||page.next===before)throw Error('The catalog cursor could not be verified.');before=page.next;
   }
   throw Error('This catalog exceeds the bounded read. Your draft is kept.');
  }catch(e){if(active()){current.error=e.message;if(e.status===401||e.status===403||['REVOKED','NOT_ALLOWED','OWNER_ONLY'].includes(e.code)){current.verified=false;current.entries=[];}else if(!current.verified)current.entries=[];current.state=current.verified?'cached':'error';current.complete=false;notify();}}
  finally{current.pending=null;}
  })();if(!hadVerified)notify();return current.pending;
 }
 async function submitSearch(){
  sync();const requested=query.trim();if(!requested||!identity){submitted=false;resetSearch();paint();return;}
  if(searchFlight?.query===requested)return searchFlight.promise;
  submitted=true;searchResults=null;searchState='loading';searchMessage='';const ticket=++searchGeneration,original=identity,key=recordKey,org=organization();
  const active=()=>ticket===searchGeneration&&scope()===original&&catalogScope()===key&&organization()===org&&query.trim()===requested;
  const flight={query:requested,promise:null};searchFlight=flight;
  flight.promise=(async()=>{try{
   if(!record?.complete)await refresh();if(!active())return;
   if(!record?.verified||!record.complete)throw Error('The full current catalog could not be checked. Your draft is kept.');
   const stamp=record.catalog.hash,version=record.catalog.version,results=[],seen=new Set();let before=null;
   for(let n=0;n<16;n++){
    const page=await readPage({op:'search',query:requested,full:true,limit:20,...(before?{before}:{})});
    if(!active())return;if(record.catalog?.hash!==stamp)throw Error('The current catalog changed. Search again.');
    if(!page||page.query!==requested||page.catalogVersion!==version||!Array.isArray(page.matches)||page.matches.length>20||!Number.isSafeInteger(page.total)||page.total<page.matches.length||new TextEncoder().encode(JSON.stringify(page)).length>65536)throw Error('The current ranked results could not be verified.');
    for(const match of page.matches){
     if(typeof match.key!=='string'||seen.has(match.key)||!Number.isFinite(match.score)||match.score<0)throw Error('A ranked result identity could not be verified.');seen.add(match.key);
     const card=cards().find(c=>c.key===match.key&&c.dispatchEligible===true);if(!card)continue;
     const exact=match.reasons?.some(r=>r.field==='identity');
     results.push({...card,matchScore:match.score,matchKind:exact||match.coverage>=.6?'strong':'related',matchEvidence:(match.reasons||[]).map(r=>r.evidence).filter(x=>typeof x==='string')});
    }
    searchResults=[...results];searchState=page.next===null?'ready':'loading';paint();
    if(page.next===null)return;if(typeof page.next!=='string'||page.next===before)throw Error('The ranked search cursor could not be verified.');before=page.next;
   }
   throw Error('More results exceed this bounded read. Browse the full catalog or narrow the query.');
  }catch(e){if(active()){searchState='error';searchMessage='Search could not be refreshed. '+e.message;paint();}}
  finally{if(searchFlight===flight)searchFlight=null;}})();paint();return flight.promise;
 }
 function cards(){
  const roles=plannedCards.map(p=>{const e=entries.find(e=>e.id===p.guide?.id),g=e?.guide;
   const sourceBound=/^skill_[a-f0-9]{16}$/.test(p.guide?.id||'')&&typeof p.guide?.name==='string'&&p.guide.name.trim()&&typeof p.guide?.version==='string'&&p.guide.version.trim()&&/^[a-f0-9]{64}$/.test(p.guide?.sha256||'');
   const bound=sourceBound&&e?.reviewed===true&&g?.id===p.guide.id&&e.name===p.guide.name&&g.name===p.guide.name&&g.version===p.guide.version&&g.sha256===p.guide.sha256;
   const checking=Boolean(sourceBound&&!bound&&!e&&!record?.complete&&!['error','cached'].includes(state));
   return {...p,key:bound?e.id:null,canonicalName:bound?e.name:p.guide?.name,sourceBound:Boolean(sourceBound),dispatchEligible:Boolean(bound),preparing:!sourceBound,checking,unavailable:Boolean(sourceBound&&!bound&&!checking),aliases:e?.aliases||p.aliases||[],synonyms:e?.synonyms||p.synonyms||[],tags:e?.tags||p.tags||[],examples:e?.examples||p.examples||[],readiness:e?.readiness};});
  const bound=new Set(roles.filter(p=>p.key).map(p=>p.key));
  const reviewed=entries.filter(e=>!bound.has(e.id)).map(e=>({key:e.id,name:e.displayName||e.name,canonicalName:e.name,category:e.category||'Reviewed guides available for selection',outcome:e.purpose,aliases:e.aliases||[],synonyms:e.synonyms||[],tags:e.tags||[],examples:e.examples||[],description:e.description||'',example:e.examples?.[0]||'Apply this expertise to the request you are writing.',dispatchEligible:true,readiness:e.readiness}));
  return [...roles,...reviewed].map(c=>{const category=skillGroup(c.category);return {...c,category,groups:skillGroups(c,category)};});
 }
 function paint(){if(!dialog?.isConnected)return;const active=document.activeElement,searching=active?.id==='skills-surface-search',start=searching?active.selectionStart:null,end=searching?active.selectionEnd:null,top=dialog.scrollTop,v=selection.view();
  const draftContext=mode==='library'?null:discoverSkillRecommendations(entries,{query,draft:composer()?.value||'',scope:recommendationScope(),context:recommendationContext(),catalog});
  const surface=renderSkillsSurface({h,mode,cards:cards(),query,submitted,searchResults,searchState,searchMessage,onQuery:value=>{query=value;submitted=false;resetSearch();paint();},onSubmit:submitSearch,onClose:()=>{close();focusText(composer(),{preventScroll:true});},catalogState:state,catalogMessage:error,onRetry:refresh,draftContext,onUseSuggestion:key=>{const row=entries.find(e=>e.id===key);if(row&&available(key))selection.select({key:row.id,name:row.name});},selectedKeys:v.selections.map(s=>s.key),selectionNode:renderSelectedSkills({h,selections:v.selections,onRemove:key=>selection.remove(key)}),
   renderAvailability:card=>card.checking?h('p',{},'Checking availability in this workspace…'):card.preparing?h('p',{},'Approved role plan · guide preparation/review pending.'):card.unavailable?h('p',{},'This guide is not currently available in this workspace. Check availability again.'):null,  
   renderActions:(card,{catalogReady,selected})=>h('div',{class:'ss-card-actions'},renderSkillUseAction({h,card,catalogReady,selected,onUse:key=>{const row=entries.find(e=>e.id===key);if(row)selection.select({key:row.id,name:row.name});}}),onAddRole?h('button',{type:'button',class:'btn quiet ss-add-role',disabled:!catalogReady||!card.key||card.dispatchEligible!==true||adding.has(card.key),'aria-label':'Add '+card.name+' through role setup',onclick:async e=>{e.preventDefault();e.stopPropagation();sync();if(adding.has(card.key)||!available(card.key))return;const row=entries.find(e=>e.id===card.key),original=identity;adding.add(card.key);paint();try{await onAddRole({key:row.id,name:row.name,displayName:row.displayName||row.name});}catch(e){if(scope()===original){error=e.message;paint();}}finally{if(identity===original){adding.delete(card.key);paint();changed();}}}},'Add role'):null)});
  const existing=dialog.querySelector('.skills-surface');
  if(existing){
   existing.querySelector('.ss-results').replaceChildren(...surface.querySelector('.ss-results').childNodes);
   existing.setAttribute('aria-busy',surface.getAttribute('aria-busy'));
   const count=existing.querySelector('#skills-surface-count');count.replaceChildren(...surface.querySelector('#skills-surface-count').childNodes);
  }else dialog.append(surface);
  let runtime=dialog.querySelector('.ss-runtime-identity');if(!runtime){runtime=h('p',{class:'ss-runtime-identity',role:'status'});dialog.append(runtime);}
  runtime.replaceChildren(catalog?(catalog.counts.reviewed+' verified skills in this workspace'):'Loading verified skills…');
  const oldError=dialog.querySelector('.ss-selection-error');oldError?.remove();if(v.error)dialog.append(h('p',{class:'ss-selection-error',role:'alert'},v.error));
  dialog.scrollTop=top;
  if(searching){const input=dialog.querySelector('#skills-surface-search');focusText(input,{preventScroll:true},{preserveActive:true});if(start!==null&&input?.selectionStart!==null)(()=>{try{input?.setSelectionRange(start,end);}catch{}})();}
 }
 function open(event,how='draft'){sync();if(!identity||!composer())return;origin=event?.currentTarget||document.activeElement;if(dialog&&mode!==(how==='library'?'library':'draft'))close({immediate:true});mode=how==='library'?'library':'draft';
  if(!dialog){const closeDialog=()=>{close();focusText(composer(),{preventScroll:true});};dialog=h('dialog',{class:'ss-dialog','aria-labelledby':'skills-surface-heading',onclose:()=>{lock.release();}});document.body.append(dialog);paint();attachPullToDismiss(dialog,closeDialog);prepareTopLayerDialog(dialog,closeDialog);dialog.showModal();lock.lock(dialog);}else paint();
  focusText(dialog.querySelector('#skills-surface-search'),{preventScroll:true});if(state==='unknown'||!record?.complete||now()-record.checkedAt>30000)void refresh();
 }
 return {sync,refresh,browse(event){open(event,'library');},entry(){sync();return renderSkillsEntry({h,onOpen:open,available:Boolean(identity&&composer())});},selected(){sync();const v=selection.view();return renderSelectedSkills({h,selections:v.selections,onRemove:key=>selection.remove(key)});},forSend(text){sync();return selection.forSend(text);},committed(keys){selection.clearAfterCommit(scope(),keys);},async use(skill){sync();const original=identity,key=recordKey,org=organization();if(!original)return;if(!available(skill?.key))await refresh();if(scope()!==original||catalogScope()!==key||organization()!==org)return;const current=entries.find(e=>e.id===skill?.key);if(current&&current.name===skill.name&&available(current.id))selection.select({key:current.id,name:current.name});else{error='This exact guide is not currently available. Your draft is kept.';paint();changed();}},close,get view(){sync();return{state,catalog,entries:[...entries],draftContext:discoverSkillRecommendations(entries,{query,draft:composer()?.value||'',scope:recommendationScope(),context:recommendationContext(),catalog}),selection:selection.view(),error,searchState,searchMessage,searchResults:searchResults?[...searchResults]:null};}};
}
