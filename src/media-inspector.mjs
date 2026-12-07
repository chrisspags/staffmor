import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
const hash=b=>createHash('sha256').update(b).digest('hex');
export const hashFile=file=>new Promise((resolve,reject)=>{const h=createHash('sha256');createReadStream(file).on('error',reject).on('data',b=>h.update(b)).on('end',()=>resolve(h.digest('hex')));});
const failure=code=>Object.assign(new Error(code),{code});
const inside=(root,file)=>file!==root&&!path.relative(root,file).startsWith('..'+path.sep)&&!path.isAbsolute(path.relative(root,file));
export const MEDIA_INSPECTION_LIMITS=Object.freeze({imageBytes:8*1024*1024,videoBytes:32*1024*1024,previewBytes:2*1024*1024,timeoutMs:15000,cacheBudgetBytes:16*1024*1024});
export function mediaInspector({originalRoot,cacheRoot,helperPath,helperSHA256,timeoutMs=MEDIA_INSPECTION_LIMITS.timeoutMs,videoBytes=MEDIA_INSPECTION_LIMITS.videoBytes,videoMs=60000}) {
 if(!path.isAbsolute(originalRoot)||!path.isAbsolute(cacheRoot)||!path.isAbsolute(helperPath)||!/^[a-f0-9]{64}$/.test(helperSHA256)||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>15000)throw failure('MEDIA_INSPECTOR_BINDING_REQUIRED');
 let running=false,closed=false,childRunning=null,finished=Promise.resolve();const leases=new Set();
 return {async inspect({file,sha256,size}){
  if(closed)throw failure('MEDIA_INSPECTOR_CLOSED');
  if(running)throw failure('MEDIA_INSPECTOR_BUSY');
  running=true;let scratch,settle;finished=new Promise(resolve=>settle=resolve);
  try{
   if(typeof file!=='string'||!path.isAbsolute(file)||!/^[a-f0-9]{64}$/.test(sha256)||!Number.isSafeInteger(size)||size<24||size>videoBytes)throw failure('MEDIA_INSPECTOR_INPUT_INVALID');
   const root=await fs.realpath(originalRoot),resolved=await fs.realpath(file),stat=await fs.lstat(file);
   if(stat.isSymbolicLink()||!stat.isFile()||!inside(root,resolved)||stat.size!==size)throw failure('MEDIA_INSPECTOR_SCOPE_REFUSED');
   if(await hashFile(resolved)!==sha256)throw failure('MEDIA_SOURCE_CHANGED');
   const helper=await fs.lstat(helperPath);if(helper.isSymbolicLink()||!helper.isFile()||hash(await fs.readFile(helperPath))!==helperSHA256)throw failure('MEDIA_INSPECTOR_HELPER_CHANGED');
   await fs.mkdir(cacheRoot,{recursive:true,mode:0o700});const cache=await fs.realpath(cacheRoot),cacheStat=await fs.lstat(cacheRoot);
   if(cacheStat.isSymbolicLink()||!cacheStat.isDirectory()||(cacheStat.mode&0o077)!==0)throw failure('MEDIA_INSPECTOR_CACHE_SCOPE_INVALID');
   if(cache===root||inside(root,cache)||inside(cache,root))throw failure('MEDIA_INSPECTOR_CACHE_SCOPE_INVALID');
   const existing=await fs.readdir(cache,{withFileTypes:true});
   if(existing.some(e=>!e.isDirectory()||!/^inspect-[A-Za-z0-9]+$/.test(e.name)))throw failure('MEDIA_INSPECTOR_CACHE_SCOPE_INVALID');
   if((existing.length+1)*MEDIA_INSPECTION_LIMITS.previewBytes>MEDIA_INSPECTION_LIMITS.cacheBudgetBytes)throw failure('MEDIA_INSPECTOR_CACHE_FULL');
   scratch=await fs.mkdtemp(path.join(cache,'inspect-'));await fs.chmod(scratch,0o700);const preview=path.join(scratch,randomUUID()+'.png');
   if(closed)throw failure('MEDIA_INSPECTOR_CLOSED');
   const output=await new Promise((resolve,reject)=>{
    const child=spawn(helperPath,[],{stdio:['pipe','pipe','pipe'],env:{PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'}});childRunning=child;let stdout='',stderr='',reason;
    const timer=setTimeout(()=>{reason=failure('MEDIA_INSPECTOR_TIMEOUT');child.kill('SIGKILL');},timeoutMs);
    child.stdout.on('data',b=>{stdout+=b.toString();if(stdout.length>16384){reason=failure('MEDIA_INSPECTOR_REPLY_INVALID');child.kill('SIGKILL');}});
    child.stderr.on('data',b=>{if(stderr.length<256)stderr+=b.toString();});
    child.on('error',e=>{reason=failure('MEDIA_INSPECTOR_UNAVAILABLE');});
    child.on('close',code=>{childRunning=null;clearTimeout(timer);if(reason)return reject(reason);if(code!==0)return reject(failure(/^[A-Z_]+\s*$/.test(stderr)?stderr.trim():'MEDIA_INSPECTION_FAILED'));try{resolve(JSON.parse(stdout));}catch{reject(failure('MEDIA_INSPECTOR_REPLY_INVALID'));}});
    child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({original:resolved,preview,sha256,size}));
   });
   if(closed)throw failure('MEDIA_INSPECTOR_CLOSED');
   const after=await fs.lstat(file);if(after.isSymbolicLink()||!after.isFile()||await fs.realpath(file)!==resolved||after.size!==size||await hashFile(resolved)!==sha256)throw failure('MEDIA_SOURCE_CHANGED');
   const imageTypes=['image/png','image/jpeg','image/heic','image/heif'];const videoTypes=['video/mp4','video/quicktime'];
   if(output.version!==1||output.originalSHA256!==sha256||output.originalSize!==size||!['image','video'].includes(output.kind)||!(output.kind==='image'?imageTypes:videoTypes).includes(output.mime)||output.previewMime!=='image/png'||output.previewOrientation!==1)throw failure('MEDIA_INSPECTOR_REPLY_INVALID');
   for(const k of ['encodedWidth','encodedHeight','displayWidth','displayHeight','previewWidth','previewHeight'])if(!Number.isSafeInteger(output[k])||output[k]<1||output[k]>16384)throw failure('MEDIA_INSPECTOR_REPLY_INVALID');
   if(output.kind==='image'&&(size>MEDIA_INSPECTION_LIMITS.imageBytes||!Number.isInteger(output.orientation)||output.orientation<1||output.orientation>8))throw failure('MEDIA_INSPECTOR_REPLY_INVALID');
   if(output.kind==='video'&&(!Number.isSafeInteger(output.durationMs)||output.durationMs<1||(videoMs!=null&&output.durationMs>videoMs)||!['h264','hevc'].includes(output.codec)||output.fullPlaybackVerified!==false||output.decodedScope!=='first-frame'))throw failure('MEDIA_INSPECTOR_REPLY_INVALID');
   const ps=await fs.lstat(preview);if(ps.isSymbolicLink()||!ps.isFile()||ps.size<24||ps.size>MEDIA_INSPECTION_LIMITS.previewBytes)throw failure('MEDIA_INSPECTOR_PREVIEW_INVALID');
   const bytes=await fs.readFile(preview);if(!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.readUInt32BE(16)!==output.previewWidth||bytes.readUInt32BE(20)!==output.previewHeight)throw failure('MEDIA_INSPECTOR_PREVIEW_INVALID');
   await fs.chmod(preview,0o600);
   const keep=scratch;scratch=null;let released=false;
   const release=async()=>{if(released)return;await fs.rm(keep,{recursive:true,force:true});released=true;leases.delete(release);};leases.add(release);
   return {original:{sha256,size},metadata:output,preview:{file:preview,size:bytes.length,sha256:hash(bytes),mime:'image/png'},release};
  }finally{try{if(scratch)await fs.rm(scratch,{recursive:true,force:true});}finally{running=false;settle();}}
 },async close(){closed=true;childRunning?.kill('SIGKILL');await finished;for(const release of [...leases])await release();}};
}
