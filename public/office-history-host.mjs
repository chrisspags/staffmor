import {createOfficeHistory} from './office-history-view.mjs';
export function createOfficeHistoryHost({read,current,document=globalThis.document}){
 let view=null,key=null;
 let wake=null;
 function visibleReturn(){if(document.visibilityState==='hidden'||!view?.node.isConnected||view.query.type!=='resources'||!sync()||wake)return;wake=Promise.resolve(view.load()).finally(()=>{wake=null;});}
 document.addEventListener?.('visibilitychange',visibleReturn);
 function clear(){view?.dispose();view=null;key=null;}
 function sync(){const c=current();if(!c?.allowed||!c.orgId||!c.scopeKey){clear();return null;}const next=JSON.stringify([c.orgId,c.scopeKey]);if(key&&key!==next)clear();return c;}
 function render({orgId,actors=[],people=actors,groups=[],tasks=[],openSource}){
  const c=sync();if(!c||c.orgId!==orgId){const p=document.createElement('p');p.setAttribute('role','status');p.textContent='Office activity is unavailable with this office access.';return p;}
  if(!view){key=JSON.stringify([c.orgId,c.scopeKey]);
   view=createOfficeHistory({orgId,scopeKey:c.scopeKey,actors,people,groups,tasks,openSource,scrollContainer:()=>view?.node.closest('.owner-detail-body'),
    loadPage:async({query,cursor,snapshot})=>{
     const expected=key;try{const out=await read({orgId,query,...(cursor?{cursor}:{}),...(snapshot?{snapshot}:{})});
      sync();if(!view||key!==expected)throw Object.assign(Error('Office access changed.'),{code:'REVOKED'});return out;
     }catch(e){if(e?.status===401||e?.status===403||['FORBIDDEN','NOT_ALLOWED','STREAM_OWNER_ONLY','PAIR_REQUIRED','SESSION_CHANGED'].includes(e?.code))e.code='REVOKED';throw e;}
    }});void view.load();
  }
  view.updateChoices({people,groups,tasks});return view.node;
 }
 return {render,sync,clear,get view(){return view;}};
}
export function relayHistoryClient(transport,{wait=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const pending=new Map();
 return async({orgId,...input})=>{
  const identity=JSON.stringify(transport.identity);if(transport.identity?.orgId!==orgId)throw Object.assign(Error('This office is unavailable.'),{code:'REVOKED'});
  const key=JSON.stringify([identity,input]);let id=pending.get(key),r;
  if(!id){id=transport.prepare({format:'staffmor.device-action',version:1,type:'agent-stream',op:'history-page',...input});pending.set(key,id);r=await transport.retry(id);}
  else {try{r=await transport.actionStatus(id);}catch(e){if(['NETWORK','NOT_FOUND'].includes(e?.code)||e?.status===404)r=await transport.retry(id);else throw e;}}
  for(let i=0;i<12&&['queued','delivered'].includes(r.status);i++){await wait(500);r=await transport.actionStatus(id);}
  if(JSON.stringify(transport.identity)!==identity)throw Object.assign(Error('The original connection changed.'),{code:'REVOKED'});
  if(r.status==='rejected'){pending.delete(key);throw Object.assign(Error('Office activity is unavailable.'),{code:['NOT_ALLOWED','NOT_A_MEMBER','REVOKED','FORBIDDEN'].includes(r.reason)?'REVOKED':r.reason||'UNAVAILABLE'});}
  if(r.status!=='applied')throw Object.assign(Error('Office activity is still pending. Check this request again.'),{code:'PENDING'});
  pending.delete(key);return r.reply?.stream;
 };
}
