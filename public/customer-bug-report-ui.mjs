export function createCustomerBugReportUI({h,client}) {
  const select=(label,values,current,change)=>h('label',{class:'workspace-settings-description'},label,
    h('select',{'aria-label':label,value:current,disabled:client.view().busy,style:'min-height:44px;',onchange:e=>change(e.target.value)},
      values.map(v=>h('option',{value:v,selected:v===current},v||'No error code'))));
  return {render(){
    const s=client.view();
    const button=(text,action,disabled=false)=>h('button',{type:'button',class:'btn quiet',style:'min-height:44px;',onclick:action,disabled:disabled||s.busy},text);
    const content=[h('h2',{},'Report a problem'),h('p',{},'Choose a function or UX issue. Chats, files, screenshots, logs and personal details are excluded.')];
    if (s.busy) content.push(h('p',{role:'status','aria-live':'polite','aria-atomic':'true'},s.operationStatus||'Preparing report…'));
    if (s.phase==='closed') content.push(button('Prepare a report',client.open));
    else if (s.phase==='editing') {
      content.push(select('Feature',s.options.features,s.report.featureCode,v=>client.edit({featureCode:v})));
      s.report.reproductionSteps.forEach((step,i)=>content.push(select('Reproduction step '+(i+1),s.options.steps,step,v=>client.edit({reproductionSteps:s.report.reproductionSteps.map((old,j)=>j===i?v:old)}))));
      content.push(button('Add a generic step',()=>client.edit({reproductionSteps:[...s.report.reproductionSteps,s.options.steps[0]]}),s.report.reproductionSteps.length>=(s.options.bounds?.steps||6)));
      if (s.report.reproductionSteps.length>1) content.push(button('Remove last step',()=>client.edit({reproductionSteps:s.report.reproductionSteps.slice(0,-1)})));
      content.push(select('Expected behavior',s.options.behaviors,s.report.expectedBehavior,v=>client.edit({expectedBehavior:v})),select('Observed behavior',s.options.behaviors,s.report.observedBehavior,v=>client.edit({observedBehavior:v})),select('Error category',s.options.categories,s.report.error.category,v=>client.edit({error:{...s.report.error,category:v}})),select('Sanitized error code',s.options.errorCodes,s.report.error.code,v=>client.edit({error:{...s.report.error,code:v}})),button('Review your report',client.preview),button('Cancel report',client.cancel));
    } else if (s.phase==='preview') {
      const report=s.preview.report;
      content.push(h('h3',{},'Review your report'),h('dl',{},
        h('dt',{},'Feature'),h('dd',{},report.featureCode),
        h('dt',{},'Reproduction steps'),h('dd',{},h('ol',{},report.reproductionSteps.map(step=>h('li',{},step)))),
        h('dt',{},'Expected behavior'),h('dd',{},report.expectedBehavior),
        h('dt',{},'Observed behavior'),h('dd',{},report.observedBehavior)),
        h('details',{},h('summary',{style:'min-height:44px;box-sizing:border-box;padding:10px 0;cursor:pointer;'},'Exact report payload'),h('pre',{'aria-label':'Exact generic report preview',style:'white-space:pre-wrap;overflow-wrap:anywhere;'},JSON.stringify(report,null,2))),h('p',{},s.preview.notice));
      if (!s.options.transportConnected) content.push(h('p',{},'Support delivery is unavailable. This report can be saved locally only.'));
      content.push(h('label',{style:'display:block;min-height:44px;box-sizing:border-box;padding:10px 0;cursor:pointer;'},h('input',{type:'checkbox',checked:s.approved,disabled:s.busy,onchange:e=>client.approve(e.target.checked)}),'I approve sending only the report shown above.'),
        button(s.busy?(s.operationStatus||'Saving report…'):s.uncertainReceipt?'Retry this same report':s.options.transportConnected?'Save approved report':'Save report locally',client.submit,!s.approved),
        ...(s.uncertainReceipt?[button('Check original receipt',client.checkReceipt)]:[]),
        button('Cancel and revoke this preview',client.cancel));
    } else if (s.phase==='review-required') {
      content.push(h('p',{},'Your generic choices are kept. A fresh preview and explicit approval are required.'),button('Review your report again',client.reviewAgain),button('Cancel report',client.cancel));
    } else if (s.phase==='receipt-unconfirmed') {
      content.push(h('p',{},'The original report may already be saved. Its identity is kept; checking its receipt sends no new report.'),button('Check original receipt',client.checkReceipt));
      if (!s.invalidConsent) content.push(button('Revoke further sending',client.cancel));
    } else if (s.phase==='revocation-pending') {
      content.push(h('p',{role:'status'},s.revocation?.localConfirmed
        ? 'Further sending is blocked in this office. Central revocation is not confirmed.'
        : 'Further sending is blocked here. Revocation is not confirmed; the original preview is kept.'));
      if (s.receipt) content.push(h('p',{},'The original stored receipt is retained: '+s.receipt.receiptId+'. Revocation does not remove a stored report.'));
      content.push(button('Retry revocation',client.cancel));
      if (s.uncertainReceipt) content.push(button('Check original receipt',client.checkReceipt));
    } else if (s.phase==='submitted') {
      const copy=s.receipt.centralState==='acknowledged'
        ? 'Support storage acknowledged. Receipt: '+s.receipt.receiptId+'. This does not mean pickup or resolution.'
        : s.receipt.centralState==='not-connected'
          ? 'Saved locally—not sent to support. Receipt: '+s.receipt.receiptId+'.'
          : 'Saved locally. Support receipt is not confirmed. Receipt: '+s.receipt.receiptId+'.';
      content.push(h('p',{role:'status'},copy));
      if (s.receipt.centralState==='queued' && !s.invalidConsent) content.push(button('Retry support delivery',client.deliver));
      if (!s.invalidConsent) content.push(button('Revoke further sending',client.cancel));
    } else if (s.phase==='revoked') content.push(h('p',{role:'status'},s.revocation?.centralState==='acknowledged'?'Sending permission revoked. The already stored generic receipt is retained.':'Further sending revoked in this office. The already stored generic receipt is retained.'));
    else if (s.phase==='blocked') content.push(h('p',{},'Report access must be restored in this office before continuing.'));
    if (s.error) content.push(h('p',{role:'alert'},s.error));
    return h('section',{class:'workspace-settings-group','aria-label':'Customer function and UX reporting','aria-busy':s.busy?'true':'false'},content);
  }};
}
