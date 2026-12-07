export function createStaffmorLoadingBrand({document=globalThis.document}={}) {
  const template=document.createElement('template');
  template.innerHTML='<div class="office-loading-brand" role="img" aria-label="Staffmor"><svg class="bow-mark" viewBox="0 0 36 28" aria-hidden="true"><path d="M2 3l16 11L2 25zm32 0L18 14l16 11z" fill="currentColor"/><rect x="14" y="9" width="8" height="10" rx="3" fill="currentColor"/></svg><span>Staffmor<span class="brand-dot">.</span></span></div>';
  return template.content.firstElementChild;
}
