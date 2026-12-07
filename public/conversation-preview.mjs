export function conversationPreview({channel,row,threadId=null}) {
 if(threadId||channel?.kind!=='direct'||!row||(row.channelId||row.id)!==channel.id)return null;
 const m=row.last,id=m?.messageId||m?.id;
 if(typeof id!=='string'||!/^msg_[a-z0-9]+$/.test(id)||typeof m.text!=='string'||!m.text.trim()||!Number.isSafeInteger(m.seq)||m.seq<1)return null;
 return {messageId:id,seq:m.seq,text:m.text.slice(0,200),who:typeof m.who==='string'?m.who.slice(0,120):null,at:typeof m.at==='string'?m.at:null};
}
