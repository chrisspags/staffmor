export function createModelSettingsUI({h,client,presentation}) {
 let lastIdentity=null,started=false;const drafts=new Map();let renderChanged=()=>{};
 const requestedText=row=>row.requested ? row.requested.model+' / '+row.requested.effort : row.choice.mode==='inherit-office' ? 'Uses the default' : 'As set on this computer';
 function choiceForm(row,registry,state) {
  const key=row.target.kind==='seat'?row.target.seatId:row.target.providerRoute;
  const recommendation=registry.entries.find(r=>r.providerRoute===row.target.providerRoute);
  const label=row.target.kind==='seat'?row.name:row.target.providerRoute==='codex'?'GPT / Codex default':'Claude default';
  if(!drafts.has(key))drafts.set(key,{...row.choice});const draft=drafts.get(key),focus='model-choice:'+key;
  return h('form',{class:'rs-choice-form','data-model-target':key,onsubmit:e=>{e.preventDefault();void client.commit(row.target.kind==='seat'?{kind:'seat',seatId:row.target.seatId}:row.target,draft);}},
   h('h3',{},label),
   h('p',{class:'rs-current-preference'},'Now: '+requestedText(row)),
   h('label',{},'Choice',h('select',{'aria-label':label+' setup choice',id:focus,'data-focus':focus,disabled:state.busy||!!state.pending,onchange:e=>{
    draft.mode=e.target.value;
    if(draft.mode==='pinned-custom'){draft.model=draft.model||row.requested?.model||recommendation?.model||'';draft.effort=draft.effort||row.requested?.effort||recommendation?.effort||'high';}
    else{delete draft.model;delete draft.effort;}renderChanged();
   }},
    ...(row.target.kind==='seat'?[h('option',{value:'inherit-office',selected:draft.mode==='inherit-office'?true:null},'Use the default')]:[h('option',{value:'preserved-current',selected:draft.mode==='preserved-current'?true:null,disabled:true},'As set on this computer')]),
    h('option',{value:'follow-recommended',selected:draft.mode==='follow-recommended'?true:null},'Recommended'+(recommendation?' ('+(recommendation.label||recommendation.model)+')':'')),
    h('option',{value:'pinned-custom',selected:draft.mode==='pinned-custom'?true:null},'Pick a model'))),
   draft.mode==='pinned-custom'?h('div',{class:'rs-custom-fields'},
    h('label',{},'Model',h('input',{value:draft.model||'',id:focus+':model','data-focus':focus+':model',maxlength:101,disabled:state.busy||!!state.pending,oninput:e=>{draft.model=e.target.value;}})),
    h('label',{},'Effort',h('select',{'aria-label':label+' requested effort',id:focus+':effort','data-focus':focus+':effort',disabled:state.busy||!!state.pending,onchange:e=>{draft.effort=e.target.value;}},...['none','minimal','low','medium','high','xhigh','max','ultra'].map(e=>h('option',{value:e,selected:e===(draft.effort||'high')?true:null},e))))):null,
   h('button',{type:'submit',class:'btn',id:focus+':save','data-focus':focus+':save',disabled:state.busy||!!state.pending||draft.mode==='preserved-current'},state.busy?'Saving…':'Save'));
 }
 function sync(state){if(state.identity!==lastIdentity){lastIdentity=state.identity;started=false;drafts.clear();}if(!state.available)return false;if(!started){started=true;queueMicrotask(()=>client.refresh());}return true;}
 function waiting(state,key,title){return presentation.section({title,key,content:[
   h('p',{role:state.error?'alert':'status'},state.error||'Checking…'),
   state.error?h('button',{type:'button',id:'model-choice:retry','data-focus':'model-choice:retry',class:'btn quiet',disabled:state.busy,onclick:()=>client.retry()},'Try again'):null]});}
 function render() {
  const state=client.view();if(!sync(state))return null;
  const v=state.value;if(!v)return waiting(state,'model-recommendations','Agent defaults');
  return presentation.section({title:'Agent defaults',key:'model-recommendations',content:[
   h('div',{class:'recommended-setup'},h('div',{class:'rs-office-choices'},v.office.map(row=>choiceForm(row,v.registry,state)))),
   state.notice?h('p',{role:'status',class:'rs-save-notice'},state.notice):null,
   state.error||state.pending?h('button',{type:'button',id:'model-choice:retry','data-focus':'model-choice:retry',class:'btn quiet',disabled:state.busy,onclick:()=>client.retry()},state.pending?'Check original save':'Try again'):null]});
 }
 function seatPanel(seatId) {
  const state=client.view();if(!sync(state))return null;
  const v=state.value;if(!v)return null;
  const row=v.seats.find(r=>r.target.kind==='seat'&&r.target.seatId===seatId);if(!row)return null;
  return h('section',{class:'panel seat-model','data-settings-section':'seat-model'},h('div',{class:'recommended-setup'},choiceForm({...row,name:'Model'},v.registry,state)),
   state.notice?h('p',{role:'status',class:'rs-save-notice'},state.notice):null);
 }
 return {render,seatPanel,changed(callback){renderChanged=callback;}};
}
