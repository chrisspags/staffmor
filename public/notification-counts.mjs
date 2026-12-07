export function notificationRow(rows, channelId) {
  const candidates=rows.filter(r=>r.channelId===channelId&&(Number.isSafeInteger(r.unread)&&r.unread>=0||r.unreadCountUnconfirmed===true));
  candidates.sort((a,b)=>(b.lastReadSeq||0)-(a.lastReadSeq||0)||(b.throughSeq??b.lastSeq??b.last?.seq??0)-(a.throughSeq??a.lastSeq??a.last?.seq??0));
  return candidates[0]??null;
}
export function notificationCount(rows, channelId, fallback = null) {
  const row=notificationRow(rows,channelId);return row?.unreadCountUnconfirmed?null:row?.unread??(Number.isSafeInteger(fallback)&&fallback>=0?fallback:null);
}
export function notificationSummary(rows) {
  const categories={channels:0,team:0,staffmor:0,other:0};
  for(const id of new Set(rows.map(r=>r.channelId).filter(Boolean))) {
    const same=rows.filter(r=>r.channelId===id),meta=same.find(r=>Object.hasOwn(categories,r.category));
    const row=meta||same[0],category=meta?.category||notificationCategory(row);
    categories[category]+=notificationCount(same,id)||0;
  }
  return {total:Object.values(categories).reduce((n,x)=>n+x,0),categories};
}
export function notificationCategory(row) {
  return row.staffmor?'staffmor':row.kind==='direct'?(row.seatId?'team':'other'):row.conversation?'team':'channels';
}
export function notificationTotal(rows) {
  return [...new Set(rows.map(r=>r.channelId).filter(Boolean))].reduce((n,id)=>n+(notificationCount(rows,id)||0),0);
}
