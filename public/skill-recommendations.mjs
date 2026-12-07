import {recommendationsForDraft} from './skills-draft-context.mjs';
export const RECOMMENDED_SEED_ROLES=Object.freeze(['Personal Assistant and Planner','Writer and Editor','Cooking and Nutrition Partner','Research and Decision Partner','Shopping and Deal Scout','Documents and Presentations Specialist','Travel and Local Planner','Data and Spreadsheet Analyst','Career Coach','Social Content Producer','Wellbeing and Habit Coach','Home and Garden Partner']);
const placeholder=/^(write a reply|write a message|message staffmor|ask staffmor|type a message|loading messages|choose a task|no milestones recorded)[.…!\s]*$/i;
export function meaningfulSkillContext(value){
 if(typeof value!=='string'||placeholder.test(value.trim()))return '';
 const lines=value.slice(0,3000).split(/\r?\n/).filter(line=>!/^\s*(Use .+ for this request\s*$|CPU (CLAIM|RELEASE)|HTTP [0-9]{3}|[A-Z_]+[_:=].*|[0-9]{4}-[0-9]{2}-[0-9]{2}T|https?:\/\/\S+\s*$|\{["\s]|\[\{|at \S+ \(|sha256[: ]|[a-f0-9]{64}\b)/i.test(line));
 const text=lines.join(' ').replace(/\s+/g,' ').trim();
 if(!text||/^(ok|okay|hello|hi|test task|new task|what skills do we have|our skills|skills we have|please help)[.?! ]*$/i.test(text))return '';
 return (text.match(/[\p{L}][\p{L}\p{N}-]{2,}/gu)||[]).length>=2?text:'';
}
const sameScope=(value,scope)=>value?.authorized===true&&typeof scope?.orgId==='string'&&typeof scope?.memberId==='string'&&value.orgId===scope.orgId&&value.memberId===scope.memberId;
const sensitive=/\b(diagnosis|cancer|disease|medical|religion|ethnicity|sexual|political|bank account|social security|tax id|passport|password|credential)\b/i;
export function discoverSkillRecommendations(entries,{query='',draft='',context=null,scope=null,catalog=null,limit=12}={}){
 const valid=(entries||[]).filter(e=>e.reviewed===true&&/^skill_[a-f0-9]{16}$/.test(e.id||''));
 if(String(query).trim())return {version:1,mode:'query',state:'query',items:[],preparingItems:[],heading:'Search results',basis:'explicit-query',nativeConsumed:false};
 const decorate=(items,mode,heading,reason)=>({version:1,mode,state:items.length?'suggested':'no-supported-match',items:[...new Map(items.map(e=>[e.key,e])).values()].slice(0,limit),preparingItems:[],heading,reason,basis:mode,nativeConsumed:false});
 const rank=text=>recommendationsForDraft(valid,text,{limit:4,catalog}).items.map(e=>({...e,name:valid.find(row=>row.id===e.key)?.displayName||e.name}));
 const draftIntent=meaningfulSkillContext(draft);
 if(draftIntent)return decorate(rank(draftIntent),'draft','For your current task','Matches what you are writing.');
 const chat=context?.currentChat;
 if(sameScope(chat,scope)&&scope.conversationId&&chat.conversationId===scope.conversationId&&(chat.taskId??null)===(scope.taskId??null)&&(chat.threadId??null)===(scope.threadId??null)&&chat.source==='current-authorized-staffmor-conversation'){
  const text=meaningfulSkillContext(chat.text);if(text)return decorate(rank(text),'chat','For your current task','Matches this conversation.');
 }
 const preferences=context?.preferences;
 if(sameScope(preferences,scope)&&preferences.source==='existing-authorized-staffmor-preferences'){
  const ids=Array.isArray(preferences.skillIds)?preferences.skillIds.slice(0,12):[];
  const byId=ids.map(id=>valid.find(e=>e.id===id)).filter(Boolean).map(e=>({key:e.id,name:e.displayName||e.name,purpose:e.purpose,reviewed:true,guideLoaded:false,toolsGranted:false}));
  const goals=Array.isArray(preferences.goals)?preferences.goals.filter(t=>typeof t==='string'&&!sensitive.test(t)).slice(0,3).map(meaningfulSkillContext).filter(Boolean).join(' '):'';
  const items=[...byId,...(goals?rank(goals):[])];if(items.length)return decorate(items,'preferences','Recommended for you','Based on your preferences.');
 }
 const seed=RECOMMENDED_SEED_ROLES.map(name=>valid.find(e=>e.name===name)).filter(Boolean).map(e=>({key:e.id,name:e.displayName||e.name,purpose:e.purpose,reviewed:true,guideLoaded:false,toolsGranted:false}));
 return decorate(seed,'fallback','Recommended','A curated starting point. Browse all skills below.');
}
