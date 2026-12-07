import {createHash} from 'node:crypto';
import {LearningStoreError} from './learning-store.mjs';
import {HELD_SOURCE_CODES} from './learning/learning-completion-consumer.mjs';
import {readCompletionOriginal} from './learning/learning-completion-source.mjs';

const NAMESPACE='staffmor.completion-learning.v1',SLOT='background-checkpoint-v1';
export const HELD_NAMESPACE='staffmor.completion-learning.held.v1';
const need=(value,code)=>{if(!value)throw new LearningStoreError(code);};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function createSqlCompletionCheckpoint(store,{checkCurrentSourceFence}={}) {
 need(typeof checkCurrentSourceFence==='function','CURRENT_SOURCE_FENCE_REQUIRED');
 function check(operation,row){need(checkCurrentSourceFence({orgId:store.id,operation,sourceRow:row})===true,'CURRENT_SOURCE_FENCE_REFUSED');}
 function read(){
  const row=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(NAMESPACE,SLOT);
  if(!row)return null;
  let state,metadata;try{state=JSON.parse(row.result);metadata=JSON.parse(row.request);}catch{throw new LearningStoreError('CHECKPOINT_CORRUPT');}
  need(metadata.orgId===store.id&&metadata.digest===hash(state)&&state.namespace===NAMESPACE&&state.orgId===store.id&&Number.isSafeInteger(state.floor)&&state.floor>=0&&Number.isSafeInteger(state.after)&&state.after>=state.floor&&Number.isSafeInteger(state.revision)&&state.revision>=0,'CHECKPOINT_CORRUPT');
  return state;
 }
 function encoded(state,authorizationRef){return[JSON.stringify({orgId:store.id,digest:hash(state),authorizationRef}),JSON.stringify(state)];}
 function currentSource(sourceRow){
  need(sourceRow?.orgId===store.id&&typeof sourceRow.sourceVersion==='string'&&/^[a-f0-9]{64}$/.test(sourceRow.sourceVersion),'SOURCE_BINDING_MISMATCH');
  const current=readCompletionOriginal(store,{orgId:store.id,reportId:sourceRow.reportId});
  need(hash(current)===hash(sourceRow),'SOURCE_VERSION_CHANGED');
  return current;
 }
 function privacy(row){
  const room=store.channel(row.channelId);need(room,'SOURCE_SCOPE_REFUSED');
  return {orgId:store.id,channelId:room.id,kind:room.kind==='direct'?'private-direct':
   room.kind==='room'&&(room.conversation||store.access().has(room.id))?'private-room':room.kind==='room'?'team':'unsupported',
   ...(room.kind==='direct'?{ownerId:room.member_id||null}:{})};
 }
 function readHeld(reportId){
  const saved=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(HELD_NAMESPACE,reportId);
  need(saved,'HELD_ORIGINAL_NOT_FOUND');let receipt,metadata;
  try{receipt=JSON.parse(saved.result);metadata=JSON.parse(saved.request);}catch{throw new LearningStoreError('HELD_RECEIPT_CORRUPT');}
  need(metadata.orgId===store.id&&metadata.digest===hash(receipt)&&receipt.namespace===HELD_NAMESPACE&&receipt.version===1&&
   receipt.orgId===store.id&&receipt.reportId===reportId&&['held','resolved'].includes(receipt.state)&&
   HELD_SOURCE_CODES.includes(receipt.code)&&typeof receipt.sourceVersion==='string'&&/^[a-f0-9]{64}$/.test(receipt.sourceVersion)&&
   receipt.retry==='explicit-original-only'&&receipt.privacy?.orgId===store.id,'HELD_RECEIPT_CORRUPT');
  return receipt;
 }
 function advance(expected,next,sourceRow,beforeSave){
  check('advance',sourceRow);const prior=read();need(prior,'CHECKPOINT_NOT_READY');
  need(expected?.orgId===store.id&&next?.orgId===store.id&&next.namespace===NAMESPACE,'FOREIGN_SOURCE');
  if(hash(prior)!==hash(expected))return false;
  need(next.floor===prior.floor&&next.revision===prior.revision+1&&Number.isSafeInteger(next.after)&&next.after>prior.after&&next.after===sourceRow?.seq&&sourceRow.orgId===store.id,'INVALID_CURSOR');
  const current=currentSource(sourceRow);
  const old=store.db.prepare('SELECT request FROM priority_saves WHERE scope=? AND client_id=?').get(NAMESPACE,SLOT);
  const authorizationRef=JSON.parse(old.request).authorizationRef;
  if(beforeSave)beforeSave(current,authorizationRef);
  const [metadata,result]=encoded(next,authorizationRef);
  const saved=store.db.prepare('UPDATE priority_saves SET request=?,result=? WHERE scope=? AND client_id=?').run(metadata,result,NAMESPACE,SLOT);
  need(saved.changes===1,'COMMIT_NOT_CONFIRMED');return true;
 }
 return{
  initialize(authorizationRef){return store.tx(()=>{
   need(typeof authorizationRef==='string'&&authorizationRef.length>0&&authorizationRef.length<=200,'ORIGINAL_AUTHORIZATION_REQUIRED');
   check('initialize',{authorizationRef});const prior=read();if(prior)return prior;
   const floor=store.db.prepare('SELECT coalesce(max(seq),0) seq FROM messages').get().seq;
   const state={namespace:NAMESPACE,orgId:store.id,floor,after:floor,revision:0};
   const [metadata,result]=encoded(state,authorizationRef);
   store.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)').run(NAMESPACE,SLOT,metadata,result,store.clock().toISOString());
   return state;
  });},
  loadCheckpoint(orgId){return store.tx(()=>{need(orgId===store.id,'FOREIGN_SOURCE');check('read');return structuredClone(read());});},
  compareAndSaveCheckpoint(expected,next,sourceRow){return store.tx(()=>advance(expected,next,sourceRow));},
  holdAndSaveCheckpoint(expected,next,sourceRow,code){return store.tx(()=>{
   need(HELD_SOURCE_CODES.includes(code)&&['terminal','invalid-closeout'].includes(sourceRow?.disposition),'INVALID_HELD_SOURCE');
   return advance(expected,next,sourceRow,(current,authorizationRef)=>{
    check('hold',current);
    const report=store.messageRow(current.reportId),work=store.messageRow(report.reply_to);
    const receipt={namespace:HELD_NAMESPACE,version:1,orgId:store.id,reportId:current.reportId,seq:current.seq,
     sourceVersion:current.sourceVersion,workId:work.id,taskId:work.task_id||work.id,
     actorId:work.to_staffmor===1?'staffmor':work.assignee_id,provider:report.via,
     privacy:privacy(current),code,state:'held',retry:'explicit-original-only',
     authorizationRef,heldAt:store.clock().toISOString(),learningEvidence:false,promotion:false};
    const [metadata,result]=encoded(receipt,authorizationRef);
    store.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)').run(HELD_NAMESPACE,receipt.reportId,metadata,result,receipt.heldAt);
   });
  });},
  loadHeldOriginal(orgId,reportId){return store.tx(()=>{
   need(orgId===store.id,'FOREIGN_SOURCE');check('retry-held',{reportId});
   const receipt=readHeld(reportId),sourceRow=readCompletionOriginal(store,{orgId,reportId});
   check('retry-held',sourceRow);
   need(receipt.sourceVersion===sourceRow.sourceVersion&&receipt.seq===sourceRow.seq&&hash(receipt.privacy)===hash(privacy(sourceRow)),'HELD_SOURCE_CHANGED');
   return {receipt:structuredClone(receipt),sourceRow};
  });},
  completeHeldOriginal(expected,sourceRow){return store.tx(()=>{
   check('resolve-held',sourceRow);const current=currentSource(sourceRow),prior=readHeld(sourceRow.reportId);
   if(hash(prior)!==hash(expected))return false;
   need(prior.sourceVersion===current.sourceVersion&&hash(prior.privacy)===hash(privacy(current)),'HELD_SOURCE_CHANGED');
   if(prior.state==='resolved')return true;
   const receipt={...prior,state:'resolved',resolvedAt:store.clock().toISOString()};
   const [metadata,result]=encoded(receipt,receipt.authorizationRef);
   const saved=store.db.prepare('UPDATE priority_saves SET request=?,result=? WHERE scope=? AND client_id=?').run(metadata,result,HELD_NAMESPACE,receipt.reportId);
   need(saved.changes===1,'COMMIT_NOT_CONFIRMED');return true;
  });},
 };
}
