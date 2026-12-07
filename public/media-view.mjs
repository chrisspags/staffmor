import {checkedFileInfo} from './file-contract.mjs';

export function fileTable(text,delimiter){
 const records=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(quoted||cell==='')quoted=!quoted;else cell+=c;}
  else if(!quoted&&c===delimiter){row.push(cell);cell='';}
  else if(!quoted&&(c==='\n'||c==='\r')){row.push(cell);records.push(row);row=[];cell='';if(c==='\r'&&text[i+1]==='\n')i++;}
  else cell+=c;
 }
 if(cell!==''||row.length){row.push(cell);records.push(row);}
 const headers=records.shift()||[];if(headers.length)headers[0]=headers[0].replace(/^\uFEFF/,'');
 return {headers,rows:records,columns:records.reduce((n,r)=>Math.max(n,r.length),headers.length)};
}
const fileSize=n=>n<1024?n+' B':n<1048576?Math.round(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
const FILE_BADGES={SHORTCUT:'SHRT',PAGES:'PGS',NUMBERS:'NUM',KEYNOTE:'KEY',MARKDOWN:'MD',JSONL:'JSON',PKPASS:'PASS'};
const FILE_LABELS={SHORTCUT:'Apple Shortcut',PDF:'PDF',ZIP:'ZIP archive',CSV:'CSV',TSV:'TSV',DOCX:'Word doc',DOC:'Word doc',XLSX:'Spreadsheet',XLS:'Spreadsheet',PPTX:'Slides',PPT:'Slides',PAGES:'Pages',NUMBERS:'Numbers',KEY:'Keynote',ICS:'Calendar',VCF:'Contact',EPUB:'Book',JSON:'JSON',HTML:'HTML',HTM:'HTML',SVG:'SVG',MP3:'Audio',M4A:'Audio',WAV:'Audio'};
const fileExt=name=>{const m=/\.([A-Za-z0-9]{1,12})$/.exec(String(name||''));return m?m[1].toUpperCase():'';};
const fileBadge=ext=>FILE_BADGES[ext]||(ext&&ext.length<=4?ext:ext?ext.slice(0,4):'FILE');
const downloadHref=url=>url+(url.includes('?')?'&':'?')+'download=1';

export function createMediaView({h,fit=()=>{}}) {
  const originalURL=a=>a.url;
  const renderDownloadCard=(a,fileKey)=>{
    const ext=fileExt(a.name),label=fileBadge(ext),kindLabel=FILE_LABELS[ext];
    const size=fileSize(a.size||0),metaText=kindLabel?kindLabel+' · '+size:size;
    const dlUrl=downloadHref(a.url);
    const meta=h('div',{class:'file-card-meta'},metaText);
    const name=h('div',{class:'file-card-name',title:a.name},a.name);
    const cta=h('a',{class:'file-card-open file-card-download-primary file-card-link',href:dlUrl,download:a.name,rel:'noopener','aria-label':'Download '+a.name},'Download');
    const actions=h('div',{class:'file-card-actions'},cta);
    const header=h('div',{class:'file-card-header'},h('div',{class:'file-card-tile','aria-hidden':'true'},label),h('div',{class:'file-card-description'},name,meta),actions);
    return h('div',{'data-media-slot':fileKey},h('article',{class:'office-file-attachment','data-media-player':fileKey},header));
  };
  return {
    capture(root=document) {return [...root.querySelectorAll('[data-media-player]')];},
    release(root=document) {
      for(const player of root?.querySelectorAll('[data-media-player]')||[]){const video=player.querySelector('video');video?.pause();video?.removeAttribute('src');video?.load();}
    },
    restore(players,root=document) {
      const holders=new Map([...root.querySelectorAll('[data-media-slot]')].map(el=>[el.dataset.mediaSlot,el]));
      for(const player of players){const slot=holders.get(player.dataset.mediaPlayer);
        if(slot){const existing=slot.querySelector('[data-media-player]');if(existing)existing.replaceWith(player);else slot.replaceChildren(player);holders.delete(player.dataset.mediaPlayer);}
        else {const video=player.querySelector('video');video?.pause();video?.removeAttribute('src');video?.load();}
      }
    },
    attachment(a,{key,staged=false}={}) {
      if(!a?.url)return null;
      const file=checkedFileInfo(a);
      if(file?.kind==='document'){
        const fileKey=key+'|text|'+file.agentReadable+'|'+(file.textSHA256||'')+'|'+(file.textSize||0);
        if(!file.agentReadable)return renderDownloadCard(a,fileKey);
        const ext=fileExt(a.name),tabular=ext==='CSV'||ext==='TSV';
        const label=fileBadge(ext);
        const size=fileSize(a.size),meta=h('div',{class:'file-card-meta'},size);
        const name=h('div',{class:'file-card-name',title:a.name},a.name);
        const download=h('a',{class:'file-card-download',href:downloadHref(a.url),download:a.name,rel:'noopener',title:'Download '+a.name,'aria-label':'Download '+a.name},'↓');
        const actions=h('div',{class:'file-card-actions'});
        const header=h('div',{class:'file-card-header'},h('div',{class:'file-card-tile','aria-hidden':'true'},label),h('div',{class:'file-card-description'},name,meta),actions);
        const box=h('article',{class:'office-file-attachment','data-media-player':fileKey},header);
        let request=null,table=null,opened=false;
        const preview=h('div',{class:'file-text-preview',hidden:true}),status=h('p',{class:'file-card-status',role:'status',hidden:true});
        const load=()=>request||(request=(async()=>{
          const res=await fetch(a.url+(a.url.includes('?')?'&':'?')+'variant=text',{credentials:'same-origin'});
          if(!res.ok)throw new Error('Text unavailable');
          const data=new Uint8Array(await res.arrayBuffer());
          if(data.length!==file.textSize||[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(x=>x.toString(16).padStart(2,'0')).join('')!==file.textSHA256)throw new Error('Text checksum changed');
          const text=new TextDecoder('utf-8',{fatal:true}).decode(data);
          table=tabular?fileTable(text,ext==='TSV'?'\t':','):{headers:['Text'],rows:text.split(/\r\n|\r|\n/).map(line=>[line]),columns:1};
          if(tabular)meta.textContent=(file.truncated?'At least ':'')+table.rows.length+' rows · '+table.columns+' columns · '+size;
          fit();return table;
        })().catch(e=>{request=null;throw e;}));
        const open=h('button',{type:'button',class:'file-card-open','aria-expanded':'false',onclick:async()=>{
          if(opened){opened=false;preview.hidden=true;status.hidden=true;open.textContent='Open';open.setAttribute('aria-expanded','false');fit();return;}
          open.disabled=true;status.hidden=false;status.textContent='Opening…';
          try{
            const t=await load(),shown=t.rows.slice(0,20),columns=Math.min(t.columns,100);
            const grid=h('table',{},h('thead',{},h('tr',{},...Array.from({length:columns},(_,i)=>h('th',{scope:'col'},t.headers[i]||'Column '+(i+1))))),h('tbody',{},...shown.map(row=>h('tr',{},...Array.from({length:columns},(_,i)=>h('td',{},row[i]||''))))));
            preview.replaceChildren(h('div',{class:'file-card-table-scroll',tabindex:'0','aria-label':'Preview of '+a.name},grid),h('p',{class:'file-card-foot'},'Showing '+shown.length+' of '+t.rows.length+(tabular?' rows':' lines')+(file.truncated?' in the text preview · file preview truncated':'')+(t.columns>columns?' · first 100 columns shown':'')));
            opened=true;preview.hidden=false;status.hidden=true;open.textContent='Close';open.setAttribute('aria-expanded','true');
          }catch(e){status.textContent=e.message;status.hidden=false;}
          finally{open.disabled=false;fit();}
        }},'Open');
        actions.append(open,download);box.append(preview,status);
        if(tabular)load().catch(()=>{});
        return h('div',{'data-media-slot':fileKey},box);
      }
      const derived=a.preview&&a.preview.mime==='image/png',poster=derived?a.preview.url:a.url;
      if(!derived){
        if(a.mime&&!a.mime.startsWith('image/'))return renderDownloadCard(a,key+'|file');
        return h('a',{href:a.url,target:'_blank',rel:'noopener',title:a.name},h('img',{src:poster,alt:a.name,loading:'lazy',onload:fit}));
      }
      const video=a.kind==='video'||a.mime?.startsWith('video/');
      const label=video?'Video'+(Number.isFinite(a.metadata?.durationMs)?' · '+Math.ceil(a.metadata.durationMs/1000)+' s':''):'HEIC image';
      let slot;
      if(video&&!staged){
        const status=h('p',{class:'hint',role:'status'});
        const clip=h('video',{controls:true,playsinline:true,preload:'metadata',poster,src:originalURL(a),'aria-label':a.name,
          onerror:()=>{status.textContent='This browser could not play the original video. You can download it below.';fit();},
          onloadedmetadata:fit});
        slot=h('div',{'data-media-slot':key,class:'office-media-preview'},h('div',{'data-media-player':key},clip,status));
      }else slot=h('div',{'data-media-slot':key,class:'office-media-preview'},h('img',{src:poster,alt:a.name,loading:'lazy',onload:fit}));
      const mb=n=>(n/1e6).toFixed(n<1e7?1:0)+' MB',save=(x,text)=>h('a',{href:x.url+(x.url.includes('?')?'&':'?')+'download=1',download:x.name,'data-media-download':''},text);
      const download=!(video&&!staged)?h('a',{href:a.url,download:a.name,target:'_blank',rel:'noopener'},'Download original')
        :a.full?h('details',{class:'office-media-download'},h('summary',null,'Download'),h('div',null,save(a,'Phone ('+mb(a.size)+')'),h('a',{href:a.full.url,download:a.full.name,'data-media-download':''},'Full quality ('+mb(a.full.size)+')')))
        :save(a,'Download');
      return h('figure',{class:'office-message-media','data-original-sha':a.sha256},slot,
        h('figcaption',null,h('span',null,a.name+' · '+label),download));
    }
  };
}
