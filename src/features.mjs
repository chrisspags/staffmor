import { PLANS, ACTIVATIONS, notActivatedError, overLimitError } from './contract.mjs';
import { InputError } from './validate.mjs';

export const FEATURES = Object.freeze([
  'org.create',
  'org.import',
  'org.export',
  'channels.create',
  'work.assign',
  'work.handoff',
  'assistant.bridge',
  'members.invite',
  'devices.pair',
  'simulator',
]);

export const PAID_OFFICE = Object.freeze(['members.invite', 'devices.pair']);

const EVERYTHING = new Set(FEATURES);
const PLAN_FEATURES = Object.freeze({ starter: EVERYTHING, team: EVERYTHING, organization: EVERYTHING });

export function allows(planId, feature) {
  if (!FEATURES.includes(feature) || !Object.hasOwn(PLANS, planId)) return false;
  return PLAN_FEATURES[planId].has(feature);
}

export function requireFeature(planId, feature, activation = null, seats = null) {
  if (!allows(planId, feature)) {
    throw new InputError('This action is not included in your plan.', { status: 403, code: 'FEATURE_NOT_IN_PLAN' });
  }
  if (PAID_OFFICE.includes(feature) && activation != null && !(Object.hasOwn(ACTIVATIONS, activation) && ACTIVATIONS[activation].working)) {
    throw notActivatedError(activation);
  }
  if (PAID_OFFICE.includes(feature) && seats && seats.limit != null && seats.used > seats.limit) {
    throw overLimitError(seats.used, seats.limit);
  }
}
