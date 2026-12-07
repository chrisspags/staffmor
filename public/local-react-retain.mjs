const path=(node,root)=>{const out=[];for(let p=node;p;p=p.parentElement){out.unshift(p);if(p===root)return out;}return null;};
const compatible=(a,b)=>a.tagName===b.tagName&&(!a.id||a.id===b.id);
function attributes(old,fresh){
 for(const a of [...old.attributes])if(a.name!=='style'&&!fresh.hasAttribute(a.name))old.removeAttribute(a.name);
 for(const a of [...fresh.attributes])if(a.name!=='style'&&old.getAttribute(a.name)!==a.value)old.setAttribute(a.name,a.value);
 const bound=old.__onBound||(old.__onBound=new Set(Object.keys(old.__on||{})));
 const on=fresh.__on||{};for(const type of Object.keys(on))if(!bound.has(type)){bound.add(type);old.addEventListener(type,e=>old.__on?.[type]?.(e));}old.__on=on;
}
export function retainNativeSharedView(oldRoot,freshRoot,anchors){
 if(!oldRoot||!freshRoot||!anchors.length)return false;
 const map=new Map(),leaves=new Set();
 for(const [old,fresh] of anchors){const before=path(old,oldRoot),after=path(fresh,freshRoot);if(!before||!after||before.length!==after.length||before.some((x,i)=>!compatible(x,after[i])))return false;for(let i=0;i<before.length;i++){if(map.has(after[i])&&map.get(after[i])!==before[i])return false;map.set(after[i],before[i]);}leaves.add(fresh);}
 function merge(old,fresh){
  if(leaves.has(fresh)&&old.id==='native-react-workspace')return;
  attributes(old,fresh);
  if(leaves.has(fresh)){
   if(['TEXTAREA','SELECT'].includes(old.tagName)&&old.value!==fresh.value)old.value=fresh.value;
   return;
  }
  const kept=[...fresh.childNodes].filter(x=>map.has(x)).map(x=>map.get(x));
  for(const node of [...old.childNodes])if(!kept.includes(node))node.remove();
  let previous=null;
  for(const node of [...fresh.childNodes]){
   if(map.has(node)){const live=map.get(node);merge(live,node);previous=live;}
   else {const next=previous?previous.nextSibling:old.firstChild;old.insertBefore(node,next);previous=node;}
  }
 }
 merge(oldRoot,freshRoot);return true;
}

const presentationKey=n=>n.nodeType===1?(n.id||n.getAttribute('data-disclosure')||n.tagName+':'+(n.classList[0]||'')):null;
export function patchNativePresentationChildren(parent,next){
 const old=[...parent.childNodes],used=new Set();let cursor=parent.firstChild;
 for(const fresh of next){
  const key=presentationKey(fresh);let live=old.find(n=>!used.has(n)&&key&&presentationKey(n)===key&&n.nodeName===fresh.nodeName);
  if(!live&&cursor&&!used.has(cursor)&&cursor.nodeName===fresh.nodeName&&!presentationKey(cursor)&&!key)live=cursor;
  if(live){used.add(live);patchNativePresentation(live,fresh);if(live!==cursor)parent.insertBefore(live,cursor);}
  else{live=fresh;parent.insertBefore(live,cursor);}
  cursor=live.nextSibling;
 }
 for(const node of old)if(!used.has(node)&&node.parentNode===parent)node.remove();
}
function patchNativePresentation(live,fresh){
 if(live===fresh)return;
 if(live.nodeType!==1){if(live.nodeValue!==fresh.nodeValue)live.nodeValue=fresh.nodeValue;return;}
 const open=live.tagName==='DETAILS'?live.open:null;
 attributes(live,fresh);
 if(['INPUT','TEXTAREA','SELECT'].includes(live.tagName)&&live.ownerDocument.activeElement===live)return;
 patchNativePresentationChildren(live,[...fresh.childNodes]);
 if(open!==null)live.open=open;
}
