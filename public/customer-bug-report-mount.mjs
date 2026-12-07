export function refreshCustomerBugReportCard({document,render}){
  const card=document.querySelector('section[aria-label="Customer function and UX reporting"]');
  if(!card)return false;
  const oldConsent=card.querySelector('input[type="checkbox"]');
  const active=document.activeElement;
  const focused=oldConsent&&active===oldConsent;
  const selectLabel=!focused&&active?.tagName==='SELECT'&&card.contains(active)?active.getAttribute('aria-label'):null;
  const open=card.querySelector('details')?.open===true;
  const next=render();
  card.replaceWith(next);
  const details=next.querySelector('details');if(details&&open)details.open=true;
  const consent=next.querySelector('input[type="checkbox"]');
  if(focused&&consent&&!consent.disabled)consent.focus({preventScroll:true});
  if(selectLabel){const select=[...next.querySelectorAll('select[aria-label]')].find(e=>e.getAttribute('aria-label')===selectLabel);if(select&&!select.disabled)select.focus({preventScroll:true});}
  return true;
}
