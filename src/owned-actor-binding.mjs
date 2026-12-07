import fs from 'node:fs';
import path from 'node:path';
import {readOnboarding,onboardingFiles} from './onboarding.mjs';
import {readRegistry} from '../tools/owned-registry.mjs';
import {ownedAuthority} from './owned-context-authority.mjs';
const hold=(code,message,status=409)=>Object.assign(new Error(message),{code,status});
export function readOwnedActorBinding({dir,workspaceId,store,actor}) {
 if(!actor||actor!=='staffmor'&&!store.seat(actor))throw hold('OWN_CONTEXT_ONLY','Use your original agent or coordinator key.',403);
 if(!dir||!workspaceId)throw hold('OWNED_CONTEXT_UNBOUND','This server has no owned workspace binding.');
 let manifest,setup;
 try {manifest=JSON.parse(fs.readFileSync(path.join(dir,'staffmor.json'),'utf8'));}
 catch {throw hold('OWNED_CONTEXT_UNBOUND','The original owning workspace manifest is unavailable.');}
 if(manifest.orgId!==store.id||manifest.workspaceId!==workspaceId)throw hold('OWNED_CONTEXT_UNBOUND','Use the original owning workspace.');
 try {setup=readOnboarding(dir,manifest);}
 catch {throw hold('OWNED_SETUP_HELD','Preserve the unreadable original setup receipt; nothing was connected.');}
 const owner=store.requireActiveMember(store.ownerMember().id);
 if(!setup||setup.ownerId!==owner.id||!['connected','partial','ready'].includes(setup.status))throw hold('OWNED_CONTEXT_UNBOUND','There is no confirmed existing owned connection for this office.');
 let registry;
 try {registry=readRegistry(onboardingFiles(dir).registry);}
 catch {throw hold('OWNED_REGISTRY_HELD','Preserve the unreadable original owned registry.');}
 if(registry.creations?.[actor])throw hold('OWNED_CREATION_UNRECONCILED','Reconcile this original session-creation receipt; do not create another.');
 const entry=registry.sessions[actor],binding=setup.bindings[actor];
 if(!entry||entry.stop)throw hold('OWNED_SESSION_REVOKED','There is no current registered owned session for this actor.');
 if(!binding||binding.name!==entry.name||binding.threadId!==entry.threadId||binding.cwd!==entry.cwd||entry.cwd!==path.resolve(dir))throw hold('OWNED_BINDING_MISMATCH','The saved owning-host binding does not match this original actor and folder.');
 const authority=ownedAuthority(store,actor,entry);
 if(entry.name!==authority.record.profile.name)throw hold('OWNED_BINDING_MISMATCH','The saved worker name no longer matches its current original profile.');
 return {manifest,setup,binding:structuredClone(binding),entry:structuredClone(entry),authority};
}
export function ownedActorBindingStatus(options) {
 try {
  const b=readOwnedActorBinding(options);
  return {version:1,actorId:options.actor,available:true,code:null,originalThreadId:b.entry.threadId,authorityVersion:b.authority.version,observedAt:b.authority.protectedState.source.observedAt,
   protectedPacket:true,originalRetrieval:true,providerStarted:false,continuation:false,finiteResultVerified:false,
   next:{method:'GET',path:'/api/orgs/'+options.store.id+'/context/packet',actor:'same own key',effect:'read only'}};
 } catch(error) {
  if(typeof error.code!=='string'||!error.code.startsWith('OWN'))throw error;
  return {version:1,actorId:options.actor,available:false,code:error.code,protectedPacket:false,originalRetrieval:false,providerStarted:false,continuation:false,finiteResultVerified:false,
   next:null,reason:error.message};
 }
}
