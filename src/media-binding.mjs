import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {mediaInspector} from './media-inspector.mjs';
import {fileURLToPath} from 'node:url';
const hash=b=>createHash('sha256').update(b).digest('hex');
export function configuredMediaFactory(dataDir) {
 const file=path.join(dataDir,'media-inspector.json');
 if(!fs.existsSync(file))return null;
 const stat=fs.lstatSync(file);
 if(stat.isSymbolicLink()||!stat.isFile()||(stat.mode&0o077))throw new Error('MEDIA_BINDING_PRIVATE_FILE_REQUIRED');
 const config=JSON.parse(fs.readFileSync(file,'utf8'));
 if(config.version!==1||config.enabled!==true||!path.isAbsolute(config.helperPath||'')||!/^[a-f0-9]{64}$/.test(config.helperSHA256||''))throw new Error('MEDIA_BINDING_INVALID');
 const available=()=>{
  try {const s=fs.lstatSync(config.helperPath);return process.platform==='darwin'&&!s.isSymbolicLink()&&s.isFile()&&(s.mode&0o111)!==0&&hash(fs.readFileSync(config.helperPath))===config.helperSHA256;}catch{return false;}
 };
 if(!available())throw new Error('MEDIA_INSPECTOR_INSTALLED_PIN_REQUIRED');
 return store=>{
  const port=mediaInspector({originalRoot:path.join(store.files,'staged'),cacheRoot:path.join(store.files,'inspection-cache'),helperPath:config.helperPath,helperSHA256:config.helperSHA256});
  return {...port,available};
 };
}
export const SEAT_VIDEO_HELPER=Object.freeze({path:fileURLToPath(new URL('../native/StaffmorVideoInspect',import.meta.url)),sha256:'d2b5033d2c8bbdac761ed93352edef3079dbf3b557556214a94079dba446dd8b'});
const seatInspectors=new WeakMap();
export function seatVideoInspector(store) {
 if(seatInspectors.has(store))return seatInspectors.get(store);
 let port=null;
 try{const s=fs.lstatSync(SEAT_VIDEO_HELPER.path);if(process.platform==='darwin'&&!s.isSymbolicLink()&&s.isFile()&&(s.mode&0o111)!==0&&hash(fs.readFileSync(SEAT_VIDEO_HELPER.path))===SEAT_VIDEO_HELPER.sha256)
  port=mediaInspector({originalRoot:path.join(store.files,'staged'),cacheRoot:path.join(store.files,'inspection-cache-video'),helperPath:SEAT_VIDEO_HELPER.path,helperSHA256:SEAT_VIDEO_HELPER.sha256,videoBytes:1024*1024*1024,videoMs:null});
 }catch(e){console.error('[staffmor] seat video helper: '+(e.code||e.message));}
 seatInspectors.set(store,port);return port;
}
