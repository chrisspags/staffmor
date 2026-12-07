export function createQuietReadRetry({setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let current=null,attempt=0,timer=null;
 const cancel=()=>{if(timer!==null)clearTimer(timer);timer=null;};
 return {update(next){
  if(!next||next.state==='inactive'||next.key!==current?.key){cancel();attempt=0;current=next;}
  else current=next;
  if(!current||current.state==='inactive')return;
  if(current.state==='confirmed'){cancel();attempt=0;return;}
  if(current.state==='pending'){cancel();return;}
  if(current.state!=='failed'||timer!==null)return;
  const original=current,key=original.key,delay=[5000,15000,60000][Math.min(attempt,2)];attempt++;
  timer=setTimer(()=>{timer=null;if(current?.key!==key||current.state!=='failed')return;
   if(!current.eligible()){current=null;attempt=0;return;}
   try{const pending=current.retry();pending?.catch?.(()=>{});}catch{}
  },delay);
 },dispose(){cancel();current=null;attempt=0;}};
}
