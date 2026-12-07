import {checkedFileInfo} from '../public/file-contract.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {isId} from './ids.mjs';
import {imageInfo} from './images.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function prepareNoticeImages(notice,{cache,get}) {
  const files=notice.attachments||[];
  if(!files.length)return [];
  if(!isId('ntc',notice.id)||!isId('msg',notice.messageId)||files.length>4)throw new Error('The original attachment notice is invalid.');
  const root=path.join(cache,notice.id);fs.mkdirSync(root,{recursive:true,mode:0o700});
  const result=[];
  for(const a of files) {
    if(a.fileInfo){if(!checkedFileInfo(a))throw new Error('Untrusted file identity was not checked.');continue;}
    if(['image/heic','video/mp4','video/quicktime'].includes(a.mime)){
      const m=a.metadata;
      if(!isId('att',a.id)||!Number.isSafeInteger(a.size)||a.size<24||a.size>(a.mime==='image/heic'?8:32)*1024*1024||!/^[a-f0-9]{64}$/.test(a.sha256)||m?.originalSHA256!==a.sha256||m.originalSize!==a.size||m.mime!==a.mime||!['image','video'].includes(m.kind))throw new Error('The original media reference is invalid.');
      if(a.mime.startsWith('video/')&&(m.kind!=='video'||m.fullPlaybackVerified!==false||m.decodedScope!=='first-frame'))throw new Error('The original video reference is invalid.');
      continue;
    }
    if(!isId('att',a.id)||!['image/png','image/jpeg','image/webp'].includes(a.mime)||!Number.isSafeInteger(a.size)||a.size<24||a.size>8*1024*1024||!/^[a-f0-9]{64}$/.test(a.sha256))throw new Error('The original attachment metadata is invalid.');
    const file=path.join(root,a.id+'.'+({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[a.mime]));
    const bytes=fs.existsSync(file)?fs.readFileSync(file):await get(a.id);
    if(bytes.length!==a.size||hash(bytes)!==a.sha256||imageInfo(bytes)?.mime!==a.mime)throw new Error('The original attachment bytes did not match.');
    if(!fs.existsSync(file))fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600});
    result.push(file);
  }
  return result;
}
