import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { imageInfo } from './images.mjs';
import { InputError, str } from './validate.mjs';
import { newId } from './ids.mjs';
import {createFileInspector,FILE_TYPES,fileExtension,matchesExtension} from './file-inspector.mjs';
import {seatVideoInspector} from './media-binding.mjs';
import {hashFile} from './media-inspector.mjs';
const fileInspectors=new WeakMap();
const fileInspector=store=>{let x=fileInspectors.get(store);if(!x){x=createFileInspector({root:store.files});fileInspectors.set(store,x);}return x;};
export const fileCapability=store=>fileInspector(store).available()?{version:1,types:Object.values(FILE_TYPES),extensions:Object.keys(FILE_TYPES),maxBytes:8388608,textMaxBytes:200000,maxFiles:4,pieceBytes:16384,untrusted:true,htmlPreview:'source-only',audio:false}:null;

export const CHAT_MEDIA={version:1,types:['image/png','image/jpeg','image/webp'],maxBytes:8*1024*1024,maxFiles:4,pieceBytes:16*1024,stagedForMs:24*3600*1000};
export const SEAT_MEDIA={types:['image/png','image/jpeg','image/webp','image/gif'],maxBytes:CHAT_MEDIA.maxBytes,maxFiles:6};
const SEAT_EXT={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'};
export const SEAT_VIDEO={types:['video/mp4','video/quicktime'],maxBytes:256*1024*1024,maxDurationMs:600000,fullMaxBytes:1024*1024*1024,pieceBytes:1024*1024,stagedBudgetBytes:1536*1024*1024};
export const SEAT_FILE={maxBytes:32*1024*1024,pieceBytes:1024*1024,stagedBudgetBytes:256*1024*1024};
export const SEAT_FILE_BLOCKED_EXT=new Set([
  'exe','dll','sys','drv','com','msi','msp','bat','cmd','scr','pif','vbs','vbe','jse','wsf','wsh','ps1','psm1',
  'hta','cpl','lnk','reg','inf','dmg','pkg','app','command','action','workflow','scpt','applescript',
  'bin','run','elf','so','dylib','iso','img','jar','apk','ipa','deb','rpm',
]);
export const SEAT_FILE_MIME={
  shortcut:'application/x-apple-shortcut',pages:'application/vnd.apple.pages',numbers:'application/vnd.apple.numbers',
  key:'application/vnd.apple.keynote',ics:'text/calendar',vcf:'text/vcard',pkpass:'application/vnd.apple.pkpass',heic:'image/heic',
  pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  rtf:'application/rtf',odt:'application/vnd.oasis.opendocument.text',ods:'application/vnd.oasis.opendocument.spreadsheet',
  odp:'application/vnd.oasis.opendocument.presentation',epub:'application/epub+zip',
  txt:'text/plain',md:'text/markdown',markdown:'text/markdown',csv:'text/csv',tsv:'text/tab-separated-values',
  json:'application/json',jsonl:'application/x-ndjson',xml:'application/xml',yaml:'application/yaml',yml:'application/yaml',
  toml:'application/toml',html:'text/html',htm:'text/html',svg:'image/svg+xml',css:'text/css',
  log:'text/plain',diff:'text/plain',patch:'text/plain',sql:'text/plain',py:'text/plain',js:'text/plain',mjs:'text/plain',
  cjs:'text/plain',ts:'text/plain',tsx:'text/plain',jsx:'text/plain',sh:'text/plain',rb:'text/plain',go:'text/plain',
  rs:'text/plain',swift:'text/plain',java:'text/plain',c:'text/plain',h:'text/plain',cpp:'text/plain',
  zip:'application/zip',gz:'application/gzip',tgz:'application/gzip',tar:'application/x-tar','7z':'application/x-7z-compressed',bz2:'application/x-bzip2',
  mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',aac:'audio/aac',ogg:'audio/ogg',flac:'audio/flac',webm:'video/webm',
  tiff:'image/tiff',tif:'image/tiff',bmp:'image/bmp',ico:'image/x-icon',
};
const UNSAFE_NAME_RE=/[\\/:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/;
export function hashFileSync(file){const h=createHash('sha256'),b=Buffer.allocUnsafe(4*1024*1024),fd=fs.openSync(file,'r');try{let n;while((n=fs.readSync(fd,b,0,b.length,null))>0)h.update(b.subarray(0,n));}finally{fs.closeSync(fd);}return h.digest('hex');}
const SEAT_VIDEO_EXT={mp4:'video/mp4',mov:'video/quicktime'};
const movieMagic=b=>b.length>=12&&b.toString('latin1',4,8)==='ftyp';
const gifInfo=b=>Buffer.isBuffer(b)&&b.length>=13&&/^GIF8[79]a$/.test(b.toString('latin1',0,6))?{mime:'image/gif',width:b.readUInt16LE(6),height:b.readUInt16LE(8)}:null;
const seatImage=b=>{const i=imageInfo(b)||gifInfo(b);return i&&SEAT_MEDIA.types.includes(i.mime)?i:null;};
const seatMagic=b=>b.length>=12&&(b.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))||(b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)||(b.toString('latin1',0,4)==='RIFF'&&b.toString('latin1',8,12)==='WEBP')||/^GIF8[79]a$/.test(b.toString('latin1',0,6)));
const NEW_TYPES=['image/heic','video/mp4','video/quicktime'];
const BUDGET=128*1024*1024,PREVIEW_MAX=2*1024*1024;
const finalizations=new WeakMap();
export const mediaCapability=store=>!store.mediaStopped&&store.mediaInspector?.available()===true
 ? {...CHAT_MEDIA,version:2,types:[...CHAT_MEDIA.types,...NEW_TYPES],maxBytes:32*1024*1024,imageMaxBytes:8*1024*1024,videoMaxBytes:32*1024*1024,videoMaxDurationMs:60000,previewVariant:'preview',videoInspection:'first-frame',nativeVideoInput:false,stagedBudgetBytes:BUDGET}
 : CHAT_MEDIA;
export function publicMediaCapability(store) {
 const extended=mediaCapability(store);
 const files=fileCapability(store);return {...CHAT_MEDIA,...(extended.version===2?{mediaV2:extended}:{}),...(files?{filesV1:files}:{})};
}
const hash=b=>createHash('sha256').update(b).digest('hex');
const bad=message=>{throw new InputError(message,{code:'MEDIA_INVALID'});};
const atomic=(file,bytes)=>{const tmp=file+'.tmp';let fd;try{fd=fs.openSync(tmp,'w',0o600);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{if(fd!==undefined)fs.closeSync(fd);}fs.renameSync(tmp,file);};
function stagePaths(store,memberId,uploadId) {
  if(typeof uploadId!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(uploadId))bad('Use the original image upload key.');
  const root=path.join(store.files,'staged',memberId);
  return {root,meta:path.join(root,uploadId+'.json'),bytes:path.join(root,uploadId+'.bytes'),preview:path.join(root,uploadId+'.preview.png')};
}
function seatRoom(store,seatId,channelId) {
  if(typeof seatId!=='string'||!store.enabledSeat(seatId))bad('That seat is unavailable.');
  if(!store.visible({seatId},store.channel(channelId)))bad('That conversation is unavailable.');
}
function load(store,{memberId,seatId=null,deviceId=null,channelId,uploadId}) {
  if(seatId!=null){
    if(memberId!=null)bad('An upload belongs to a person or to a seat, not both.');
    seatRoom(store,seatId,channelId);
    const files=stagePaths(store,seatId,uploadId);let stage;
    try {stage=JSON.parse(fs.readFileSync(files.meta,'utf8'));}catch{bad('That image upload is unavailable. Upload the image again.');}
    if(stage.seatId!==seatId||stage.memberId!=null||stage.channelId!==channelId)bad('That image belongs to another seat or conversation.');
    if(store.clock().getTime()>Date.parse(stage.expiresAt))bad('That unsent image expired. Upload the image again.');
    return {files,stage};
  }
  const member=store.requireActiveMember(memberId);
  if(!store.canSee(member,channelId))bad('That conversation is unavailable.');
  const files=stagePaths(store,memberId,uploadId);let stage;
  try {stage=JSON.parse(fs.readFileSync(files.meta,'utf8'));}catch{bad('That image upload is unavailable. Choose the image again.');}
  if(stage.memberId!==memberId||stage.deviceId!==deviceId||stage.channelId!==channelId)bad('That image belongs to another conversation or device.');
  if(store.clock().getTime()>Date.parse(stage.expiresAt))bad('That unsent image expired. Choose the image again.');
  return {files,stage};
}
function isBoundAttachment(store, attachmentId) {
  if (typeof attachmentId !== 'string' || !attachmentId) return false;
  if (store.db.prepare('SELECT 1 FROM attachments WHERE id=? UNION ALL SELECT 1 FROM original_media WHERE id=? UNION ALL SELECT 1 FROM file_attachments WHERE id=?').get(attachmentId, attachmentId, attachmentId)) return true;
  try { return Boolean(store.db.prepare('SELECT 1 FROM owner_item_attachments WHERE id=?').get(attachmentId)); }
  catch { return false; }
}
function unsentStageCount(store, root) {
  let count = 0;
  for (const file of fs.readdirSync(root)) {
    if (!file.endsWith('.json')) continue;
    try {
      if (isBoundAttachment(store, JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))?.attachmentId)) continue;
    } catch {}
    count += 1;
  }
  return count;
}
function removeStagedFiles(files, uploadId) {
  fs.rmSync(files.meta, { force: true });
  fs.rmSync(files.bytes, { force: true });
  fs.rmSync(files.preview, { force: true });
  fs.rmSync(files.bytes + '.text', { force: true });
  if (fs.existsSync(files.root)) {
    for (const alias of fs.readdirSync(files.root)) {
      if (alias.startsWith(uploadId + '.') && /\.[0-9a-f-]{36}\.inspect\.mov$/.test(alias)) fs.rmSync(path.join(files.root, alias), { force: true });
    }
  }
}
function reservedBytes(store,bucket='default') {
 const want=bucket===true?'seatVideo':bucket===false?'default':bucket;
 let total=0;const root=path.join(store.files,'staged');
 if(!fs.existsSync(root))return total;
 for(const member of fs.readdirSync(root,{withFileTypes:true}))if(member.isDirectory())
  for(const f of fs.readdirSync(path.join(root,member.name)))if(f.endsWith('.json')){
   try{const s=JSON.parse(fs.readFileSync(path.join(root,member.name,f),'utf8'));if(isBoundAttachment(store,s?.attachmentId))continue;const kind=s.seatVideo?'seatVideo':s.seatFile?'seatFile':'default';if(kind!==want)continue;if(Number.isSafeInteger(s.size)&&s.size>0)total+=s.size+(kind==='seatFile'?0:PREVIEW_MAX);else return Infinity;}catch{return Infinity;}
  }
 return total;
}
function checkedPreview(files,stage) {
 if(!stage.preview)return null;
 let bytes;try{bytes=fs.readFileSync(files.preview);}catch{bad('The checked media preview is unavailable.');}
 if(bytes.length!==stage.preview.size||hash(bytes)!==stage.preview.sha256||imageInfo(bytes)?.mime!=='image/png')bad('The checked media preview changed.');
 return bytes;
}
function sweepExpired(store,root) {
    const entries=fs.readdirSync(root).filter(f=>f.endsWith('.json'));
    for(const f of entries){try{const old=JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));if(Date.parse(old.expiresAt)<store.clock().getTime()){fs.rmSync(path.join(root,f),{force:true});fs.rmSync(path.join(root,f.replace(/\.json$/,'.bytes')),{force:true});fs.rmSync(path.join(root,f.replace(/\.json$/,'.bytes.text')),{force:true});fs.rmSync(path.join(root,f.replace(/\.json$/,'.preview.png')),{force:true});for(const alias of fs.readdirSync(root))if(alias.startsWith(old.uploadId+'.')&&/\.[0-9a-f-]{36}\.inspect\.mov$/.test(alias))fs.rmSync(path.join(root,alias),{force:true});}}catch{}}
}
const receipt=(stage,next)=>({uploadId:stage.uploadId,attachmentId:stage.attachmentId,name:stage.name,size:stage.size,sha256:stage.sha256,mime:stage.mime||null,next,ready:stage.ready,expiresAt:stage.expiresAt,
 ...(stage.metadata?{kind:stage.metadata.kind,metadata:stage.metadata,preview:stage.preview}: {}),...(stage.fileInfo?{fileInfo:stage.fileInfo}:{})});
export async function stageMedia(store,{memberId,deviceId=null,channelId,uploadId,name,size,sha256,offset,data,stillBound=()=>true}) {
  if(store.mediaStopped)bad('This office is stopping.');
  const member=store.requireActiveMember(memberId);
  if(!store.canSee(member,channelId))bad('That conversation is unavailable.');
  const files=stagePaths(store,memberId,uploadId);
  const cleanName=str(name,'The file name',{min:1,max:180}),extension=fileExtension(cleanName);
  const capability=mediaCapability(store);
  if(!Number.isSafeInteger(size)||size<1||size>32*1024*1024||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))bad('Use a supported file within the stated size limit and its original checksum.');
  if(stillBound()!==true)bad('That original connection is unavailable.');
  if(!Number.isSafeInteger(offset)||offset<0||offset>=size||typeof data!=='string'||data.length>4*Math.ceil(CHAT_MEDIA.pieceBytes/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))bad('That image chunk is invalid.');
  const piece=Buffer.from(data,'base64');
  if(!piece.length||piece.length>CHAT_MEDIA.pieceBytes||offset+piece.length>size||piece.toString('base64')!==data)bad('That image chunk is invalid.');
  fs.mkdirSync(files.root,{recursive:true,mode:0o700});
  let stage,prior;
  if(fs.existsSync(files.meta)) {({stage}=load(store,{memberId,deviceId,channelId,uploadId}));prior=fs.readFileSync(files.bytes);}
  else {
    if(offset!==0)bad('Begin this image with its first chunk.');
    if(size>capability.maxBytes&&!FILE_TYPES[extension])bad('That file size needs the installed media inspector.');
    sweepExpired(store,files.root);
    if(unsentStageCount(store,files.root)>=16)bad('Finish or remove an existing unsent image before adding more.');
    if(reservedBytes(store)+size+PREVIEW_MAX>BUDGET)bad('Remove an unsent file before adding another.');
    stage={uploadId,attachmentId:newId('att'),memberId,deviceId,channelId,name:cleanName,size,sha256,expiresAt:new Date(store.clock().getTime()+CHAT_MEDIA.stagedForMs).toISOString(),ready:false};prior=Buffer.alloc(0);
    atomic(files.meta,JSON.stringify(stage));
  }
  if(stage.name!==cleanName||stage.size!==size||stage.sha256!==sha256)bad('This upload key belongs to a different image.');
  if(offset<prior.length) {
    if(offset+piece.length>prior.length||!prior.subarray(offset,offset+piece.length).equals(piece))bad('This image chunk conflicts with its original upload.');
  } else {
    if(offset!==prior.length)bad('Continue from the confirmed image offset.');
    const bytes=Buffer.concat([prior,piece]);
    if(bytes.length===size) {
      const info=imageInfo(bytes);
      if(hash(bytes)!==sha256)bad('The original file checksum did not match.');
      if(info&&CHAT_MEDIA.types.includes(info.mime)){
       if(!matchesExtension(info.mime,extension))bad('The file bytes do not match its extension.');
       if(size>CHAT_MEDIA.maxBytes||info.width<1||info.height<1||info.width>16384||info.height>16384)bad('Use a valid image up to 8 MB.');
       stage={...stage,...info,ready:true};
      }else if(!FILE_TYPES[extension]&&capability.version!==2)bad('Use a supported original file.');
    }
    atomic(files.bytes,bytes);prior=bytes;
  }
  atomic(files.meta,JSON.stringify(stage));
  if(prior.length===size&&!stage.ready){
   const info=imageInfo(prior);
   if(FILE_TYPES[extension]){
    if(size>8388608)bad('Files must be at most 8 MB.');
    let pending=finalizations.get(store);if(!pending){pending=new Map();finalizations.set(store,pending);}
    const key=stage.attachmentId;if(pending.has(key))return pending.get(key);
    const finalize=(async()=>{
    const checked=await fileInspector(store).inspect({file:files.bytes,name:cleanName,size,sha256});
    if(store.mediaStopped||stillBound()!==true)bad('That original connection is unavailable.');
    const current=load(store,{memberId,deviceId,channelId,uploadId}).stage;
    if(current.attachmentId!==stage.attachmentId||hash(fs.readFileSync(files.bytes))!==sha256)bad('The original changed while being checked.');
    const text=checked.text?Buffer.from(checked.text,'utf8'):null;
    const fileInfo={version:1,kind:checked.mime==='image/gif'?'image':'document',mime:checked.mime,originalSHA256:sha256,originalSize:size,untrusted:true,agentReadable:checked.agentReadable&&Boolean(text),scope:checked.scope+(checked.agentReadable&&!text?'; no text content':''),truncated:checked.truncated,...(text?{textSHA256:hash(text),textSize:text.length}:{})};
    if(text)atomic(files.bytes+'.text',text);
    stage={...current,mime:checked.mime,fileInfo,ready:true};atomic(files.meta,JSON.stringify(stage));return receipt(stage,size);
    })();pending.set(key,finalize);try{return await finalize;}finally{pending.delete(key);}
   }
   if(hash(prior)!==sha256)bad('The original file checksum changed.');
   if(info&&CHAT_MEDIA.types.includes(info.mime)){
       if(!matchesExtension(info.mime,extension))bad('The file bytes do not match its extension.');
    if(size>CHAT_MEDIA.maxBytes||info.width<1||info.height<1||info.width>16384||info.height>16384)bad('Use a valid image up to 8 MB.');
    stage={...stage,...info,ready:true};atomic(files.meta,JSON.stringify(stage));return receipt(stage,size);
   }
   if(capability.version!==2)bad('That media inspector is unavailable.');
   let pending=finalizations.get(store);if(!pending){pending=new Map();finalizations.set(store,pending);}
   const key=stage.attachmentId;
   if(pending.has(key))return pending.get(key);
   const finalize=(async()=>{
    let inspected,inspectionView;
    try{
     const brand=prior.toString('ascii',8,12);
     if(prior.toString('ascii',4,8)==='ftyp'&&['qt  ','isom','iso2','mp41','mp42','avc1','M4V '].includes(brand)){
      inspectionView=path.join(files.root,uploadId+'.'+randomUUID()+'.inspect.mov');fs.linkSync(files.bytes,inspectionView);
     }
     inspected=await store.mediaInspector.inspect({file:inspectionView||files.bytes,size,sha256});
     if(!matchesExtension(inspected.metadata.mime,extension))bad('The file bytes do not match its extension.');
     if(!NEW_TYPES.includes(inspected.metadata.mime)||!inspected.original||inspected.original.sha256!==sha256||inspected.original.size!==size)bad('That media format is unavailable.');
     if(store.mediaStopped||stillBound()!==true)bad('That original connection is unavailable.');
     const current=load(store,{memberId,deviceId,channelId,uploadId}).stage;
     if(current.attachmentId!==key||current.sha256!==sha256||current.size!==size||await hashFile(files.bytes)!==sha256)bad('The original upload changed during inspection.');
     const preview=fs.readFileSync(inspected.preview.file);
     if(preview.length!==inspected.preview.size||preview.length>PREVIEW_MAX||hash(preview)!==inspected.preview.sha256||imageInfo(preview)?.mime!=='image/png')bad('The checked media preview is invalid.');
     atomic(files.preview,preview);
     const next={...current,mime:inspected.metadata.mime,metadata:full?{...inspected.metadata,downloadOnly:true}:inspected.metadata,preview:{mime:'image/png',sha256:inspected.preview.sha256,size:preview.length},ready:true};
     atomic(files.meta,JSON.stringify(next));
     return receipt(next,size);
    }catch(e){if(e instanceof InputError)throw e;const refusal=new InputError('This file could not be checked. Retry its original upload or remove it.',{status:422,code:'MEDIA_INSPECTION_FAILED'});refusal.cause=e;throw refusal;}
    finally{try{await inspected?.release();}finally{if(inspectionView)fs.rmSync(inspectionView,{force:true});}}
   })();pending.set(key,finalize);
   try{return await finalize;}finally{pending.delete(key);}
  }
  if(stage.preview)checkedPreview(files,stage);
  return receipt(stage,prior.length);
}
export async function stageSeatMedia(store,{seatId,channelId,uploadId,name,size,sha256,offset,data,role,stillBound=()=>true}) {
  if(store.mediaStopped)bad('This office is stopping.');
  seatRoom(store,seatId,channelId);
  const files=stagePaths(store,seatId,uploadId);
  const cleanName=str(name,'The file name',{min:1,max:180});
  if(UNSAFE_NAME_RE.test(cleanName)||cleanName.startsWith('.')||cleanName.endsWith('.')||cleanName.includes('..'))bad('Use a plain file name with an extension and no folder path.');
  const extension=/\.([A-Za-z0-9]{1,12})$/.exec(cleanName)?.[1].toLowerCase()||'';
  if(SEAT_VIDEO_EXT[extension])return stageSeatVideo(store,{seatId,channelId,uploadId,files,cleanName,extension,size,sha256,offset,data,role,stillBound});
  if(role!==undefined)bad('Only a video has a full-quality file.');
  if(!SEAT_EXT[extension]){
    if(SEAT_FILE_BLOCKED_EXT.has(extension))bad('Executable or installer files (.'+extension+') cannot be attached.');
    if(SEAT_FILE_MIME[extension])return stageSeatFile(store,{seatId,channelId,uploadId,files,cleanName,extension,mime:SEAT_FILE_MIME[extension],size,sha256,offset,data,stillBound});
    bad('Attach a picture (PNG/JPEG/WebP/GIF), MP4/MOV video, or ordinary file (.shortcut, .pdf, .zip, .csv, .docx, .xlsx, .pptx, .txt, .md, .json, .ics, etc.).');
  }
  if(!Number.isSafeInteger(size)||size<1||size>SEAT_MEDIA.maxBytes||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))bad('Use a picture up to 8 MB with its original checksum.');
  if(stillBound()!==true)bad('That original connection is unavailable.');
  if(!Number.isSafeInteger(offset)||offset<0||offset>=size||typeof data!=='string'||data.length>4*Math.ceil(CHAT_MEDIA.pieceBytes/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))bad('That image chunk is invalid.');
  const piece=Buffer.from(data,'base64');
  if(!piece.length||piece.length>CHAT_MEDIA.pieceBytes||offset+piece.length>size||piece.toString('base64')!==data)bad('That image chunk is invalid.');
  fs.mkdirSync(files.root,{recursive:true,mode:0o700});
  let stage,prior;
  if(fs.existsSync(files.meta)) {({stage}=load(store,{seatId,channelId,uploadId}));prior=fs.existsSync(files.bytes)?fs.readFileSync(files.bytes):Buffer.alloc(0);}
  else {
    if(offset!==0)bad('Begin this image with its first chunk.');
    if(!seatMagic(piece))bad('Only PNG, JPEG, WebP or GIF pictures can be attached.');
    sweepExpired(store,files.root);
    if(unsentStageCount(store,files.root)>=16)bad('Finish or remove an existing unsent image before adding more.');
    if(reservedBytes(store)+size+PREVIEW_MAX>BUDGET)bad('Remove an unsent file before adding another.');
    stage={uploadId,attachmentId:newId('att'),seatId,deviceId:null,channelId,name:cleanName,size,sha256,expiresAt:new Date(store.clock().getTime()+CHAT_MEDIA.stagedForMs).toISOString(),ready:false};prior=Buffer.alloc(0);
    atomic(files.meta,JSON.stringify(stage));
  }
  if(stage.name!==cleanName||stage.size!==size||stage.sha256!==sha256)bad('This upload key belongs to a different image.');
  if(offset<prior.length) {
    if(offset+piece.length>prior.length||!prior.subarray(offset,offset+piece.length).equals(piece))bad('This image chunk conflicts with its original upload.');
  } else {
    if(offset!==prior.length)bad('Continue from the confirmed image offset.');
    const bytes=Buffer.concat([prior,piece]);
    if(bytes.length===size) {
      const info=seatImage(bytes),gone=()=>{fs.rmSync(files.meta,{force:true});fs.rmSync(files.bytes,{force:true});};
      if(hash(bytes)!==sha256){gone();bad('The original file checksum did not match.');}
      if(!info||info.mime!==SEAT_EXT[extension]){gone();bad('Only PNG, JPEG, WebP or GIF pictures can be attached, and the name must match the picture.');}
      if(info.width<1||info.height<1||info.width>16384||info.height>16384){gone();bad('Use a valid picture up to 16384 pixels on a side.');}
      stage={...stage,...info,ready:true};
    }
    atomic(files.bytes,bytes);prior=bytes;
  }
  atomic(files.meta,JSON.stringify(stage));
  return receipt(stage,prior.length);
}
async function stageSeatVideo(store,{seatId,channelId,uploadId,files,cleanName,extension,size,sha256,offset,data,role,stillBound}) {
  const inspector=seatVideoInspector(store);
  if(!inspector)bad('Videos need the office video helper. Attach a picture instead.');
  if(role!==undefined&&role!=='full')bad('A video\'s role is "full" (its full-quality download) or left out.');
  const full=role==='full',most=full?SEAT_VIDEO.fullMaxBytes:SEAT_VIDEO.maxBytes;
  if(!Number.isSafeInteger(size)||size<1||size>most||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))bad(full?'Use a full-quality MP4 or MOV up to 1 GB, with its original checksum.':'Use an MP4 or MOV video up to 256 MB and 10 minutes, with its original checksum.');
  if(stillBound()!==true)bad('That original connection is unavailable.');
  if(!Number.isSafeInteger(offset)||offset<0||offset>=size||typeof data!=='string'||data.length>4*Math.ceil(SEAT_VIDEO.pieceBytes/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))bad('That video chunk is invalid.');
  const piece=Buffer.from(data,'base64');
  if(!piece.length||piece.length>SEAT_VIDEO.pieceBytes||offset+piece.length>size||piece.toString('base64')!==data)bad('That video chunk is invalid.');
  fs.mkdirSync(files.root,{recursive:true,mode:0o700});
  let stage,have;
  if(fs.existsSync(files.meta)) {({stage}=load(store,{seatId,channelId,uploadId}));have=fs.existsSync(files.bytes)?fs.statSync(files.bytes).size:0;}
  else {
    if(offset!==0)bad('Begin this video with its first chunk.');
    if(!movieMagic(piece))bad('Only MP4 or MOV videos can be attached, and the name must match the video.');
    sweepExpired(store,files.root);
    if(unsentStageCount(store,files.root)>=16)bad('Finish or remove an existing unsent image before adding more.');
    if(reservedBytes(store,true)+size+PREVIEW_MAX>SEAT_VIDEO.stagedBudgetBytes)bad('Remove an unsent video before adding another.');
    stage={uploadId,attachmentId:newId('att'),seatId,deviceId:null,channelId,name:cleanName,size,sha256,seatVideo:true,...(full?{downloadOnly:true}:{}),expiresAt:new Date(store.clock().getTime()+CHAT_MEDIA.stagedForMs).toISOString(),ready:false};have=0;
    atomic(files.meta,JSON.stringify(stage));
  }
  if(stage.name!==cleanName||stage.size!==size||stage.sha256!==sha256||!!stage.downloadOnly!==full)bad('This upload key belongs to a different video.');
  if(stage.ready)return receipt(stage,size);
  if(offset<have) {
    if(offset+piece.length>have)bad('This video chunk conflicts with its original upload.');
    const prior=Buffer.alloc(piece.length),fd=fs.openSync(files.bytes,'r');try{fs.readSync(fd,prior,0,piece.length,offset);}finally{fs.closeSync(fd);}
    if(!prior.equals(piece))bad('This video chunk conflicts with its original upload.');
  } else {
    if(offset!==have)bad('Continue from the confirmed video offset.');
    fs.appendFileSync(files.bytes,piece,{mode:0o600});have+=piece.length;
  }
  if(have<size)return receipt(stage,have);
  let pending=finalizations.get(store);if(!pending){pending=new Map();finalizations.set(store,pending);}
  const key=stage.attachmentId;
  if(pending.has(key))return pending.get(key);
  const gone=()=>removeStagedFiles(files,uploadId);
  const finalize=(async()=>{
    let inspected,inspectionView;
    try{
      const head=Buffer.alloc(12),hfd=fs.openSync(files.bytes,'r');try{fs.readSync(hfd,head,0,12,0);}finally{fs.closeSync(hfd);}
      if(fs.statSync(files.bytes).size!==size||await hashFile(files.bytes)!==sha256){gone();bad('The original file checksum did not match.');}
      const brand=head.toString('ascii',8,12);
      if(['qt  ','isom','iso2','mp41','mp42','avc1','M4V '].includes(brand)){inspectionView=path.join(files.root,uploadId+'.'+randomUUID()+'.inspect.mov');fs.linkSync(files.bytes,inspectionView);}
      inspected=await inspector.inspect({file:inspectionView||files.bytes,size,sha256});
      if(!full&&inspected.metadata.durationMs>SEAT_VIDEO.maxDurationMs){gone();bad('The streamed video can be up to 10 minutes. Attach the longer file as its full-quality download.');}
      if(inspected.metadata.kind!=='video'||inspected.metadata.mime!==SEAT_VIDEO_EXT[extension]||!inspected.original||inspected.original.sha256!==sha256||inspected.original.size!==size){gone();bad('Only MP4 or MOV videos can be attached, and the name must match the video.');}
      if(store.mediaStopped||stillBound()!==true)bad('That original connection is unavailable.');
      const current=load(store,{seatId,channelId,uploadId}).stage;
      if(current.attachmentId!==key||current.sha256!==sha256||current.size!==size||hash(fs.readFileSync(files.bytes))!==sha256)bad('The original upload changed during inspection.');
      const preview=fs.readFileSync(inspected.preview.file);
      if(preview.length!==inspected.preview.size||preview.length>PREVIEW_MAX||hash(preview)!==inspected.preview.sha256||imageInfo(preview)?.mime!=='image/png')bad('The checked media preview is invalid.');
      atomic(files.preview,preview);
      const next={...current,mime:inspected.metadata.mime,metadata:inspected.metadata,preview:{mime:'image/png',sha256:inspected.preview.sha256,size:preview.length},ready:true};
      atomic(files.meta,JSON.stringify(next));
      return receipt(next,size);
    }catch(e){if(e instanceof InputError)throw e;gone();const refusal=new InputError('This video could not be checked (H.264 or HEVC; the streamed video up to 10 minutes). '+(e.code||e.message||''),{status:422,code:'MEDIA_INSPECTION_FAILED'});refusal.cause=e;throw refusal;}
    finally{try{await inspected?.release();}finally{if(inspectionView)fs.rmSync(inspectionView,{force:true});}}
  })();pending.set(key,finalize);
  try{return await finalize;}finally{pending.delete(key);}
}
async function stageSeatFile(store,{seatId,channelId,uploadId,files,cleanName,mime,size,sha256,offset,data,stillBound}) {
  if(!Number.isSafeInteger(size)||size<1||size>SEAT_FILE.maxBytes||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))bad('Use a file up to 32 MB with its original checksum.');
  if(stillBound()!==true)bad('That original connection is unavailable.');
  if(!Number.isSafeInteger(offset)||offset<0||offset>=size||typeof data!=='string'||data.length>4*Math.ceil(SEAT_FILE.pieceBytes/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))bad('That file chunk is invalid.');
  const piece=Buffer.from(data,'base64');
  if(!piece.length||piece.length>SEAT_FILE.pieceBytes||offset+piece.length>size||piece.toString('base64')!==data)bad('That file chunk is invalid.');
  fs.mkdirSync(files.root,{recursive:true,mode:0o700});
  let stage,have;
  if(fs.existsSync(files.meta)) {({stage}=load(store,{seatId,channelId,uploadId}));have=fs.existsSync(files.bytes)?fs.statSync(files.bytes).size:0;}
  else {
    if(offset!==0)bad('Begin this file with its first chunk.');
    sweepExpired(store,files.root);
    if(unsentStageCount(store,files.root)>=16)bad('Finish or remove an existing unsent file before adding more.');
    if(reservedBytes(store,'seatFile')+size>SEAT_FILE.stagedBudgetBytes)bad('Remove an unsent file before adding another.');
    stage={uploadId,attachmentId:newId('att'),seatId,deviceId:null,channelId,name:cleanName,size,sha256,mime,seatFile:true,expiresAt:new Date(store.clock().getTime()+CHAT_MEDIA.stagedForMs).toISOString(),ready:false};have=0;
    atomic(files.meta,JSON.stringify(stage));
  }
  if(stage.name!==cleanName||stage.size!==size||stage.sha256!==sha256||!stage.seatFile)bad('This upload key belongs to a different file.');
  if(stage.ready)return receipt(stage,size);
  if(offset<have) {
    if(offset+piece.length>have)bad('This file chunk conflicts with its original upload.');
    const prior=Buffer.alloc(piece.length),fd=fs.openSync(files.bytes,'r');try{fs.readSync(fd,prior,0,piece.length,offset);}finally{fs.closeSync(fd);}
    if(!prior.equals(piece))bad('This file chunk conflicts with its original upload.');
  } else {
    if(offset!==have)bad('Continue from the confirmed file offset.');
    fs.appendFileSync(files.bytes,piece,{mode:0o600});have+=piece.length;
  }
  if(have<size)return receipt(stage,have);
  const gone=()=>removeStagedFiles(files,uploadId);
  if(fs.statSync(files.bytes).size!==size||await hashFile(files.bytes)!==sha256){gone();bad('The original file checksum did not match.');}
  if(store.mediaStopped||stillBound()!==true){gone();bad('That original connection is unavailable.');}
  const current=load(store,{seatId,channelId,uploadId}).stage;
  if(current.attachmentId!==stage.attachmentId||current.sha256!==sha256||current.size!==size){gone();bad('The original upload changed during verification.');}
  const fileInfo={version:1,kind:'document',mime,originalSHA256:sha256,originalSize:size,untrusted:true,agentReadable:false,scope:'seat-file; download-only',truncated:false};
  const next={...current,mime,fileInfo,ready:true};
  atomic(files.meta,JSON.stringify(next));
  return receipt(next,size);
}
export function readySeatMediaAnyChannel(store, seatId, uploadIds) {
  return uploadIds.map((uploadId) => {
    let channelId;
    try { channelId = JSON.parse(fs.readFileSync(path.join(store.files, 'staged', seatId, uploadId + '.json'), 'utf8')).channelId; }
    catch { bad('That image upload is unavailable. Upload the image again.'); }
    const ready = readyMedia(store, { seatId, channelId }, [uploadId])[0];
    if (ready.metadata || ready.fileInfo) bad('An Approve carries pictures only. Post videos and files in a message.');
    return ready;
  });
}
export function readyMedia(store,scope,uploadIds) {
  const most=scope.seatId!=null?SEAT_MEDIA.maxFiles:CHAT_MEDIA.maxFiles;
  if(!Array.isArray(uploadIds)||uploadIds.length>most||new Set(uploadIds).size!==uploadIds.length)bad(most===6?'Attach up to six distinct files.':'Attach up to four distinct files.');
  const items=uploadIds.map(uploadId=>{
    const {files,stage}=load(store,{...scope,uploadId});
    if(stage.seatVideo){
      if(!stage.ready||fs.statSync(files.bytes).size!==stage.size||hashFileSync(files.bytes)!==stage.sha256)bad('Wait for the original video upload to finish.');
      if(store.db.prepare('SELECT 1 FROM attachments WHERE id=? UNION ALL SELECT 1 FROM original_media WHERE id=? UNION ALL SELECT 1 FROM file_attachments WHERE id=?').get(stage.attachmentId,stage.attachmentId,stage.attachmentId))bad('This file is already attached to another message.');
      return {...stage,bytes:null,file:files.bytes,previewBytes:checkedPreview(files,stage),textBytes:null};
    }
    if(stage.seatFile){
      if(!stage.ready||fs.statSync(files.bytes).size!==stage.size||hashFileSync(files.bytes)!==stage.sha256)bad('Wait for the original file upload to finish.');
      if(store.db.prepare('SELECT 1 FROM attachments WHERE id=? UNION ALL SELECT 1 FROM original_media WHERE id=? UNION ALL SELECT 1 FROM file_attachments WHERE id=?').get(stage.attachmentId,stage.attachmentId,stage.attachmentId))bad('This file is already attached to another message.');
      return {...stage,bytes:null,file:files.bytes,previewBytes:null,textBytes:null};
    }
    const bytes=fs.readFileSync(files.bytes);
    if(!stage.ready||bytes.length!==stage.size||hash(bytes)!==stage.sha256)bad('Wait for the original image upload to finish.');
    if(store.db.prepare('SELECT 1 FROM attachments WHERE id=? UNION ALL SELECT 1 FROM original_media WHERE id=? UNION ALL SELECT 1 FROM file_attachments WHERE id=?').get(stage.attachmentId,stage.attachmentId,stage.attachmentId))bad('This file is already attached to another message.');
    let textBytes=null;if(stage.fileInfo?.agentReadable){textBytes=fs.readFileSync(files.bytes+'.text');if(hash(textBytes)!==stage.fileInfo.textSHA256||textBytes.length!==stage.fileInfo.textSize)bad('The bounded file text changed.');}
    return {...stage,bytes,previewBytes:checkedPreview(files,stage),textBytes};
  });
  items.forEach((a,i)=>{if(!a.downloadOnly)return;const v=items[i-1];
    if(!v||!v.seatVideo||v.downloadOnly)bad('List a full-quality file right after its phone video.');
    a.metadata={...a.metadata,downloadOnly:true,fullOf:v.attachmentId};});
  return items;
}
export function stagedMediaBytes(store,scope,variant='original') {
  const {files,stage}=load(store,scope),bytes=fs.readFileSync(files.bytes);
  if(!stage.ready||bytes.length!==stage.size||hash(bytes)!==stage.sha256)bad('That image is not ready.');
  if(variant!=='original'&&variant!=='preview'&&variant!=='text')bad('Use the original file or its checked preview.');
  if(variant==='text'){if(!stage.fileInfo?.agentReadable)bad('This file is download-only; text parsing is unavailable.');const text=fs.readFileSync(files.bytes+'.text');if(hash(text)!==stage.fileInfo.textSHA256||text.length!==stage.fileInfo.textSize)bad('The bounded file text changed.');return {stage,bytes:text,mime:'text/plain'};}
  return {stage,bytes:variant==='preview'?(checkedPreview(files,stage)||bytes):bytes,mime:variant==='preview'&&stage.preview?'image/png':stage.mime};
}
export function discardMedia(store,scope) {
  const {files,stage}=load(store,scope);
  removeStagedFiles(files,stage.uploadId);
  return {uploadId:stage.uploadId,removed:true};
}
export function removeBoundMedia(store,media) {
  for(const item of media){
    const holder=item.seatId??item.memberId;
    if(!holder||!item.uploadId||!item.sha256||!isBoundAttachment(store,item.attachmentId))continue;
    if(!fs.existsSync(path.join(store.files,item.sha256)))continue;
    if(item.fileInfo?.textSHA256&&!fs.existsSync(path.join(store.files,item.fileInfo.textSHA256)))continue;
    if(item.preview?.sha256&&!fs.existsSync(path.join(store.files,item.preview.sha256)))continue;
    try{removeStagedFiles(stagePaths(store,holder,item.uploadId),item.uploadId);}catch{}
  }
}
export function readStagedMedia(store,scope,offset=0,variant='original') {
  const {stage,bytes,mime}=stagedMediaBytes(store,scope,variant);
  if(!Number.isSafeInteger(offset)||offset<0||offset>=bytes.length)bad('Use a confirmed image offset.');
  const part=bytes.subarray(offset,offset+CHAT_MEDIA.pieceBytes);
  return {uploadId:stage.uploadId,attachmentId:stage.attachmentId,name:stage.name,mime,variant,
    size:bytes.length,sha256:hash(bytes),original:{size:stage.size,sha256:stage.sha256},ready:true,offset,next:offset+part.length,data:part.toString('base64'),expiresAt:stage.expiresAt};
}

export async function closeMedia(store){store.mediaStopped=true;await store.mediaInspector?.close();await seatVideoInspector(store)?.close();await fileInspectors.get(store)?.close();await Promise.allSettled([...(finalizations.get(store)?.values()||[])]);}
