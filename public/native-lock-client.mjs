export function nativeLockClient({window,context,changed=()=>{}}) {
 const bridge=window.webkit?.messageHandlers?.staffmor;
 let state={supported:false,state:'unknown',target:{isCurrentMachine:false},reason:'Open the native Staffmor app on the computer you want to lock. This browser cannot start that computer’s screen guard.'};
 let nonce=null,pending=false;
 const ready=()=>{const c=context();return c?.format==='staffmor.native-lock-context'&&c.version===1&&c.owner===true&&c.ready===true&&typeof c.scope==='string'&&c.scope&&typeof c.observedAt==='number'&&['working','needsYou','finished'].every(k=>Number.isSafeInteger(c.counts?.[k])&&c.counts[k]>=0&&c.counts[k]<=1000000)&&Date.now()-c.observedAt>=-1000&&Date.now()-c.observedAt<=15000;};
 window.addEventListener('staffmor:native-lock-status',e=>{
  const s=e.detail;if(!bridge||s?.format!=='staffmor.native-lock-status'||s.version!==1||s.target?.isCurrentMachine!==true||typeof s.target.name!=='string'||typeof s.nonce!=='string')return;
  const scopedReady=ready();nonce=s.nonce;pending=false;
  state={...s,supported:s.supported===true&&scopedReady,reason:scopedReady?s.reason:'Open your connected owner office to lock this Mac.'};changed();
 });
 return{available:!!bridge,snapshot:()=>structuredClone({...state,supported:state.supported&&ready(),reason:bridge&&!ready()?'Open your connected owner office to lock this Mac.':state.reason}),check(){if(bridge)bridge.postMessage({type:'native-lock-status'});},start(){
  if(!bridge||pending||!state.supported||!ready()||!nonce||!['idle','back','failed'].includes(state.state))return false;
  pending=true;state={...state,state:'starting'};changed();bridge.postMessage({type:'native-lock-start',nonce});return true;
 }};
}
