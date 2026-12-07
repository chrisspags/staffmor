import {createStaffmorReactions} from './staffmor-reactions.mjs';
const poses=Object.freeze({info:'ready',progress:'ready',concern:'concern',success:'success'});
export function createStaffmorFeedback({h,button,art='/office/art/',reactionArt='/office/reaction-art/',avatar='/office/staffmor-avatar.png'}) {
  const reactionPortrait=createStaffmorReactions({h,art:reactionArt});
  function character(kind,onGuide,key,reaction) {
    const portrait=reaction ? reactionPortrait(reaction) : h('span',{class:'staffmor-feedback-portrait','data-pose':poses[kind],'aria-hidden':'true'},
      h('img',{src:art+'staffmor-'+poses[kind]+'.webp',alt:'',decoding:'async'}));
    if(!portrait)return null;
    return typeof onGuide==='function'
      ?button(portrait,onGuide,{class:'staffmor-feedback-guide','aria-label':'Open Staffmor chat',title:'Open Staffmor chat','data-focus':'staffmor-guide:'+key})
      :h('span',{class:'staffmor-feedback-character'},portrait);
  }
  function notice({key='notice',kind='info',message,detail,actions=[],onGuide,onDismiss,variant='persistent',state,className='',live=true,reaction}) {
    if(!message)return null;
    if(!Object.hasOwn(poses,kind))kind='info';
    const controls=actions.filter(a=>a&&a.label&&typeof a.onClick==='function').map((a,i)=>
      button(a.label,a.onClick,{class:'btn quiet staffmor-feedback-action',disabled:a.disabled===true,
        'data-focus':'staffmor-feedback:'+key+':'+(a.key||i),...(a.ariaLabel?{'aria-label':a.ariaLabel}:{})}));
    return h('div',{class:'staffmor-feedback '+(variant==='toast'?'staffmor-feedback-toast ':'')+className,
      'data-kind':kind,'data-feedback-key':key,...(state?{'data-catchup-state':state}:{}),
      ...(live?{role:'status','aria-live':'polite','aria-atomic':'true'}:{})},
      character(kind,onGuide,key,reaction),
      h('div',{class:'staffmor-feedback-content'},
        h('p',{class:'staffmor-feedback-message'},message),
        detail?h('p',{class:'staffmor-feedback-detail'},detail):null,
        controls.length?h('div',{class:'staffmor-feedback-actions'},controls):null),
      typeof onDismiss==='function'?button('×',onDismiss,{class:'staffmor-feedback-dismiss',
        'aria-label':'Dismiss notice','data-focus':'staffmor-feedback-dismiss:'+key}):null);
  }
  function guideOpener(onOpen) {
    if(typeof onOpen!=='function')return null;
    return button([h('img',{src:avatar,alt:'',width:24,height:24}),h('span',{},'Staffmor!')],onOpen,
      {class:'staffmor-guide-opener','aria-label':'Open Staffmor chat','data-focus':'staffmor-guide:header'});
  }
  return {notice,guideOpener};
}
export const staffmorFeedbackPoses=poses;
