import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {newId,isId} from './ids.mjs';
import {InputError,obj,str,clientId as checkClientId} from './validate.mjs';
import {projectTaskAssociation} from './task-association-corrections.mjs';
import {withTaskEnds} from './task-ends.mjs';
import {foldedRoots,planSummaries} from './task-plans.mjs';
import {waitsOnHim} from '../public/office-for-you.mjs';
import {taskRoutine} from '../public/task-action-presentation.mjs';
const fail=(message,code='PROJECT_CHANGED',status=409)=>{throw new InputError(message,{code,status});};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const PROJECT_SQL=`
CREATE TABLE IF NOT EXISTS task_projects(project_id TEXT PRIMARY KEY,title TEXT NOT NULL,parent_id TEXT REFERENCES task_projects(project_id),created_at TEXT NOT NULL,created_channel_id TEXT REFERENCES channels(id));
CREATE INDEX IF NOT EXISTS task_projects_parent ON task_projects(parent_id,project_id);
CREATE TABLE IF NOT EXISTS task_project_membership(task_id TEXT PRIMARY KEY REFERENCES messages(id),project_id TEXT REFERENCES task_projects(project_id),source TEXT NOT NULL,updated_at TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS task_project_children ON task_project_membership(project_id,task_id);
CREATE TABLE IF NOT EXISTS task_project_moves(member_id TEXT NOT NULL,client_id TEXT NOT NULL,fingerprint TEXT NOT NULL,task_id TEXT NOT NULL,from_project TEXT,to_project TEXT,revision TEXT NOT NULL,at TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(member_id,client_id));
CREATE TABLE IF NOT EXISTS task_project_migrations(name TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,applied_at TEXT NOT NULL);
`;
export function checkedProjectAssignment(input){
 const id=input.projectId??null,project=input.project??null;
 if(id!==null&&!isId('prj',id))fail('Choose an existing project.','INVALID_INPUT',422);
 if(id&&project)fail('Choose an existing project or name a new one.','INVALID_INPUT',422);
 if(project!==null){obj(project,'New project',['title','parentId'],['title']);const title=str(project.title,'Project title',{min:1,max:120}),parentId=project.parentId??null;if(parentId!==null&&!isId('prj',parentId))fail('Choose an existing parent project.','INVALID_INPUT',422);return {projectId:null,project:{title,parentId}};}
 return {projectId:id,project:null};
}
function canonical(store,row){const r=projectTaskAssociation(store,row);return r.task_id||r.id;}
function createProject(store,project,channelId){
 if(project.parentId){const parent=store.db.prepare('SELECT * FROM task_projects WHERE project_id=?').get(project.parentId);if(!parent||parent.parent_id)fail('Choose a top-level project as the parent.','INVALID_INPUT',422);}
 const id=newId('prj');store.db.prepare('INSERT INTO task_projects VALUES(?,?,?,?,?)').run(id,project.title,project.parentId,store.clock().toISOString(),channelId);return id;
}
function resolveProject(store,assignment,channelId){if(assignment.project)return createProject(store,assignment.project,channelId);if(assignment.projectId&&!store.db.prepare('SELECT 1 FROM task_projects WHERE project_id=?').get(assignment.projectId))fail('That project no longer exists.','INVALID_INPUT',422);return assignment.projectId;}
export function fileProjectTask(store,row,input={}, {allowFile=false,source='automatic'}={}){
 if(!row)return null;const assignment=checkedProjectAssignment(input),root=canonical(store,row),old=store.db.prepare('SELECT * FROM task_project_membership WHERE task_id=?').get(root);
 if(old){
  if(!assignment.projectId&&!assignment.project)return root;
  if(!assignment.project&&assignment.projectId===old.project_id)return root;
  if(!allowFile||old.project_id||old.source==='owner')fail('This task is already filed. The owner can move it.');
  const id=resolveProject(store,assignment,row.channel_id);store.db.prepare("UPDATE task_project_membership SET project_id=?,source='explicit',updated_at=?,revision=revision+1 WHERE task_id=?").run(id,store.clock().toISOString(),root);return root;
 }
 if(!store.messageRow(root))return null;
 const inherited=row.task_id&&row.task_id!==root?store.db.prepare('SELECT project_id FROM task_project_membership WHERE task_id=?').get(row.task_id)?.project_id:null;
 const id=resolveProject(store,assignment,row.channel_id)||inherited||null;
 store.db.prepare('INSERT INTO task_project_membership(task_id,project_id,source,updated_at) VALUES(?,?,?,?)').run(root,id,assignment.projectId||assignment.project?'explicit':source,store.clock().toISOString());return root;
}
function checkedInitial(input){
 obj(input,'Initial project map',['version','orgId','projects','tasks'],['version','orgId','projects','tasks']);
 if(input.version!==1||!isId('org',input.orgId)||!Array.isArray(input.projects)||!input.tasks||typeof input.tasks!=='object'||Array.isArray(input.tasks))fail('The initial project map is invalid.','INVALID_INPUT',422);
 const projects=new Map();for(const p of input.projects){obj(p,'Initial project',['id','title','parentId'],['id','title']);if(!isId('prj',p.id)||projects.has(p.id))fail('Initial project identities must be unique.','INVALID_INPUT',422);projects.set(p.id,{id:p.id,title:str(p.title,'Project title',{min:1,max:120}),parentId:p.parentId??null});}
 for(const p of projects.values())if(p.parentId){const parent=projects.get(p.parentId);if(!parent||parent.parentId||p.parentId===p.id)fail('Initial components must have a top-level parent.','INVALID_INPUT',422);}
 for(const [task,id] of Object.entries(input.tasks))if(!isId('msg',task)||id!==null&&!projects.has(id))fail('Initial task mappings must name existing projects.','INVALID_INPUT',422);
 return {...input,projects:[...projects.values()]};
}
export function initializeProjects(store,{initial=undefined}={}){
 let counts=null;
 store.tx(()=>{
  store.db.exec(PROJECT_SQL);
  const file=new URL('./task-projects-initial.json',import.meta.url);
  const provided=initial===undefined?(fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null):initial;
  const spec=provided?checkedInitial(provided):null;
  const applied=store.db.prepare("SELECT * FROM task_project_migrations WHERE name='initial'").get();
  if(spec&&spec.orgId===store.id&&!applied){
   const t=store.clock().toISOString();
   for(const p of spec.projects.filter(p=>!p.parentId).concat(spec.projects.filter(p=>p.parentId)))store.db.prepare('INSERT INTO task_projects VALUES(?,?,?,?,?)').run(p.id,p.title,p.parentId,t,null);
  }
  const rows=store.db.prepare('SELECT m.id,m.channel_id,m.task_id,m.kind,m.assignee_id,m.reply_to,m.handoff_of FROM deliveries d JOIN messages m ON m.id=d.message_id ORDER BY m.seq').all();
  for(const row of rows)fileProjectTask(store,row);
  if(spec&&spec.orgId===store.id&&!applied){
   const put=store.db.prepare("UPDATE task_project_membership SET project_id=?,source='backfill',updated_at=?,revision=revision+1 WHERE task_id=? AND source='automatic' AND project_id IS NULL");
   for(const [task,id] of Object.entries(spec.tasks))put.run(id,store.clock().toISOString(),task);
   store.db.prepare("INSERT INTO task_project_migrations VALUES('initial',?,?)").run(hash(spec),store.clock().toISOString());
   counts=store.db.prepare('SELECT project_id,count(*) AS count FROM task_project_membership GROUP BY project_id').all();
  }
 });
 if(counts)console.info('[staffmor] project backfill '+JSON.stringify(Object.fromEntries(counts.map(r=>[r.project_id||'unfiled',r.count]))));
}
function owner(store,memberId){const m=store.requireActiveMember(memberId||store.ownerMember().id);if(m.role!=='owner')fail('Only the owner can view project tasks or move a task.','NOT_ALLOWED',403);return m;}
function revision(store,m){return hash([store.id,m.task_id,m.project_id,m.source,m.updated_at,m.revision]);}
const rank={'needs-owner':0,working:1,'waiting-for-assistant':2,simulated:2,done:3,failed:4};
function projectItems(store,member){
 const hidden=store.hiddenFrom(member),groups=new Map();
 const archived=new Set(store.db.prepare('SELECT message_id FROM task_visibility WHERE member_id=? AND archived_at IS NOT NULL').all(member.id).map(r=>r.message_id));
 const closed=new Set(store.db.prepare('SELECT item_id FROM task_ends WHERE closed_at IS NOT NULL').all().map(r=>r.item_id));
 const folded=foldedRoots(store.db);
 const rows=store.db.prepare(`SELECT m.id,m.channel_id,m.task_id,m.kind,m.assignee_id,m.to_staffmor,m.reply_to,m.handoff_of,m.seq,d.state AS project_state,d.updated_at AS project_at FROM deliveries d JOIN messages m ON m.id=d.message_id WHERE d.state!='handed-off' ORDER BY m.seq DESC`).all();
 for(const raw of rows){
  if(hidden.has(raw.channel_id)||!store.canSee(member,raw.channel_id))continue;
  const row=projectTaskAssociation(store,raw),root=row.task_id||row.id;if(archived.has(root)||archived.has(row.id)||closed.has(root)||closed.has(row.id)||folded.has(root))continue;
  const group=groups.get(root)||[];group.push({...row,project_root:root});groups.set(root,group);
 }
 const chosen=[...groups.values()].map(rows=>rows.sort((a,b)=>(rank[a.project_state]??9)-(rank[b.project_state]??9)||b.project_at.localeCompare(a.project_at)||b.seq-a.seq)[0]);
 const memberships=new Map(store.db.prepare('SELECT * FROM task_project_membership').all().map(r=>[r.task_id,r]));
 const recurring=new Set(store.db.prepare("SELECT task_id FROM task_progress WHERE json_extract(body,'$.type')='recurring'").all().map(r=>r.task_id));
 const done=new Map();for(const r of chosen.filter(r=>r.project_state==='done'&&!recurring.has(r.project_root))){const key=memberships.get(r.project_root)?.project_id||null,old=done.get(key);if(!old||r.project_at>old.project_at||r.project_at===old.project_at&&r.seq>old.seq)done.set(key,r);}
 const picked=chosen.filter(r=>!['done','failed'].includes(r.project_state));
 const extras=[...groups.values()].flat().filter(r=>r.project_state==='needs-owner'&&!picked.some(p=>p.id===r.id));
 const selected=[...picked,...extras.map(r=>({...r,project_extra:true})),...done.values()],full=[];
 for(let start=0;start<selected.length;start+=128){const part=selected.slice(start,start+128),meta=new Map(part.map(r=>[r.id,r]));const fetched=store.db.prepare('SELECT * FROM messages WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(part.map(r=>r.id)));
  for(const i of withTaskEnds(store,store.workItems(fetched,member))){const r=meta.get(i.id),m=memberships.get(r.project_root);full.push({...i,rootId:r.project_root,projectExtra:Boolean(r.project_extra),seq:r.seq,projectId:m?.project_id||null,projectRevision:m?revision(store,m):null,completedAt:i.state==='done'?r.project_at:null});}
 }
 try{const plans=planSummaries(store,full.map(i=>i.rootId));for(const i of full)i.plan=plans.get(i.rootId)||null;}catch(e){console.error('[staffmor] task plans: rows read without plans: '+e.message);}
 return full;
}
export function openTaskRows(store){const member=store.ownerMember();if(!member)return [];const now=store.clock().getTime();return projectItems(store,member).filter(i=>!i.projectExtra&&!taskRoutine(i,now)&&!['done','failed'].includes(i.state));}
function sideOfRoom(store){const rooms=new Set(store.db.prepare('SELECT channel_id FROM wp_personal_rooms').all().map(r=>r.channel_id));return id=>id&&rooms.has(id)?'personal':'work';}
function visibleCatalog(store,side=null){
 const member=store.ownerMember(),hidden=store.hiddenFrom(member);
 const sideOf=side&&sideOfRoom(store),rows=store.db.prepare('SELECT project_id AS id,title,parent_id AS parentId,created_at AS createdAt,created_channel_id AS origin FROM task_projects ORDER BY created_at,rowid').all().filter(p=>(!p.origin||!hidden.has(p.origin)&&store.canSee(member,p.origin))&&(!side||sideOf(p.origin)===side));
 const ids=new Set(rows.map(p=>p.id));return rows.filter(p=>!p.parentId||ids.has(p.parentId)).map(({origin,...p})=>p);
}

const compact=i=>({id:i.id,rootId:i.rootId,channelId:i.channelId,title:String(i.title||i.task||i.text).split(/\r?\n/)[0].slice(0,180),owner:i.assignee?.name||'Staffmor',working:i.state==='working'||i.claim?.active===true,updatedAt:i.updatedAt,completedAt:i.completedAt,projectId:i.projectId,projectRevision:i.projectRevision,state:i.state,plan:i.plan||null});
export function readProjects(store,{memberId=null,projectId=null,unfiled=false,cursor=null,limit=5,side=null}={}){
 const member=owner(store,memberId);if(side!==null&&side!=='work'&&side!=='personal')fail('Choose Work or Personal.','INVALID_INPUT',422);if(projectId!==null&&!isId('prj',projectId))fail('Choose a project.','INVALID_INPUT',422);if(unfiled&&projectId)fail('Choose a project or unfiled tasks.','INVALID_INPUT',422);
 if(!Number.isSafeInteger(limit)||limit<1||limit>100)fail('Choose up to 100 tasks.','INVALID_INPUT',422);
 const sideOf=side&&sideOfRoom(store),projects=visibleCatalog(store,side),visibleIds=new Set(projects.map(p=>p.id)),items=projectItems(store,member).filter(i=>!side||sideOf(i.channelId)===side).map(i=>i.projectId&&!visibleIds.has(i.projectId)?{...i,projectId:null}:i),now=store.clock().getTime();
 const open=items.filter(i=>!i.projectExtra&&!taskRoutine(i,now)&&!['done','failed'].includes(i.state));
 const needs=[...new Map(items.filter(i=>i.state==='needs-owner'&&waitsOnHim(i)).map(i=>[i.request?.id||i.id,i])).values()];
 const routines=items.filter(i=>!i.projectExtra&&taskRoutine(i,now));
 const recent=(a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))||b.seq-a.seq;
 const routineRank={failed:0,late:1,healthy:2};routines.sort((a,b)=>(Number(b.state==='needs-owner'&&waitsOnHim(b))-Number(a.state==='needs-owner'&&waitsOnHim(a)))||routineRank[taskRoutine(a,now).status]-routineRank[taskRoutine(b,now).status]||Date.parse(taskRoutine(b,now).lastAt||0)-Date.parse(taskRoutine(a,now).lastAt||0));
 needs.sort(recent);
 const rev=hash([store.id,member.id,projects,items.map(i=>[i.id,i.revision,i.state,i.answer,i.request,i.projectRevision,i.ending,i.plan?.rev||null])]);
 const direct=id=>open.filter(i=>i.projectId===id).sort(recent);
 const summary=(p,ids)=>{const children=open.filter(i=>ids.includes(i.projectId)),questions=needs.filter(i=>ids.includes(i.projectId)),done=items.filter(i=>i.state==='done'&&ids.includes(i.projectId)).sort((a,b)=>String(b.completedAt).localeCompare(String(a.completedAt))||b.seq-a.seq)[0];return {...p,open:children.length,directOpen:children.filter(i=>i.projectId===p.id).length,directNotStarted:children.filter(i=>i.projectId===p.id&&!compact(i).working).length,directNeedsYou:questions.filter(i=>i.projectId===p.id).length,directWorkingOwners:[...new Set(children.filter(i=>i.projectId===p.id&&compact(i).working).map(i=>i.assignee?.name||'Staffmor'))],working:children.filter(i=>compact(i).working).length,notStarted:children.filter(i=>!compact(i).working).length,needsYou:questions.length,workingOwners:[...new Set(children.filter(i=>compact(i).working).map(i=>i.assignee?.name||'Staffmor'))],lastShipped:done?compact(done):null,moving:children.filter(i=>compact(i).working).sort(recent).slice(0,3).map(compact),updatedAt:[...children,...(done?[done]:[])].sort(recent)[0]?.updatedAt||p.createdAt||null};};
 const summarized=projects.map(p=>summary(p,[p.id,...projects.filter(c=>c.parentId===p.id).map(c=>c.id)]));
 if(projectId||unfiled){
  if(projectId&&!projects.some(p=>p.id===projectId))fail('That project is unavailable.','NOT_FOUND',404);
  const children=direct(projectId),components=summarized.filter(p=>p.parentId===projectId&&projectId!==null);
  let start=0;if(cursor){let c;try{c=JSON.parse(Buffer.from(cursor,'base64url').toString());}catch{fail('Refresh this project.');}if(c.revision!==rev||c.projectId!==projectId||!Number.isSafeInteger(c.offset)||c.offset<0)fail('The project changed. Refresh its children.');start=c.offset;}
  const page=children.slice(start,start+limit),next=start+page.length;
  return {version:1,revision:rev,projectId,components,children:page.map(compact),total:children.length,next:next<children.length?Buffer.from(JSON.stringify({revision:rev,projectId,offset:next})).toString('base64url'):null};
 }
 const top=summarized.filter(p=>!p.parentId).sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))||a.id.localeCompare(b.id));const cardIds=new Set(top.filter(p=>p.open>0).slice(0,3).map(p=>p.id)),ordered=[...top.filter(p=>cardIds.has(p.id)),...top.filter(p=>!cardIds.has(p.id))];
 return {version:1,revision:rev,needsOwner:needs.map(i=>({...i,projectPath:(()=>{const p=projects.find(p=>p.id===i.projectId),parent=projects.find(c=>c.id===p?.parentId);return p?(parent?parent.title+' › ':'')+p.title:'Not in a project';})()})),routines,projects:ordered.map(p=>({...p,components:summarized.filter(c=>c.parentId===p.id),presentation:cardIds.has(p.id)?'card':'line'})),unfiled:summary({id:null,title:'Not in a project',parentId:null,presentation:'line'},[null])};
}
export function readProjectMembership(store,id,memberId=null){const member=owner(store,memberId),row=store.messageRow(id);if(!row||!store.canSee(member,row.channel_id)||store.hiddenFrom(member).has(row.channel_id))fail('That task is unavailable.','NOT_FOUND',404);const projects=visibleCatalog(store),membership=projectMembership(store,row);if(membership.projectId&&!projects.some(p=>p.id===membership.projectId))membership.projectId=null;return {taskId:canonical(store,row),...membership,projects};}
export function projectMembership(store,row){const m=store.db.prepare('SELECT * FROM task_project_membership WHERE task_id=?').get(canonical(store,row));return m?{projectId:m.project_id,projectRevision:revision(store,m)}:{};}
export function moveProject(store,input){
 obj(input,'Project move',['memberId','clientId','taskId','projectId','project','revision'],['clientId','taskId','revision']);checkClientId(input.clientId,'The retry key');const assignment=checkedProjectAssignment(input),member=owner(store,input.memberId),fingerprint=hash([input.taskId,assignment,input.revision]);
 return store.tx(()=>{
  const row=store.messageRow(input.taskId);if(!row||!store.canSee(member,row.channel_id)||store.hiddenFrom(member).has(row.channel_id))fail('That task is unavailable.','NOT_FOUND',404);
  const root=canonical(store,row),old=store.db.prepare('SELECT * FROM task_project_membership WHERE task_id=?').get(root);if(!old)fail('That task has no project membership.');
  const prior=store.db.prepare('SELECT * FROM task_project_moves WHERE member_id=? AND client_id=?').get(member.id,input.clientId);if(prior){if(prior.fingerprint!==fingerprint)fail('This retry key belongs to another move.','CLIENT_ID_REUSED');return {...JSON.parse(prior.result),replayed:true};}
  if(revision(store,old)!==input.revision)fail('The task project changed. Refresh before moving.');
  const target=resolveProject(store,assignment,row.channel_id),at=store.clock().toISOString();store.db.prepare("UPDATE task_project_membership SET project_id=?,source='owner',updated_at=?,revision=revision+1 WHERE task_id=?").run(target,at,root);
  const saved=store.db.prepare('SELECT * FROM task_project_membership WHERE task_id=?').get(root),result={taskId:root,projectId:target,projectRevision:revision(store,saved),replayed:false};
  store.db.prepare('INSERT INTO task_project_moves VALUES(?,?,?,?,?,?,?,?,?)').run(member.id,input.clientId,fingerprint,root,old.project_id,target,input.revision,at,JSON.stringify(result));store.touch();return result;
 });
}
export function readProjectMemberships(store,rows){const result=new Map(),roots=[...new Set(rows.map(r=>r.task_id||r.id))];if(roots.length)for(const m of store.db.prepare('SELECT * FROM task_project_membership WHERE task_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(roots)))result.set(m.task_id,{projectId:m.project_id,projectRevision:revision(store,m)});return result;}
