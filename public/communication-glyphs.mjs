const opening='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const computer=opening+'<rect x="4" y="4" width="16" height="12" rx="2"/><path d="M8 20h8m-4-4v4"/></svg>';
const phone=opening+'<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10 5h4m-3 13.5h2"/></svg>';
export function appGlyphMarkup(kind){return kind==='phone'?phone:kind==='computer'?computer:'';}
export function workingDotsMarkup(){return '<span class="comm-working-dots" aria-hidden="true"><span></span><span></span><span></span></span>';}
