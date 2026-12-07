export function createSeatConnectionChoice({scope,storage,post,changed,key=()=>crypto.randomUUID()}){
 let identity=null,choice=null,busy=false,error='';
 function enter(){const current=scope();if(current===identity)return;identity=current;choice=null;busy=false;error='';try{const saved=JSON.parse(storage.getItem('staffmor.seat-connect.v1:'+identity)||'null');if(saved?.submitted&&saved.request?.seatIds?.length===1&&typeof saved.request.requestId==='string')choice=saved;}catch{error='The original connection receipt could not be read. Keep this browser state.';}}
 function persist(){storage.setItem('staffmor.seat-connect.v1:'+identity,JSON.stringify(choice));}
 return {
  select(seat){enter();if(choice?.submitted)return;choice={name:seat.name,submitted:false,request:{provider:'codex',network:true,seatIds:[seat.id],requestId:key()}};error='';changed();},
  adopt(original,seat){enter();if(!choice&&original?.seatIds?.length===1){choice={name:seat?.name||'Original selected agent',submitted:true,request:{provider:'codex',network:true,seatIds:[...original.seatIds],requestId:original.requestId}};try{persist();}catch{error='Keep the original request; this browser cannot save it.';}}},
  cancel(){enter();if(!choice?.submitted)choice=null;else error='Original connection may be in progress. Its receipt is kept; no cancellation or replacement was sent.';changed();},
  async confirm(){enter();if(!choice||busy||!identity)return;choice.submitted=true;try{persist();}catch{error='Cannot preserve this original request. No connection was sent.';changed();return;}const original=choice,origin=identity;busy=true;error='';changed();try{const result=await post(original.request);if(scope()!==origin)return;if(!result.continuation&&result.connected&&!(result.unconnectedSeats||[]).some(s=>s.id===original.request.seatIds[0])){choice=null;storage.removeItem('staffmor.seat-connect.v1:'+identity);}else error='Connection is held. Keep and retry this original request after its stated prerequisite.';}catch(e){if(scope()===origin)error=e.message||'Connection unconfirmed; original request retained.';}finally{if(scope()===origin){busy=false;changed();}}},
  get view(){enter();return {choice,busy,error};}
 };
}
