export function createWorkspaceSettings({h,button,presets}) {
  function section({title,description,content,key}) {
    return h('section',{class:'workspace-settings-section','data-settings-section':key||title},
      h('header',{class:'workspace-settings-section-head'},h('h2',{},title),
        description?h('p',{class:'workspace-settings-description'},description):null),
      h('div',{class:'workspace-settings-section-content'},content));
  }
  function row({label,description,control,key}) {
    return h('div',{class:'workspace-settings-row','data-settings-row':key||label},
      h('div',{class:'workspace-settings-row-label'},h('p',{},label),
        description?h('p',{class:'workspace-settings-description'},description):null),
      h('div',{class:'workspace-settings-row-control'},control));
  }
  function appearance(model={},mode={}) {
    const editable=model.known===true&&model.canEdit===true&&typeof model.onPreset==='function';
    const templates=h('fieldset',{class:'workspace-settings-templates'},
      h('legend',{},'Office color template'),
      h('div',{class:'workspace-settings-template-grid'},Object.entries(presets).map(([id,p])=>
        button(h('span',{class:'workspace-settings-template-content'},
          h('span',{class:'workspace-settings-swatches','aria-hidden':'true'},
            h('span',{'data-swatch':'frame',class:'workspace-settings-preview-rail'}),
            h('span',{class:'workspace-settings-preview-page'},
              h('span',{'data-swatch':'accent',class:'workspace-settings-preview-heading'}),
              h('span',{class:'workspace-settings-preview-line'}),
              h('span',{class:'workspace-settings-preview-line short'}),
              h('span',{'data-swatch':'highlight',class:'workspace-settings-preview-action'}))),
          h('span',{class:'workspace-settings-template-caption'},h('span',{},p.name),
            h('span',{class:'workspace-settings-template-check','aria-hidden':'true'},'✓'))),
        ()=>model.onPreset(id),{class:'workspace-settings-template',disabled:!editable,
          'aria-pressed':String(model.known===true&&model.value?.preset===id),
          'data-preset':id,'data-focus':'settings-preset:'+id}))),
      h('p',{class:'workspace-settings-description'},model.canEdit===true
        ?'Office colors apply to everyone. Your company logo stays the same.'
        :'Only the office owner can change office colors.'));
    const phase=model.phase||'idle';
    const message=model.message||(phase==='saving'?'Saving office colors…':
      phase==='saved'?'Office colors saved.':phase==='failed'?'Office colors couldn’t be saved.':
      model.known===false?'Office colors could not be checked.':'');
    const persistence=h('div',{class:'workspace-settings-save-state','data-save-state':phase},
      h('p',{role:'status','aria-live':'polite','aria-atomic':'true'},message),
      typeof model.onRetry==='function'?button('Try again',model.onRetry,
        {class:'btn quiet','data-focus':'settings-appearance-retry'}):null);
    const display=h('fieldset',{class:'workspace-settings-display'},h('legend',{},'Display mode'),
      h('div',{class:'workspace-settings-modes',role:'group','aria-label':'Display mode'},
        ['light','dark','system'].map(id=>button(id[0].toUpperCase()+id.slice(1),()=>mode.onChoose(id),
          {class:'workspace-settings-mode','aria-pressed':String(mode.value===id),
            disabled:typeof mode.onChoose!=='function','data-focus':'settings-mode:'+id}))),
      h('p',{class:'workspace-settings-description'},'Your choice on this device.'));
    return section({title:'Appearance',key:'appearance',description:'Office colors and your display preferences.',content:[
      h('div',{class:'workspace-settings-office-look'},templates,persistence),display,
      typeof model.onCustomize==='function'?button('Customize colors and logo',model.onCustomize,
        {class:'btn quiet workspace-settings-customize','data-focus':'settings-customize'}):null]});
  }
  function diagnostics(content) {
    if(!content)return null;
    return h('details',{class:'workspace-settings-diagnostics','data-disclosure':'settings-diagnostics'},
      h('summary',{},'Connection and loading details'),
      h('div',{class:'workspace-settings-diagnostics-content'},content));
  }
  function settings({officeAppearance,displayMode,preferences=[],updates,help,diagnosticContent}) {
    return h('div',{class:'workspace-settings-finished'},appearance(officeAppearance,displayMode),
      preferences.map(section),updates?section({title:'App updates',key:'updates',content:updates}):null,
      help?section({title:'Help',key:'help',content:help}):null,diagnostics(diagnosticContent));
  }
  return {settings,appearance,section,row,diagnostics};
}
