import { normalize,tokens } from './catalog-search.mjs';
export function dmCatalogMatches(index,query,ownedAgents,{orgId,limit=10}={}){
 const q=normalize(query),terms=tokens(query);
 const existing=(ownedAgents??[]).filter(a=>a.orgId===orgId&&a.enabled!==false&&typeof a.id==='string'&&
   (q&&(normalize(a.name).includes(q)||(terms.length&&terms.every(t=>tokens(a.name+' '+(a.job??'')).includes(t))))))
   .slice(0,Math.max(1,Math.min(10,limit))).map(a=>({kind:'existingAgent',id:a.id,name:a.name,job:a.job??'',channelId:a.channelId??null,action:'open-or-reuse',workerState:a.workerState??'UNVERIFIED'}));
 const roles=index.search(query).matches.map(m=>({kind:'availableRole',id:m.key,name:m.name,job:m.purpose,reasons:m.reasons,
   reviewState:m.status,dispatchEligible:m.dispatchEligible,action:m.dispatchEligible?'create-seat-and-dm':'review-required'}));
 return {query,state:existing.length||roles.length?'MATCHES':'NO_MATCH',results:[...existing,...roles].slice(0,Math.max(1,Math.min(10,limit)))};
}
