import {createHash} from 'node:crypto';
import {InputError} from './validate.mjs';
import {isId} from './ids.mjs';
export const TASK_EXECUTION_STOP_SQL=`
CREATE TABLE task_execution_stops (
 task_id TEXT PRIMARY KEY REFERENCES messages(id),
 step_id TEXT NOT NULL REFERENCES messages(id), member_id TEXT NOT NULL REFERENCES members(id),
 revision INTEGER NOT NULL CHECK(revision>0), checkpoint TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('stop-requested','resume-approved')),
 requested_at TEXT NOT NULL, resumed_at TEXT
);
`;
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=(code,message)=>{throw new InputError(message,{code,status:409});};
export function taskRoot(store,messageId){
 if(!isId('msg',messageId))return null;
 const row=store.messageRow(messageId);if(!row)return null;
 const rootId=row.task_id||row.id;
 return store.db.prepare('SELECT message_id FROM deliveries WHERE message_id=?').get(rootId)?rootId:null;
}
export function taskStopView(row){
 if(!row)return null;
 return {version:1,taskId:row.task_id,stepId:row.step_id,revision:row.revision,checkpoint:row.checkpoint,
  state:row.state,dispatchAllowed:row.state==='resume-approved',requestedAt:row.requested_at,resumedAt:row.resumed_at,
  provider:{state:'unconfirmed',code:'TASK_SCOPED_CANCEL_ACK_PORT_REQUIRED'},
  resumeRequiresOwner:true,nativeResumeSent:false};
}
export function readTaskStop(store,messageId){
 const root=taskRoot(store,messageId);
 return root?taskStopView(store.db.prepare('SELECT * FROM task_execution_stops WHERE task_id=?').get(root)):null;
}
export function assertTaskDispatch(store,messageId){
 const stop=readTaskStop(store,messageId);
 if(stop&&!stop.dispatchAllowed)fail('TASK_STOP_REQUESTED','Stop requested for this original task. Pickup and follow-ups are paused; native cancellation is not confirmed. Restore asks the owner before the same checkpoint can continue.');
 return stop;
}
export function requestTaskStop(store,view,memberId,t){
 const root=taskRoot(store,view.id);if(!root)fail('ORIGINAL_TASK_REQUIRED','Keep the original work identity.');
 const old=store.db.prepare('SELECT * FROM task_execution_stops WHERE task_id=?').get(root);
 const revision=(old?.revision||0)+1;
 const checkpoint=hash([store.id,root,view.id,view.revision,revision]);
 store.db.prepare(`INSERT INTO task_execution_stops(task_id,step_id,member_id,revision,checkpoint,state,requested_at,resumed_at)
  VALUES(?,?,?,?,?,'stop-requested',?,NULL) ON CONFLICT(task_id) DO UPDATE SET
  step_id=excluded.step_id,member_id=excluded.member_id,revision=excluded.revision,checkpoint=excluded.checkpoint,
  state=excluded.state,requested_at=excluded.requested_at,resumed_at=NULL`).run(root,view.id,memberId,revision,checkpoint,t);
 return taskStopView(store.db.prepare('SELECT * FROM task_execution_stops WHERE task_id=?').get(root));
}
export function approveTaskResume(store,view,input,t){
 const stop=readTaskStop(store,view.id);
 if(typeof input.confirmResume!=='boolean')fail('OWNER_RESUME_REQUIRED','Choose whether this original checkpoint may continue; nothing resumed.');
 if(input.resumeCheckpoint!==(stop?.checkpoint||view.revision))fail('RESUME_CHECKPOINT_CHANGED','Review the current original checkpoint before approving its continuation.');
 if(stop&&input.confirmResume===true&&stop.stepId!==view.id)fail('ORIGINAL_STEP_REQUIRED','Restore the exact original archived step; do not substitute another step or task.');
 if(stop&&input.confirmResume===true)store.db.prepare("UPDATE task_execution_stops SET state='resume-approved',revision=revision+1,resumed_at=? WHERE task_id=? AND checkpoint=? AND state='stop-requested'").run(t,stop.taskId,stop.checkpoint);
 return readTaskStop(store,view.id);
}
export function taskNoticeAdmitted(original,current){
 if(!current||current.id!==original.id||current.messageId!==original.messageId||current.itemId!==original.itemId)return false;
 if(original.taskAssociation||current.taskAssociation)return false;
 if((original.taskId??null)!==(current.taskId??null))return false;
 if(!Object.hasOwn(current,'taskExecution'))return false;
 return current.taskExecution===null||(current.taskExecution?.version===1&&current.taskExecution.dispatchAllowed===true&&current.taskExecution.state==='resume-approved');
}

export function readNoticeTaskStops(db,rows){
 const ids=[...new Set(rows.map(n=>n.task_id||n.step_id||n.message_id).filter(Boolean))],out=new Map();
 for(let i=0;i<ids.length;i+=128){const chunk=ids.slice(i,i+128);
  for(const row of db.prepare(`SELECT * FROM task_execution_stops WHERE task_id IN (${chunk.map(()=>'?').join(',')})`).all(...chunk))out.set(row.task_id,taskStopView(row));
 }
 return out;
}
