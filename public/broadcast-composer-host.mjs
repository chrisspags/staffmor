import {createBroadcastAudienceView,BROADCAST_LABELS,checkedBroadcastAudience} from './broadcast-audience-view.mjs';
export function createBroadcastComposerHost({context,resolve,changed=()=>{},remove=()=>{},document=globalThis.document}){
 let epoch=0,selected=null,audience=null,pending=null,disposed=false,last=null;
 const node=document.createElement('div');node.className='broadcast-composer-review';
 const status=document.createElement('p');status.setAttribute('role','status');status.hidden=true;
 const retry=document.createElement('button');retry.type='button';retry.textContent='Check this audience again';retry.hidden=true;
 const view=createBroadcastAudienceView({document,context,remove:()=>{clear();remove();}});
 node.append(status,retry,view.node);
 retry.addEventListener('click',()=>{if(last){const original=last;selected=null;void select(...original).catch(()=>{});}});
 const scope=()=>{const c=context();return c?.owner===true?JSON.stringify([c.orgId,c.memberId,c.scopeKey]):null;};
 function clear(){epoch++;selected=audience=pending=last=null;view.clear();status.hidden=retry.hidden=true;}
 async function select(token,requestId){
  if(!Object.hasOwn(BROADCAST_LABELS,token)||!requestId||!scope())throw Error('This owner audience is unavailable.');
  const key=JSON.stringify([scope(),token,requestId]);
  if(selected===key)return pending||audience;
  clear();selected=key;const expected=++epoch,currentScope=scope();
  last=[token,requestId];status.hidden=false;status.textContent='Checking the original recipient list…';retry.hidden=true;
  pending=(async()=>{
   try{const out=checkedBroadcastAudience(await resolve({token,clientId:requestId}),context());
    if(disposed||expected!==epoch||scope()!==currentScope)return null;
    audience=out;view.setAudience(out);status.hidden=true;changed();return out;
   }catch(e){if(expected===epoch){audience=null;view.clear();status.hidden=false;status.textContent=e.message||'This audience is not confirmed. Your draft is kept.';retry.hidden=false;changed(e);}throw e;}
   finally{if(expected===epoch)pending=null;}
  })();return pending;
 }
 function receive(token,requestId,out){
  const key=JSON.stringify([scope(),token,requestId]);
  if(disposed||!scope()||selected!==key)return false;
  const checked=checkedBroadcastAudience(out,context());
  if(checked.token!==token)return false;
  epoch++;pending=null;audience=checked;view.setAudience(checked);
  status.hidden=retry.hidden=true;return true;
 }
 return {node,select,receive,clear,get selection(){
   if(disposed||selected&&JSON.parse(selected)[0]!==scope()){clear();return null;}
   if(!audience)return null;
   return view.getSelection();},get audience(){return audience;},dispose(){clear();disposed=true;view.dispose();}};
}
