if (!document.documentElement.dataset.dmProfileDismissBound) {
 document.documentElement.dataset.dmProfileDismissBound='true';
 const opened=()=>document.querySelector('.office-direct-chat .dm-profile-details[open]');
 document.addEventListener('pointerdown',e=>{const d=opened();if(d&&!d.contains(e.target))d.open=false;});
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.keyCode===229)return;
  const d=opened();if(!d)return;
  e.preventDefault();e.stopPropagation();d.open=false;d.querySelector('summary')?.focus({preventScroll:true});
 });
}
