import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const versions=new WeakMap();
const digest=s=>createHash('sha256').update(s).digest('hex');
const raw=file=>{try{return fs.readFileSync(file,'utf8');}catch(e){if(e.code==='ENOENT')return null;throw e;}};
export function readRegistry(file){
 const text=raw(file),reg=text===null?{version:1,sessions:{}}:JSON.parse(text);
 if(reg.version!==1||!reg.sessions||typeof reg.sessions!=='object'||Array.isArray(reg.sessions)||(reg.creations!=null&&(typeof reg.creations!=='object'||Array.isArray(reg.creations))))throw new Error('The Staffmor session registry is not one this connector reads: '+file);
 versions.set(reg,text===null?null:digest(text));return reg;
}
function locked(file,fn){
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});let fd;
 try{fd=fs.openSync(file+'.write-lock','wx',0o600);}catch(e){if(e.code==='EEXIST')throw Object.assign(new Error('The owned registry has an original writer or unreconciled lock.'),{code:'REGISTRY_BUSY'});throw e;}
 try{return fn();}finally{fs.closeSync(fd);fs.unlinkSync(file+'.write-lock');}
}
function atomic(file,reg){
 const tmp=file+'.'+process.pid+'.tmp';let fd;
 try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,JSON.stringify(reg,null,2)+'\n');fs.fsyncSync(fd);fs.closeSync(fd);fd=null;fs.renameSync(tmp,file);
  const dir=fs.openSync(path.dirname(file),'r');try{fs.fsyncSync(dir);}finally{fs.closeSync(dir);}
 }finally{if(fd!=null)fs.closeSync(fd);if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
 versions.set(reg,digest(raw(file)));
}
export function writeRegistry(file,reg){
 if(!versions.has(reg))throw Object.assign(new Error('Read the original registry before saving.'),{code:'REGISTRY_UNBOUND'});
 return locked(file,()=>{const current=raw(file);if((current===null?null:digest(current))!==versions.get(reg))throw Object.assign(new Error('The original registry changed; preserve and reread it.'),{code:'REGISTRY_CHANGED'});atomic(file,reg);});
}
export function updateRegistry(file,fn){return locked(file,()=>{const reg=readRegistry(file),result=fn(reg);if(result&&typeof result.then==='function')throw new Error('Registry changes must be synchronous.');atomic(file,reg);return result;});}
