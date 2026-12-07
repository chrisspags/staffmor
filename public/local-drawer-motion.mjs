import {createNavigationGesture} from './office-navigation-gesture.mjs';
import {officeMotionTokens as tokens} from './office-motion-tokens.mjs';

export function createLocalDrawerMotion({app,getScope,isPhone,isOpen,commit,blocked,onPreview}) {
 const root=()=>app.querySelector('.office-console-shell');
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 let frame=0,timer=0,width=0,lastProgress=0,finishToken=null,focusAfter=false,suppressClickUntil=0;
 const model=createNavigationGesture({onFrame(view){
   onPreview?.(Boolean(view));
   if(!view){clearTimeout(timer);timer=0;finishToken=null;sync();return;}
   if(!frame)frame=requestAnimationFrame(paint);
 }});
 function trace(detail){app.dispatchEvent(new CustomEvent('staffmor-office-motion',{detail:{...detail,at:performance.now()}}));}
 function measure(){
   const shell=root();if(!shell)return 0;
   const state={motion:shell.dataset.officeMotion,phase:shell.dataset.officeMotionPhase,open:shell.classList.contains('office-navigation-open')};
   shell.dataset.officeMotion='drawer';shell.classList.add('office-navigation-open','office-navigation-measuring');
   const nav=shell.querySelector(':scope>.workspace-global-nav').getBoundingClientRect(),rail=shell.querySelector('.rail-inner').getBoundingClientRect();
   const result=Math.min(Math.max(nav.right,rail.right)-Math.min(nav.left,rail.left),innerWidth-tokens.minimumExposedFacePx);
   if(state.motion)shell.dataset.officeMotion=state.motion;else delete shell.dataset.officeMotion;
   if(state.phase)shell.dataset.officeMotionPhase=state.phase;else delete shell.dataset.officeMotionPhase;
   shell.classList.remove('office-navigation-measuring');shell.classList.toggle('office-navigation-open',state.open);
   return result;
 }
 function accessibility(){
   const shell=root();if(!shell)return;
   const view=model.view,preview=Boolean(view)&&!isOpen(),visible=isPhone()&&(isOpen()||model.active);
   shell.classList.toggle('office-navigation-open',visible);
   const rail=shell.querySelector(':scope>.rail');rail.classList.toggle('open',visible);
   const face=shell.querySelector('.office-main');if(!blocked())face.inert=Boolean(isPhone()&&isOpen());
   for(const nav of [shell.querySelector(':scope>.workspace-global-nav'),shell.querySelector('.nav-wrap'),shell.querySelector('.rail-social')].filter(Boolean)){
     nav.inert=isPhone()&&!isOpen();if(isPhone()&&!isOpen())nav.setAttribute('aria-hidden','true');else nav.removeAttribute('aria-hidden');
   }
   const button=shell.querySelector('.office-navigation-toggle');button.setAttribute('aria-expanded',String(isOpen()));button.setAttribute('aria-label',isOpen()?'Close navigation':'Open navigation');
   const scrim=shell.querySelector('.office-navigation-backdrop');scrim.hidden=!visible;scrim.dataset.preview=String(preview||Boolean(view));
 }
 function clear(shell){
   delete shell.dataset.officeMotion;delete shell.dataset.officeMotionPhase;
   for(const key of ['progress','offset','corner','duration'])shell.style.removeProperty('--office-motion-'+key);
 }
 function write(shell,p,phase,duration){
   shell.dataset.officeMotion='drawer';shell.dataset.officeMotionPhase=phase;
   shell.style.setProperty('--office-motion-progress',String(p));shell.style.setProperty('--office-motion-offset',width*p+'px');
   shell.style.setProperty('--office-motion-corner',tokens.cornerRadiusPx*p+'px');shell.style.setProperty('--office-motion-duration',duration+'ms');
   trace({phase,progress:p,width,duration});
 }
 function sync(){
   const shell=root();if(!shell)return;
   if(!isPhone()||blocked()){if(model.view)abort();clear(shell);accessibility();return;}
   if(model.view){if(model.view.scope!==getScope()){abort();return;}accessibility();paint();return;}
   if(isOpen()){width=measure();write(shell,1,'settled',0);}else clear(shell);
   accessibility();
 }
 function paint(){
   frame=0;const view=model.view,shell=root();if(!view||!shell)return;
   if(view.scope!==getScope()||!isPhone()||blocked()){abort();return;}
   accessibility();
   const progress=view.action==='drawer-close'?1-view.progress:view.progress;
   const duration=reduced.matches?0:Math.min(tokens.maximumSettleMs,Math.max(tokens.minimumSettleMs,Math.round(tokens.settleDurationMs*Math.abs(progress-lastProgress))));
   write(shell,progress,view.phase==='settling'?'settling':'tracking',view.phase==='settling'?duration:0);lastProgress=progress;
   if(view.phase==='settling'&&view.progress===(view.commit?1:0)&&finishToken!==view.token){
     finishToken=view.token;
     const finish=()=>{timer=0;model.finish(view.token,getScope());trace({phase:'finished',open:isOpen()});if(focusAfter){focusAfter=false;(isOpen()?shell.querySelector('.workspace-global-nav a'):shell.querySelector('.office-navigation-toggle'))?.focus({preventScroll:true});}};
     if(reduced.matches)finish();else timer=setTimeout(finish,duration+20);
   }
 }
 function command(open){
   if(!isPhone()||blocked()){commit(open);return;}
   abort();width=measure();const view=model.command({action:open?'drawer-open':'drawer-close',scope:getScope(),width});
   if(!view){commit(open);sync();return;}
   lastProgress=isOpen()?1:0;paint();commit(open);accessibility();focusAfter=true;
   requestAnimationFrame(()=>model.advance(view.token));
 }
 function allowed(target){
   if(isOpen()&&target?.closest('.office-navigation-backdrop'))return true;
   return target?.closest('[data-navigation-gesture-region]')&&!target.closest('input,textarea,select,button,a,summary,pre,code,[contenteditable],[role=slider],h1,h2,p,.rail-name,.brand');
 }
 const event=e=>({pointerId:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,scope:getScope(),blocked:blocked(),selection:document.getSelection()?.isCollapsed===false&&!document.activeElement?.matches('input,textarea')});
 app.addEventListener('pointerdown',e=>{
   if(!e.isPrimary||e.button!==0||!isPhone()||blocked()||!allowed(e.target)||e.clientX<=24||e.clientX>=innerWidth-24||event(e).selection)return;
   width=measure();lastProgress=isOpen()?1:0;
   if(model.begin({...event(e),action:isOpen()?'drawer-close':'drawer-open',width})){if(e.cancelable)e.preventDefault();trace({phase:'armed',open:isOpen()});}
 });
 app.addEventListener('pointermove',e=>{
   if(!model.view||model.view.phase==='settling')return;
   model.move(event(e));if(model.active){suppressClickUntil=performance.now()+350;app.setPointerCapture(e.pointerId);if(e.cancelable)e.preventDefault();}
 },{passive:false});
 app.addEventListener('pointerup',e=>{
   const view=model.end(event(e));if(view?.phase==='settling'){focusAfter=view.commit;if(view.commit){commit(view.action==='drawer-open');accessibility();}}
   if(app.hasPointerCapture(e.pointerId))app.releasePointerCapture(e.pointerId);
 });
 app.addEventListener('pointercancel',()=>{focusAfter=false;model.cancel();});
 app.addEventListener('lostpointercapture',()=>{if(model.view?.phase==='dragging'){focusAfter=false;model.cancel();}});
 app.addEventListener('click',e=>{const region=e.target.closest('[data-navigation-gesture-region]')&&!e.target.closest('button,a,input,textarea,select,summary,[contenteditable]');if(performance.now()<suppressClickUntil&&(e.target.closest('.office-navigation-backdrop')||region)){e.preventDefault();e.stopImmediatePropagation();}},true);
 function abort(){focusAfter=false;model.abort();}
 const resize=()=>{abort();sync();};
 window.addEventListener('resize',resize);visualViewport?.addEventListener('resize',resize);visualViewport?.addEventListener('scroll',resize);
 document.addEventListener('compositionstart',abort);document.addEventListener('visibilitychange',()=>{if(document.hidden)abort();});
 return {sync,abort,open:()=>command(true),close:()=>command(false),toggle:()=>command(!isOpen()),get active(){return model.active;},get previewing(){return Boolean(model.view);}};
}
