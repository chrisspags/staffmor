export function prepareChatDispatch(index, {query, selectedKey, taskText, orgId, channelId, clientId, intent,taskId=null,attachments=[]}, sanitizedGuide) {
  const matches=index.search(query);
  if(intent!=='dispatch-selected-skill')return {state:'EXPLICIT_INTENT_REQUIRED',matches,effect:'none'};
  if(typeof taskText!=='string'||!taskText.trim()||taskText.length>6000)throw Error('Enter one bounded task of at most 6000 characters');
  for(const id of [orgId,channelId,clientId])if(typeof id!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(id))throw Error('Preserve valid original office/channel/retry IDs');
  const selected=matches.matches.find(m=>m.key===selectedKey);
  if(!selected)return {state:'SELECTION_NOT_RELEVANT',matches,effect:'none'};
  const profile=index.get(selectedKey);
  if(!selected.dispatchEligible||profile.dispatchEligible!==true)return {state:'PROFILE_REVIEW_HOLD',matches,effect:'none'};
  if(/Dr\. contributor/.test(profile.name)&&/\b(?:place|execute|submit|auto(?:matically)?)\b.{0,35}\b(?:bets?|wagers?|entries|entry)\b|guaranteed?\s+(?:profit|win|return)|\b(?:export|clone)\b.{0,40}\b(?:proprietary|private|raw trials|sim internals)\b/i.test(taskText))return {state:'ANALYSIS_ONLY_HOLD',matches,effect:'none'};
  if(sanitizedGuide?.key!==selectedKey||typeof sanitizedGuide.profileText!=='string'||!sanitizedGuide.profileText.trim())throw Error('Server must resolve the exact reviewed sanitized recipe');
  if(typeof sanitizedGuide.commonText!=='string'||!sanitizedGuide.commonText.trim()||!sanitizedGuide.commonHash||sanitizedGuide.commonHash!==sanitizedGuide.expectedCommonHash)throw Error('Server must resolve verified common guidance');
  if(sanitizedGuide.profileHash!==profile.guideRef?.sha256)throw Error('The exact reviewed selected-guide hash is required.');
  if(!Array.isArray(attachments)||attachments.length>4||new Set(attachments).size!==attachments.length||attachments.some(x=>typeof x!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(x)))throw Error('Keep the original attachment upload identities.');
  const instruction='Use '+profile.name+' for this request';
  if(!taskText.startsWith(instruction+'\n'))return {state:'VISIBLE_SKILL_INTENT_REQUIRED',effect:'none',reason:'Keep your draft and choose the skill again; its visible instruction changed.'};
  if(taskId!==null&&!/^msg_[a-z2-7]{20}$/.test(taskId))throw Error('Keep the original selected task.');
  const text=taskText;
  const selectedGuidance={key:selectedKey,profileHash:sanitizedGuide.profileHash,commonHash:sanitizedGuide.commonHash,distribution:sanitizedGuide.distribution,profileText:sanitizedGuide.profileText,commonText:sanitizedGuide.commonText};
  if(new TextEncoder().encode(JSON.stringify(selectedGuidance)).length>32*1024)return {state:'PROFILE_CONTEXT_TOO_LARGE',effect:'none',reason:'The selected guide cannot fit this bounded delivery. Your draft is kept.'};
  if(text.length>8000)return {state:'TASK_TOO_LONG',matches,effect:'none',reason:'Keep the original draft and shorten this finite task before dispatch.'};
  return {state:'READY_FOR_EXPLICIT_DISPATCH',matches,selectedKey,original:{orgId,channelId,clientId,taskText,taskId,attachments},
    endpoint:'/api/orgs/'+encodeURIComponent(orgId)+'/channels/'+encodeURIComponent(channelId)+'/messages',
    payload:{clientId,text,attachments,...(taskId?{taskId}:{}),selectedGuidance},effect:'none'};
}
export async function dispatchPreparedTask(prepared,{post}={}){
  if(prepared?.state!=='READY_FOR_EXPLICIT_DISPATCH'||typeof post!=='function')throw Error('Prepared selection and existing authenticated transport required');
  try{
    const receipt=await post(prepared.endpoint,prepared.payload);
    const m=receipt?.message;
    if(!m?.id||m.kind!=='message'||(m.taskId||null)!==prepared.original.taskId||m.context?.selectedSkill?.key!==prepared.selectedKey||m.context?.selectedSkill?.profileHash!==prepared.payload.selectedGuidance.profileHash||m.context?.selectedSkill?.commonHash!==prepared.payload.selectedGuidance.commonHash||m.channelId!==prepared.original.channelId||m.clientId!==prepared.original.clientId||m.text!==prepared.payload.text)
      return {state:'ACCEPTANCE_UNVERIFIED',effect:'unknown',original:prepared.original,reason:'No exact original assignment receipt; reconcile this retry key before another send.'};
    return {state:'ACCEPTED_IN_CONVERSATION',effect:'message-accepted',messageId:m.id,original:prepared.original,replayed:receipt.replayed===true,
      workerState:'NOT_PROVEN',label:'Message saved in the original conversation with its reviewed guide; agent pickup and completion are not yet confirmed.'};
  }catch(error){
    const denied=[400,401,403,404,409,422].includes(error?.status);
    return {state:denied?'BACKEND_REFUSED':'ACCEPTANCE_UNKNOWN',effect:denied?'not-accepted':'unknown',original:prepared.original,
      reason:denied?'Existing backend refused the task; retain the draft and exact retry key.':'Transport failed without an exact receipt; reconcile original clientId before retrying.'};
  }
}
