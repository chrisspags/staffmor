import {mentionConversation} from './mention-conversations.mjs';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createCatalogSearch,createSharedCatalog} from './catalog/catalog-search.mjs';
import {loadDistributedGuidance} from './catalog/approved-profile-distribution.mjs';
import {prepareChatDispatch,dispatchPreparedTask} from './catalog/chat-skill-dispatch.mjs';
import {createOrReuseProfileSeat} from './catalog/profile-seat-service.mjs';
import {requireFeature} from './features.mjs';
import {InputError} from './validate.mjs';
const maintenance=JSON.parse(fs.readFileSync(new URL('./catalog/runtime/catalog.json',import.meta.url)));
const customer=JSON.parse(fs.readFileSync(new URL('./catalog/runtime/customer-catalog.json',import.meta.url)));
const index=createSharedCatalog(customer,maintenance),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const CATALOG_SQL=`CREATE TABLE catalog_seat_operations(operation_key TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,public_profile_id TEXT NOT NULL,seat_id TEXT NOT NULL REFERENCES seats(id),channel_id TEXT NOT NULL REFERENCES channels(id),member_id TEXT NOT NULL REFERENCES members(id),created_at TEXT NOT NULL);
CREATE TABLE member_dm_preferences(member_id TEXT PRIMARY KEY REFERENCES members(id),revision INTEGER NOT NULL,value_json TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE member_dm_commands(member_id TEXT NOT NULL REFERENCES members(id),client_id TEXT NOT NULL,fingerprint TEXT NOT NULL,accepted_revision INTEGER NOT NULL,PRIMARY KEY(member_id,client_id));`;
const fail=(message,code='BAD_CATALOG_ACTION',status=400)=>{throw new InputError(message,{code,status})};
function visibleModel(store,memberId){
 const member=store.requireActiveMember(memberId),snap=store.snapshot(),hidden=store.hiddenFrom(member),channels=snap.channels.filter(c=>!hidden.has(c.id));
 const seats=snap.seats.filter(x=>x.enabled),names=new Map(seats.map(x=>[x.id,x.name]));
 const last=c=>{if(!c)return null;const m=store.latestMessage(c.id);return m?{id:m.id,text:m.text.replace(/\s+/g,' ').slice(0,180),at:m.createdAt,seq:m.seq}:null};
 const agents=seats.map(a=>{const c=channels.find(c=>c.kind==='direct'&&c.seatId===a.id);return {key:'seat:'+a.id,id:a.id,seatId:a.id,name:a.name,job:a.job,platform:a.platform,channelId:c?.id||null,sharedOnly:Boolean(a.sharedOnly),last:last(c)}});
 const groups=channels.filter(c=>c.kind!=='direct'&&c.conversation&&(c.groupDirect||c.seatIds?.length>1)).map(c=>({key:'group:'+c.id,id:c.id,channelId:c.id,name:c.name,renameSupported:c.groupDirect===true,participants:c.participantIds?c.participantIds.map(p=>p.kind==='staffmor'?'Staffmor':p.kind==='seat'?names.get(p.id)||'Former agent':store.member(p.id)?.name||'Former member'):c.seatIds.map(id=>names.get(id)||'Former agent'),last:last(c)}));
 return {member,agents,groups};
}
function preferences(store,memberId){const row=store.db.prepare('SELECT * FROM member_dm_preferences WHERE member_id=?').get(memberId);return row?{revision:row.revision,...JSON.parse(row.value_json)}:{revision:0,pinned:[],order:[],sort:'newest'};}
export function dmDirectory(store,memberId){const m=visibleModel(store,memberId),p=preferences(store,m.member.id),allowed=new Set([...m.agents,...m.groups].map(x=>x.key));return {orgId:store.id,memberId:m.member.id,agents:m.agents,groups:m.groups,preferences:{...p,pinned:p.pinned.filter(x=>allowed.has(x)),order:p.order.filter(x=>allowed.has(x))},searchCoverage:'Agent/group names, jobs, participants and latest message preview only',preferenceScope:'Current workspace member; saved in the office and shared across that member’s paired devices'};}
function saveDm(store,memberId,input){
 if(!/^[A-Za-z0-9_-]{8,64}$/.test(input.clientId||''))fail('Keep the original preference command ID.');
 const model=visibleModel(store,memberId),allowed=new Set([...model.agents,...model.groups].map(x=>x.key));
 if(!['newest','oldest','manual'].includes(input.sort)||!Number.isSafeInteger(input.baseRevision))fail('Use the current list revision and sort mode.');
 for(const k of ['pinned','order'])if(!Array.isArray(input[k])||input[k].length>1000||new Set(input[k]).size!==input[k].length||input[k].some(x=>!allowed.has(x)))fail('Keep original visible conversation/agent IDs.');
 const digest=hash({baseRevision:input.baseRevision,pinned:input.pinned,order:input.order,sort:input.sort});
 return store.tx(()=>{const old=store.db.prepare('SELECT * FROM member_dm_commands WHERE member_id=? AND client_id=?').get(memberId,input.clientId),p=preferences(store,memberId);
  if(old){if(old.fingerprint!==digest)fail('This command belongs to a different preference change.');return {state:'PREFERENCES_SAVED',replayed:true,acceptedRevision:old.accepted_revision,directory:dmDirectory(store,memberId)};}
  if(p.revision!==input.baseRevision)return {state:'PREFERENCES_CHANGED',directory:dmDirectory(store,memberId)};
  const value={pinned:[...input.pinned,...p.pinned.filter(x=>!allowed.has(x))],order:[...input.order,...p.order.filter(x=>!allowed.has(x))],sort:input.sort};
  store.db.prepare('INSERT INTO member_dm_preferences(member_id,revision,value_json,updated_at) VALUES(?,?,?,?) ON CONFLICT(member_id) DO UPDATE SET revision=excluded.revision,value_json=excluded.value_json,updated_at=excluded.updated_at').run(memberId,p.revision+1,JSON.stringify(value),store.clock().toISOString());
  store.db.prepare('INSERT INTO member_dm_commands VALUES(?,?,?,?)').run(memberId,input.clientId,digest,p.revision+1);
  return {state:'PREFERENCES_SAVED',acceptedRevision:p.revision+1,directory:dmDirectory(store,memberId)};
 });
}
export async function catalogAction(store,memberId,input,{stillBound=()=>true,deviceId=null,loadGuide=loadDistributedGuidance}={}){
 if(!stillBound())fail('Original device unavailable.','REVOKED',403);const member=store.requireActiveMember(memberId);
 if(!input||typeof input!=='object')fail('Use the original catalog action.');
 const allowed={'rename-group':['op','clientId','channelId','name'],browse:['op','before','limit'],search:['op','query','before','limit','full'],directory:['op'],preferences:['op','clientId','baseRevision','pinned','order','sort'],create:['op','operationKey','profileId','reuseSeatId'],dispatch:['op','query','selectedKey','taskText','channelId','clientId','intent','taskId','attachments']};
 if(!allowed[input.op]||Object.keys(input).some(k=>!allowed[input.op].includes(k)))fail('Unexpected catalog action fields.');
 if(input.op==='browse')return coordinatorCatalog(store,{before:input.before??null,limit:input.limit??20,reviewedOnly:true});
 if(input.op==='search'){
  if(typeof input.query!=='string'||input.query.length>500)fail('Describe the role or result in at most 500 characters.');
  const full=input.full===true,limit=input.limit??(full?20:5);if(input.full!==undefined&&typeof input.full!=='boolean'||!Number.isSafeInteger(limit)||limit<1||limit>(full?20:5)||input.before!==undefined&&typeof input.before!=='string')fail('Use bounded ranked search pages.');
  const roles=index.search(input.query,{full,limit:full?1000:5}).matches;
  const visible=visibleModel(store,member.id);
  const existingCatalog={format:'staffmor.customer-catalog.v1',version:customer.version,entries:visible.agents.map(a=>({key:'seat:'+a.id,name:a.name,purpose:a.job,description:a.job,status:'EXISTING_AGENT',dispatchEligible:false}))};
  const customIndex=createCatalogSearch(existingCatalog);
  const owned=customIndex.search(input.query,{full,limit:full?1000:5}).matches.map(m=>{const a=visible.agents.find(a=>'seat:'+a.id===m.key);return{...m,kind:'existingAgent',id:a.id,channelId:a.channelId,sharedOnly:a.sharedOnly};});
  const matches=[...owned,...roles].sort((a,b)=>b.score-a.score||(Number(b.kind==='existingAgent')-Number(a.kind==='existingAgent'))||a.key.localeCompare(b.key));
  const stamp=hash({org:store.id,query:input.query,matches}),cursor=input.before?.split(':');if(cursor&&(cursor.length!==2||cursor[0]!==stamp||!/^\d+$/.test(cursor[1])))fail('Search changed. Read the current first page.','CATALOG_CHANGED',409);const offset=cursor?Number(cursor[1]):0;if(offset>matches.length)fail('Invalid search page.');const page=matches.slice(offset,offset+limit);
  return {catalogVersion:customer.version,query:input.query,state:matches.length?'MATCHES':'NO_MATCH',matches:page,total:matches.length,next:offset+page.length<matches.length?stamp+':'+(offset+page.length):null,...(!matches.length?{recovery:index.search(input.query).recovery}:{})};
 }
 if(input.op==='rename-group'){
  if(typeof input.name!=='string'||!input.name.trim()||input.name.length>80||typeof input.clientId!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(input.clientId))fail('Use a short group name and the original retry key.');
  const group=mentionConversation(store,input.channelId);if(!group||store.channel(input.channelId)?.kind==='direct'||!store.canSee(member,input.channelId))fail('This group is unavailable.','NOT_ALLOWED',403);
  const name=input.name.normalize('NFC').trim(),fingerprint=createHash('sha256').update(JSON.stringify(['rename-group',input.channelId,name])).digest('hex');
  return store.tx(()=>{const old=store.db.prepare('SELECT * FROM member_dm_commands WHERE member_id=? AND client_id=?').get(member.id,input.clientId);if(old&&old.fingerprint!==fingerprint)fail('This original rename key belongs to another change.','CLIENT_ID_REUSED',409);if(!old){store.db.prepare('UPDATE mention_conversations SET title=? WHERE channel_id=?').run(name,input.channelId);store.db.prepare('INSERT INTO member_dm_commands(member_id,client_id,fingerprint,accepted_revision) VALUES(?,?,?,?)').run(member.id,input.clientId,fingerprint,0);store.touch();}return {state:'GROUP_RENAMED',replayed:!!old,directory:dmDirectory(store,member.id)};});
 }
 if(input.op==='directory')return dmDirectory(store,member.id);
 if(input.op==='preferences')return saveDm(store,member.id,input);
 if(member.role!=='owner')fail('Only the current owner can add roles or assign catalog work.','NOT_ALLOWED',403);
 if(input.op==='create'){
  if(!stillBound())fail('Original device changed.','REVOKED',403);
  const selected=index.get(input.profileId);if(!selected?.dispatchEligible)return {state:'PROFILE_REVIEW_HOLD',effect:'none'};
  await loadGuide(maintenance,input.profileId);
  if(!stillBound())fail('Original device changed before adding this role.','REVOKED',403);
  const current=store.requireActiveMember(member.id);if(current.role!=='owner')fail('Only the current owner can add roles.','NOT_ALLOWED',403);
  return createOrReuseProfileSeat(store,index,input,{memberId:member.id,authorize:()=>stillBound()&&store.requireActiveMember(member.id).role==='owner'});
 }
 const row=store.orgRow();requireFeature(row.plan,'work.assign',row.activation,{used:store.seatUse().used,limit:row.enabled_seat_limit});
 if(!store.canSee(member,input.channelId))fail('Original conversation unavailable.','NOT_FOUND',404);
 const selected=index.get(input.selectedKey);if(!selected?.dispatchEligible)return {state:'PROFILE_REVIEW_HOLD',effect:'none'};
 let guide;try{guide=await loadGuide(maintenance,input.selectedKey);}catch(error){return {state:'PROFILE_UNAVAILABLE',effect:'none',reason:typeof error.code==='string'&&error.code.startsWith('PROFILE_')?error.message:'Verified profile instructions are unavailable. Keep the original task and update this office normally.',original:{channelId:input.channelId,clientId:input.clientId,selectedKey:input.selectedKey,taskText:input.taskText}};}
 if(!stillBound())fail('Original device changed before dispatch.','REVOKED',403);
 const prepared=prepareChatDispatch(index,{...input,orgId:store.id},guide);if(prepared.state!=='READY_FOR_EXPLICIT_DISPATCH')return prepared;
 const result=await dispatchPreparedTask(prepared,{post:async(_endpoint,body)=>{if(!stillBound())fail('Original device changed.','REVOKED',403);const current=store.requireActiveMember(member.id);if(current.role!=='owner'||!store.canSee(current,input.channelId))fail('Current owner/conversation permission changed.','NOT_ALLOWED',403);return store.post({...body,channelId:input.channelId,memberId:member.id,deviceId,viewer:{member:current}});}});
 return {...result,guidance:guide.distribution};
}
export async function applyRemoteCatalog(store,{memberId,payload,stillBound,deviceId=null}){try{if(payload?.format!=='staffmor.device-action'||payload.version!==1||payload.type!=='catalog')fail('Invalid catalog envelope.');const {format,version,type,...input}=payload;const reply=await catalogAction(store,memberId,input,{stillBound,deviceId});return {status:'applied',reply:{catalog:reply}};}catch(e){return {status:'rejected',reason:e.code||'INVALID',reply:{message:e.message||'Catalog action refused.'}};}}

export function coordinatorCatalog(store,{query='',before=null,limit=20,reviewedOnly=false}={}) {
 const row=store.orgRow();requireFeature(row.plan,'work.assign',row.activation,{used:store.seatUse().used,limit:row.enabled_seat_limit});
 if(typeof query!=='string'||query.length>500||!Number.isSafeInteger(limit)||limit<1||limit>20||before!==null&&typeof before!=='string'||typeof reviewedOnly!=='boolean')fail('Use a bounded product-catalog query.');
 const catalogSha256=hash({customer,maintenance}),ranked=query.trim()?index.search(query,{full:true,limit:1000}).matches:null;
 const byKey=new Map(customer.entries.map(x=>[x.key,x]));
 const all=(ranked?ranked.map(m=>byKey.get(m.key)).filter(Boolean):[...customer.entries].sort((a,b)=>a.key.localeCompare(b.key))).filter(x=>!reviewedOnly||x.dispatchEligible===true);
 const cursorHash=query.trim()?hash({catalogSha256,query,reviewedOnly}):catalogSha256,cursor=before?.split(':');
 if(cursor&&(cursor.length!==2||cursor[0]!==cursorHash||!/^skill_[a-f0-9]{16}$/.test(cursor[1])))fail('Catalog changed or cursor is invalid. Read the current first page.','CATALOG_CHANGED',409);
 const previous=cursor?all.findIndex(x=>x.key===cursor[1]):-1;if(cursor&&previous<0)fail('The search cursor is no longer available.','CATALOG_CHANGED',409);
 const rows=all.slice(previous+1,previous+1+limit);
 const metadata=(x,key,max=16)=>Array.isArray(x[key]??x.searchMetadata?.[key])?(x[key]??x.searchMetadata[key]).filter(t=>typeof t==='string').slice(0,max):[];
 const entries=rows.map(x=>({id:x.key,name:maintenance.entries.find(p=>p.publicId===x.key)?.name||x.name,displayName:x.name,guide:(()=>{const p=maintenance.entries.find(p=>p.publicId===x.key);return p?.dispatchEligible?{id:x.key,name:p.name,version:p.guideRef.version,sha256:p.guideRef.sha256}:null;})(),purpose:x.purpose,description:typeof x.description==='string'?x.description.slice(0,800):'',category:x.category||maintenance.entries.find(p=>p.publicId===x.key)?.division||null,tags:metadata(x,'tags'),aliases:[...new Set([x.name,...metadata(x,'aliases')])],synonyms:metadata(x,'synonyms'),examples:metadata(x,'exampleJobs',5),reviewed:x.dispatchEligible===true,readiness:x.dispatchEligible===true?'REVIEWED_SOURCE_DISTRIBUTION_REQUIRES_VERIFIED_LOAD':'HELD_FOR_CONTEXT_REVIEW',guideLoaded:false,toolsGranted:false}));
 const counts={total:customer.entries.length,reviewed:customer.entries.filter(x=>x.dispatchEligible===true).length,held:customer.entries.filter(x=>x.dispatchEligible!==true).length};
 return {format:'staffmor.coordinator-catalog',version:1,orgId:store.id,catalogVersion:customer.version,catalogSha256,query,counts,entries,next:rows.length&&previous+1+rows.length<all.length?cursorHash+':'+rows.at(-1).key:null,authority:'Public expertise guidance only. Catalog review is not installed tools, native consumption or completed work.'};
}
export async function coordinatorGuide(store,publicId,{stillAuthorized=()=>true,loadGuide=loadDistributedGuidance}={}) {
 if(!stillAuthorized())fail('Original coordinator authorization changed.','REVOKED',403);
 if(!/^skill_[a-f0-9]{16}$/.test(publicId||''))fail('Select the original public skill identity.');
 const row=store.orgRow();requireFeature(row.plan,'work.assign',row.activation,{used:store.seatUse().used,limit:row.enabled_seat_limit});
 const p=index.get(publicId);if(!p||p.dispatchEligible!==true)fail('This guide is not reviewed for use. Keep the original request.','PROFILE_REVIEW_HOLD',409);
 const guide=await loadGuide(maintenance,publicId);
 if(!stillAuthorized())fail('Original coordinator authorization changed.','REVOKED',403);
 const current=store.orgRow();requireFeature(current.plan,'work.assign',current.activation,{used:store.seatUse().used,limit:current.enabled_seat_limit});
 return {format:'staffmor.coordinator-guide',version:1,orgId:store.id,skillId:publicId,name:p.name,displayName:p.displayName||p.name,catalogVersion:customer.version,catalogSha256:hash({customer,maintenance}),profileHash:guide.profileHash,commonHash:guide.commonHash,profileText:guide.profileText,commonText:guide.commonText,distribution:guide.distribution,nativeConsumed:false,authority:'Instructions only; no execution, provider, tool, account or folder permission.'};
}
