export const FILE_TYPES={gif:'image/gif',txt:'text/plain',md:'text/markdown',html:'text/html',csv:'text/csv',json:'application/json',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
export const FILE_MIMES=Object.values(FILE_TYPES);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validMime=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,127}$/i.test(x);
const SEAT_FILE_MAX_BYTES=33554432;
export function checkedFileCapability(v){return v?.version===1&&v.maxBytes===8388608&&v.textMaxBytes===200000&&v.maxFiles===4&&v.pieceBytes===16384&&v.untrusted===true&&v.htmlPreview==='source-only'&&v.audio===false&&Array.isArray(v.types)&&v.types.length===FILE_MIMES.length&&FILE_MIMES.every(t=>v.types.includes(t))&&Array.isArray(v.extensions)&&v.extensions.length===Object.keys(FILE_TYPES).length&&Object.keys(FILE_TYPES).every(t=>v.extensions.includes(t))?v:null;}
export function checkedFileInfo(a,f=a?.fileInfo){
 if(f?.version!==1||f.untrusted!==true||f.originalSHA256!==a?.sha256||f.originalSize!==a?.size||f.mime!==a?.mime||!validMime(f.mime)||!hash(a.sha256)||!Number.isSafeInteger(a.size)||a.size<1||f.kind!==(f.mime==='image/gif'?'image':'document')||typeof f.scope!=='string'||f.scope.length>300||typeof f.agentReadable!=='boolean'||typeof f.truncated!=='boolean')return null;
 const maxBytes=f.agentReadable||f.mime==='image/gif'?8388608:SEAT_FILE_MAX_BYTES;
 if(a.size>maxBytes)return null;
 if(f.agentReadable&&(!FILE_MIMES.includes(f.mime)||!hash(f.textSHA256)||!Number.isSafeInteger(f.textSize)||f.textSize<1||f.textSize>256000))return null;
 if(Object.keys(f).some(k=>!['id','version','kind','mime','originalSHA256','originalSize','untrusted','agentReadable','scope','truncated','textSHA256','textSize'].includes(k)))return null;
 return structuredClone(f);
}
export function candidateFileType(f){const ext=f?.name?.split('.').at(-1).toLowerCase();return FILE_TYPES[ext]||null;}
export const FILE_HELP='Up to 4 files. Images/documents: 8 MB; MP4/MOV: 32 MB, 60 seconds. HTML is source text. PDF is download-only. Archives, executables, macros and audio are not supported.';
