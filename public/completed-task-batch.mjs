export async function archiveCompletedPages({first,read,mutate,current,prepare,settle,onReceipt,newKey,maximum=1000}){
 const items=[...first.items],seen=new Set(items.map(i=>i.id));let cursor=first.next;
 if(items.length>maximum)throw Error('This view has too many completed tasks for one bounded action. Archive a smaller verified batch.');
 while(cursor!==null){
  if(!current())throw Object.assign(Error('The task view changed. Nothing further was archived.'),{code:'VIEW_CHANGED'});
  const page=await read({list:'completed',before:cursor});
  if(!current())throw Object.assign(Error('The task view changed. Nothing further was archived.'),{code:'VIEW_CHANGED'});
  if(page.list!=='completed'||page.next!==null&&page.next>=cursor)throw Error('The completed-task page could not be verified.');
  for(const item of page.items){if(seen.has(item.id))continue;seen.add(item.id);items.push(item);}
  if(items.length>maximum)throw Error('This view has too many completed tasks for one bounded action. Archive a smaller verified batch.');
  cursor=page.next;
 }
 if(items.some(i=>i.state!=='done'||i.archived))throw Error('Some tasks are no longer completed. Review the current list before archiving.');
 let count=0;
 for(let i=0;i<items.length;i+=20){
  if(!current())throw Object.assign(Error('The task view changed. Nothing further was archived.'),{code:'VIEW_CHANGED',archivedCount:count});
  const batch=items.slice(i,i+20),intent={clientId:newKey(),op:'clear-completed',items:batch.map(v=>({id:v.id,revision:v.revision}))};
  if(!prepare(intent))throw Error('The original archive request could not be saved. No new request was sent.');
  let receipt;try{receipt=await mutate(intent);}catch(e){e.archivedCount=count;e.requestedCount=items.length;throw e;}
  if(receipt?.format!=='staffmor.task-control-receipt'||receipt.version!==1||receipt.op!==intent.op||!Array.isArray(receipt.ids)||receipt.ids.length!==batch.length||!batch.every(v=>receipt.ids.includes(v.id)))throw Object.assign(Error('Archive confirmation is uncertain. Check the same original request.'),{archivedCount:count,requestedCount:items.length});
  onReceipt?.(receipt);settle(intent.clientId);count+=batch.length;
  if(!current())throw Object.assign(Error('The task view changed. The confirmed archive receipts were retained.'),{code:'VIEW_CHANGED',archivedCount:count,requestedCount:items.length});
 }
 return {archivedCount:count,requestedCount:items.length};
}
export async function restoreCompletedArchive({ids,read,mutate,current,prepare,settle,onReceipt,newKey}){
 if(!Array.isArray(ids)||ids.length>1000||new Set(ids).size!==ids.length)throw Error('Use the original bounded completed archive IDs.');
 let restoredCount=0;
 for(const id of ids){
  if(!current())throw Object.assign(Error('The task view changed. No further task was restored.'),{restoredCount});
  const value=await read({id});if(!current())throw Object.assign(Error('The task view changed. No further task was restored.'),{restoredCount});
  const item=value.item;if(!item||item.id!==id||item.state!=='done')throw Object.assign(Error('An original completed task changed. Review it before restoring.'),{restoredCount});
  if(!item.archived)continue;
  const intent={clientId:newKey(),op:'restore',items:[{id,revision:item.revision}],confirmResume:false,resumeCheckpoint:item.resumeCheckpoint||item.revision};
  if(!prepare(intent))throw Object.assign(Error('The original restore request could not be saved. Nothing further was sent.'),{restoredCount});
  let receipt;try{receipt=await mutate(intent);}catch(e){e.restoredCount=restoredCount;throw e;}
  if(receipt?.format!=='staffmor.task-control-receipt'||receipt.version!==1||receipt.op!=='restore'||!Array.isArray(receipt.ids)||receipt.ids.length!==1||receipt.ids[0]!==id)throw Object.assign(Error('Restore confirmation is uncertain. Check the same original request.'),{restoredCount});
  onReceipt?.(receipt);settle(intent.clientId);restoredCount++;
 }
 return {restoredCount};
}
