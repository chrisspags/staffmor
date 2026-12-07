export function createDialogScrollLock({document:doc=globalThis.document,window:win=globalThis.window}={}) {
 let saved=null;
 const fields=['position','top','left','right','width','overflow','padding-right'];
 const capture=(el,keys)=>keys.map(k=>[k,el.style.getPropertyValue(k),el.style.getPropertyPriority(k)]);
 const restore=(el,values)=>{for(const [k,v,p]of values){if(v)el.style.setProperty(k,v,p);else el.style.removeProperty(k);}};
 return {
  lock(root){if(saved||!root?.isConnected||!doc?.body)return;const body=doc.body,html=doc.documentElement;
   const nodes=[...doc.querySelectorAll('.office-reading-body,.office-reading-pane,.owner-dm-body,.owner-main-columns,.owner-list,.ctp-body')].filter(el=>!root.contains(el));
   saved={href:win.location.href,x:win.scrollX,y:win.scrollY,body:capture(body,fields),html:capture(html,['overflow','scroll-behavior']),nodes:nodes.map(el=>({el,top:el.scrollTop,left:el.scrollLeft,style:capture(el,['overflow','overscroll-behavior'])}))};
   html.style.setProperty('overflow','hidden');body.style.setProperty('position','fixed');body.style.setProperty('top',-saved.y+'px');body.style.setProperty('left',-saved.x+'px');body.style.setProperty('right','0');body.style.setProperty('width','100%');body.style.setProperty('overflow','hidden');
   for(const n of saved.nodes){n.el.style.setProperty('overflow','hidden');n.el.style.setProperty('overscroll-behavior','none');}
  },
  release(){if(!saved)return;const s=saved;saved=null;restore(doc.body,s.body);restore(doc.documentElement,s.html);for(const n of s.nodes){restore(n.el,n.style);if(n.el.isConnected&&win.location.href===s.href){n.el.scrollTop=n.top;n.el.scrollLeft=n.left;}}
   if(win.location.href===s.href){doc.documentElement.style.setProperty('scroll-behavior','auto');win.scrollTo(s.x,s.y);restore(doc.documentElement,s.html);}
  },get locked(){return Boolean(saved)}
 };
}
