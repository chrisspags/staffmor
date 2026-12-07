import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {InputError} from './validate.mjs';
import {FILE_PARSER_SHA256} from './file-parser-pin.mjs';
export const FILE_TYPES={gif:'image/gif',txt:'text/plain',md:'text/markdown',html:'text/html',csv:'text/csv',json:'application/json',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
const PYTHON="/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/Resources/Python.app/Contents/MacOS/Python";
const script=fileURLToPath(new URL('./file-parser.py',import.meta.url));
const digest=b=>createHash('sha256').update(b).digest('hex');
const refuse=m=>{throw new InputError(m,{status:422,code:'FILE_INVALID'});};
export function fileExtension(name){
 if(typeof name!=='string'||!name.trim()||name.length>180||/[\\/:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name)||/[. ]$/.test(name))refuse('Use a safe original filename with its supported extension.');
 const ext=name.split('.').at(-1).toLowerCase();
 if(!Object.hasOwn(FILE_TYPES,ext)&&!['png','jpg','jpeg','webp','heic','mp4','mov'].includes(ext))refuse('This file type is not supported. Archives, executables, macros and audio are unavailable here.');
 return ext;
}
export const matchesExtension=(mime,ext)=>FILE_TYPES[ext]===mime||({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',heic:'image/heic',mp4:'video/mp4',mov:'video/quicktime'})[ext]===mime;
export function fileSandboxProfile(resolved){
 const q=s=>JSON.stringify(s);
 const reads=[`(literal ${q(script)})`,`(literal ${q(resolved)})`,`(literal ${q(PYTHON)})`,'(literal "/dev/null")','(literal "/dev/urandom")','(subpath "/System")','(subpath "/usr")','(subpath "/private/etc")','(subpath "/private/var/db/dyld")','(subpath "/private/var/db/timezone")','(subpath "/Library/Developer/CommandLineTools")'];
 return `(version 1)(allow default)(deny network*)(deny file-write*)(deny process-exec (require-not (literal ${q(PYTHON)})))(deny file-read-data (require-all (require-any (subpath "/Users") (subpath "/Volumes") (subpath "/private/var/folders") (subpath "/private/tmp")) ${reads.map(f=>`(require-not ${f})`).join(' ')}))`;

}
export function createFileInspector({root}){
 let stopped=false,child=null,flight=null,pythonOk=null;
 const pythonTrusted=()=>{if(pythonOk!==null)return pythonOk;try{const v=spawnSync('/usr/bin/codesign',['--verify','--strict',PYTHON],{encoding:'utf8',timeout:5000});const d=spawnSync('/usr/bin/codesign',['-dvv',PYTHON],{encoding:'utf8',timeout:5000});pythonOk=v.status===0&&/Authority=Apple Root CA/.test(d.stderr||'');}catch{pythonOk=false;}return pythonOk;};
 const available=()=>!stopped&&process.platform==='darwin'&&fs.existsSync('/usr/bin/sandbox-exec')&&fs.existsSync(PYTHON)&&pythonTrusted()&&digest(fs.readFileSync(script))===FILE_PARSER_SHA256;
 async function inspect({file,name,size,sha256}){
  if(!available())refuse('The local sandboxed file parser is unavailable.');
  if(flight)refuse('Another file is being checked. Retry this original file.');
  if(fs.lstatSync(file).isSymbolicLink())refuse('Symlink input refused.');
  const resolved=fs.realpathSync(file),ext=fileExtension(name),stat=fs.lstatSync(resolved);
  if(!resolved.startsWith(fs.realpathSync(root)+path.sep)||stat.isSymbolicLink()||!stat.isFile()||stat.size!==size||size<1||size>8*1024*1024||digest(fs.readFileSync(resolved))!==sha256||!FILE_TYPES[ext])refuse('The original file identity could not be checked.');
  const profile=fileSandboxProfile(resolved);

  flight=new Promise((resolve,reject)=>{
   let out='',err='',done=false;
   child=spawn('/usr/bin/sandbox-exec',['-p',profile,PYTHON,'-I','-S','-B',script,resolved,ext],{env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'},stdio:['ignore','pipe','pipe']});
   const timer=setTimeout(()=>{child?.kill('SIGKILL');},5000);
   child.stdout.on('data',b=>{out+=b;if(Buffer.byteLength(out)>512*1024)child.kill('SIGKILL');});child.stderr.on('data',b=>{err+=b;if(err.length>2048)child.kill('SIGKILL');});
   child.on('error',e=>{if(!done){done=true;clearTimeout(timer);reject(e);}});
   child.on('close',(code,signal)=>{clearTimeout(timer);if(done)return;done=true;try{
    const v=JSON.parse(out);
    if(code!==0||v.version!==1||v.error||v.mime!==FILE_TYPES[ext]||v.sha256!==sha256||v.size!==size||v.untrusted!==true||typeof v.scope!=='string'||v.scope.length>300||typeof v.agentReadable!=='boolean'||typeof v.truncated!=='boolean'||v.text!==null&&(typeof v.text!=='string'||v.text.length>64000)||v.agentReadable!==(v.text!==null))throw new Error(v.error||'Sandboxed inspection failed');
    resolve(v);
   }catch(e){const refusal=new InputError('This file was refused: '+String(e.message).slice(0,200),{status:422,code:'FILE_INVALID'});refusal.cause={exit:code,signal,stderr:err,stdout:out.slice(0,200)};reject(refusal);}});
  });
  try{return await flight;}finally{flight=null;child=null;}
 }
 return {available,inspect,async close(){stopped=true;child?.kill('SIGKILL');await Promise.allSettled(flight?[flight]:[]);}};
}
