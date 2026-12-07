import {createHash} from 'node:crypto';
import {InputError,obj,clientId} from './validate.mjs';
import {modelRecommendations,resolveRecommendedTuple} from './model-recommendations.mjs';

export const MODEL_SETTINGS_SQL=`
CREATE TABLE model_settings(scope_key TEXT PRIMARY KEY,revision INTEGER NOT NULL,choice TEXT NOT NULL,resolved_request TEXT,updated_at TEXT NOT NULL);
CREATE TABLE model_setting_commands(client_id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,receipt TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE model_application_receipts(application_id TEXT PRIMARY KEY,scope_key TEXT NOT NULL,request_revision INTEGER NOT NULL,binding_generation TEXT NOT NULL,state TEXT NOT NULL,body TEXT NOT NULL,observed_at TEXT NOT NULL);
`;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=(code,message,status=409)=>{throw new InputError(message,{code,status});};
const parse=value=>value?JSON.parse(value):null;
const providerFor=seat=>seat.platform==='chatgpt'?'codex':seat.platform==='claude'?'claude-code':null;
function requireOwner(store,memberId){if(!memberId||memberId!==store.ownerMember().id)fail('OWNER_ONLY','Only the owner changes this office’s requested model settings.',403);}
function targetOf(store,target){
 obj(target,'Model setting target',['kind','providerRoute','seatId'],['kind']);
 if(target.kind==='office'){
  if(target.seatId!==undefined||!['codex','claude-code'].includes(target.providerRoute))fail('INVALID_MODEL_TARGET','Choose the original office provider.',422);
  return {kind:'office',providerRoute:target.providerRoute,scopeKey:'office:'+target.providerRoute};
 }
 if(target.kind==='seat'){
  if(target.providerRoute!==undefined||typeof target.seatId!=='string')fail('INVALID_MODEL_TARGET','Choose an existing stable agent identity.',422);
  const seat=store.seat(target.seatId),route=seat&&providerFor(seat);
  if(!seat||!seat.enabled||!route)fail('INVALID_MODEL_TARGET','This existing agent has no enabled supported provider preference.',422);
  return {kind:'seat',seatId:seat.id,providerRoute:route,scopeKey:'seat:'+seat.id};
 }
 fail('INVALID_MODEL_TARGET','Choose an office provider or existing agent.',422);
}
function choiceOf(value,{seat=false}={}){
 obj(value,'Requested model choice',['mode','model','effort'],['mode']);
 if(value.mode==='inherit-office'&&seat){if(value.model!==undefined||value.effort!==undefined)fail('INVALID_MODEL_CHOICE','An inherited choice has no custom tuple.',422);return {mode:'inherit-office'};}
 if(value.mode==='follow-recommended'){if(value.model!==undefined||value.effort!==undefined)fail('INVALID_MODEL_CHOICE','Follow recommended uses the versioned registry.',422);return {mode:'follow-recommended'};}
 if(value.mode!=='pinned-custom'||typeof value.model!=='string'||!/^[a-z0-9][a-z0-9_.:-]{1,100}$/.test(value.model)||!['none','minimal','low','medium','high','xhigh','max','ultra'].includes(value.effort))fail('INVALID_MODEL_CHOICE','Supply an exact model identifier and requested effort, or follow recommended.',422);
 return {mode:'pinned-custom',model:value.model,effort:value.effort};
}
const allRows=store=>store.db.prepare('SELECT * FROM model_settings ORDER BY scope_key').all();
function revisionOf(store,rows){return hash([store.id,rows.map(r=>[r.scope_key,r.revision,r.choice,r.resolved_request])]);}
function resolved(choice,route,registry){return choice.mode==='follow-recommended'?resolveRecommendedTuple(route,registry):choice.mode==='pinned-custom'?{providerRoute:route,model:choice.model,effort:choice.effort,registryRevision:null,registryHash:null}:null;}
function viewRow(row,target){return {target,revision:row?.revision||0,choice:parse(row?.choice)||{mode:target.kind==='seat'?'inherit-office':'preserved-current'},requested:parse(row?.resolved_request),updatedAt:row?.updated_at||null,effective:null,application:'pending',reason:'A supported original-host model/effort request and current effective readback adapter is not connected. Saving this preference changes no running model.'};}
export function modelSettingsView(store,{memberId,registry=modelRecommendations}){
 requireOwner(store,memberId);const rows=allRows(store),map=new Map(rows.map(r=>[r.scope_key,r]));
 const office=['codex','claude-code'].map(providerRoute=>viewRow(map.get('office:'+providerRoute),{kind:'office',providerRoute}));
 const seats=store.snapshot().seats.filter(s=>s.enabled&&providerFor(s)).map(s=>({...viewRow(map.get('seat:'+s.id),{kind:'seat',seatId:s.id,providerRoute:providerFor(s)}),name:s.name}));
 return {version:1,orgId:store.id,revision:revisionOf(store,rows),registry,office,seats,applicationAvailable:false};
}
export function resolveRequestedModel(store,target){
 const t=targetOf(store,target),row=store.db.prepare('SELECT * FROM model_settings WHERE scope_key=?').get(t.scopeKey);
 if(row&&parse(row.choice).mode!=='inherit-office')return {...parse(row.resolved_request),scopeKey:t.scopeKey,requestRevision:row.revision};
 if(t.kind==='seat'){const office=store.db.prepare('SELECT * FROM model_settings WHERE scope_key=?').get('office:'+t.providerRoute);if(office&&parse(office.choice).mode!=='inherit-office')return {...parse(office.resolved_request),scopeKey:office.scope_key,requestRevision:office.revision};}
 return null;
}
export function saveModelChoice(store,{memberId,input,registry=modelRecommendations,at=new Date().toISOString()}){
 requireOwner(store,memberId);obj(input,'Model settings command',['clientId','expectedRevision','target','choice'],['clientId','expectedRevision','target','choice']);clientId(input.clientId,'Model choice retry key');
 if(!/^[a-f0-9]{64}$/.test(input.expectedRevision||''))fail('INVALID_MODEL_REVISION','Read the current model settings before saving.',422);
 const t=targetOf(store,input.target),choice=choiceOf(input.choice,{seat:t.kind==='seat'}),fingerprint=hash([store.id,memberId,input.expectedRevision,t,choice]);
 const previous=store.db.prepare('SELECT * FROM model_setting_commands WHERE client_id=?').get(input.clientId);
 if(previous){if(previous.fingerprint!==fingerprint)fail('MODEL_COMMAND_CONFLICT','This retry key belongs to a different model choice.');return {replayed:true,accepted:parse(previous.receipt),current:modelSettingsView(store,{memberId,registry})};}
 store.db.exec('BEGIN IMMEDIATE');try{
  if(revisionOf(store,allRows(store))!==input.expectedRevision)fail('MODEL_SETTINGS_CHANGED','Model settings changed. Read the current choices before saving.');
  const old=store.db.prepare('SELECT * FROM model_settings WHERE scope_key=?').get(t.scopeKey),revision=(old?.revision||0)+1,request=resolved(choice,t.providerRoute,registry);
  store.db.prepare(`INSERT INTO model_settings(scope_key,revision,choice,resolved_request,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(scope_key) DO UPDATE SET revision=excluded.revision,choice=excluded.choice,resolved_request=excluded.resolved_request,updated_at=excluded.updated_at`).run(t.scopeKey,revision,JSON.stringify(choice),request?JSON.stringify(request):null,at);
  const accepted={version:1,target:input.target,choice,requested:request,requestRevision:revision,savedAt:at,effective:null,application:'pending',providerAction:false};
  store.db.prepare('INSERT INTO model_setting_commands(client_id,fingerprint,receipt,created_at) VALUES(?,?,?,?)').run(input.clientId,fingerprint,JSON.stringify(accepted),at);store.db.exec('COMMIT');return {replayed:false,accepted,current:modelSettingsView(store,{memberId,registry})};
 }catch(error){store.db.exec('ROLLBACK');throw error;}
}

export function recordModelApplication(store,{authority,input}){
 if(!authority||typeof authority.validateCurrentApplication!=='function')fail('MODEL_HOST_ADAPTER_UNAVAILABLE','The supported original-host model readback adapter is unavailable.');
 obj(input,'Original model readback',['applicationId','target','requestRevision','model','effort','observedAt','evidenceRef'],['applicationId','target','requestRevision','model','effort','observedAt','evidenceRef']);
 clientId(input.applicationId,'Original model application identity');
 if(!Number.isSafeInteger(input.requestRevision)||input.requestRevision<1||typeof input.observedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(input.observedAt)||!Number.isFinite(Date.parse(input.observedAt))||typeof input.evidenceRef!=='string'||input.evidenceRef.length<1||input.evidenceRef.length>240||/[\u0000-\u001f\u007f]/.test(input.evidenceRef))fail('INVALID_MODEL_READBACK','Use a bounded nonsecret evidence reference and original dated model receipt.',422);
 const t=targetOf(store,input.target),request=resolveRequestedModel(store,input.target);
 if(!request||request.requestRevision!==input.requestRevision||request.model!==input.model||request.effort!==input.effort)fail('MODEL_READBACK_STALE','This readback does not match the original saved exact request.');
 const verified=authority.validateCurrentApplication({orgId:store.id,target:t,request,input});
 if(!verified||verified.current!==true||verified.orgId!==store.id||verified.scopeKey!==t.scopeKey||typeof verified.generation!=='string'||!verified.generation)fail('MODEL_AUTHORITY_UNVERIFIED','Current original owning-host authorization and generation are unverified.');
 const body={version:1,target:input.target,requested:{model:request.model,effort:request.effort},effective:{model:input.model,effort:input.effort},evidenceRef:input.evidenceRef,observedAt:input.observedAt};
 const old=store.db.prepare('SELECT * FROM model_application_receipts WHERE application_id=?').get(input.applicationId);
 if(old){if(old.body!==JSON.stringify(body)||old.binding_generation!==verified.generation)fail('MODEL_APPLICATION_CONFLICT','The original model application identity has different evidence.');return {replayed:true,...parse(old.body)};}
 store.db.prepare('INSERT INTO model_application_receipts(application_id,scope_key,request_revision,binding_generation,state,body,observed_at) VALUES(?,?,?,?,?,?,?)').run(input.applicationId,t.scopeKey,input.requestRevision,verified.generation,'verified',JSON.stringify(body),input.observedAt);
 return {replayed:false,...body};
}
