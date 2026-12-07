import {NOTICE_VERSION} from './customer-bug-report-contract.mjs';

const freeze = value => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};
const approvalKey = (scope, preview, generation) => JSON.stringify([
  scope, preview.consentId, preview.report.correlationId, generation,
]);
const consentCodes = new Set(['REPORT_CONSENT', 'REPORT_CONSENT_EXPIRED', 'REPORT_CONSENT_REVOKED']);
const authorizationCodes = new Set(['REPORT_AUTH', 'REPORT_DELEGATE', 'OWNER_ONLY', 'BAD_KEY']);
const privacyCodes = new Set(['REPORT_FIELDS', 'REPORT_PRIVACY', 'REPORT_FEATURE', 'REPORT_VERSION', 'REPORT_STEPS', 'REPORT_ERROR', 'REPORT_TEXT_LIMIT', 'REPORT_TOO_LARGE', 'REPORT_KEY_CONFLICT']);

export function createCustomerBugReportClient({request, scope, changed=()=>{}, uuid=()=>crypto.randomUUID(), timeoutMs=10000}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) throw new Error('A bounded request timeout is required.');
  let key=null, state={phase:'closed'}, generation=0, active=null;
  const sync=()=>{
    const next=scope();
    if (next!==key) {
      key=next;
      generation++;
      active?.abort();
      active=null;
      state={phase:'closed'};
    }
    return next;
  };
  const view=()=>{sync();return state;};
  const publish=()=>changed();
  const revocationPending=()=>state.phase==='revocation-pending' || state.revocation?.centralState==='pending';
  const centralRevocationRequired=()=>state.options?.transportConnected===true || ['queued','acknowledged'].includes(state.receipt?.centralState) || state.revocation?.centralRequired===true;
  const failState=(error, operation)=>{
    const code=error?.code;
    if (operation==='revoke' && state.preview) {
      return {phase:'revocation-pending',approved:false,serverApproved:false,approvalStamp:null,invalidConsent:true,
        revocation:freeze({consentId:state.preview.consentId,localConfirmed:state.revocation?.localConfirmed===true,centralState:'pending',centralRequired:centralRevocationRequired()}),
        error:authorizationCodes.has(code) || error?.status===401 || error?.status===403
          ? 'Revocation access is unavailable. The original preview is kept; retry when access is available.'
          : 'Revocation was not confirmed. The original preview is kept; retry revocation.'};
    }
    if (consentCodes.has(code)) {
      const copy=code==='REPORT_CONSENT_REVOKED'
        ? 'Sending permission was revoked. Review your report again.'
        : code==='REPORT_CONSENT_EXPIRED'
          ? 'This preview expired. Review your report again.'
          : 'This approval is unavailable. Review your report again.';
      const recovery=state.uncertainReceipt
        ? code==='REPORT_CONSENT_EXPIRED'
          ? 'This preview expired. Check the original receipt before making another report.'
          : 'Sending approval is unavailable. Check the original receipt before making another report.'
        : copy;
      return {phase:state.uncertainReceipt?'receipt-unconfirmed':state.receipt?'submitted':'review-required', approved:false, serverApproved:false, approvalStamp:null, invalidConsent:true, error:recovery};
    }
    if (authorizationCodes.has(code) || error?.status===401 || error?.status===403) {
      return {phase:state.uncertainReceipt?'receipt-unconfirmed':state.receipt?'submitted':'blocked', approved:false, serverApproved:false, approvalStamp:null, error:'Report access is unavailable. Reconnect this office before reviewing again.'};
    }
    if (privacyCodes.has(code) || error?.status===400 || error?.status===409 || error?.status===413 || error?.status===422) {
      return {phase:state.uncertainReceipt?'receipt-unconfirmed':'review-required', approved:false, serverApproved:false, approvalStamp:null, error:'This report could not be accepted. Review its generic choices again.'};
    }
    if (code==='REPORT_CAPACITY' || error?.status===429) {
      return {approved:false, error:'The report queue is full. Your generic choices are kept. Try again later.'};
    }
    return {error:state.uncertainReceipt
      ? 'We couldn’t confirm receipt. Your choices are kept.'
      : operation==='revoke'
        ? 'Revocation was not confirmed. The same preview is kept; retry revocation.'
        : 'The request was not confirmed. Your choices are kept; retry the same action.'};
  };
  const run=async(operation, fn)=>{
    sync();
    if (state.busy || key===null) return;
    const mine=++generation, owner=key, preview=state.preview;
    const controller=new AbortController();
    active=controller;
    const sameOperation=()=>scope()===owner && key===owner && generation===mine;
    const current=()=>sameOperation() && state.preview===preview;
    let committed=false;
    const guard=()=>{if (!current()) throw Object.assign(new Error('Report scope changed.'), {code:'REPORT_SUPERSEDED'});};
    const status=text=>{guard();state={...state,operationStatus:text};publish();};
    const call=async(method,path,body)=>{
      guard();
      let timer;
      try {
        const result=await Promise.race([
          request(method,path,body,{signal:controller.signal,current,scope:owner}),
          new Promise((_,reject)=>{timer=setTimeout(()=>{
            controller.abort();
            reject(Object.assign(new Error('Bounded request expired.'),{code:'REPORT_TIMEOUT'}));
          },timeoutMs);}),
        ]);
        guard();
        return result;
      } finally {clearTimeout(timer);}
    };
    const labels={open:'Preparing report…',preview:'Preparing preview…',submit:'Confirming consent…',deliver:'Sending approved report…',revoke:'Revoking sending permission…',check:'Checking original receipt…'};
    state={...state,busy:true,operationStatus:labels[operation],error:null};
    publish();
    try {
      const next=await fn({call,guard,status,owner,mine,preview});
      guard();
      state={...state,...next,busy:false,operationStatus:null};
      committed=true;
    } catch(error) {
      if (current()) {
        state={...state,...failState(error,operation),busy:false,operationStatus:null};
        committed=true;
      }
    } finally {
      if (active===controller) active=null;
      if (committed && sameOperation()) publish();
    }
  };
  return {
    view,
    observeContext:sync,
    open:()=>run('open',async({call})=>{
      if (revocationPending()) return {};
      const options=await call('GET','/bug-reports/options');
      return {phase:'editing',options,report:{featureCode:options.features[0],application:options.application,reproductionSteps:[options.steps[0]],expectedBehavior:options.behaviors[0],observedBehavior:options.behaviors[7],error:{category:'none',code:''},consent:{state:'explicit-user-report-approved',noticeVersion:NOTICE_VERSION},correlationId:uuid()},preview:null,approved:false,serverApproved:false,approvalStamp:null,receipt:null,submission:null,uncertainReceipt:false,invalidConsent:false,revocation:null};
    }),
    edit:patch=>{
      sync();
      if (state.busy || state.phase!=='editing' || !state.report || state.preview) return;
      state={...state,report:{...state.report,...patch},approved:false,serverApproved:false,approvalStamp:null,error:null};
      publish();
    },
    preview:()=>run('preview',async({call,mine})=>{
      if (revocationPending()) return {};
      if (!state.report || state.uncertainReceipt) throw Object.assign(new Error('Original receipt must be retained.'),{code:'REPORT_CONSENT'});
      const preview=freeze(structuredClone(await call('POST','/bug-reports/preview',{report:state.report})));
      return {phase:'preview',preview,previewGeneration:mine,approved:false,serverApproved:false,approvalStamp:null,invalidConsent:false};
    }),
    approve:value=>{
      sync();
      if (!state.busy && state.phase==='preview' && !state.invalidConsent) {
        state={...state,approved:value===true};
        publish();
      }
    },
    submit:()=>run('submit',async({call,guard,status,owner,preview})=>{
      if (revocationPending()) return {};
      if (!preview || !state.approved || state.invalidConsent) return {approved:false,error:'Approve only the report shown above before saving.'};
      const stamp=approvalKey(owner,preview,state.previewGeneration);
      if (!state.serverApproved || state.approvalStamp!==stamp) {
        const consent=await call('POST','/bug-reports/consent',{consentId:preview.consentId,approved:true});
        guard();
        if (consent?.approved!==true || consent.consentId!==preview.consentId || consent.revoked===true) throw Object.assign(new Error('Consent could not be verified.'),{code:'REPORT_CONSENT'});
        state={...state,serverApproved:true,approvalStamp:stamp};
      }
      guard();
      const submission=state.submission || freeze({report:preview.report,consentId:preview.consentId});
      const previouslyUncertain=state.uncertainReceipt;
      state={...state,submission,uncertainReceipt:true};
      status('Saving report…');
      let receipt;
      try {receipt=await call('POST','/bug-reports',submission);}
      catch(error) {
        guard();
        if (!previouslyUncertain && (consentCodes.has(error?.code) || authorizationCodes.has(error?.code) || privacyCodes.has(error?.code) || error?.status>=400 && error?.status<500)) state={...state,uncertainReceipt:false};
        throw error;
      }
      guard();
      state={...state,receipt,uncertainReceipt:false};
      if (receipt.centralState==='queued') {
        status('Sending approved report…');
        try {receipt=await call('POST','/bug-reports/deliver',{receiptId:receipt.receiptId});}
        catch(error) {
          guard();
          if (consentCodes.has(error?.code) || authorizationCodes.has(error?.code) || error?.status===401 || error?.status===403) throw error;
        }
      }
      return {phase:'submitted',receipt};
    }),
    deliver:()=>run('deliver',async({call})=>{
      if (revocationPending() || state.invalidConsent) return {};
      return {receipt:await call('POST','/bug-reports/deliver',{receiptId:state.receipt.receiptId})};
    }),
    reviewAgain:()=>{
      sync();
      if (state.busy || state.uncertainReceipt || state.receipt || state.phase!=='review-required') return;
      generation++;
      state={...state,phase:'editing',preview:null,approved:false,serverApproved:false,approvalStamp:null,submission:null,error:null,invalidConsent:false};
      publish();
    },
    checkReceipt:()=>run('check',async({call})=>{
      const original=state.submission;
      if (!original) throw Object.assign(new Error('No original report.'),{code:'REPORT_CONSENT'});
      const reply=await call('POST','/bug-reports/status',{correlationId:original.report.correlationId});
      if (reply.state==='persisted' && reply.correlationId===original.report.correlationId) return {phase:revocationPending()?'revocation-pending':'submitted',receipt:reply,uncertainReceipt:false,invalidConsent:revocationPending() || reply.consentAvailable!==true};
      return {phase:revocationPending()?'revocation-pending':'receipt-unconfirmed',error:'No saved receipt was found yet. The original report identity is kept; check again later.'};
    }),
    cancel:()=>run('revoke',async({call,preview})=>{
      state={...state,approved:false,serverApproved:false,approvalStamp:null,invalidConsent:true};
      let revocation=state.revocation;
      if (preview) {
        const reply=await call('POST','/bug-reports/revoke',{consentId:preview.consentId});
        if (reply?.consentId!==preview.consentId || reply.revoked!==true) throw Object.assign(new Error('Revocation acknowledgement is invalid.'),{code:'REPORT_TRANSPORT'});
        state={...state,revocation:freeze({consentId:preview.consentId,localConfirmed:true,centralState:'pending',centralRequired:centralRevocationRequired() || reply.centralRevocationState==='pending' || reply.centralRevocationState==='acknowledged'})};
        if (![undefined,'pending','acknowledged'].includes(reply.centralRevocationState)) throw Object.assign(new Error('Central revocation acknowledgement is invalid.'),{code:'REPORT_TRANSPORT'});
        const centralRequired=centralRevocationRequired();
        const centralState=reply.centralRevocationState==='acknowledged'?'acknowledged':reply.centralRevocationState==='pending' || centralRequired?'pending':'not-required';
        revocation=freeze({consentId:preview.consentId,localConfirmed:true,centralState,centralRequired});
        if (centralState==='pending') return {phase:'revocation-pending',revocation};
      }
      if (state.uncertainReceipt) return {phase:'receipt-unconfirmed',revocation,error:'Sending permission revoked. The report may already be saved; check its original receipt.'};
      return {phase:state.receipt?'revoked':'closed',report:null,preview:null,revocation};
    }),
    close:()=>{
      sync();
      if (!state.busy && !state.preview && !state.uncertainReceipt) {state={phase:'closed'};generation++;publish();}
    },
  };
}
