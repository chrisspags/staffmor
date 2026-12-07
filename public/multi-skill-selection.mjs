import {mutateSkillComposer,reconcileVisibleSkillIntent} from './multi-skill-composer-intent.mjs';
import {focusText} from './focus-text.mjs';
export function createMultiSkillSelection({scope,composer,available,changed,closePicker,storage=null}){
 let identity=null,intent=null,error='';
 if(!storage){try{storage=globalThis.sessionStorage;}catch{}}
 const key=()=>identity&&'staffmor.selected-skills:'+identity;
 function persist(){try{if(intent)storage.setItem(key(),JSON.stringify(intent));else storage.removeItem(key());return true;}catch{return false;}}
 function enter(){const current=scope();if(current===identity)return;identity=current;intent=null;error='';if(current){try{intent=JSON.parse(storage.getItem(key())||'null');}catch{}}}
 function sync(){enter();const input=composer();if(!input)return;const next=reconcileVisibleSkillIntent(intent,input.value,identity);if(JSON.stringify(next)!==JSON.stringify(intent)){intent=next;persist();}}
 function mutate(selections){sync();const input=composer(),previous=intent;
  if(!identity||!input||input.disabled)throw Error('Open the existing request composer. Your draft is kept.');
  intent=mutateSkillComposer({input,getComposer:composer,getScope:scope,previous,selections});persist();error='';closePicker?.();changed();
 }
 return {
  select(skill){try{sync();if(!skill||available(skill.key)!==true)throw Error('This guide is not reviewed and available for this request. Your draft is kept.');const selections=intent?.selections||[];if(selections.some(s=>s.key===skill.key)){closePicker?.();focusText(composer(),{preventScroll:true});return;}mutate([...selections,{key:skill.key,name:skill.name}]);}catch(e){error=e.message;changed();}},
  remove(key){try{sync();mutate((intent?.selections||[]).filter(s=>s.key!==key));}catch(e){error=e.message;changed();}},
  view(){sync();return{scope:identity,selections:intent?.selections?structuredClone(intent.selections):[],error};},
  forSend(text){sync();const input=composer();if(!input||input.value!==text||!identity)return [];const current=reconcileVisibleSkillIntent(intent,text,identity);if(!current)return [];for(const s of current.selections)if(available(s.key)!==true)throw Error('A selected guide is no longer available. Keep the draft and review that selection.');return current.selections.map(s=>s.key);},
  clearAfterCommit(originalScope,keys){enter();if(identity!==originalScope||JSON.stringify(intent?.selections?.map(s=>s.key)||[])!==JSON.stringify(keys))return;intent=null;persist();changed();},
  sync
 };
}
