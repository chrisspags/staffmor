import {officeMotionTokens as tokens} from './office-motion-tokens.mjs';
const directions={'drawer-open':1,'drawer-close':-1,'thread-back':1};
const finite=n=>Number.isFinite(n);
export function createNavigationGesture({onFrame=()=>{},onCommit=()=>{},uuid=()=>crypto.randomUUID()}={}){
 let current=null;
 const view=()=>current?{token:current.token,scope:current.scope,action:current.action,phase:current.phase,progress:current.progress,commit:current.commit}:null;
 const emit=()=>onFrame(view());
 function abort(){if(!current)return false;current=null;emit();return true;}
 function valid(e){return current&&e.pointerId===current.pointerId&&e.scope===current.scope&&finite(e.x)&&finite(e.y)&&finite(e.at);}
 function settle(commit){current.phase='settling';current.commit=commit;current.progress=commit?1:0;emit();return view();}
 return{
  get view(){return view();},
  get active(){return Boolean(current&&current.phase!=='armed');},
  begin({action,scope,pointerId,x,y,at,width,blocked=false}){
   if(current||blocked||!directions[action]||typeof scope!=='string'||!scope||!Number.isSafeInteger(pointerId)||![x,y,at,width].every(finite)||width<44)return false;
   current={token:uuid(),scope,pointerId,action,width,x,y,at,lastX:x,lastAt:at,velocity:0,progress:0,phase:'armed',commit:false};return true;
  },
  move(e){
   if(!current)return null;
   if(!valid(e)||e.blocked||e.selection){abort();return null;}
   if(current.phase==='settling')return view();
   const dx=(e.x-current.x)*directions[current.action],dy=Math.abs(e.y-current.y);
   if(current.phase==='armed'){
    if(dy>=tokens.directionThresholdPx&&dy>Math.abs(dx)*1.1||e.at-current.at>380&&Math.abs(dx)<tokens.directionThresholdPx||dx<=-tokens.directionThresholdPx){abort();return null;}
    if(dx<tokens.directionThresholdPx||dx<dy*tokens.horizontalBias)return view();
    current.phase='dragging';
   }
   const dt=e.at-current.lastAt;
   if(dt>0)current.velocity=(e.x-current.lastX)*directions[current.action]/dt;
   current.lastX=e.x;current.lastAt=e.at;current.progress=Math.min(1,Math.max(0,dx/current.width));emit();return view();
  },
  end(e){
   if(!current)return null;
   if(!valid(e)||e.blocked||e.selection){abort();return null;}
   if(current.phase==='armed'){abort();return null;}
   if(current.phase==='settling')return view();
   const distance=Math.min(current.width,Math.max(0,(e.x-current.x)*directions[current.action]));
   const flick=e.at-current.lastAt<=tokens.recentVelocityWindowMs&&distance>=32&&current.velocity>=.45;
   return settle(distance>=Math.max(56,current.width*tokens.commitFraction)||flick);
  },
  cancel(){if(!current)return null;if(current.phase==='armed'){abort();return null;}return settle(false);},
  command({action,scope,width}){
   if(current||!directions[action]||typeof scope!=='string'||!scope||!finite(width)||width<44)return null;
   current={token:uuid(),scope,action,width,phase:'settling',progress:0,commit:true};emit();return view();
  },
  advance(token){if(current?.token!==token||current.phase!=='settling')return false;current.progress=current.commit?1:0;emit();return true;},
  finish(token,scope){
   if(current?.token!==token||current.phase!=='settling')return false;
   if(current.scope!==scope){abort();return false;}
   const {action,commit}=current;current=null;emit();if(commit)onCommit(action);return commit;
  },
  abort
 };
}
