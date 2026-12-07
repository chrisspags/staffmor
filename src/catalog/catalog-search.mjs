export const MAX_RESULTS=5;
export const MAX_FULL_RESULTS=1000;
const STOP=new Set('a an the and or of to for from in on with by is are that this these as using through i me my can could please need want help make get do does about some someone somebody really just would like who will it things also us our'.split(' '));
export function normalize(v){return String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9+#]+/g,' ').trim();}
const INFLECTIONS={marketing:'marketing',writing:'write',coding:'code',planning:'plan',editing:'edit',designing:'design',testing:'test',building:'build',consulting:'consult',debugging:'debug',repairing:'repair',fixes:'fix'};
function stem(w){if(INFLECTIONS[w])return INFLECTIONS[w];if(w.length>5&&w.endsWith('ies'))return w.slice(0,-3)+'y';if(w.length>4&&w.endsWith('s')&&!w.endsWith('ss'))return w.slice(0,-1);return w;}
export function tokens(v){return [...new Set(normalize(v).split(' ').filter(w=>w.length>1&&!STOP.has(w)).map(stem))].slice(0,64);}
const LOCALES=[['french',['french','francais','francaise','francophone','france']],['china',['china','chinese','mandarin','mainland','zhongwen']],['german',['german','deutsch','germany']],['spanish',['spanish','espanol','spain']],['japanese',['japanese','japan']],['korean',['korean','korea']]];
const BROAD=new Set('plan campaign strategy launch brief grow growth business project work prepare create build run develop startup company promote promotion coordinate manage'.split(' ').map(stem));
const CONTEXT=new Set('startup company business project work'.split(' '));
const FIELDS={name:6,purpose:3.5,description:3,exampleJobs:2.5,tags:1.5,synonyms:2.5,aliases:5,capabilities:3,tasks:2.5,outcomes:2.5,tools:4,specialties:2};
const DEBUG_ACTIONS=new Set('fix debug repair error bug defect crash exception'.split(' '));
const CODE_TARGETS=new Set('code script software programming python javascript typescript ruby java php rust c++ c#'.split(' '));
function distance(a,b,cap){if(Math.abs(a.length-b.length)>cap)return cap+1;let prior=Array.from({length:b.length+1},(_,i)=>i),older=null;for(let i=1;i<=a.length;i++){const row=[i];for(let j=1;j<=b.length;j++){row[j]=Math.min(row[j-1]+1,prior[j]+1,prior[j-1]+(a[i-1]===b[j-1]?0:1));if(older&&i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])row[j]=Math.min(row[j],older[j-2]+1);}older=prior;prior=row;}return prior[b.length];}
export function createCatalogSearch(catalog){
 const customer=catalog?.format==='staffmor.customer-catalog.v1';
 if((!customer&&catalog?.format!=='staffmor.searchable-catalog.v1')||!Array.isArray(catalog.entries))throw Error('Invalid catalog format');
 const seen=new Set(),postings=new Map(),frequency=new Map();
 const rows=catalog.entries.map((p,id)=>{
  if(!p.key||seen.has(p.key)||(!customer&&(!p.sourceId||!p.guideRef?.sha256)))throw Error('Incomplete or duplicate profile identity');seen.add(p.key);
  const fields=Object.entries(FIELDS).map(([field,weight])=>{const v=p[field]??p.searchMetadata?.[field]??'',text=Array.isArray(v)?v.join(' | '):v;return{field,weight,text:String(text),terms:new Set(tokens(text))};});
  const all=new Set(fields.flatMap(f=>[...f.terms]));
  for(const term of all){if(!postings.has(term))postings.set(term,new Set());postings.get(term).add(id);frequency.set(term,(frequency.get(term)??0)+1);}
  return{profile:structuredClone(p),fields,all};
 });
 const vocabulary=[...postings.keys()].sort(),grams=new Map();
 const pairs=v=>[...new Set(Array.from({length:Math.max(0,v.length-1)},(_,i)=>v.slice(i,i+2)))];
 for(const v of vocabulary)for(const g of pairs(v)){if(!grams.has(g))grams.set(g,[]);grams.get(g).push(v);}
 const lowerBound=q=>{let a=0,b=vocabulary.length;while(a<b){const m=(a+b)>>1;if(vocabulary[m]<q)a=m+1;else b=m;}return a;};
 function expansions(term){
  if(postings.has(term))return[{term,confidence:1,kind:'exact'}];
  if(term.length<3)return[];
  const options=[],cap=term.length>=8?2:term.length>=4?1:0;
  for(let i=lowerBound(term),n=0;i<vocabulary.length&&vocabulary[i].startsWith(term)&&n<32;i++,n++)options.push({term:vocabulary[i],confidence:0.75,kind:'prefix'});
  const near=new Map();
  if(cap)for(const g of pairs(term))for(const v of grams.get(g)||[])if(Math.abs(v.length-term.length)<=cap)near.set(v,(near.get(v)||0)+1);
  for(const [v] of [...near].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,192)){
   const d=distance(term,v,cap);if(d<=cap)options.push({term:v,confidence:d===1?0.85:0.65,kind:'typo',distance:d});
  }
  options.sort((a,b)=>b.confidence-a.confidence||a.term.localeCompare(b.term));
  return options.filter((a,i)=>options.findIndex(b=>b.term===a.term)===i).slice(0,8);
 }
 function search(query,{limit=MAX_RESULTS,full=false}={}){
  if(typeof query!=='string'||query.length>2000)throw Error('Query must be a string of at most 2000 characters');
  const q=normalize(query),terms=tokens(full?query.replace(/\bplanner\b/gi,'planning'):query),count=Math.max(1,Math.min(full?MAX_FULL_RESULTS:MAX_RESULTS,Number.isFinite(limit)?Math.floor(limit):MAX_RESULTS));
  const empty=()=>({catalogVersion:catalog.version,query,state:'NO_MATCH',matches:[],recovery:{message:'Try a capability or describe the result you need.',examples:['plan a marketing campaign','fix a Python script','animate text']}});
  if(!q||!terms.length)return empty();
  const expanded=new Map(terms.map(t=>[t,expansions(t)]));
  const anchorTerms=terms.filter(t=>!CONTEXT.has(t));
  const canonical=new Set([...expanded.values()].flatMap(xs=>xs.map(x=>x.term)));
  const programmingRepair=[...canonical].some(t=>DEBUG_ACTIONS.has(t))&&[...canonical].some(t=>CODE_TARGETS.has(t));
  const requestedProgrammingScope=programmingRepair&&rows.some(r=>r.profile.searchMetadata?.programmingScope?.kind==='specialized'&&(r.profile.searchMetadata.programmingScope.terms||[]).some(s=>tokens(s).every(t=>canonical.has(t))));
  const candidates=new Set();for(const list of expanded.values())for(const x of list)for(const id of postings.get(x.term)||[])candidates.add(id);
  const exactIds=rows.map((r,id)=>({r,id})).filter(({r})=>[r.profile.key,r.profile.name,...(customer?[]:[r.profile.sourceId])].some(x=>q===normalize(x))).map(x=>x.id);
  const matches=[];
  for(const id of full?new Set([...exactIds,...candidates]):exactIds.length?exactIds:candidates){
   const row=rows[id],reasons=[],hits=new Map();let score=0;
   for(const term of terms){let best=null;for(const f of row.fields)for(const x of expanded.get(term)){if(!f.terms.has(x.term))continue;const value=f.weight*x.confidence*Math.log(1+rows.length/(1+frequency.get(x.term)));if(!best||value>best.value)best={...x,value,field:f.field,evidence:f.text.slice(0,220)};}if(best){score+=best.value;hits.set(term,best);reasons.push({field:best.field,matchedTerms:[term],evidence:best.evidence,basis:best.kind==='typo'?'bounded typo correction':best.kind==='prefix'?'prefix match':'factual role metadata',...(best.kind==='typo'?{correctedTerm:best.term}:{})});}}
   const exact=exactIds.includes(id);if(exact){score+=1000;reasons.unshift({field:'identity',matchedTerms:[query],evidence:row.profile.key,basis:'preserved exact identity'});}
   if(!exact&&(!hits.size||score<(full?4:7)||(terms.length>3&&hits.size<2)||(anchorTerms.length&&!anchorTerms.some(t=>hits.has(t)))))continue;
   const coverage=[...hits.values()].reduce((n,x)=>n+x.confidence,0)/Math.max(1,terms.length);if(!exact)score*=0.5+coverage;
   const phrases=[...(row.profile.synonyms||[]),...(row.profile.searchMetadata?.aliases||[])];
   const phrase=phrases.find(p=>{const ws=tokens(p);return ws.length>=2&&ws.length<=4&&ws.every(w=>[...expanded.values()].some(xs=>xs.some(x=>x.term===w)));});
   if(!exact&&phrase){score+=35;reasons.unshift({field:'synonyms',matchedTerms:tokens(phrase),evidence:phrase,basis:'complete factual capability phrase'});}
   const name=normalize(row.profile.name),meta=row.profile.searchMetadata||{};
   if(!exact&&programmingRepair&&!requestedProgrammingScope&&meta.programmingScope?.kind==='general'){
    score+=60;reasons.unshift({field:'scope',matchedTerms:terms.filter(t=>DEBUG_ACTIONS.has(t)||CODE_TARGETS.has(t)),evidence:meta.programmingScope.evidence,basis:'general code repair request; existing programming capability, no invented language specialty'});
   }
   if(!exact&&programmingRepair&&!requestedProgrammingScope&&meta.programmingScope?.kind==='specialized')score*=0.4;
   const locales=LOCALES.filter(([k,aliases])=>(meta.locales||[]).includes(k)||aliases.some(x=>(` ${name} `).includes(` ${x} `)));
   const queryWords=new Set([...hits.values()].map(x=>x.term));
   const requested=locales.find(([,aliases])=>aliases.some(x=>queryWords.has(stem(x))));
   const namedSpecialist=tokens(name).filter(x=>!['specialist','strategist','engineer','developer','coordinator','generalist','manager'].includes(x));
   if(!exact&&locales.length&&!requested&&!namedSpecialist.some(t=>terms.includes(t)&&!['marketing','market','content','plan','consult','search'].includes(t)))score*=0.3;
   if(!exact&&requested){score+=80;reasons.unshift({field:'scope',matchedTerms:requested[1].filter(x=>queryWords.has(stem(x))),evidence:row.profile.name,basis:'explicit requested language or market; check stated specialty fit'});}
   const domains=tokens(name).filter(x=>!['coordinator','generalist'].includes(x));
   if(!exact&&/\b(coordinator|generalist)\b/.test(name)&&domains.some(t=>queryWords.has(t))&&terms.every(t=>domains.includes(hits.get(t)?.term??t)||BROAD.has(hits.get(t)?.term??t))){score+=100;reasons.unshift({field:'scope',matchedTerms:terms,evidence:row.profile.name,basis:'broad domain request; general coordinator'});}
   matches.push({key:row.profile.key,...(customer?{}:{sourceId:row.profile.sourceId}),name:row.profile.name,purpose:String(row.profile.purpose??'').slice(0,320),...(customer?{}:{origin:row.profile.origin}),status:row.profile.status,score:Number(score.toFixed(3)),coverage:Number(coverage.toFixed(3)),reasons:reasons.slice(0,3),dispatchEligible:row.profile.dispatchEligible===true,...(customer?{}:{guideRef:row.profile.guideRef})});
  }
  matches.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));const selected=matches.slice(0,count);
  if(!selected.length)return empty();
  return{catalogVersion:catalog.version,query,state:selected.length>1&&selected[1].score>=selected[0].score*0.9?'MATCHES_NEED_SELECTION':'MATCHES',matches:structuredClone(selected)};
 }
 function get(key){const p=rows.find(r=>r.profile.key===key)?.profile;return p?structuredClone(p):null;}
 return Object.freeze({search,get,catalogVersion:catalog.version,...(customer?{}:{commonGuideRef:Object.freeze(structuredClone(catalog.commonGuideRef))})});
}

export function createSharedCatalog(customerCatalog, maintenanceCatalog) {
  const publicIndex = createCatalogSearch({...customerCatalog,entries:customerCatalog.entries.map(p=>{const canonical=maintenanceCatalog.entries.find(x=>x.publicId===p.key)?.name;return {...p,name:canonical||p.name,displayName:p.name,aliases:[...(p.aliases||[]),...(canonical&&canonical!==p.name?[p.name]:[])]};})});
  return Object.freeze({ search: publicIndex.search, catalogVersion: publicIndex.catalogVersion,
    commonGuideRef: Object.freeze(structuredClone(maintenanceCatalog.commonGuideRef)),
    get: key => {
      const publicProfile = publicIndex.get(key);
      const privateProfile = maintenanceCatalog.entries.find(p => p.publicId === key);
      return publicProfile && privateProfile ? {...structuredClone(privateProfile), key, maintenanceKey:privateProfile.key,
        name:privateProfile.name, displayName:publicProfile.displayName||publicProfile.name, purpose:publicProfile.purpose} : null;
    } });
}

export const pickerMatches = (index, query, options) => index.search(query, options);
export const leadMatches = (index, query, options) => index.search(query, options);
