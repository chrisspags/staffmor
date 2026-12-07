const common=new Set('the and for with this that from your have use using request please would could want need make help about into without they them their then when how are can not but any all our some'.split(' '));
function terms(value){return [...new Set(String(value||'').normalize('NFKC').toLocaleLowerCase().match(/[\p{L}][\p{L}\p{N}-]{2,}/gu)||[])].filter(x=>!common.has(x));}
function same(a,b){return a===b||a.length>=5&&b.length>=5&&(a.startsWith(b)||b.startsWith(a));}
export function recommendationsForDraft(entries,text,{limit=4,catalog=null,plannedCards=[]}={}){
 const draft=String(text||'').slice(0,8000).split(/\r?\n/).filter(line=>!/^Use .+ for this request\s*$/.test(line)).join('\n'),words=terms(draft);
 if(!words.length)return {version:1,state:'no-draft',items:[],basis:'current-authenticated-catalog-text',nativeConsumed:false};
 const ranked=[];
 for(const entry of entries||[]){
  if(entry.reviewed!==true||!/^skill_[a-f0-9]{16}$/.test(entry.id||''))continue;
  const fields=[[entry.name,4],[(entry.tags||[]).join(' '),3],[entry.purpose,2],[(entry.examples||[]).join(' '),1]],matched=new Set();let score=0;
  for(const [value,weight]of fields){const candidates=terms(value);for(const word of words)if(candidates.some(x=>same(word,x))){matched.add(word);score+=weight;}}
  if(score<3)continue;
  ranked.push({key:entry.id,name:entry.name,purpose:entry.purpose||'',readiness:entry.readiness,reviewed:true,guideLoaded:false,toolsGranted:false,score,matchedTerms:[...matched].slice(0,5),basis:'public-catalog-text-match'});
 }
 ranked.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
 const genericPlanning=new Set('plan plans planning schedule scheduling week weekly day daily month monthly today tomorrow next'.split(' '));
 const subjectWords=words.filter(word=>!genericPlanning.has(word));
 const preparing=[];
 if(/^[a-f0-9]{64}$/.test(catalog?.hash||''))for(const role of plannedCards){
  if(typeof role?.name!=='string'||!role.name.trim()||typeof role.outcome!=='string')continue;
  const matched=new Set();let score=0;
  for(const [value,weight]of [[role.name,4],[role.outcome,3],[role.example,1]])for(const word of words)if(terms(value).some(x=>same(word,x))){matched.add(word);score+=weight;}
  if(score<3)continue;
  preparing.push({roleName:role.name,purpose:role.outcome,readiness:'Preparing',source:'approved45-role-plan',reviewed:false,guideLoaded:false,dispatchEligible:false,toolsGranted:false,nativeConsumed:false,score,matchedTerms:[...matched].slice(0,5)});
 }
 const subjectMatches=preparing.filter(role=>role.matchedTerms.some(word=>subjectWords.includes(word)));
 const relevantPreparing=subjectMatches.length?subjectMatches:preparing;
 relevantPreparing.sort((a,b)=>b.score-a.score||a.roleName.localeCompare(b.roleName));
 const count=Math.max(0,Math.min(4,limit)),preparingItems=[...new Map(relevantPreparing.map(p=>[p.roleName,p])).values()].slice(0,count);
 return {version:1,state:ranked.length||preparingItems.length?'suggested':'no-supported-match',items:ranked.slice(0,count),preparingItems,basis:'current-authenticated-catalog-text',catalogHash:catalog?.hash||null,catalogVersion:catalog?.version||null,nativeConsumed:false};
}
