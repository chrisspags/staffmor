export const NOTICE_VERSION='functional-ux-report-v1';
export const NOTICE='Send only the functional choices shown below to Staffmor support. No chats, files, screenshots, logs, names or account details are included. A receipt confirms storage, not agent pickup or resolution.';
export const FEATURES=Object.freeze(['dm.loading','dm.composer','history.loading','skills.search','home.tasks','office.activity','settings.models','onboarding']);
export const STEPS=Object.freeze(['Open the application.','Open the feature.','Choose the action.','Enter a generic search.','Submit the action.','Wait for the result.','Open the feature again.','Reconnect the application.']);
export const BEHAVIORS=Object.freeze(['The feature should open.','The result should load.','The action should be available.','The action should complete once.','The result should appear once.','The result should stay readable.','The draft should remain available.','The feature does not open.','The result does not load.','The action is unavailable.','The action does not complete.','The result appears more than once.','The result is not readable.','The draft is unavailable.','The result takes too long.','The layout overlaps.','The control cannot be reached.','The interface shows “Loading…” without a result.']);
export const CATEGORIES=Object.freeze(['none','validation','loading','navigation','rendering','delivery','availability','other-functional']);
export const ERROR_CODES=Object.freeze(['','VALIDATION_FAILED','LOAD_TIMEOUT','NAVIGATION_FAILED','RENDER_FAILED','DELIVERY_FAILED','UNAVAILABLE','UNKNOWN_FUNCTIONAL']);
export const BOUNDS=Object.freeze({envelopeBytes:8192,stepBytes:512,behaviorBytes:1024,steps:6});
export class BugReportError extends Error {constructor(code,message,status=422){super(message);this.code=code;this.status=status;}}
export const fail=(code,message,status)=>{throw new BugReportError(code,message,status);};
export function exact(value,keys,required=keys){
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))fail('REPORT_FIELDS','Use only the named report fields.');
 if(Reflect.ownKeys(value).some(k=>typeof k!=='string'||!keys.includes(k))||required.some(k=>!Object.hasOwn(value,k)))fail('REPORT_FIELDS','Use only the named report fields.');
 return value;
}
export const utf8Bytes=value=>new TextEncoder().encode(typeof value==='string'?value:JSON.stringify(value)).byteLength;
export function bounded(value,max){if(typeof value!=='string'||!value||!value.isWellFormed()||utf8Bytes(value)>max)fail('REPORT_TEXT_LIMIT','Use a short valid functional description.');return value;}
const choice=(value,values,max)=>{bounded(value,max);if(!values.includes(value))fail('REPORT_PRIVACY','Choose a generic functional description; private or arbitrary text is not accepted.');return value;};
export function checkedReport(value){
 exact(value,['featureCode','application','reproductionSteps','expectedBehavior','observedBehavior','error','consent','correlationId']);
 if(utf8Bytes(value)>BOUNDS.envelopeBytes)fail('REPORT_TOO_LARGE','The report is too large.',413);
 exact(value.application,['version','build']);exact(value.error,['category','code']);exact(value.consent,['state','noticeVersion']);
 if(!FEATURES.includes(value.featureCode))fail('REPORT_FEATURE','Choose an available feature.');
 if(typeof value.application.version!=='string'||!/^[A-Za-z0-9._-]{1,48}$/.test(value.application.version)||value.application.version.length>48||typeof value.application.build!=='string'||!/^[a-f0-9]{16,64}$/.test(value.application.build))fail('REPORT_VERSION','Use the application version and build.');
 if(!Array.isArray(value.reproductionSteps)||value.reproductionSteps.length<1||value.reproductionSteps.length>BOUNDS.steps)fail('REPORT_STEPS','Choose one to six generic steps.');
 const steps=value.reproductionSteps.map(v=>choice(v,STEPS,BOUNDS.stepBytes));
 if(!CATEGORIES.includes(value.error.category)||!ERROR_CODES.includes(value.error.code))fail('REPORT_ERROR','Choose a sanitized error category and code.');
 if(value.consent.state!=='explicit-user-report-approved'||value.consent.noticeVersion!==NOTICE_VERSION)fail('REPORT_CONSENT','Explicit current report consent is required.',403);
 if(typeof value.correlationId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value.correlationId))fail('REPORT_CORRELATION','Use a random report-scoped correlation ID.');
 return {featureCode:value.featureCode,application:{version:value.application.version,build:value.application.build},reproductionSteps:steps,expectedBehavior:choice(value.expectedBehavior,BEHAVIORS,BOUNDS.behaviorBytes),observedBehavior:choice(value.observedBehavior,BEHAVIORS,BOUNDS.behaviorBytes),error:{category:value.error.category,code:value.error.code},consent:{state:value.consent.state,noticeVersion:NOTICE_VERSION},correlationId:value.correlationId};
}
export function checkedSubmission(value){exact(value,['report','consentId']);const report=checkedReport(value.report);if(typeof value.consentId!=='string'||!/^consent_[a-f0-9-]{36}$/.test(value.consentId))fail('REPORT_CONSENT','Use the original approved preview.',403);const out={report,consentId:value.consentId};if(utf8Bytes(out)>BOUNDS.envelopeBytes)fail('REPORT_TOO_LARGE','The report envelope is too large.',413);return out;}
