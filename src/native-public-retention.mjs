import {serializedBytes,NATIVE_RETENTION_LIMITS} from './agent-stream-retention.mjs';
export class PublicRetention {
 #entries=new Map();#stopped=false;
 constructor(limits=NATIVE_RETENTION_LIMITS){
  Object.defineProperty(this,'limits',{value:Object.freeze({...limits})});
  for(const k of ['bytes','keys','nonterminal'])if(!Number.isSafeInteger(limits[k])||limits[k]<1||limits[k]>NATIVE_RETENTION_LIMITS[k])throw new TypeError('PUBLIC_RETENTION_LIMIT');
  if(limits.bytes<4096)throw new TypeError('PUBLIC_RETENTION_LIMIT');
 }
 #state(entries=this.#entries){return {limits:this.limits,stopped:this.#stopped,history:'partial',entries:[...entries]};}
 #fits(entries){return entries.size<=this.limits.keys&&[...entries.values()].filter(x=>x.nonterminal).length<=this.limits.nonterminal&&serializedBytes(this.#state(entries))<=this.limits.bytes-1024;}
 get(k){const r=this.#entries.get(k);return r?structuredClone(r.body):null;}
 values(){return [...this.#entries.values()].map(r=>structuredClone(r.body));}
 get stopped(){return this.#stopped;}
 canCommit(changes){
  if(this.#stopped)return false;const next=new Map(this.#entries);
  for(const c of changes){if(c.remove)next.delete(c.key);else next.set(c.key,{nonterminal:!!c.nonterminal,body:structuredClone(c.body)});}
  if(!this.#fits(next)){this.#stopped=true;return false;}return true;
 }
 commit(changes,{drain=false}={}){
  if(this.#stopped&&!drain)return false;
  const next=new Map(this.#entries);
  for(const c of changes){if(c.remove)next.delete(c.key);else{
   if(drain&&!next.has(c.key))return false;
   next.set(c.key,{nonterminal:!!c.nonterminal,body:structuredClone(c.body)});
  }}
  if(!this.#fits(next)){this.#stopped=true;return false;}
  this.#entries=next;if(changes.some(c=>c.remove))this.#stopped=false;return true;
 }
 retire(predicate){const changes=[];for(const [key,r]of this.#entries)if(predicate(r.body))changes.push({key,remove:true});return this.commit(changes,{drain:true});}
 stats(){return {bytes:serializedBytes(this.#state()),keys:this.#entries.size,nonterminal:[...this.#entries.values()].filter(r=>r.nonterminal).length,stopped:this.#stopped,history:'partial',limits:this.limits};}
}
