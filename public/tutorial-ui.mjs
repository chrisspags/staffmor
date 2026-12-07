import {focusText} from './focus-text.mjs';
const el=(tag,attrs={},...children)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(v==null)continue;if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='class')e.className=v;else e.setAttribute(k,v);}e.append(...children.flat().filter(x=>x!=null));return e;};
export function renderTutorialCard({model,avatar,art,onChooseFolder,onSaveName,onAppearance,onStart,onSkip,onState=()=>{}}){
  const step=model.step,card=el('section',{class:'tutorial-card','aria-labelledby':'tutorial-title'}),title=step===1?'Name your office':step===2?'Make this office yours':'Start with what matters';
  const status=el('p',{class:'tutorial-status',role:'status','aria-live':'polite'});
  const controls=el('div',{class:'tutorial-controls'}),fields=el('div',{class:'tutorial-fields'});
  const busy=async(button,label,fn)=>{const buttons=[...card.querySelectorAll('button,input,textarea')],original=button.textContent;buttons.forEach(e=>e.disabled=true);button.textContent=label;status.textContent='';try{const state=await fn();if(state)onState(state);}catch(error){status.textContent=error.message||'Could not finish this step. Please try again.';status.classList.add('tutorial-error');}finally{buttons.forEach(e=>e.disabled=false);button.textContent=original;}};
  card.append(el('header',{class:'tutorial-byline'},el('img',{class:'tutorial-guide-avatar',src:avatar,alt:''}),el('div',{},el('strong',{},'Staffmor setup'),el('small',{},'Step '+step+' of 3'))),
    el('div',{class:'tutorial-task'},el('div',{class:'tutorial-copy'},el('h2',{id:'tutorial-title'},title),fields),el('img',{class:'tutorial-art',src:art,alt:''})),controls,status);
  if(step===1){
    let folder=model.folder||null;
    const input=el('input',{id:'tutorial-office-name',type:'text',value:model.name||'',maxlength:'100',autocomplete:'organization'});
    const folderLabel=el('p',{class:'tutorial-folder'},folder?.label||'Choose where your work goes.');
    const choose=el('button',{class:'btn',type:'button',onclick:()=>busy(choose,'Choosing…',async()=>{const selected=await onChooseFolder();if(selected){folder=selected;folderLabel.textContent=folder.label;}})},'Choose work folder');
    const save=el('button',{class:'btn primary',type:'button',onclick:()=>{if(!input.value.trim()){focusText(input);status.textContent='Give your office a name.';return;}if(!folder){choose.focus();status.textContent='Choose a work folder first.';return;}return busy(save,'Saving…',()=>onSaveName({name:input.value.trim(),folder}));}},'Save office');
    fields.append(el('label',{for:'tutorial-office-name'},'Office name'),input,folderLabel);controls.append(choose,save);
  }else if(step===2){
    fields.append(el('p',{},'Choose a palette that feels like your company or you. Add a logo if you have one.'));
    const appearance=el('button',{class:'btn primary',type:'button',onclick:()=>onAppearance()},'Choose appearance');controls.append(appearance);
  }else{
    const work=el('textarea',{id:'tutorial-first-work',rows:'2',maxlength:'8000',placeholder:'Tell Staffmor about your work and what you want help with first.'});
    fields.append(el('label',{for:'tutorial-first-work'},'What should we help with first?'),work);
    const start=el('button',{class:'btn primary',type:'button',onclick:()=>{if(!work.value.trim()){focusText(work);status.textContent='Tell Staffmor what you want help with first.';return;}return busy(start,'Starting…',async()=>{const result=await onStart(work.value.trim());if(result?.status)status.textContent=result.status;return result;});}},'Start onboarding');controls.append(start);
  }
  if(model.named&&step>1){const skip=el('button',{class:'btn quiet tutorial-skip',type:'button',onclick:()=>busy(skip,'Opening your office…',onSkip)},'Skip tutorial');controls.append(skip);}
  return card;
}

export async function dockStaffmor({source,target,avatar,commit,onDocked,focusTarget,reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches}){
  const start=source?.getBoundingClientRect(),end=target?.getBoundingClientRect();
  const result=await commit();
  const destination=end&&end.width&&end.height?target:null;
  let ghost;
  if(!reducedMotion&&destination&&start?.width&&start?.height){
    const size=Math.min(start.width,start.height),endSize=Math.min(end.width,end.height);
    ghost=el('img',{class:'tutorial-dock-ghost',src:avatar,alt:'','aria-hidden':'true'});
    Object.assign(ghost.style,{left:(start.left+(start.width-size)/2)+'px',top:(start.top+(start.height-size)/2)+'px',width:size+'px',height:size+'px'});document.body.append(ghost);
    const dx=end.left+(end.width-endSize)/2-parseFloat(ghost.style.left),dy=end.top+(end.height-endSize)/2-parseFloat(ghost.style.top);
    const animation=ghost.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${dx}px,${dy}px) scale(${endSize/size})`,opacity:1,offset:.86},{transform:`translate(${dx}px,${dy}px) scale(${endSize/size})`,opacity:0}],{duration:420,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'});
    animation.finished.catch(()=>{}).finally(()=>ghost.remove());
  }
  onDocked(result);
  focusText(focusTarget,{preventScroll:true});
  if(destination){destination.classList.add('tutorial-dock-arrival');setTimeout(()=>destination.classList.remove('tutorial-dock-arrival'),650);}
  return result;
}
