import {PRESETS,VALID_COLOR,resolveAppearance} from './appearance-palette.mjs';
import {prepareTopLayerDialog,closeTopLayer} from './dialog-polish.mjs';
const el=(tag,attrs={},...children)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(v==null)continue;if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='class')e.className=v;else e.setAttribute(k,v);}e.append(...children.flat().filter(x=>x!=null));return e;};
const clone=value=>structuredClone(value);
export function renderCompanyBrand({name,logo,homeHref,defaultAvatar,useStaffmorDefault=false}) {
  const a=el('a',{class:'brand company-brand'+(logo?.wide?' has-wide-logo':''),href:homeHref,'aria-label':'Go to '+name+' Home'});
  if(logo)a.append(el('img',{class:'company-logo',src:logo.url,alt:logo.wide?name:'',title:name}),...(!logo.wide?[el('strong',{},name)]:[]));
  else if(useStaffmorDefault)a.append(el('img',{src:defaultAvatar,alt:''}),el('strong',{},'Staffmor'));
  else a.append(el('span',{class:'company-initial','aria-hidden':'true'},name.split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()),el('strong',{},name));
  return a;
}
export function openAppearance({name,saved,staffmorAvatar,mode='light',logoFormats='PNG, JPEG or WebP',logoLimit='2 MB',
  onChooseLogo,onPreview,onSave,onCancel,onReleasePreview=()=>{},onClose=()=>{}}) {
  const p=PRESETS[saved?.preset]||PRESETS.staffmor;
  const opener=document.activeElement,initial={preset:saved?.preset||'staffmor',frame:saved?.frame||p.frame,accent:saved?.accent||p.accent,highlight:saved?.highlight||p.highlight,logo:clone(saved?.logo||null)},dialog=el('dialog',{class:'appearance-dialog','aria-labelledby':'appearance-heading'});
  let draft=clone(initial),busy=false,finished=false;
  const presets=el('div',{class:'appearance-presets',role:'group','aria-label':'Office palette'});
  const fields=el('div',{class:'appearance-fields'}),preview=el('aside',{class:'appearance-preview','aria-label':'Appearance preview'});
  const message=el('p',{class:'appearance-message',role:'status','aria-live':'polite'});
  const adjustment=el('p',{class:'hint','aria-live':'polite'});
  const stage=el('div',{class:'appearance-logo-stage'});
  const logoInput=el('input',{type:'file',accept:'.png,.jpg,.jpeg,.webp',class:'appearance-sr',tabindex:'-1','aria-label':'Company logo file'});
  const choose=el('button',{type:'button',class:'btn',onclick:()=>logoInput.click()},'Choose logo');
  const remove=el('button',{type:'button',class:'btn quiet',onclick:()=>{draft.logo=null;update();}},'Remove logo');
  const colorInputs=new Map(),presetButtons=new Map();
  const dismiss=()=>{if(busy||finished)return;onCancel(clone(initial));finish();};
  const finish=()=>{if(finished)return;finished=true;closeTopLayer(dialog,()=>{try{dialog.close();}catch{}dialog.remove();onReleasePreview();onClose();opener?.focus();});};
  const reset=el('button',{type:'button',class:'btn quiet appearance-reset',onclick:()=>{draft={preset:'staffmor',frame:PRESETS.staffmor.frame,accent:PRESETS.staffmor.accent,highlight:PRESETS.staffmor.highlight,logo:null};update();message.textContent='Default preview. Save to apply it to this office.';}},'Reset to default');
  const cancel=el('button',{type:'button',class:'btn appearance-cancel',onclick:dismiss},'Cancel');
  const save=el('button',{type:'submit',class:'btn primary appearance-save'},'Save');
  const close=el('button',{type:'button',class:'appearance-close','aria-label':'Cancel appearance changes',onclick:dismiss},'×');
  const allButtons=()=>dialog.querySelectorAll('button,input');
  function setBusy(value,label){busy=value;allButtons().forEach(e=>e.disabled=value);save.textContent=value?label:'Save';}
  function logoView(parent,fallback){parent.replaceChildren(draft.logo?el('img',{src:draft.logo.url,alt:name}):el('span',{},fallback));}
  function update(){
    const r=resolveAppearance(draft,mode);onPreview(clone(draft));
    for(const [id,b] of presetButtons)b.setAttribute('aria-pressed',String(draft.preset===id));
    for(const [key,inputs] of colorInputs){inputs.color.value=draft[key];inputs.text.value=draft[key].toUpperCase();inputs.text.removeAttribute('aria-invalid');}
    logoView(stage,draft.preset==='staffmor'?'Staffmor default':name);remove.disabled=!draft.logo;
    adjustment.textContent=r.adjusted?'Text and controls use readable versions of these colors. Your original colors stay in the swatches.':'Colors keep text and controls readable.';
    preview.replaceChildren(el('p',{},'Live preview'),el('div',{class:'appearance-mini'},
      el('div',{class:'appearance-mini-brand'},draft.logo?el('img',{src:draft.logo.url,alt:name}):el('strong',{},draft.preset==='staffmor'?'Staffmor':name)),
      el('div',{class:'appearance-mini-chat'},el('div',{class:'appearance-mini-byline'},el('img',{src:staffmorAvatar,alt:''}),'Staffmor'),el('p',{class:'appearance-mini-message'},'Ready when you are.')),
      el('div',{class:'appearance-mini-note'},'Only you see this preview until you save.')));
    message.textContent='';message.classList.remove('appearance-error');save.disabled=false;
  }
  for(const [id,p] of Object.entries(PRESETS)){
    const button=el('button',{type:'button',class:'appearance-preset','aria-pressed':'false',onclick:()=>{draft={...draft,preset:id,frame:p.frame,accent:p.accent,highlight:p.highlight};update();}},
      el('span',{class:'appearance-swatches','aria-hidden':'true'},['frame','accent','highlight'].map(k=>{const i=el('i');i.style.backgroundColor=p[k];return i;})),p.name,el('span',{class:'appearance-preset-check','aria-hidden':'true'},'✓'));
    presetButtons.set(id,button);presets.append(button);
  }
  const colorGrid=el('div',{class:'appearance-color-grid'});
  for(const [key,label] of [['frame','Frame'],['accent','Accent'],['highlight','Highlight']]){
    const color=el('input',{type:'color',id:'appearance-'+key,'aria-label':label+' color'});
    const text=el('input',{type:'text',id:'appearance-'+key+'-hex',maxlength:'7',spellcheck:'false','aria-label':label+' hex color',pattern:'#[0-9a-fA-F]{6}'});
    const change=value=>{draft[key]=value.toUpperCase();draft.preset='custom';update();};
    color.addEventListener('input',()=>change(color.value));
    text.addEventListener('input',()=>{
      if(VALID_COLOR.test(text.value))change(text.value);
      else{save.disabled=true;text.setAttribute('aria-invalid','true');message.textContent='Enter a six-digit hex color, such as #11141F.';message.classList.add('appearance-error');}
    });
    colorInputs.set(key,{color,text});colorGrid.append(el('div',{class:'appearance-color-row'},el('label',{for:'appearance-'+key},label),color,text));
  }
  logoInput.addEventListener('change',async()=>{
    const file=logoInput.files?.[0];if(!file)return;setBusy(true,'Checking logo…');
    try{const approved=await onChooseLogo(file);draft.logo=approved;setBusy(false);update();}
    catch(error){setBusy(false);message.textContent=error.message||'This logo could not be used. Your saved logo is unchanged.';message.classList.add('appearance-error');}
    finally{logoInput.value='';}
  });
  fields.append(el('fieldset',{},el('legend',{},'Company logo'),stage,el('div',{class:'appearance-logo-row'},choose,remove),logoInput,el('p',{class:'hint'},logoFormats+' · up to '+logoLimit)),
    el('fieldset',{},el('legend',{},'Office colors'),presets,colorGrid,adjustment));
  const form=el('form',{},el('header',{class:'appearance-head'},el('div',{},el('h2',{id:'appearance-heading'},'Appearance'),el('p',{},name+' office')),close),
    el('div',{class:'appearance-content'},fields,preview),el('footer',{class:'appearance-footer'},message,reset,cancel,save));
  form.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;setBusy(true,'Saving…');try{const authoritative=await onSave(clone(draft));onPreview(authoritative||draft);finish();}catch(error){setBusy(false);message.textContent=error.message||'Could not save. Try again or Cancel.';message.classList.add('appearance-error');}});
  dialog.addEventListener('close',()=>{if(!finished)dismiss();});
  dialog.append(form);document.body.append(dialog);update();prepareTopLayerDialog(dialog,dismiss);dialog.showModal();choose.focus();
  return {dialog,setMode(next){mode=next;update();},cancel:dismiss};
}
