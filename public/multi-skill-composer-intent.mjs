import {focusText} from './focus-text.mjs';
const MAX_SKILLS=8;
export const visibleSkillInstruction=name=>'Use '+name+' for this request';
function checked(selections){
 if(!Array.isArray(selections)||selections.length>MAX_SKILLS||new Set(selections.map(s=>s?.key)).size!==selections.length||selections.some(s=>!/^skill_[a-f0-9]{16}$/.test(s?.key||'')||typeof s.name!=='string'||!s.name.trim()||s.name.length>120||/[\r\n]/.test(s.name)))throw Error('Choose up to eight distinct reviewed skills. Your draft is kept.');
 return selections.map(s=>({key:s.key,name:s.name,instruction:visibleSkillInstruction(s.name)}));
}
export function reconcileVisibleSkillIntent(intent,text,scope){
 if(!intent||intent.version!==1||intent.scope!==scope||typeof text!=='string')return null;
 let selected;try{selected=checked(intent.selections);}catch{return null;}
 const leading=[];for(const line of text.split('\n')){if(!selected.some(s=>s.instruction===line))break;leading.push(line);}
 const selections=leading.map(line=>selected.find(s=>s.instruction===line));
 if(new Set(selections.map(s=>s.key)).size!==selections.length)return null;
 return selections.length?{version:1,scope,selections}:null;
}
export function applyVisibleSkillSelection({text,start=0,end=start,direction='none',scope,previous=null},selections){
 if(typeof text!=='string'||typeof scope!=='string'||!scope)throw Error('The original composer context is unavailable.');
 const desired=checked(selections),old=reconcileVisibleSkillIntent(previous,text,scope);
 const prefix=old?old.selections.map(s=>s.instruction).join('\n')+'\n':'';
 const body=prefix?text.slice(prefix.length):text,newPrefix=desired.length?desired.map(s=>s.instruction).join('\n')+'\n':'';
 const move=position=>Math.min(newPrefix.length+Math.max(0,position-prefix.length),newPrefix.length+body.length);
 return {text:newPrefix+body,start:move(start),end:move(end),direction,intent:desired.length?{version:1,scope,selections:desired}:null};
}
export function mutateSkillComposer({input,getComposer=()=>input,getScope,previous,selections}){
 const scope=getScope?.();if(!input||input.disabled)throw Error('Open the existing composer before choosing a skill.');
 const next=applyVisibleSkillSelection({text:input.value,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection,scope,previous},selections);
 if(input.maxLength>0&&next.text.length>input.maxLength)throw Error('Make room for the visible skill instructions. Your draft is kept.');
 input.value=next.text;input.setSelectionRange(next.start,next.end,next.direction);input.dispatchEvent(new Event('input',{bubbles:true}));
 queueMicrotask(()=>{const current=getComposer();if(!current?.isConnected||getScope?.()!==scope||current.value!==next.text)return;focusText(current,{preventScroll:true});current.setSelectionRange(next.start,next.end,next.direction);});
 return next.intent;
}
