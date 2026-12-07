export function createRoleQueryClient({search,scope,onChange=()=>{},delayMs=180}){
 let identity=null,timer=null,pendingQuery='',serial=0,closed=false,active=null,queued=null;
 const cache=new Map(),flights=new Map();
 function enter(){const next=scope();if(next===identity)return;identity=next;serial++;clearTimeout(timer);timer=null;pendingQuery='';queued=null;active=null;cache.clear();flights.clear();}
 const key=q=>String(q??'').trim().slice(0,500);
 async function run(q){enter();q=key(q);if(closed||!identity||!q||cache.has(q))return cache.get(q);if(flights.has(q))return flights.get(q);
  if(active){queued=q;return null;}
  const original=identity,generation=serial;
  const flight=(async()=>{try{const out=await Promise.resolve().then(()=>search(q));if(closed||identity!==original||scope()!==original||serial!==generation)return null;if(out?.query!==q||!Array.isArray(out.matches)||out.matches.length>5)throw Error('Role search response did not match the original query.');cache.set(q,out);while(cache.size>20)cache.delete(cache.keys().next().value);onChange();return out;}catch(error){if(!closed&&identity===original&&scope()===original&&serial===generation){const failed={query:q,state:'SEARCH_UNAVAILABLE',matches:[],message:'Role search is unavailable. Keep your task and try again.'};cache.set(q,failed);onChange();}return null;}finally{if(flights.get(q)===flight)flights.delete(q);if(active===flight){active=null;const next=queued;queued=null;if(next&&!closed&&identity===original&&scope()===original&&serial===generation)queueMicrotask(()=>void run(next));}}})();
  flights.set(q,flight);active=flight;return flight;
 }
 function query(q){enter();q=key(q);if(q.length>500)q=q.slice(0,500);if(!q)return{query:q,state:'EMPTY',matches:[]};if(cache.has(q))return cache.get(q);if(!flights.has(q)&&pendingQuery!==q){pendingQuery=q;clearTimeout(timer);timer=setTimeout(()=>{pendingQuery='';timer=null;void run(q);},delayMs);}return{query:q,state:'SEARCHING',matches:[]};}
 function refresh(q){enter();cache.delete(key(q));return run(q);}
 function close(){closed=true;serial++;clearTimeout(timer);queued=null;active=null;cache.clear();flights.clear();}
 return{query,refresh,close};
}
