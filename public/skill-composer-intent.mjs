import {focusText} from './focus-text.mjs';
export const skillInstruction=name=>'Use '+name+' for this request';
export function applySkillComposerIntent({text,start=0,end=start,direction='none',scope,previous=null},skill){
 if(typeof text!=='string'||typeof scope!=='string'||!scope||typeof skill?.key!=='string'||!skill.key||typeof skill.name!=='string'||!skill.name.trim()||skill.name.length>120)throw Error('Select an available reviewed skill in the existing composer.');
 let body=text,a=start,b=end;
 if(previous?.scope===scope&&body.startsWith(previous.instruction+'\n')){const n=previous.instruction.length+1;body=body.slice(n);a=Math.max(0,a-n);b=Math.max(0,b-n);}
 const instruction=skillInstruction(skill.name),prefix=instruction+'\n';
 if(!body.startsWith(prefix)){body=prefix+body;a+=prefix.length;b+=prefix.length;}
 return {text:body,start:Math.min(a,body.length),end:Math.min(b,body.length),direction,intent:{key:skill.key,name:skill.name,instruction,scope}};
}
export const skillIntentMatches=(intent,text,scope)=>Boolean(intent&&intent.scope===scope&&intent.instruction===skillInstruction(intent.name)&&typeof text==='string'&&text.startsWith(intent.instruction+'\n'));
export function selectSkillInComposer(skill,previous,getScope){
 const input=document.querySelector('.office-main>.office-console-dock textarea');
 if(!input||input.disabled)throw Error('Open the existing chat composer before choosing a skill.');
 const scope=getScope?.();if(typeof scope!=='string'||!scope)throw Error('The original composer context is unavailable.');
 const next=applySkillComposerIntent({text:input.value,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection,scope,previous},skill);
 if(next.text.length>input.maxLength&&input.maxLength>0)throw Error('Your draft is kept. Make room for the visible skill instruction first.');
 input.value=next.text;input.setSelectionRange(next.start,next.end,next.direction);input.dispatchEvent(new Event('input',{bubbles:true}));
 queueMicrotask(()=>{const current=document.querySelector('.office-main>.office-console-dock textarea');if(!current||getScope?.()!==scope||current.value!==next.text)return;focusText(current,{preventScroll:true});current.setSelectionRange(next.start,next.end,next.direction);});return next.intent;
}
export function currentSkillComposer(intent,scope){const input=document.querySelector('.office-main>.office-console-dock textarea');return !!input&&skillIntentMatches(intent,input.value,scope);}
export function removeSkillFromComposer(intent,getScope){const scope=getScope?.(),input=document.querySelector('.office-main>.office-console-dock textarea');if(!input||!skillIntentMatches(intent,input.value,scope))return;const n=intent.instruction.length+1,a=Math.max(0,input.selectionStart-n),b=Math.max(0,input.selectionEnd-n),direction=input.selectionDirection,text=input.value.slice(n);input.value=text;input.setSelectionRange(a,b,direction);input.dispatchEvent(new Event('input',{bubbles:true}));queueMicrotask(()=>{const current=document.querySelector('.office-main>.office-console-dock textarea');if(!current||getScope?.()!==scope||current.value!==text)return;focusText(current,{preventScroll:true});current.setSelectionRange(a,b,direction);});}
