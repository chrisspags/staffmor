import { createInstallControlGlyph } from './install-control-glyphs.mjs';
import { prepareTopLayerDialog, closeTopLayer } from './dialog-polish.mjs';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const add=(p,...children)=>{children.filter(Boolean).forEach(c=>p.append(c));return p;};
const art=(src,size=48)=>{const i=el('img','pwa-mascot');i.src=src;i.alt='';i.width=size;i.height=size;return i;};
function button(label,fn,secondary=false){const b=el('button',secondary?'pwa-button pwa-secondary':'pwa-button',label);b.type='button';b.disabled=typeof fn!=='function';if(fn)b.addEventListener('click',fn);return b;}
const asset=m=>m.artBase||'/art/';
function detail(label,text){if(!text)return null;const d=el('details','pwa-details');return add(d,el('summary','',label),el('p','',text));}
export function createInstallEntry(model,actions={}){
  if(['installed','dismissed'].includes(model.install)||model.installResult==='dismissed')return null;
  if(model.installResult==='accepted'){const status=el('p','pwa-install-progress','Installing Staffmor…');status.setAttribute('role','status');return status;}
  const open=model.install==='prompt'?actions.install:()=>showInstallDialog(model,actions);
  const b=button('Install Staffmor',open,true);b.id='install-action';b.classList.add('pwa-install-entry');return b;
}
export function createInstallDialog(m,a={}){
  if(['installed','dismissed'].includes(m.install))return null;
  const d=el('dialog','pwa-dialog');d.setAttribute('aria-labelledby','pwa-install-title');
  const dismiss=()=>closeTopLayer(d,()=>{try{if(d.open)d.close();}catch{}if(d.dataset.pwaRemoveOnClose==='1')d.remove();});
  prepareTopLayerDialog(d,dismiss);
  const close=button('Close',dismiss,true);close.classList.add('pwa-close');close.setAttribute('aria-label','Close installation guide');
  let title='Keep Staffmor close.',intro='Open your office from an app icon.',steps=[],primary;
  if(m.install==='prompt'){title='Install Staffmor.';intro='The same office, with its own app icon.';primary=button('Install Staffmor',a.install);}
  else if(m.platform==='mac-safari'){title='Add Staffmor to your Dock.';intro='In Safari on your Mac:';steps=['Open File → Add to Dock, or Share → Add to Dock.','Choose Add. Open Staffmor from the Dock.'];}
  else if(m.install==='ios'){title='Add Staffmor to your Home Screen.';intro='On your iPhone or iPad:';steps=['Open the page menu, then Share. Or tap Share if it is already visible.','Choose Add to Home Screen.','Turn on Open as Web App if shown, then tap Add.'];}
  else if(m.install==='menu'){title='Install from your browser menu.';intro='Open the browser’s menu.';steps=[m.menuInstruction||'Choose Install Staffmor or Add to Home Screen, if shown.','Follow the browser’s confirmation.'];}
  else{title='Keep using Staffmor here.';intro='Your browser can keep this office open. Bookmark this page to return easily.';}
  const header=el('div','pwa-dialog-heading');add(header,art(asset(m)+'staffmor-avatar.png',64),el('div','pwa-dialog-copy'));
  const text=header.lastChild;const h=el('h2','',title);h.id='pwa-install-title';add(text,h,el('p','',intro));
  add(d,close,header);
  if(Array.isArray(m.steps))steps=m.steps;
  if(steps.length){
    const list=el('ol','pwa-steps');
    steps.forEach(step=>{
      const li=el('li',''),body=el('div','pwa-step-body');
      const text=typeof step==='string'?step:step.text;
      add(body,typeof step==='object'?createInstallControlGlyph(step.control):null,el('span','pwa-step-words',text));
      add(li,body);list.append(li);
    });
    d.append(list);
  }
  if(m.alternative&&typeof m.alternative.text==='string'){
    const alternative=el('p','pwa-install-alternative');
    add(alternative,createInstallControlGlyph(m.alternative.control),el('span','pwa-step-words',m.alternative.text));
    d.append(alternative);
  }
  if(m.install==='ios')d.append(detail('Can’t see Add to Home Screen?','Scroll through Share actions. Use Edit Actions to add it if available.'));
  if(m.platform==='mac-safari')d.append(el('p','pwa-continuity','Safari and the Dock app open the same office on your computer. Unsent drafts stay in the window where you wrote them.'));
  if(m.install==='unsupported')d.append(detail('Want an app icon?','Open this same office in a supported installation browser, such as Chrome or Edge on your computer.'));
  const footer=el('div','pwa-dialog-actions');add(footer,primary,button(primary?'Keep using the browser':'Back to my office',dismiss,!!primary));d.append(footer);
  d.addEventListener('close',()=>{a.closed?.();});return d;
}
export function showInstallDialog(m,a={}){
  if(['installed','dismissed'].includes(m.install))return null;
  const previous=document.activeElement,d=createInstallDialog(m,a);d.dataset.pwaRemoveOnClose='1';document.body.append(d);
  d.addEventListener('close',()=>{if(!d.dataset.mwgClosing)d.remove();if(previous?.isConnected)previous.focus();},{once:true});d.showModal();d.querySelector('.pwa-close').focus();return d;
}
const draftNote=m=>m.draftSaved===true?'Your unsent draft is saved on this device.':'Your answer hasn’t been sent. Keep this page open to keep your draft.';
export function createRecoveryNotice(m,a={}){
  let title,copy,action,label,tone='neutral';
  switch(m.connection){
    case 'unpaired':title='Bring this phone into your office.';copy='Open Staffmor on your computer. Use its device pairing code to connect this phone to your office.';label='Connect to my office';action=a.reconnect;break;
    case 'reconnecting':title='Reconnecting to your office…';copy='You can keep reading and editing here.';tone='pending';break;
    case 'offline':title='You’re offline.';copy=draftNote(m);label='Try again';action=a.retry;break;
    case 'desktop-offline':title='Your computer needs to be online.';copy='Open Staffmor on your computer, then try again.'+(m.lastSeenLabel?' Last connected '+m.lastSeenLabel+'.':'');label='Try again';action=a.retry;break;
    case 'runtime-stopped':title='Staffmor isn’t running.';copy='Open '+(m.folderName||'your workspace folder')+' on your computer and double-click Start Staffmor. We’ll reconnect when it opens.';label='Try again';action=a.retry;break;
    case 'session-expired':title='Reconnect to your office.';copy='Get a new device pairing code from Staffmor on your computer to reconnect securely.';label='Reconnect';action=a.reconnect;break;
    case 'origin-conflict':title='Your office couldn’t reopen.';copy='Its address is in use. Staffmor needs to reopen the same office before you continue.';label='Check connection';action=a.diagnose;break;
  }
  if(!title){
    if(m.answer==='sending'){title='Sending your answer…';copy='Keep the answer open until delivery is confirmed.';tone='pending';}
    else if(m.answer==='sent-to-office'){title='Waiting for your computer.';copy='Your answer reached the office connection. It hasn’t been applied to the task yet.';tone='pending';}
    else if(m.answer==='applied-on-desktop'){title='Answer delivered.';copy='Your computer added it to the task.';tone='success';}
    else if(m.answer==='failed'){title='Your answer wasn’t delivered.';copy=draftNote(m);label='Try again';action=a.retryAnswer;}
    else if(m.updateReady){title='A Staffmor update is ready.';copy=m.draftSafe===true?'Refresh the app to use the update.':'Finish or save your draft before refreshing.';label=m.draftSafe===true?'Update now':null;action=a.update;}
    else return null;
  }
  const n=el('section','pwa-notice pwa-'+tone);n.dataset.pwaState=m.connection||m.answer||'update';
  const main=el('div','pwa-notice-main'),words=el('div','pwa-notice-words');
  const live=el('div','pwa-notice-status');live.setAttribute('role','status');live.setAttribute('aria-live','polite');add(live,el('h2','',title),el('p','',copy));add(words,live);
  if(m.draftSaved===true&&['desktop-offline','session-expired','reconnecting','runtime-stopped','origin-conflict'].includes(m.connection))words.append(el('p','pwa-draft-note','Your unsent draft is saved on this device.'));
  if(m.diagnostics)words.append(detail('Connection details',m.diagnostics));
  add(main,art(asset(m)+'staffmor-avatar.png'),words);add(n,main,label?button(label,action,true):null);return n;
}
