export function checkedSelectedSkillKeys(value){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>8||new Set(value).size!==value.length||value.some(k=>!/^skill_[a-f0-9]{16}$/.test(k)))throw Error('The original selected skills could not be verified. Keep this request.');
 return [...value];
}
export function selectedSkillReceiptMatches(receipt,keys){
 const expected=checkedSelectedSkillKeys(keys);if(!expected.length)return true;
 const selected=receipt?.selectedSkills||receipt?.context?.selectedSkills;
 const skills=Array.isArray(selected)?selected:selected?.skills;
 return Array.isArray(skills)&&skills.length===expected.length&&skills.every((s,i)=>s.key===expected[i]&&/^[a-f0-9]{64}$/.test(s.profileHash||'')&&/^[a-f0-9]{64}$/.test(s.commonHash||selected?.commonHash||''));
}
export function restoreSelectedSkillKeys(value){try{return{selectedSkillKeys:checkedSelectedSkillKeys(value),selectedSkillsInvalid:false};}catch{return{selectedSkillKeys:[],selectedSkillsInvalid:true};}}
