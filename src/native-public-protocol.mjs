import {boundedStreamText,publicStreamEvent,streamDigest} from './agent-streams.mjs';
export const PUBLIC_PAGE_BYTES=64*1024,INITIAL_ITEMS=40,INCREMENTAL_ITEMS=20;
export const BINDING_FIELDS=Object.freeze(['provider','orgId','seatId','taskId','claimId','sessionId','turnId','channelId','generation']);
export const token=x=>typeof x==='string'&&/^[A-Za-z0-9_.:/-]{1,200}$/.test(x);
export class PublicStreamError extends Error{constructor(code){super(code);this.code=code;}}
export const refuse=code=>{throw new PublicStreamError(code);};
export const sameBinding=(a,b)=>a&&b&&BINDING_FIELDS.every(k=>a[k]===b[k]);
export function exact(value,keys){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||Object.keys(value).some(k=>!keys.includes(k))||Reflect.ownKeys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(Object.getOwnPropertyDescriptor(value,k)||{},'value')))refuse('PUBLIC_SCHEMA');return value;}
export function binding(value){exact(value,BINDING_FIELDS);if(!BINDING_FIELDS.every(k=>token(value[k]))||!['codex','claude-code'].includes(value.provider))refuse('PUBLIC_BINDING');return Object.fromEntries(BINDING_FIELDS.map(k=>[k,value[k]]));}
const kinds=new Set(['commentary','reply','owner-message','command','tool-result','file-change','exchange','approval','turn']);
const states=new Set(['active','completed','failed','interrupted','pending','declined','observed']);
export function projectVisible(value){
 exact(value,['id','revision','position','kind','status','at','text','partial']);
 if(!token(value.id)||!Number.isSafeInteger(value.revision)||value.revision<1||!Number.isSafeInteger(value.position)||value.position<0||!kinds.has(value.kind)||!states.has(value.status)||typeof value.at!=='string'||value.at.length!==24||!Number.isFinite(Date.parse(value.at))||new Date(value.at).toISOString()!==value.at||typeof value.text!=='string'||typeof value.partial!=='boolean')refuse('PUBLIC_ITEM');
 if(Buffer.byteLength(value.text,'utf8')>PUBLIC_PAGE_BYTES)refuse('PUBLIC_PRIMITIVE_BYTES');
 const p=boundedStreamText(value.text,{partial:value.partial});
 return {id:value.id,revision:value.revision,position:value.position,kind:value.kind,status:value.status,at:value.at,text:p.text,partial:value.partial||p.truncated,textTruncated:p.truncated};
}
export function validateVisible(value){
 exact(value,['id','revision','position','kind','status','at','text','partial','textTruncated']);
 const {textTruncated,...input}=value;
 if(typeof textTruncated!=='boolean'||textTruncated&&!value.partial)refuse('PUBLIC_ITEM');
 const out=projectVisible({...input,partial:input.partial&&!textTruncated});
 if(out.text!==value.text||out.textTruncated)refuse('PUBLIC_NOT_PROJECTED');
 return {...input,textTruncated};
}
export const visibleDigest=value=>streamDigest({...value,revision:0,at:null});
export function nativeEvent(b,item){
 const map={'commentary':'agent','reply':'agent','owner-message':'owner','command':'tool','tool-result':'tool','file-change':'artifact','exchange':'exchange','approval':'approval','turn':'turn'};
 const e=publicStreamEvent({logicalId:'native:'+streamDigest([b.provider,b.sessionId,b.turnId,item.id]),kind:map[item.kind],status:item.status,at:item.at,text:item.text,partial:item.partial,textTruncated:item.textTruncated,order:item.position,source:{provider:b.provider,orgId:b.orgId,seatId:b.seatId,taskId:b.taskId,claimId:b.claimId,sessionId:b.sessionId,threadId:b.sessionId,turnId:b.turnId,channelId:b.channelId,itemId:item.id}});
 return {...e,generation:b.generation};
}
export function page(value,{expectedBinding,after,limit}){
 exact(value,['format','version','binding','after','through','history','more','stopped','reason','items']);
 if(value.format!=='staffmor.native-public-page'||value.version!==1||!sameBinding(binding(value.binding),expectedBinding)||value.after!==after||!Number.isSafeInteger(value.through)||value.through<after||value.history!=='partial'||typeof value.more!=='boolean'||typeof value.stopped!=='boolean'||![null,'HOST_CAPACITY','CURSOR_RETIRED','REVOKED'].includes(value.reason)||!Array.isArray(value.items)||value.items.length>limit||limit>(after===0?INITIAL_ITEMS:INCREMENTAL_ITEMS))refuse('PUBLIC_PAGE');
 if(value.stopped!==(value.reason!==null))refuse('PUBLIC_PAGE_STATE');
 let previous=after;
 for(const entry of value.items){exact(entry,['change','item']);if(!Number.isSafeInteger(entry.change)||entry.change<=previous||entry.change>value.through)refuse('PUBLIC_CURSOR');previous=entry.change;validateVisible(entry.item);}
 if(value.items.length&&value.through!==value.items.at(-1).change||!value.items.length&&value.through!==after)refuse('PUBLIC_CURSOR');
 return value;
}
export function encodePage(value){const bytes=Buffer.from(JSON.stringify(value),'utf8');if(bytes.length>PUBLIC_PAGE_BYTES)refuse('PUBLIC_PAGE_BYTES');return bytes;}
export function awaitPublic(value,signal){
 return new Promise((resolve,reject)=>{
  const cancelled=()=>reject(new PublicStreamError(signal?.reason?.code||'PUBLIC_CANCELLED'));
  signal?.addEventListener('abort',cancelled,{once:true});
  Promise.resolve(value).then(resolve,reject).finally(()=>signal?.removeEventListener('abort',cancelled));
  if(signal?.aborted)cancelled();
 });
}
export async function decodePage(chunks,expected,{signal}={}){
 if(!chunks?.[Symbol.asyncIterator])refuse('PUBLIC_BYTE_EXPORT_REQUIRED');
 const iterator=chunks[Symbol.asyncIterator]();let size=0;const parts=[];
 try{
  while(true){if(signal?.aborted)refuse(signal.reason?.code||'PUBLIC_CANCELLED');const next=await awaitPublic(iterator.next(),signal);if(signal?.aborted)refuse(signal.reason?.code||'PUBLIC_CANCELLED');if(next.done)break;if(!(next.value instanceof Uint8Array)||next.value.byteLength===0)refuse('PUBLIC_BYTES');if(parts.length>=128)refuse('PUBLIC_CHUNKS');size+=next.value.byteLength;if(size>PUBLIC_PAGE_BYTES)refuse('PUBLIC_PAGE_BYTES');parts.push(Buffer.from(next.value));}
  let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,size));}catch{refuse('PUBLIC_UTF8');}let parsed;
  try{parsed=JSON.parse(text);}catch{refuse('PUBLIC_JSON');}
  if(JSON.stringify(parsed)!==text)refuse('PUBLIC_CANONICAL_JSON');
  return page(parsed,expected);
 }finally{try{await awaitPublic(iterator.return?.(),signal);}catch{ }}
}
