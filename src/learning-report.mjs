import {createHash} from 'node:crypto';
import {finiteCloseoutInput} from './learning-finite-closeout.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
export function reportLearningMetadata(input, viewer) {
  const finite=finiteCloseoutInput(input,viewer);
  const fields=['lesson','evaluation','application'].filter(k=>Object.hasOwn(input,k));
  if (!fields.length) return null;
  let lesson = input.lesson;
  if (lesson === undefined) lesson = {invalid: 'undefined-assessment'};
  const actorId = viewer?.seatId || (viewer?.staffmor === true ? 'staffmor' : null);
  const reporter = actorId && !viewer.connector
    ? {version: 1, source: 'authenticated-work-report', actorId, via: input.via}
    : null;
  const context={learningReporter:reporter},fingerprintPart=[];
  if(fields.includes('lesson')){context.learningCloseout={version:1,state:finite?.state||input.state,lesson};fingerprintPart.push('learning-closeout-v1',hash(JSON.stringify(lesson)));}
  for(const [field,target] of [['evaluation','learningExecution'],['application','learningApplication']])if(fields.includes(field)){
    const value=input[field]===undefined?{invalid:'undefined-'+field}:input[field];context[target]=value;fingerprintPart.push('learning-'+field+'-v1',hash(JSON.stringify(value)));
  }
  if(finite)fingerprintPart.push('finite-work-closeout-v1',hash(JSON.stringify(finite)));
  return {fingerprintPart,context,finite};
}
