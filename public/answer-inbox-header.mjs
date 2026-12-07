export function createAnswerInboxHeader({h,button,avatar='/office/art/staffmor-avatar.png'}) {
  return function answerInboxHeader({onRefresh,refreshing=false,onClear,clearing=false,onGuide,
    headingId='answer-inbox-title'}={}) {
    const guide=typeof onGuide==='function'?button([
      h('img',{src:avatar,alt:'',width:24,height:24,decoding:'async'}),h('span',{},'Guide')
    ],onGuide,{class:'staffmor-guide-opener answer-inbox-guide',
      'aria-label':'Open Staffmor guide',title:'Open Staffmor guide','data-focus':'staffmor-guide:header'}):null;
    const actions=[
      typeof onRefresh==='function'?button('Refresh',onRefresh,{class:'btn quiet answer-inbox-action',
        disabled:refreshing===true,'aria-busy':String(refreshing===true),'data-focus':'inbox:refresh'}):null,
      typeof onClear==='function'?button(clearing?'Clearing…':'Clear seen requests',onClear,
        {class:'btn quiet answer-inbox-action',disabled:clearing===true,
          'aria-busy':String(clearing===true),'data-focus':'inbox:clear'}):null
    ].filter(Boolean);
    return h('header',{class:'page-head answer-inbox-head','data-inbox-header':''},
      h('h1',{id:headingId},'Answer inbox'),guide,
      actions.length?h('div',{class:'answer-inbox-utilities',role:'group','aria-label':'Inbox actions'},actions):null);
  };
}
