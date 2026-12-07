import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {InputError} from './validate.mjs';
const root=new URL('./catalog/',import.meta.url);
const catalog=JSON.parse(fs.readFileSync(new URL('runtime/catalog.json',root)));
const sha=b=>createHash('sha256').update(b).digest('hex');
const approved=p=>p.dispatchEligible===true&&['REVIEWED_COMPACT_RECIPE','REVIEWED_ROLE_PROCEDURE'].includes(p.safetyStatus);
const identity=p=>({profileId:p.publicId,recipeSha256:p.guideRef.sha256,commonSha256:catalog.commonGuideRef.sha256});
const keyFor=p=>'catalog/'+sha(JSON.stringify(identity(p))).slice(0,40);
const profiles=catalog.entries.filter(approved);
export const isReviewedCatalogGuide=key=>profiles.some(p=>keyFor(p)===key);
const refusal=()=>{throw new InputError('The original reviewed role recipe is unavailable. Keep its original binding; review before changing it.');};
function checked(ref){if(!/^runtime\/(runtime-common\.txt|runtime-guides\/skill_[a-f0-9]{16}\.txt)$/.test(ref.path))refusal();const bytes=fs.readFileSync(new URL(ref.path,root));if(sha(bytes)!==ref.sha256)refusal();return bytes.toString('utf8');}
export function reviewedCatalogGuideForProfile(profileId){const p=profiles.find(p=>p.publicId===profileId);if(!p)refusal();checked(p.guideRef);checked(catalog.commonGuideRef);return {key:keyFor(p),version:'1.0.0'};}
export function reviewedCatalogGuidance(ref){const p=profiles.find(p=>keyFor(p)===ref?.key);if(!p||ref.version!=='1.0.0')refusal();return {key:ref.key,version:ref.version,recipe:identity(p),text:checked(catalog.commonGuideRef)+'\n\n'+checked(p.guideRef)};}
export function reviewedCatalogChoices(){return profiles.map(p=>({key:keyFor(p),name:p.name+' · reviewed catalog',job:p.purpose,optional:true,catalog:'reviewed'}));}
