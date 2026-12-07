export function captureTaskListPlace(body,previous=null){
 if(!body?.isConnected||!body.getClientRects().length)return previous;
 const top=body.getBoundingClientRect().top,rows=[...body.querySelectorAll('[data-task-control-id]')];
 const positions=rows.map(row=>({id:row.getAttribute('data-task-control-id'),offset:row.getBoundingClientRect().top-top,bottom:row.getBoundingClientRect().bottom-top}));
 const first=positions.findIndex(row=>row.bottom>0),at=first<0?Math.max(0,positions.length-1):first;
 const anchors=[...positions.slice(at),...positions.slice(0,at).reverse()].map(({id,offset})=>({id,offset}));
 return {top:body.scrollTop,anchors};
}
export function restoreTaskListPlace(body,place){
 if(!body?.isConnected||!place||!body.getClientRects().length)return false;
 const rows=new Map([...body.querySelectorAll('[data-task-control-id]')].map(row=>[row.getAttribute('data-task-control-id'),row]));
 const anchor=place.anchors?.find(a=>rows.has(a.id));
 if(anchor){const row=rows.get(anchor.id);body.scrollTop+=row.getBoundingClientRect().top-body.getBoundingClientRect().top-anchor.offset;}
 else body.scrollTop=place.top;
 return true;
}
export function mergeTaskListPage(previous,page){
 const seen=new Set(),items=[];
 for(const item of [...(previous?.items||[]),...page.items])if(!seen.has(item.id)){seen.add(item.id);items.push(item);}
 return {...page,items};
}
