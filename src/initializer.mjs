import { InputError } from './validate.mjs';
import { orgFields } from './contract.mjs';
import { parseChart } from './chart.mjs';
import { TEMPLATE_IDS, templateById } from './templates.mjs';
import { parseAnswers, planFromAnswers } from './answers.mjs';

export const DEFAULT_TEMPLATE = 'company-starter';

const RULES = [
  ['company-starter', /\b(company|companies|startups?|founders?|founding|launch|launching|bootstrapped|saas|venture)\b/gi],
  ['software-team', /\b(software|apps?|code|coding|developers?|engineering|engineers?|devops|api|platform|github)\b/gi],
  ['software-team', /\b(dashboards?|trackers?|tracking|habits?|games?|calculators?|websites?|tools?|hobby|personal project|for myself|for my (?:kids|children|family|son|daughter))\b/gi],
  ['content-studio', /\b(content|blog|blogging|newsletters?|youtube|podcasts?|videos?|writing|writers?|media|publishing|publisher|creators?|editorial|articles?)\b/gi],
  ['sales-team', /\b(sales|leads?|pipeline|outreach|prospects?|prospecting|b2b|crm|deals?|quota|revenue)\b/gi],
  ['front-office', /\b(shop|store|bakery|restaurant|caf[eé]|salon|clinic|practice|agency|clients?|customers?|bookkeeping|invoices?|small business|firm|retail|orders?|appointments?)\b/gi],
  ['work-team', /\b(my job|at work|meetings?|presentations?|slides|emails?|inbox|manager|boss|colleagues?|coworkers?|deadlines?|spreadsheets?|analysts?|consultants?)\b/gi],
];

export function pickTemplate(description = '') {
  const scores = new Map();
  for (const [id, pattern] of RULES) scores.set(id, (scores.get(id) || 0) + (String(description).match(pattern) || []).length);
  let best = null;
  let bestScore = 0;
  for (const [id, score] of scores) {
    if (score > bestScore) {
      best = id;
      bestScore = score;
    }
  }
  return best || DEFAULT_TEMPLATE;
}

const GENERIC_FOLDER = /^(staffmor|workspace|org|organization|team|new folder|untitled folder|desktop|documents|downloads|tmp|temp)(\s*\d+)?$/i;

export function nameFromFolder(folderName, fallback) {
  const words = String(folderName || '')
    .replace(/[-_.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!words || GENERIC_FOLDER.test(words) || !/[a-z]/i.test(words)) return fallback;
  return words.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 80);
}

export function initializeOrganization(workspace, { answers, description, templateId, name, folderName, chart } = {}) {
  if (answers !== undefined) {
    const parsed = parseAnswers(answers);
    const plan = planFromAnswers(parsed);
    if (!parsed.orgName) plan.org.name = nameFromFolder(folderName, plan.org.name);
    return workspace.create(plan);
  }
  if (chart !== undefined) {
    const plan = parseChart(chart, TEMPLATE_IDS, workspace.plan);
    const store = workspace.create(plan);
    store.importNotes = plan.notes;
    return store;
  }
  const fields = orgFields({ ...(name != null && name !== '' ? { name } : {}), ...(description != null ? { mission: description } : {}) }, 'The organization', { partial: true });
  const chosen = templateId != null ? templateById(templateId) : templateById(pickTemplate(fields.mission || ''));
  if (!chosen) throw new InputError('Choose one of the starting teams: ' + TEMPLATE_IDS.join(', ') + '.');
  const plan = structuredClone(chosen.plan);
  plan.org.name = fields.name || nameFromFolder(folderName, chosen.orgName);
  if (fields.mission) plan.org.mission = fields.mission;
  return workspace.create(plan);
}
