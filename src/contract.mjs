import { InputError, obj, str, strList, oneOf } from './validate.mjs';
import { PLATFORM_IDS } from './providers.mjs';

export const PLANS = Object.freeze({
  starter: Object.freeze({ id: 'starter', label: 'Starter', enabledSeatLimit: 5, seatBasis: 'humans-and-agents' }),
  team: Object.freeze({ id: 'team', label: 'Team', enabledSeatLimit: 10, seatBasis: 'humans-and-agents' }),
  organization: Object.freeze({ id: 'organization', label: 'Organization', enabledSeatLimit: null, seatBasis: 'humans-and-agents' }),
});
export const DEFAULT_PLAN = 'organization';

export function planById(id) {
  const plan = Object.hasOwn(PLANS, id) ? PLANS[id] : null;
  if (!plan) throw new InputError('Unknown plan "' + String(id).slice(0, 40) + '". Use one of: ' + Object.keys(PLANS).join(', ') + '.');
  return plan;
}

export const LIMITS = Object.freeze({
  orgName: 80,
  mission: 500,
  seatName: 40,
  job: 80,
  personality: 600,
  capabilities: 12,
  capability: 40,
  channels: 20,
  channelPurpose: 200,
  message: 1000000,
  preference: 280,
  preferences: 40,
  totalProfiles: 1000,
});

export const CAPABILITY_SUGGESTIONS = Object.freeze([
  'Research', 'Writing', 'Editing', 'Planning', 'Scheduling', 'Email drafting', 'Customer support',
  'Data analysis', 'Spreadsheets', 'Bookkeeping', 'Social media', 'SEO', 'Design review', 'Coding',
  'Code review', 'Testing', 'Documentation', 'Sales outreach', 'CRM updates', 'Reporting',
]);

export function orgFields(input, where, { partial = false } = {}) {
  obj(input, where, ['name', 'mission'], partial ? [] : ['name']);
  const out = {};
  if (Object.hasOwn(input, 'name')) out.name = str(input.name, where + ' name', { min: 1, max: LIMITS.orgName });
  if (Object.hasOwn(input, 'mission')) out.mission = str(input.mission, where + ' mission', { max: LIMITS.mission, multiline: true });
  return out;
}

export const SEAT_KEYS = ['name', 'job', 'platform', 'personality', 'capabilities'];

export function seatFields(input, where, { partial = false, extraKeys = [] } = {}) {
  obj(input, where, [...SEAT_KEYS, ...extraKeys], partial ? [] : ['name']);
  const out = {};
  if (Object.hasOwn(input, 'name')) out.name = str(input.name, where + ' name', { min: 1, max: LIMITS.seatName });
  if (Object.hasOwn(input, 'job') && input.job) out.job = str(input.job, where + ' job', { min: 1, max: LIMITS.job }); else if (!partial) out.job = 'Agent';  
  if (Object.hasOwn(input, 'platform')) out.platform = oneOf(input.platform, where + ' platform', PLATFORM_IDS);
  if (Object.hasOwn(input, 'personality')) {
    out.personality = str(input.personality, where + ' personality', { max: LIMITS.personality, multiline: true });
  }
  if (Object.hasOwn(input, 'capabilities')) {
    out.capabilities = strList(input.capabilities, where + ' capabilities', { max: LIMITS.capabilities, itemMax: LIMITS.capability });
  }
  return out;
}

export function seatLimitError(plan, { status = 409, detail = '' } = {}) {
  return new InputError(
    (detail ? detail + ' ' : '') +
      'The ' + plan.label + ' plan includes ' + plan.enabledSeatLimit + ' seats for people and AI agents, in any combination, and all of them are in use. ' +
      'Archive an agent or remove a person to free one, or move the organization to a larger plan.',
    { status, code: 'SEAT_LIMIT' },
  );
}

export const ACTIVATIONS = Object.freeze({
  preview: Object.freeze({ id: 'preview', label: 'Preview', working: false }),
  active: Object.freeze({ id: 'active', label: 'Active', working: true }),
  sandbox: Object.freeze({ id: 'sandbox', label: 'Sandbox', working: true }),
  development: Object.freeze({ id: 'development', label: 'Development', working: true }),
  lapsed: Object.freeze({ id: 'lapsed', label: 'Lapsed', working: false }),
});

export function overLimitError(used, limit) {
  return new InputError(
    'This office has ' + used + ' people and agents, and its plan includes ' + limit + ' seats, so new work, invitations and devices are paused. ' +
      'Every record stays. Archive an agent or remove a person, or move to a larger plan, and work resumes.',
    { status: 403, code: 'OVER_LIMIT' },
  );
}

export function notActivatedError(activation) {
  return new InputError(
    activation === 'lapsed'
      ? "This Staffmor office's subscription has ended, so new work, invitations and devices are paused. Every record stays readable and exportable. Renew to continue."
      : "This Staffmor office isn't activated yet, so its work queue, invitations and devices are closed. Setup, the team roster and every record work as usual. Activate it to put the team to work.",
    { status: 403, code: activation === 'lapsed' ? 'LAPSED' : 'NOT_ACTIVATED' },
  );
}
