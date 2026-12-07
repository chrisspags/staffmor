import {createHash} from 'node:crypto';
const entries=Object.freeze([
 Object.freeze({providerRoute:'codex',platform:'chatgpt',label:'GPT Sol 6.1 · Extra High',model:'gpt-6.1-sol',effort:'xhigh'}),
 Object.freeze({providerRoute:'claude-code',platform:'claude',label:'Opus5.5 Extra',model:'claude-opus-5-5',effort:'xhigh'})
]);
const data={format:'staffmor.model-recommendations.v1',revision:'2026-10-08.1',source:'Owner quality/token preference; availability and globally best performance are unverified.',entries};
export const modelRecommendations=Object.freeze({...data,contentHash:createHash('sha256').update(JSON.stringify(data)).digest('hex')});
export function resolveRecommendedTuple(providerRoute,registry=modelRecommendations){
 const entry=registry.entries.find(e=>e.providerRoute===providerRoute);
 if(!entry)return null;
 return {providerRoute:entry.providerRoute,model:entry.model,effort:entry.effort,registryRevision:registry.revision,registryHash:registry.contentHash};
}
