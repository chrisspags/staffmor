import {FILE_MIMES,FILE_TYPES,checkedFileCapability,candidateFileType,checkedFileInfo,FILE_HELP} from './file-contract.mjs';
const OLD_TYPES=['image/png','image/jpeg','image/webp'],NEW_TYPES=['image/heic','video/mp4','video/quicktime'];
export function createMediaFilePool() {
  const files=new Map();
  return {get:key=>files.get(key),delete:key=>files.delete(key),set(key,file){
    const bytes=[...files].reduce((n,[k,f])=>n+(k===key?0:f.size),file.size);
    if(!Number.isSafeInteger(bytes)||bytes>128*1024*1024||!files.has(key)&&files.size>=4)throw new Error('Finish or remove an unsent file in your drafts before adding another.');
    files.set(key,file);
  }};
}
export function checkedMediaCapability(value) {
  const files=checkedFileCapability(value?.filesV1);const nested=value?.mediaV2;
  const validNested=value?.version===1&&nested?.version===2&&nested.previewVariant==='preview'
    &&Array.isArray(nested.types)&&OLD_TYPES.every(t=>nested.types.includes(t))
    &&nested.types.every(t=>[...OLD_TYPES,...NEW_TYPES].includes(t))
    &&nested.imageMaxBytes===8*1024*1024&&nested.videoMaxBytes===32*1024*1024
    &&nested.maxBytes===32*1024*1024&&nested.maxFiles===4&&nested.pieceBytes===16384
    &&nested.videoMaxDurationMs===60000&&nested.nativeVideoInput===false;
  value=validNested?nested:value;
  const extended=value?.version===2&&value.previewVariant==='preview';
  return {version:extended?2:1,filesV1:files,types:[...(extended?[...OLD_TYPES,...NEW_TYPES.filter(t=>value.types?.includes(t))]:OLD_TYPES),...(files?FILE_MIMES:[])],
    maxFiles:4,pieceBytes:16384,imageMaxBytes:8*1024*1024,videoMaxBytes:32*1024*1024,previewVariant:extended?'preview':null};
}
export function mediaFileType(file) {
  if([...OLD_TYPES,...NEW_TYPES].includes(file?.type))return file.type;const candidate=candidateFileType(file);if(candidate&&(!file.type||file.type==='application/octet-stream'||file.type===candidate||['text/plain','application/zip'].includes(file.type)))return candidate;
  if(!file?.type||file.type==='application/octet-stream')return ({heic:'image/heic',mp4:'video/mp4',mov:'video/quicktime'})[file.name?.split('.').at(-1)?.toLowerCase()]||null;
  return null;
}
export function checkMediaFile(file,capability) {
  const cap=checkedMediaCapability(capability),mime=mediaFileType(file);
  const limit=mime?.startsWith('video/')?cap.videoMaxBytes:cap.imageMaxBytes;
  if(!cap.types.includes(mime)||!Number.isSafeInteger(file?.size)||file.size<1||file.size>limit)
    throw new Error(FILE_HELP);
  return mime;
}
export function mediaAccept(capability) {
  const cap=checkedMediaCapability(capability);
  return cap.types.join(',')+(cap.version===2?',.heic,.mp4,.mov':'')+(cap.filesV1?',.'+Object.keys(FILE_TYPES).join(',.'):'');
}
function details(a) {
  if(!a.metadata||!['image','video'].includes(a.metadata.kind)||a.metadata.originalSHA256!==a.sha256||a.metadata.originalSize!==a.size)return {};
  const metadata={};
  for(const k of ['kind','mime','originalSHA256','originalSize','encodedWidth','encodedHeight','displayWidth','displayHeight','orientation','durationMs','codec','decodedScope','fullPlaybackVerified'])
    if(['string','number','boolean'].includes(typeof a.metadata[k]))metadata[k]=a.metadata[k];
  const p=a.preview;
  const preview=p?.mime==='image/png'&&/^[a-f0-9]{64}$/.test(p.sha256)&&Number.isSafeInteger(p.size)&&p.size>0&&p.size<=2*1024*1024?{mime:'image/png',sha256:p.sha256,size:p.size}:null;
  return preview?{kind:metadata.kind,metadata,preview}:{};
}
export function mediaRefs(value) {
  return (Array.isArray(value)?value:[]).filter(a=>a&&typeof a.uploadId==='string'&&/^[A-Za-z0-9_-]{8,64}$/.test(a.uploadId)&&typeof a.name==='string').slice(0,4)
    .map(a=>({uploadId:a.uploadId,name:a.name,size:a.size,mime:a.mime||null,sha256:a.sha256||null,attachmentId:a.attachmentId||null,
      ...details(a),...(checkedFileInfo(a)?{fileInfo:checkedFileInfo(a)}:{}),state:a.state==='ready'?'ready':'failed',expiresAt:a.expiresAt||null,error:a.state==='ready'?null:'Choose this file again to finish its original upload.'}));
}
export const sameMedia=(a,b)=>JSON.stringify((a||[]).map(x=>[x.uploadId,x.attachmentId,x.sha256]))===JSON.stringify((b||[]).map(x=>[x.uploadId,x.attachmentId,x.sha256]));
export function mediaReceiptMatches(actual,expected) {
  const got=actual||[],want=expected||[];
  return got.length===want.length&&want.every((a,i)=>a.state==='ready'&&got[i].id===a.attachmentId&&got[i].sha256===a.sha256&&got[i].size===a.size);
}
export const mediaURL=(org,channel,uploadId,variant='original')=>'/api/orgs/'+encodeURIComponent(org)+'/channels/'+encodeURIComponent(channel)+'/media/'+encodeURIComponent(uploadId)+(variant==='preview'?'?variant=preview':'');
export const mediaPreviewURL=(org,channel,a)=>mediaURL(org,channel,a.uploadId,a.preview?'preview':'original');
export const mediaBase64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
export async function uploadMedia({file,uploadId,url,api,onProgress,cancelled,capability,expected=null}) {
  checkMediaFile(file,capability);
  const bytes=new Uint8Array(await file.arrayBuffer());
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
  if(expected&&(expected.uploadId!==uploadId||expected.name!==file.name||expected.size!==bytes.length||expected.sha256&&expected.sha256!==sha256))throw new Error('Choose the same original file to retry this upload.');
  let offset=0,receipt;
  while(offset<bytes.length) {
    if(cancelled())return null;
    receipt=await api('POST',url,{uploadId,name:file.name,size:bytes.length,sha256,offset,data:mediaBase64(bytes.subarray(offset,offset+16384))});
    if(cancelled())return null;
    if(receipt.uploadId!==uploadId||receipt.sha256!==sha256||receipt.size!==bytes.length||!Number.isSafeInteger(receipt.next)||receipt.next<=offset||receipt.next>bytes.length)throw new Error('The original file upload was not confirmed. Retry the same file.');
    if(receipt.ready&&(!receipt.attachmentId||receipt.next!==bytes.length||![...OLD_TYPES,...NEW_TYPES,...FILE_MIMES].includes(receipt.mime)))throw new Error('The original media receipt was incomplete.');
    if(receipt.ready&&FILE_MIMES.includes(receipt.mime)&&!checkedFileInfo(receipt))throw new Error('The original file inspection receipt was incomplete.');
    if(receipt.ready&&NEW_TYPES.includes(receipt.mime)&&!details(receipt).preview)throw new Error('The checked preview did not match this original file.');
    offset=receipt.next;onProgress({...receipt,state:receipt.ready?'ready':'uploading'});
  }
  if(!receipt.ready||!receipt.attachmentId)throw new Error('The file is not ready to send.');
  return {...receipt,state:'ready'};
}
export const uploadImage=uploadMedia;
