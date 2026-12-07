const STOP=new Set('a an the and or of to for from in on with by is are that this my our please help need want me can should week weekly day daily'.split(' '));
const STEM={planning:'plan',plans:'plan',cooking:'cook',writing:'write',coding:'code',editing:'edit',designing:'design',testing:'test'};
const words=value=>[...new Set(String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z0-9+#]+/g)||[])].filter(x=>x.length>1&&!STOP.has(x)).map(x=>STEM[x]||(x.length>4&&x.endsWith('s')&&!x.endsWith('ss')?x.slice(0,-1):x));
const phrase=value=>String(value??'').normalize('NFKC').toLocaleLowerCase().trim();
export function rankSkillCards(cards,query){
 const q=phrase(query),terms=words(query);if(!q||!terms.length)return [];
 const generic=new Set('plan prepare build create manage work business project'.split(' ')),subjects=terms.filter(x=>!generic.has(x)),ranked=[];
 for(const card of cards){
  const fields=[[card.name,8],[(card.aliases||[]).join(' '),7],[(card.synonyms||[]).join(' '),6],[(card.tags||[]).join(' '),5],[card.outcome||card.purpose,4],[card.description,3],[(card.examples||[]).join(' ')+' '+(card.example||''),3],[card.category,1]];
  const hits=new Map();let score=0;
  for(const term of terms)for(const [value,weight]of fields)if(words(value).includes(term)&&weight>(hits.get(term)?.weight||0))hits.set(term,{weight,evidence:String(value).slice(0,220)});
  const exact=q===phrase(card.name)||(card.aliases||[]).some(a=>q===phrase(a));
  if(!exact&&(!hits.size||subjects.length&&!subjects.some(x=>hits.has(x))))continue;
  score=[...hits.values()].reduce((s,h)=>s+h.weight,0)*(0.5+hits.size/terms.length)+(exact?1000:0);
  if(!exact&&score<4)continue;
  const strong=exact||words(card.name).some(x=>subjects.includes(x))||hits.size>=Math.max(1,Math.ceil(terms.length*.6));
  ranked.push({...card,matchScore:score,matchKind:strong?'strong':'related',matchedTerms:[...hits.keys()],matchEvidence:[...hits.values()].map(x=>x.evidence)});
 }
 return ranked.sort((a,b)=>b.matchScore-a.matchScore||String(a.key||a.name).localeCompare(String(b.key||b.name)));
}
