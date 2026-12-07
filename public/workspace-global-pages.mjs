export function createGlobalPages({h,button}) {
  const titles={devices:['Devices','Your paired Staffmor apps.'],priorities:['Priorities','The three priorities guiding your team.'],settings:['Settings','Your office and this app.'],lock:['Lock','Step away while your team keeps working.']};
  function page(kind,content) {
    const [title,description]=titles[kind];
    return h('section',{class:'workspace-global-page','data-global-page':kind,'aria-labelledby':'global-page-title'},
      h('header',{},h('h1',{id:'global-page-title',tabindex:-1},title),h('p',{},description)),content);
  }
  function settings(groups) {
    return page('settings',groups.map(({title,content})=>h('section',{class:'workspace-settings-group'},h('h2',{},title),content)));
  }
  function lock(model={},actions={}) {
    const current=model.target?.isCurrentMachine===true;
    const supported=current&&model.supported===true;
    const state=model.state||'unknown';
    const idle=['idle','back','failed'].includes(state);
    const status={idle:'Ready to lock and keep working.',back:'You’re back.',starting:'Starting the screen guard…',covering:'Screen guard active.',away:'Screen guard active.',uncertain:'The screen guard’s status could not be confirmed.', 'cover-lost':'The screen guard closed.',failed:'The screen guard could not start.'}[state]||'Lock status could not be checked.';
    const unavailable=!current&&model.target?.name?'Open Staffmor on '+model.target.name+' to lock that computer.':model.reason||'Staffmor Lock requires the native app on this computer.';
    return page('lock',h('section',{class:'workspace-lock-card','data-lock-state':supported?state:'unavailable'},
      h('h2',{},'Lock and keep working'),
      model.target?.name?h('p',{class:'workspace-lock-target'},'Computer: '+model.target.name):null,
      h('p',{role:'status'},supported?status:unavailable),
      supported?h('p',{},'Staffmor covers your screens while the team keeps working. Touch ID or your Mac password unlocks.'):null,
      model.problem?h('p',{class:'notice error',role:'alert'},model.problem):null,
      h('div',{class:'workspace-lock-actions'},
        supported&&idle&&typeof actions.start==='function'?button('Lock and keep working',actions.start,{class:'btn primary'}):null,
        supported&&state==='cover-lost'&&typeof actions.back==='function'?button('I’m back',actions.back,{class:'btn primary'}):null,
        typeof actions.check==='function'?button('Check status',actions.check,{class:'btn quiet'}):null)));
  }
  return {page,settings,lock};
}
