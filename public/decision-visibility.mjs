export function createDecisionVisibility(){
 const rows=new Map(),hidden=new WeakMap();
 const key=(scope,id)=>JSON.stringify([scope,id]);
 const chatFeed=card=>card.matches?.('.of-line.msg')?card.closest('.of-feed.is-chat'):null;
 const feedKey=feed=>feed?.getAttribute('data-chat-scope')||feed?.getAttribute('data-feed-scope')||null;
 const stop=r=>{if(r?.bottom?.unwatch){r.bottom.unwatch();r.bottom.unwatch=null;}};
 function watch(r,feed){
  if(r.bottom.feed===feed&&r.bottom.unwatch)return;
  stop(r);r.bottom.feed=feed;
  const cancel=()=>{r.bottom.cancelled=true;stop(r);};
  const events=['wheel','touchstart','pointerdown','keydown'];
  events.forEach(e=>feed.addEventListener(e,cancel,{passive:true}));
  r.bottom.unwatch=()=>events.forEach(e=>feed.removeEventListener(e,cancel));
 }

 return {begin(scope,id,retry){stop(rows.get(key(scope,id)));rows.set(key(scope,id),{scope,id,state:'pending',retry});while(rows.size>100){const first=rows.keys().next().value;stop(rows.get(first));rows.delete(first);}},
 confirm(scope,id){const r=rows.get(key(scope,id));if(r){r.state='confirmed';stop(r);}},
 fail(scope,id,message){const r=rows.get(key(scope,id));if(r){r.state='failed';r.message=message||'The answer was not saved.';stop(r);}},
 state(scope,id){return rows.get(key(scope,id))?.state||null;},
 apply(root,scope){const seen=new Set();for(const el of root.querySelectorAll('[data-owner-request],[data-of-ask],[data-feed-request]')){
  const id=el.getAttribute('data-owner-request')||el.getAttribute('data-of-ask')||el.getAttribute('data-feed-request');
  const card=el.closest('.owner-request,.of-post,.of-line')||el;const r=rows.get(key(scope,id));
  const feedForAnchor=chatFeed(card),fk=feedKey(feedForAnchor);
  if(r&&(r.state==='pending'||r.state==='failed')&&fk){
   if(!r.bottom&&r.state==='pending')r.bottom={key:fk,cancelled:feedForAnchor.scrollHeight-feedForAnchor.scrollTop-feedForAnchor.clientHeight>4,restored:false};
   if(r.bottom?.key===fk&&!r.bottom.cancelled){seen.add(r);watch(r,feedForAnchor);}
  }
  if(r&&r.state!=='failed'){
   if(!hidden.has(card))hidden.set(card,card.hidden);card.hidden=true;card.classList.add('is-answer-pending');}
  else {card.classList.remove('is-answer-pending');if(hidden.has(card)){card.hidden=hidden.get(card);hidden.delete(card);}if(r?.state==='failed'&&!card.querySelector('.quiet-decision-error')){
   const line=card.ownerDocument.createElement('p');line.className='quiet-decision-error';line.setAttribute('role','status');const text=card.ownerDocument.createElement('span');text.className='quiet-decision-error-text';text.textContent=r.message;line.append(text);
   const retry=card.ownerDocument.createElement('button');retry.type='button';retry.className='btn quiet';retry.textContent='Retry';retry.onclick=()=>{line.remove();r.retry();};line.append(retry);card.append(line);
   const feed=chatFeed(card),anchor=r.bottom;
   if(anchor&&!anchor.cancelled&&feedKey(feed)===anchor.key){
    feed.scrollTop=feed.scrollHeight;anchor.restored=true;seen.add(r);
   }
  }}
 }
 for(const r of rows.values())if(r.scope===scope&&(r.state==='pending'||r.state==='failed')&&r.bottom&&!seen.has(r)){r.bottom.cancelled=true;stop(r);}
 } };
}
