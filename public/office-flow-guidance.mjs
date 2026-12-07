const poses = Object.freeze({home:'point',dm:'listen',staffmor:'listen',assets:'point'});

export function createStaffmorFlowGuidance({h,art='/office/art/'}) {
  if(typeof h!=='function')throw new TypeError('h is required');
  function guide({surface,id,title,copy,action=null,details=null,detailLabel='More help',graphicAlreadyVisible=false,show=false}) {
    if(show!==true||!Object.hasOwn(poses,surface)||!id||typeof copy!=='string'||!copy.trim())return null;
    return h('section',{class:'office-flow-guide','data-flow':surface,id,'aria-labelledby':title?id+'-title':null,'aria-describedby':id+'-copy'},
      !graphicAlreadyVisible?h('img',{class:'office-flow-guide-art',src:art+'staffmor-'+poses[surface]+'.webp',alt:'',width:48,height:72,decoding:'async'}):null,
      h('div',{class:'office-flow-guide-body'},
        title?h('h3',{id:id+'-title',class:'office-flow-guide-title'},title):null,
        h('p',{id:id+'-copy',class:'office-flow-guide-copy'},copy),
        action?h('div',{class:'office-flow-guide-action'},action):null,
        details?h('details',{class:'office-flow-guide-details'},h('summary',null,detailLabel),h('div',{class:'office-flow-guide-detail-body'},details)):null));
  }
  return {guide};
}
