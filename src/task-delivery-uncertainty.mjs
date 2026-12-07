import {projectTaskAssociation} from './task-association-corrections.mjs';
export function taskDeliveryUncertainty(store,{taskId,stepId,channelId,assigneeId,verified=true}={}){
 if(!verified||![taskId,stepId,channelId,assigneeId].every(x=>typeof x==='string'&&x.length>0))return null;
 let step;
 try{step=projectTaskAssociation(store,store.db.prepare('SELECT * FROM messages WHERE id=?').get(stepId));}catch{return null;}
 if(!step||step.channel_id!==channelId||step.assignee_id!==assigneeId||(step.task_id||step.id)!==taskId||
  step.kind==='assignment'&&step.task_id&&step.task_id!==step.id&&!step.handoff_of&&!step.association_correction)return null;
 const now=store.clock().toISOString();
 const row=store.db.prepare(`SELECT n.id,n.message_id,n.created_at,o.uncertain_at
 FROM notices n INDEXED BY notices_by_step
 JOIN messages m ON m.id=n.message_id JOIN notice_outcomes o ON o.notice_id=n.id
 WHERE n.step_id=? AND n.seat_id=? AND n.to_staffmor=0 AND m.channel_id=?
 AND julianday(n.created_at) IS NOT NULL AND julianday(o.uncertain_at) IS NOT NULL
 AND julianday(n.created_at)<=julianday(o.uncertain_at) AND julianday(o.uncertain_at)<=julianday(?)
 AND NOT EXISTS(SELECT 1 FROM notices p INDEXED BY notices_by_step
   JOIN messages pm ON pm.id=p.message_id JOIN notice_outcomes po ON po.notice_id=p.id
   WHERE p.step_id=n.step_id AND p.seat_id=n.seat_id AND p.to_staffmor=0 AND pm.channel_id=m.channel_id
   AND po.delivery IN ('started','accepted-active')
   AND julianday(po.delivered_at)<=julianday(?) AND julianday(p.created_at)<=julianday(po.delivered_at)
   AND ((p.seq>n.seq AND julianday(po.delivered_at)>julianday(o.uncertain_at))
     OR (p.id=n.id AND julianday(po.delivered_at)>=julianday(o.uncertain_at))))
 ORDER BY n.created_at,n.seq LIMIT 1`).get(stepId,assigneeId,channelId,now,now);
 return row?{version:1,kind:'uncertain',basis:'office-notice-ack',taskId,stepId,channelId,assigneeId,
  noticeId:row.id,sourceMessageId:row.message_id,since:row.created_at,uncertainRecordedAt:row.uncertain_at,observedAt:now}:null;
}
