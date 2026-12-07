import {createHash} from 'node:crypto';

export const LEARNING_NAMESPACE='staffmor.reviewed-lessons.v1';
const SLOT='repository-v1',MAX_BYTES=2*1024*1024;
const sha=value=>createHash('sha256').update(value).digest('hex');
export class LearningStoreError extends Error {
 constructor(code){super(code);this.name='LearningStoreError';this.code=code;}
}
const need=(value,code)=>{if(!value)throw new LearningStoreError(code);};

export function createSqlLearningPorts(store,{scopeDigest,checkCurrentFence}={}) {
 need(store?.db&&typeof store.tx==='function'&&typeof store.id==='string','DURABLE_STORE_REQUIRED');
 need(typeof scopeDigest==='string'&&/^[a-f0-9]{64}$/.test(scopeDigest),'INVALID_SCOPE');
 need(typeof checkCurrentFence==='function','CURRENT_FENCE_REQUIRED');
 const partition=LEARNING_NAMESPACE+':'+scopeDigest;
 function check(access){
  need(access?.scopeDigest===scopeDigest&&typeof access.fence==='string'&&access.fence.length>0,'NOT_AUTHORIZED');
  need(checkCurrentFence(access)===true,'CURRENT_FENCE_REFUSED');
 }
 function read(){
  const row=store.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(partition,SLOT);
  if(!row)return null;
  let metadata,state;
  try{metadata=JSON.parse(row.request);state=JSON.parse(row.result);}catch{throw new LearningStoreError('LEARNING_STATE_CORRUPT');}
  need(metadata.namespace===LEARNING_NAMESPACE&&metadata.orgId===store.id&&metadata.scopeDigest===scopeDigest&&metadata.digest===sha(row.result)&&metadata.revision===state.revision&&state.format===1,'LEARNING_STATE_CORRUPT');
  return state;
 }
 return {
  load(access){return store.tx(()=>{check(access);return structuredClone(read());});},
  compareAndSave(expectedRevision,next,access){
   return store.tx(()=>{
    check(access);
    need(expectedRevision===null||Number.isSafeInteger(expectedRevision)&&expectedRevision>=0,'INVALID_REVISION');
    need(next?.format===1&&Number.isSafeInteger(next.revision)&&next.revision===(expectedRevision??0)+1,'INVALID_REVISION');
    const prior=read();
    if((prior?.revision??null)!==expectedRevision)return false;
    const encoded=JSON.stringify(next);
    need(Buffer.byteLength(encoded)<=MAX_BYTES,'LEARNING_STORE_LIMIT');
    const metadata=JSON.stringify({namespace:LEARNING_NAMESPACE,orgId:store.id,scopeDigest,revision:next.revision,digest:sha(encoded)});
    if(prior){
     const result=store.db.prepare('UPDATE priority_saves SET request=?,result=? WHERE scope=? AND client_id=?').run(metadata,encoded,partition,SLOT);
     need(result.changes===1,'COMMIT_NOT_CONFIRMED');
    }else store.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)').run(partition,SLOT,metadata,encoded,store.clock().toISOString());
    return true;
   });
  },
 };
}
