export function createOfficePullRefresh({app,isPhone,getScope,getFeed,getReading,getBusy=()=>false,blocked=()=>false,
 onRefresh,onChange=()=>{},getEdge=()=>'top',documentObject=document,windowObject=window}){
 let pending=null,view=null,composing=false;
 const set=value=>{if(view?.state===value?.state)return;view=value;onChange();};
 const cancel=()=>{const p=pending;pending=null;
  if(p?.kind==='mouse'&&app.hasPointerCapture?.(p.id))try{app.releasePointerCapture(p.id);}catch{}
  set(null);};
 const selected=()=>documentObject.getSelection()?.isCollapsed===false;
 const atEdge=feed=>{
  if(!feed)return false;const reading=getReading();
  if(getEdge()==='bottom')return feed.scrollHeight-feed.clientHeight-feed.scrollTop<=1&&(!reading||reading.scrollHeight-reading.clientHeight-reading.scrollTop<=1);
  const first=feed.querySelector?.('[data-message-id]');
  const newestStart=feed.scrollTop<=1||Boolean(first&&first.getBoundingClientRect().top>=feed.getBoundingClientRect().top-1);
  return newestStart&&(!reading||reading.scrollTop<=1);
 };
 const point=(event,id)=>[...(event.changedTouches||[])].find(t=>t.identifier===id);
 const valid=()=>pending&&(pending.kind==='mouse'?!isPhone():isPhone())&&!blocked()&&!getBusy()&&!composing&&!selected()
   &&pending.scope===getScope()&&pending.edge===getEdge()&&pending.feed===getFeed()&&pending.feed.isConnected
   &&(!pending.target||pending.target.isConnected)&&atEdge(pending.feed);
 function start(e){
  cancel();if(!isPhone()||blocked()||getBusy()||composing||selected()||e.touches?.length!==1)return;
  const feed=getFeed(),target=e.target;
  if(!feed?.contains(target)||!atEdge(feed)||target.closest('input,textarea,select,button,a,summary,pre,code,[contenteditable],[role=slider],[data-no-gesture]'))return;
  for(let n=target;n&&n!==feed;n=n.parentElement){const css=windowObject.getComputedStyle(n);if(n.scrollHeight>n.clientHeight+2&&['auto','scroll'].includes(css.overflowY))return;}
  const t=e.touches[0];pending={kind:'touch',scope:getScope(),feed,edge:getEdge(),id:t.identifier,x:t.clientX,y:t.clientY,claimed:false};
 }
 function move(e){
  if(!pending)return;const t=point(e,pending.id);
  if(!valid()||e.touches?.length!==1||!t){cancel();return;}
  const dx=Math.abs(t.clientX-pending.x),dy=(t.clientY-pending.y)*(pending.edge==='bottom'?-1:1);
  if(!pending.claimed){
   if(dy<-8||dx>=10&&dx>Math.abs(dy)*1.1){cancel();return;}
   if(dy<=0||dy<dx*1.3)return;
  }
  if(e.cancelable)e.preventDefault();pending.claimed=true;
  if(dy>=8)set({state:dy>=64?'armed':'pulling',edge:pending.edge});
 }
 function end(e){
  const p=pending,t=p&&point(e,p.id),accepted=valid()&&e.touches?.length===0&&t&&view?.state==='armed'&&(t.clientY-p.y)*(p.edge==='bottom'?-1:1)>=64;
  if(p?.claimed&&e.cancelable)e.preventDefault();cancel();if(accepted)onRefresh();
 }
 function textHit(e,target){
  const caret=documentObject.caretPositionFromPoint?.(e.clientX,e.clientY);
  const node=caret?.offsetNode||documentObject.caretRangeFromPoint?.(e.clientX,e.clientY)?.startContainer;
  if(!node)return Boolean(target.closest('.message-main'));
  if(node.nodeType!==3||!target.contains(node))return false;
  const range=documentObject.createRange?.();if(!range)return true;
  range.selectNodeContents(node);
  return [...range.getClientRects()].some(r=>e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom);
 }
 function mouseStart(e){
  if(e.pointerType!=='mouse'||isPhone()||!e.isPrimary||e.button!==0||e.buttons!==1)return;
  cancel();if(blocked()||composing||selected())return;
  const feed=getFeed(),target=e.target;
  if(!feed?.contains(target)||!atEdge(feed)||target.closest('input,textarea,select,button,a,summary,pre,code,[contenteditable],[role=slider],[data-no-gesture]')||textHit(e,target))return;
  for(let n=target;n&&n!==feed;n=n.parentElement){const css=windowObject.getComputedStyle(n);if(n.scrollHeight>n.clientHeight+2&&['auto','scroll'].includes(css.overflowY))return;}
  if(e.cancelable)e.preventDefault();
  if(getBusy())return;
  pending={kind:'mouse',scope:getScope(),feed,target,edge:getEdge(),id:e.pointerId,x:e.clientX,y:e.clientY,claimed:false};
 }
 function mouseMove(e){
  if(pending?.kind!=='mouse'||e.pointerId!==pending.id)return;
  if(!valid()||e.buttons!==1){cancel();return;}
  const dx=Math.abs(e.clientX-pending.x),dy=(e.clientY-pending.y)*(pending.edge==='bottom'?-1:1);
  if(!pending.claimed){
   if(dy<-8||dx>=10&&dx>Math.abs(dy)*1.1){cancel();return;}
   if(dy<8||dy<dx*1.3)return;
   try{app.setPointerCapture(e.pointerId);}catch{cancel();return;}
   pending.claimed=true;
  }
  if(e.cancelable)e.preventDefault();
  set({state:dy>=64?'armed':'pulling',edge:pending.edge});
 }
 function mouseEnd(e){
  const p=pending;if(p?.kind!=='mouse'||e.pointerId!==p.id)return;
  const accepted=valid()&&e.button===0&&p.claimed&&view?.state==='armed'&&(e.clientY-p.y)*(p.edge==='bottom'?-1:1)>=64;
  if(p.claimed&&e.cancelable)e.preventDefault();cancel();if(accepted)onRefresh();
 }
 const mouseCancel=e=>{if(pending?.kind==='mouse'&&e.pointerId===pending.id)cancel();};
 const captureLost=e=>{if(e.target===app&&pending?.kind==='mouse'&&pending.claimed&&e.pointerId===pending.id)cancel();};
 const capture={capture:true,passive:true},moving={capture:true,passive:false};
 app.addEventListener('touchstart',start,capture);app.addEventListener('touchmove',move,moving);
 app.addEventListener('touchend',end,moving);app.addEventListener('touchcancel',cancel,capture);
 app.addEventListener('pointerdown',mouseStart,moving);app.addEventListener('pointermove',mouseMove,moving);
 documentObject.addEventListener('pointerup',mouseEnd,moving);documentObject.addEventListener('pointercancel',mouseCancel,capture);
 app.addEventListener('lostpointercapture',captureLost,capture);windowObject.addEventListener('blur',cancel);
 const compositionStart=()=>{composing=true;cancel();},compositionEnd=()=>{composing=false;};
 app.addEventListener('compositionstart',compositionStart);app.addEventListener('compositionend',compositionEnd);
 const hidden=()=>{if(documentObject.visibilityState!=='visible')cancel();};
 documentObject.addEventListener('visibilitychange',hidden);windowObject.addEventListener('resize',cancel);
 windowObject.visualViewport?.addEventListener('resize',cancel);
 return{get view(){return view?{...view}:null;},sync(){if(pending&&!valid())cancel();},dispose(){cancel();
  app.removeEventListener('touchstart',start,capture);app.removeEventListener('touchmove',move,moving);
  app.removeEventListener('touchend',end,moving);app.removeEventListener('touchcancel',cancel,capture);
  app.removeEventListener('pointerdown',mouseStart,moving);app.removeEventListener('pointermove',mouseMove,moving);
  documentObject.removeEventListener('pointerup',mouseEnd,moving);documentObject.removeEventListener('pointercancel',mouseCancel,capture);
  app.removeEventListener('lostpointercapture',captureLost,capture);windowObject.removeEventListener('blur',cancel);
  app.removeEventListener('compositionstart',compositionStart);app.removeEventListener('compositionend',compositionEnd);
  documentObject.removeEventListener('visibilitychange',hidden);windowObject.removeEventListener('resize',cancel);
  windowObject.visualViewport?.removeEventListener('resize',cancel);
 }};
}
