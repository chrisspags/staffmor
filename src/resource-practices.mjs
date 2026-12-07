import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {RESOURCE_PRACTICES,resourcePracticesText} from '../public/resource-practices.mjs';
export const RESOURCE_GUIDE='STAFFMOR-RESOURCE-PRACTICES-v1.md';
const hash=s=>createHash('sha256').update(s).digest('hex');
export function writeResourcePractices(dir,{api=null}={}){
 const text=resourcePracticesText({api}),file=path.join(dir,RESOURCE_GUIDE);
 try{fs.writeFileSync(file,text,{flag:'wx',mode:0o600});}
 catch(e){if(e.code!=='EEXIST')throw e;}
 const saved=fs.readFileSync(file,'utf8');
 return {format:RESOURCE_PRACTICES.format,version:RESOURCE_PRACTICES.version,path:file,sha256:hash(saved),sourceSha256:hash(text),state:saved===text?'current-generated':'existing-customized-preserved',authorityChanged:false};
}
