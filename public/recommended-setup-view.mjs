export function renderRecommendedSetup({h,recommendation,basis,providerNodes=[],followingRecommended,canChangeDefault=false,pending=false,onFollowRecommended,onChooseCustom,requestedNode=null,effectiveNode=null,unsupportedNode=null,customNode=null,error='',registryDetailNode=null,preferenceControlsNode=null,footerNode=null,headingLevel=1}){
 const label='Staffmor’s recommended setup';
 const button=(text,callback,pressed)=>h('button',{type:'button',class:'btn rs-choice',disabled:pending||!canChangeDefault||typeof callback!=='function','aria-pressed':typeof pressed==='boolean'?String(pressed):null,onclick:typeof callback==='function'?callback:undefined},text);
 return h('section',{class:'recommended-setup','aria-labelledby':'recommended-setup-heading','aria-busy':String(!!pending)},
  h('header',{class:'rs-heading'},h(headingLevel===2?'h2':'h1',{id:'recommended-setup-heading'},label),h('p',{},basis||'A recommendation focused on response quality and token use.')),
  h('p',{class:'rs-plain'},'Choose whether to follow the recommendation or keep your own setup.'),
  providerNodes.length?h('div',{class:'rs-provider-grid'},providerNodes):h('p',{class:'rs-state',role:'status'},'The current recommendation has not been verified.'),
  recommendation?h('p',{class:'rs-recommendation-note'},recommendation):null,
  preferenceControlsNode || h('div',{class:'rs-choices',role:'group','aria-label':'Default model preference'},button('Follow recommended',onFollowRecommended,followingRecommended),button('Use my custom setup',onChooseCustom,typeof followingRecommended==='boolean'?!followingRecommended:undefined)),
  !canChangeDefault?h('p',{class:'rs-state',role:'status'},preferenceControlsNode ? 'Preferences can be saved here. Native application and model readback are not connected; current agents are not switched.' : 'Supported settings have not been verified. Your current setup is kept.'):null,
  pending?h('p',{class:'rs-state',role:'status'},'Checking your choice… Your current effective setup stays visible below.'):null,
  customNode?h('section',{class:'rs-custom','aria-label':'Your custom setup'},customNode):null,
  h('section',{class:'rs-readback','aria-label':'Requested and effective model setup'},
   h('div',{},h('h2',{},'Requested'),requestedNode||h('p',{},'Not yet verified')),
   h('div',{},h('h2',{},'Effective'),effectiveNode||h('p',{},'Not yet verified'))),
  unsupportedNode?h('div',{class:'rs-unsupported',role:'status'},unsupportedNode):null,
  error?h('p',{class:'rs-error',role:'alert'},error):null,
  h('p',{class:'rs-plain rs-override-note'},'A saved custom choice stays pinned. Reconnect keeps your choice; an unsupported model or effort must be resolved explicitly.'),
  registryDetailNode?h('details',{class:'rs-registry'},h('summary',{},'Recommendation details'),registryDetailNode):null,
  footerNode);
}
export function recommendedProvider({h,name,modelLabel,effortLabel,nativeId,availabilityNode=null,headingLevel=2}){
 return h('article',{class:'rs-provider'},h(headingLevel===3?'h3':'h2',{},name),h('p',{class:'rs-model'},modelLabel),h('p',{class:'rs-effort'},effortLabel),availabilityNode||h('p',{class:'rs-state'},'Availability on your connected app is not yet verified.'),nativeId?h('details',{class:'rs-native-id'},h('summary',{},'Native identifier'),h('code',{},nativeId)):null);
}
