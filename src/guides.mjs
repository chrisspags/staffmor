import fs from 'node:fs';
import { createRequire } from 'node:module';
import {TASK_READINESS_GUIDANCE,TASK_READINESS_GUIDANCE_VERSION} from './task-readiness-guidance.mjs';
import {isReviewedCatalogGuide,reviewedCatalogGuidance,reviewedCatalogChoices} from './catalog-reviewed-guidance.mjs';
import {COORDINATOR_CATALOG_GUIDANCE} from './coordinator-catalog-guidance.mjs';
import { CONVERSATION_GUIDANCE } from './conversation-guidance.mjs';
import { CLOSEOUT_GUIDANCE } from './learning/learning-closeout.mjs';
import { InputError } from './validate.mjs';

const _require = createRequire(import.meta.url);
let _roleGuidance = null;
function roleGuidance() {
  if (!_roleGuidance) _roleGuidance = _require('./role-guidance.mjs');
  return _roleGuidance;
}
function readGuidanceVersionFast() {
  try {
    const fd = fs.openSync(new URL('./role-guidance.mjs', import.meta.url), 'r');
    try {
      const buf = Buffer.allocUnsafe(512);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      const m = /export\s+const\s+GUIDANCE_VERSION\s*=\s*["']([^"']+)["']/.exec(buf.subarray(0, n).toString('utf8'));
      if (m) return m[1];
    } finally {
      fs.closeSync(fd);
    }
  } catch {   }
  return roleGuidance().GUIDANCE_VERSION;
}

export const GUIDANCE_VERSION = readGuidanceVersionFast();
export const COORDINATOR_KEY = 'staffmor/coordinator';
const KEY = /^[a-z0-9-]{1,40}\/[a-z0-9-]{1,40}$/;
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

export const isSeatGuide = (key) => typeof key === 'string' && key !== COORDINATOR_KEY && (Object.hasOwn(roleGuidance().RECIPES, key)||isReviewedCatalogGuide(key));

export function templateGuide(templateId, ref) {
  const key = templateId + '/' + ref;
  return isSeatGuide(key) ? { key, version: GUIDANCE_VERSION } : null;
}

export function parseGuideRef(input, where) {
  if (input == null) return { guide: null, note: null };
  if (typeof input !== 'object' || Array.isArray(input)) throw new InputError(where + ' guide must be an object with a key and a version.');
  const extra = Object.keys(input).filter((k) => k !== 'key' && k !== 'version');
  if (extra.length) throw new InputError(where + ' guide has an unknown field "' + extra[0].slice(0, 40) + '".');
  if (typeof input.key !== 'string' || !KEY.test(input.key)) throw new InputError(where + ' guide has an invalid key.');
  if (typeof input.version !== 'string' || !VERSION.test(input.version)) throw new InputError(where + ' guide has an invalid version.');
  if(input.key.startsWith('catalog/')&&!isReviewedCatalogGuide(input.key))throw new InputError('Original reviewed catalog guidance unavailable; its binding cannot be silently removed.');
  if (!isSeatGuide(input.key)) {
    return { guide: null, note: where + ': its working guide "' + input.key + '" is not one this Staffmor has, so it was left off. The seat keeps its saved role description.' };
  }
  return { guide: { key: input.key, version: input.version }, note: null };
}

export function parseGuideChoice(input) {
  if (input === null) return null;
  if (typeof input !== 'string' || !isSeatGuide(input)) throw new InputError('Choose one of the working guides Staffmor has, or none.');
  return { key: input, version: isReviewedCatalogGuide(input)?'1.0.0':GUIDANCE_VERSION };
}

const text = (r) => [r.mission, r.style && 'Working style: ' + r.style + ' A personality the owner gave this seat comes first.', r.instructions, r.practice].filter(Boolean).join('\n\n');

export function guideForWork(seat) {
  if (seat === null) {
    const { COORDINATOR_ADDITION, RECIPES } = roleGuidance();
    return { for: 'Staffmor', key: COORDINATOR_KEY, version: GUIDANCE_VERSION, taskReadinessVersion:TASK_READINESS_GUIDANCE_VERSION, text: TASK_READINESS_GUIDANCE + '\n\n' + COORDINATOR_CATALOG_GUIDANCE + '\n\n' + COORDINATOR_ADDITION.join('\n\n') + '\n\n' + CONVERSATION_GUIDANCE + '\n\n' + text(RECIPES[COORDINATOR_KEY]) + '\n\n' + CLOSEOUT_GUIDANCE };
  }
  if(seat.guide?.key?.startsWith('catalog/')){const g=reviewedCatalogGuidance(seat.guide);return {for:seat.name,...g,taskReadinessVersion:TASK_READINESS_GUIDANCE_VERSION,text:TASK_READINESS_GUIDANCE+'\n\n'+CONVERSATION_GUIDANCE+'\n\n'+g.text+'\n\n'+CLOSEOUT_GUIDANCE};}
  if (!seat.guide || !isSeatGuide(seat.guide.key)) return {for: seat.name, key: null, version: GUIDANCE_VERSION, taskReadinessVersion:TASK_READINESS_GUIDANCE_VERSION, text:TASK_READINESS_GUIDANCE+'\n\n'+CLOSEOUT_GUIDANCE};
  const { RECIPES, AGENCY_CHOICES, AGENCY_AUTHORITY } = roleGuidance();
  const recipe=RECIPES[seat.guide.key],catalog=AGENCY_CHOICES[seat.guide.key];
  const ownerJob=catalog&&typeof seat.job==='string'&&seat.job.trim()&&seat.job!==recipe.job?'Current owner role description: '+seat.job:null;
  return { for: seat.name, key: seat.guide.key, version: GUIDANCE_VERSION, taskReadinessVersion:TASK_READINESS_GUIDANCE_VERSION,
    ...(catalog?{contentVersion:catalog.contentVersion,catalog:catalog.catalog}:{}),
    text: [TASK_READINESS_GUIDANCE,CONVERSATION_GUIDANCE,catalog&&AGENCY_AUTHORITY,ownerJob,text(recipe),CLOSEOUT_GUIDANCE].filter(Boolean).join('\n\n') };
}

export function guideChoices() {
  const { RECIPES, OPTIONAL_GUIDES, AGENCY_CHOICES } = roleGuidance();
  return Object.entries(RECIPES)
    .filter(([key]) => key !== COORDINATOR_KEY)
    .map(([key, r]) => ({ key, name: r.name, job: r.job, ...(OPTIONAL_GUIDES.includes(key) ? { optional: true } : {}), ...(AGENCY_CHOICES[key] || {}) })).concat(reviewedCatalogChoices());
}
