export function domainIndex(snapshot) {
  return {
    channels:new Map((snapshot?.channels||[]).map(c=>[c.id,c.domain==='personal'?'personal':'work'])),
    seats:new Map((snapshot?.seats||[]).map(s=>[s.id,s.domain==='personal'?'personal':s.domain==='both'?'both':'work'])),
  };
}
export function itemDomain(item,index) {
  const id=item?.channelId||item?.conversationId||item?.source?.channelId;
  return id?index.channels.get(id)||null:null;
}
export function ownerItemDomain(item,index) {
  const ch=itemDomain(item,index);
  if(ch)return ch;
  const sid=item?.speakerSeatId||item?.seatId||item?.assignee?.seatId;
  if(sid&&index?.seats)return index.seats.get(sid)||'work';
  return 'work';
}
export function ownerItemOnSide(item,index,side) {
  const d=ownerItemDomain(item,index);
  return d==='both'||d===side;
}
export function projectOverview(overview,index,side) {
  if(!overview)return overview;
  const out={...overview,...Object.fromEntries(['needsOwner','inProgress','results'].map(key=>[key,(overview[key]||[]).filter(item=>itemDomain(item,index)===side)]))};
  if(Array.isArray(overview.ownerItems))out.ownerItems=overview.ownerItems.filter(item=>ownerItemOnSide(item,index,side));
  if(Array.isArray(overview.ownerApprovals))out.ownerApprovals=overview.ownerApprovals.filter(item=>ownerItemOnSide(item,index,side));
  return out;
}
export function pendingByDomain(overview,index,waitsOnOwner) {
  const sets={work:new Set(),personal:new Set()};
  for(const item of overview?.needsOwner||[]) {
    const domain=itemDomain(item,index),id=item.request?.id;
    if(domain&&id&&waitsOnOwner(item))sets[domain].add(id);
  }
  for(const item of overview?.ownerItems||[]) {
    if(!item||item.clearedAt||item.kind!=='ask'||!item.decidable||!item.id)continue;
    const domain=ownerItemDomain(item,index);
    if(domain==='both'){sets.work.add('oit:'+item.id);sets.personal.add('oit:'+item.id);}
    else if(domain==='work'||domain==='personal')sets[domain].add('oit:'+item.id);
  }
  return {work:sets.work.size,personal:sets.personal.size};
}
export function projectTeam(rows,index,side) {
  return (rows||[]).filter(row=>{
    const d=index.seats.get(row.seatId||row.id);
    return side==='work'?(d==='work'||d==='personal'||d==='both'||!d):(d==='personal'||d==='both');
  });
}
