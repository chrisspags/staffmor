export function ownerInboxReadiness({connected=true,failed=false,verified=false,count=null,visibleCount=null,operations=[],busy=false,busySince=null,now=Date.now()}={}) {
 if(!connected)return {state:'disconnected',message:'Reconnect to check current requests.',retry:true};
 if(failed)return {state:'error',message:'Current requests could not be verified. Try checking again. Your work and drafts are kept.',retry:true};
 if(!verified||!Number.isSafeInteger(count)||count<0)return {state:'error',message:'The office has not supplied verified current requests. Try checking again. Your work and drafts are kept.',retry:true};
 if(count>0&&visibleCount===0)return {state:'error',message:'Requests are pending, but their current details could not be verified. Try checking again. Nothing was cleared.',retry:true};
 const pending=operations.filter(j=>!['applied','rejected'].includes(j.status));
 if(pending.length){
  const delayed=pending.some(j=>j.failure||!Number.isFinite(Date.parse(j.submittedAt))||now-Date.parse(j.submittedAt)>=30000);
  return delayed?{state:'error',message:'A request update is not confirmed yet. Check its current status; checking does not repeat your decision.',retry:true}:
   {state:'checking',message:'Checking the current request update…',retry:false,nextCheckAt:Math.min(...pending.map(j=>Date.parse(j.submittedAt)+30000))};
 }
 if(busy){const until=Number.isFinite(busySince)?busySince+30000:0;return now>=until?{state:'error',message:'The original request update or its conversation is still unconfirmed. Check current requests; this does not repeat the decision.',retry:true}:{state:'checking',message:'Checking current requests…',retry:false,nextCheckAt:until};}
 return {state:'ready',message:null,retry:false};
}
