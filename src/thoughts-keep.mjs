export function decideThoughtsKeep({limit=4, viewers=[], keepSeatIds=[], now=0}={}){
  const keep=new Set(keepSeatIds);
  const sorted=[...viewers].sort((a,b)=>(b.seen||0)-(a.seen||0));
  const prioritised=[...sorted.filter(v=>keep.has(v.seatId)),...sorted.filter(v=>!keep.has(v.seatId))];
  const keptViewers=prioritised.slice(0,Math.max(0,limit));
  const keepIds=new Set(keptViewers.map(v=>v.id));
  const overflow=sorted.filter(v=>!keepIds.has(v.id));
  return {keep:keptViewers.map(v=>v.id), evict:overflow.map(v=>v.id), warm:[...keep].filter(id=>!sorted.some(v=>v.seatId===id))};
}
export function mergeTimeline(thoughtLines=[], messages=[]){
  const items=[];
  for(const m of messages) items.push({kind:'message', at:m.createdAt||null, ref:m});
  const sorted=[...items].sort((a,b)=>Date.parse(a.at||0)-Date.parse(b.at||0));
  return sorted;
}
