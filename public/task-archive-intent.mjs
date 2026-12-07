export function createTaskArchiveController({identity,available,read,mutate,refresh,journal,changed,onArchived,onUndo,animate,newKey,refusalSettles}){
 let scope=null,active=null,feedback=null;const hidden=new Set();
 const sync=()=>{const next=identity();if(next!==scope){scope=next;active=feedback=null;hidden.clear();}return scope;};
 const valid=(receipt,intent)=>receipt?.format==='staffmor.task-control-receipt'&&receipt.version===1&&receipt.op==='archive'&&Array.isArray(receipt.ids)&&receipt.ids.length===1&&receipt.ids[0]===intent.items[0].id;
 async function archive(id){
  const original=sync();if(!original||!available()||active)return false;
  const saved=journal(original);if(saved.pending()){feedback={id,message:'Check the original task change before archiving another task.',error:'An earlier request still needs confirmation.',pending:false,confirmed:false};changed();return false;}
  const action={id,scope:original,undo:false,intent:null};active=action;feedback={id,message:'Archiving task… Stop is not confirmed.',error:'',pending:true,confirmed:false};
  try{
   await animate?.(id);if(action!==active||identity()!==original)return false;hidden.add(id);changed();
   const result=await read({id});if(action!==active||identity()!==original)return false;
   const item=result?.item;if(!item||item.id!==id)throw Error('The exact current task could not be verified.');
   if(!item.archived){
    action.intent={clientId:newKey(),op:'archive',items:[{id,revision:item.revision}],confirmActive:true};
    if(!saved.save({op:'archive',id,draft:null,intent:action.intent,confirmation:false}))throw Error('The original archive request could not be saved. No request was sent.');
    const receipt=await mutate(action.intent);if(!valid(receipt,action.intent))throw Error('Archive confirmation is uncertain. Check the same original request.');
    saved.settle(action.intent.clientId);action.intent=null;
   }
   if(action!==active||identity()!==original)return false;
   feedback={id,message:'Task archived. Asked the agent to stop.',error:'',pending:false,confirmed:true};active=null;changed();
   try{await refresh();if(identity()===original)await onArchived?.(id);}catch{if(identity()===original){feedback={...feedback,error:'Archive is confirmed; the current view could not refresh. Retry the view, not the original work.'};changed();}}
   if(action.undo&&identity()===original)onUndo?.(id);return true;
  }catch(e){
   if(action!==active||identity()!==original)return false;
   if(action.intent&&refusalSettles?.(e.code||e.reason)){saved.settle(action.intent.clientId);action.intent=null;}
   hidden.delete(id);active=null;feedback={id,message:'The task card is kept.',error:e.message+(action.intent?' Confirmation is uncertain. Check the same original task change.':''),pending:false,confirmed:false};changed();return false;
  }
 }
 return {archive,sync,restored(id){sync();hidden.delete(id);if(feedback?.id===id)feedback=null;changed();},hidden(id){sync();return hidden.has(id);},get feedback(){sync();return feedback&&{...feedback};},undo(){sync();if(active){active.undo=true;feedback={...feedback,message:'Undo requested. Waiting for the original archive receipt before asking whether to resume.'};changed();return;}if(feedback?.confirmed)onUndo?.(feedback.id);},dismiss(){sync();if(active)return;feedback=null;changed();}};
}
