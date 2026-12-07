export function foregroundReadThrough({foreground,channelId,selectedChannelId,threadId=null,lastReadSeq=0,observedThroughSeq}) {
 if(foreground!==true||threadId||!channelId||channelId!==selectedChannelId||!Number.isSafeInteger(lastReadSeq)||lastReadSeq<0||!Number.isSafeInteger(observedThroughSeq)||observedThroughSeq<lastReadSeq)return null;
 return observedThroughSeq;
}
export function checkedForegroundReadReceipt(value,channelId) {
 if(value?.channelId!==channelId||!Number.isSafeInteger(value.lastReadSeq)||value.lastReadSeq<0||!Number.isSafeInteger(value.observedThroughSeq)||value.observedThroughSeq<value.lastReadSeq||!Number.isSafeInteger(value.unread)||value.unread<0)return null;
 return {channelId,lastReadSeq:value.lastReadSeq,observedThroughSeq:value.observedThroughSeq,unread:value.unread,firstUnread:value.firstUnread||null};
}
export function projectForegroundReadReceipt(row,receipt) {
 if(!row||!receipt||(row.channelId||row.id)!==receipt.channelId||(row.lastReadSeq||0)>receipt.lastReadSeq)return row;
 const last=Math.max(row.lastSeq||0,row.last?.seq||0,row.throughSeq||0),floor=receipt.lastReadSeq;
 if(last<=receipt.observedThroughSeq)return {...row,lastReadSeq:floor,unread:receipt.unread,firstUnread:receipt.firstUnread,throughSeq:receipt.observedThroughSeq,unreadCountUnconfirmed:false};
 if((row.lastReadSeq||0)===floor)return row;
 return {...row,lastReadSeq:floor,unread:null,firstUnread:row.firstUnread?.seq>floor?row.firstUnread:null,unreadCountUnconfirmed:true,...(typeof row.reason==='string'&&/^\d+ unread$/.test(row.reason)?{reason:'New activity · checking unread count'}:{})};
}
export function retainForegroundReadReceipt(map,identity,receipt){
 const prior=map.get(identity);if(!prior||receipt.lastReadSeq>prior.lastReadSeq||receipt.lastReadSeq===prior.lastReadSeq&&receipt.observedThroughSeq>=prior.observedThroughSeq)map.set(identity,receipt);
 return map.get(identity);
}
