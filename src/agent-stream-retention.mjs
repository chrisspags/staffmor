export const NATIVE_RETENTION_LIMITS = Object.freeze({bytes:512*1024,keys:256,nonterminal:16});
export const PUBLIC_TEXT_BYTES = 6*1024;
export const serializedBytes = value => Buffer.byteLength(JSON.stringify(value),'utf8');
export function utf8Prefix(value,limit=PUBLIC_TEXT_BYTES) {
 const well=String(value??'').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,'\uFFFD');
 let bytes=0,end=0;
 for(const c of well){const n=Buffer.byteLength(c,'utf8');if(bytes+n>limit)break;bytes+=n;end+=c.length;}
 return {text:well.slice(0,end),bytes,truncated:end<well.length};
}

export class BoundedNativeRetention {
 #entries=new Map();#stopped=null;#partial=false;#compacted=0;
 constructor(limits=NATIVE_RETENTION_LIMITS){
  Object.defineProperty(this,'limits',{value:Object.freeze({...limits})});
  if(!Number.isSafeInteger(limits.bytes)||limits.bytes<4096||!Number.isSafeInteger(limits.keys)||limits.keys<1||!Number.isSafeInteger(limits.nonterminal)||limits.nonterminal<1||limits.bytes>NATIVE_RETENTION_LIMITS.bytes||limits.keys>NATIVE_RETENTION_LIMITS.keys||limits.nonterminal>NATIVE_RETENTION_LIMITS.nonterminal)throw new TypeError('Invalid retention bounds.');
 }
 #state(entries=this.#entries){return {limits:this.limits,stopped:this.#stopped,partial:this.#partial,compacted:this.#compacted,entries:[...entries]};}
 #fits(entries){return entries.size<=this.limits.keys&&[...entries.values()].filter(r=>r.nonterminal).length<=this.limits.nonterminal&&serializedBytes(this.#state(entries))<=this.limits.bytes-1024;}
 get(key){const r=this.#entries.get(key);return r?JSON.parse(JSON.stringify(r.body)):null;}
 has(key){return this.#entries.has(key);}
 values(){return [...this.#entries.values()].map(r=>JSON.parse(JSON.stringify(r.body)));}
 get stopped(){return this.#stopped;}
 markPartial(){this.#partial=true;}
 stop(reason='capacity'){this.#stopped=reason;this.#partial=true;}
 put(key,body,{nonterminal=false}={}){
  if(this.#stopped)return false;
  const next=new Map(this.#entries);
  next.set(key,{nonterminal,body:JSON.parse(JSON.stringify(body))});
  if(!this.#fits(next)){
   for(const [k,r]of next){
    if(k===key||r.nonterminal||r.body.type!=='item'||r.body.compacted)continue;
    const {input,event,continuation,...safe}=r.body;
    next.set(k,{nonterminal:false,body:{...safe,compacted:true}});
    this.#compacted=Math.min(Number.MAX_SAFE_INTEGER,this.#compacted+1);this.#partial=true;
    if(this.#fits(next))break;
   }
  }
  if(!this.#fits(next)){
   next.delete(key);if(this.#entries.has(key))next.set(key,this.#entries.get(key));
   this.#entries=next;this.stop('retention-capacity');return false;
  }
  this.#entries=next;return true;
 }
 retire(predicate){
  let removed=0;for(const [k,r]of this.#entries)if(predicate(r.body)){this.#entries.delete(k);removed++;}
  if(removed){this.#stopped=null;this.#partial=true;}
  return removed;
 }
 clear(){this.#entries.clear();this.#stopped=null;this.#partial=false;this.#compacted=0;}
 stats(){return {bytes:serializedBytes(this.#state()),keys:this.#entries.size,nonterminal:[...this.#entries.values()].filter(r=>r.nonterminal).length,stopped:this.#stopped,partial:this.#partial,compacted:this.#compacted,limits:this.limits};}
}
