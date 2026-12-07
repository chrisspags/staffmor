export function createStaffmorInvocation({h,avatar='/office/art/staffmor-avatar.png'}) {
  if(typeof h!=='function')throw new TypeError('h is required');
  function opener({onActivate,id=null}) {
    if(typeof onActivate!=='function')return null;
    return h('button',{type:'button',class:'btn office-staffmor-invoke',id,onclick:onActivate,'aria-label':'Staffmor!'},
      h('img',{class:'office-staffmor-invoke-art',src:avatar,alt:'',width:28,height:28,decoding:'async'}),
      h('span',null,'Staffmor!'));
  }
  return {opener};
}

export function createStaffmorInvocationFeedback({reducedMotion=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true}={}) {
  const records=new WeakMap();
  return function feedback(button,{invocationId,newInvocation=false}={}) {
    if(!button||newInvocation!==true||typeof invocationId!=='string'||!invocationId)return false;
    const old=records.get(button);
    if(old?.id===invocationId)return false;
    const record={id:invocationId,animation:old?.animation||null};
    records.set(button,record);
    if(reducedMotion()||record.animation?.playState==='running')return false;
    const art=button.querySelector('.office-staffmor-invoke-art');
    if(typeof art?.animate!=='function')return false;
    record.animation=art.animate([
      {transform:'rotate(0deg)'},{transform:'rotate(-7deg)',offset:.2},
      {transform:'rotate(6deg)',offset:.42},{transform:'rotate(-4deg)',offset:.62},
      {transform:'rotate(2deg)',offset:.8},{transform:'rotate(0deg)'}
    ],{duration:280,easing:'ease-out',iterations:1});
    const animation=record.animation;
    animation.finished.catch(()=>{}).then(()=>{
      const current=records.get(button);
      if(current?.animation===animation)current.animation=null;
    });
    return true;
  };
}
