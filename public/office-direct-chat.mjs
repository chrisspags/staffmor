export function createDirectChatPresentation({h}) {
 if(typeof h!=='function')throw new TypeError('h is required');
 return {
  composer({input,send,onSubmit,label,attachmentControl=null,previews=[],context=[]}) {
   if(!input||!send||typeof onSubmit!=='function')throw new TypeError('Original input, Send and submit are required');
   return h('form',{class:'office-composer office-console office-dm-composer',onsubmit:onSubmit,'aria-label':label},
    h('div',{class:'office-dm-context'},context),
    h('div',{class:'office-dm-previews'},previews),
    h('div',{class:'office-dm-entry'},attachmentControl,input,send));
  },
  preview({image,name,onRemove}) {
   if(typeof onRemove!=='function')return null;
   return h('figure',{class:'office-dm-preview'},
    image,h('figcaption',null,name),h('button',{type:'button',class:'office-dm-remove',onclick:onRemove,'aria-label':'Remove '+name},h('span',{'aria-hidden':'true'},'×')));
  },
  receipt({key,label,state,detail=null,actions=[]}) {
   if(!key||!label)return null;
   return h('p',{class:'office-dm-receipt','data-message-key':key,'data-state':state,title:detail},
    h('span',null,label),actions);
  },
  replyProgress({show=false,key,label,avatar}) {
   if(show!==true||!key||!label||!avatar)return null;
   return h('div',{class:'office-dm-reply-progress','data-reply-key':key,role:'status','aria-label':label},
    avatar,h('span',{class:'office-dm-dots','aria-hidden':'true'},h('span'),h('span'),h('span')));
  }
 };
}
