export function createStaffmorCornerDM({h,avatar='/office/art/staffmor-avatar.png'}={}) {
  if(typeof h!=='function')throw new TypeError('h is required');
  function shell({id='staffmor-corner',feed,composerHost,onMinimize,presence=null,onFocusIn=null,onPointerDown=null,onKeyDown=null,hidden=false}={}) {
    if(!feed||!composerHost||typeof onMinimize!=='function')return null;
    return h('aside',{
      id,class:'office-assistant-conversation office-corner-dm',
      'data-live':'staffmor-corner','aria-labelledby':id+'-title',
      ...(hidden?{hidden:''}:{}),
      ...(typeof onFocusIn==='function'?{onfocusin:onFocusIn}:{}),
      ...(typeof onPointerDown==='function'?{onpointerdown:onPointerDown}:{}),
      ...(typeof onKeyDown==='function'?{onkeydown:onKeyDown}:{})
    },
      h('header',{class:'office-corner-dm-head','data-live':'staffmor-corner-head'},
        h('img',{class:'office-corner-dm-avatar office-staffmor-invoke-art',src:avatar,alt:'',width:28,height:28,decoding:'async'}),
        h('div',{class:'office-corner-dm-title'},h('h2',{id:id+'-title'},'Staffmor'),
          presence?h('p',{class:'office-corner-dm-presence'},presence):null),
        h('button',{type:'button',class:'office-corner-dm-minimize',onclick:onMinimize,'aria-label':'Minimize Staffmor chat',title:'Minimize Staffmor chat'},h('span',{'aria-hidden':'true'},'−'))),
      feed,composerHost);
  }
  function summaryChoice({onSummarize,disabled=false,unavailable=false}={}) {
    if(typeof onSummarize!=='function')return null;
    return h('div',{class:'office-corner-dm-choice','data-summary-opt-in':'choice'},
      h('p',{},'Do you want Staffmor to summarize what you missed?'),
      h('button',{type:'button',class:'btn quiet',onclick:onSummarize,disabled:disabled||unavailable,'data-summary-opt-in':'true'},'Summarize what I missed'),
      unavailable?h('p',{},'Summarizing is not available in this office yet.'):null);
  }
  function attachment({id,name,kind,state,preview=null,progress=null,error=null,onCancel=null,onRemove=null,onRetry=null}={}) {
    if(typeof id!=='string'||!id||typeof name!=='string'||!name)return null;
    const labels={selected:'Selected on this device',uploading:'Uploading',ready:'Ready to send',pending:'Sending',attached:'Attached',failed:'Could not attach',expired:'Attachment expired',unavailable:'Not supported in this office'};
    if(!Object.hasOwn(labels,state))return null;
    const measured=state==='uploading'&&Number.isFinite(progress)&&progress>=0&&progress<=100?progress:null;
    const actions=[];
    if(state==='uploading'&&typeof onCancel==='function')actions.push(h('button',{type:'button',onclick:()=>onCancel(id)},'Cancel'));
    if(['selected','ready','failed','expired','unavailable'].includes(state)&&typeof onRemove==='function')actions.push(h('button',{type:'button',onclick:()=>onRemove(id),'aria-label':'Remove '+name},'Remove'));
    if(state==='failed'&&typeof onRetry==='function')actions.push(h('button',{type:'button',onclick:()=>onRetry(id)},'Retry'));
    const unavailable=['expired','unavailable'].includes(state);
    return h('figure',{class:'office-corner-media','data-attachment-id':id,'data-state':state},
      h('div',{class:'office-corner-media-preview'},!unavailable&&preview?preview:h('span',{},kind==='video'?'Video':kind==='document'?'File':'Image')),
      h('figcaption',{},h('span',{class:'office-corner-media-name'},name),
        h('span',{class:'office-corner-media-state'},labels[state]+(measured!==null?' · '+Math.round(measured)+'%':'')+(state==='failed'&&error?' — '+error:'')+(state==='expired'?' · choose it again':'')),
        measured!==null?h('progress',{max:100,value:measured,'aria-label':'Uploading '+name}):null),
      actions.length?h('div',{class:'office-corner-media-actions'},actions):null);
  }
  function pickerActions({capabilities={},onLibrary=null,onCamera=null,onFiles=null}={}) {
    const supported=capabilities.image===true||capabilities.video===true;
    if(!supported)return null;
    const rows=[];
    const media=capabilities.image===true&&capabilities.video===true?'Photos and videos':capabilities.video===true?'Videos':'Photos';
    const camera=capabilities.image===true&&capabilities.video===true?'Take photo or video':capabilities.video===true?'Take video':'Take photo';
    if(typeof onLibrary==='function')rows.push(h('button',{type:'button',class:'btn quiet',onclick:onLibrary},media));
    if(capabilities.camera===true&&typeof onCamera==='function')rows.push(h('button',{type:'button',class:'btn quiet',onclick:onCamera},camera));
    if(typeof onFiles==='function')rows.push(h('button',{type:'button',class:'btn quiet',onclick:onFiles},'Choose files'));
    return rows.length?h('div',{class:'office-corner-picker-actions'},rows):null;
  }
  return {shell,summaryChoice,attachment,pickerActions};
}
