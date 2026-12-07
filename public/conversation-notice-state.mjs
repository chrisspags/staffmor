export function createConversationNoticeState({storage,storageKey='staffmor.conversation-notices.v1',limit=128}={}) {
  if(storage===undefined)try{storage=globalThis.localStorage;}catch{storage=null;}
  const rows=new Map();
  try{const saved=JSON.parse(storage?.getItem(storageKey)||'[]');if(Array.isArray(saved))for(const r of saved.slice(-limit))if(Array.isArray(r)&&r.length===2&&typeof r[0]==='string'&&r[0].length<2048&&r[1]&&typeof r[1]==='object')rows.set(r[0],{dismissed:r[1].dismissed===true,opened:r[1].opened===true});}catch{}
  const key=(scope,send)=>typeof scope==='string'&&scope.length>0&&scope.length<1024&&send&&typeof send.channelId==='string'&&typeof send.requestId==='string'?JSON.stringify([scope,send.originChannelId||send.channelId,send.requestId]):null;
  function save(k,value){rows.delete(k);rows.set(k,value);while(rows.size>limit)rows.delete(rows.keys().next().value);try{storage?.setItem(storageKey,JSON.stringify([...rows]));return !!storage;}catch{return false;}}
  return {
    view(scope,send){const k=key(scope,send),r=k&&rows.get(k);return {notice:!!k&&!r?.dismissed&&!r?.opened,prompt:!!k&&!r?.opened};},
    dismiss(scope,send){const k=key(scope,send);if(!k)return false;return save(k,{...rows.get(k),dismissed:true});},
    opened(scope,send,proof){const k=key(scope,send);if(!k||!proof||proof.scope!==scope||proof.channelId!==send.channelId||proof.loaded!==true||proof.canView!==true||!proof.generation||proof.generation!==proof.expectedGeneration)return false;return save(k,{dismissed:true,opened:true});}
  };
}
