import { InputError, obj, str, oneOf } from './validate.mjs';
import { orgFields } from './contract.mjs';
import { templateById, MERGED_REFS } from './templates.mjs';
import { WORK_TYPES, ASSISTANTS } from './worktypes.mjs';

export { WORK_TYPES, ASSISTANTS };

export const ANSWERS_FORMAT = 'staffmor.setup-answers';
export const workTypeById = (id) => WORK_TYPES.find((w) => w.id === id) || null;

export function parseAnswers(input) {
  obj(input, 'The setup answers', ['format', 'version', 'workType', 'helpFirst', 'note', 'orgName', 'team', 'assistant', 'planIntent', 'source', 'savedAt'], ['format', 'version']);
  if (input.format !== ANSWERS_FORMAT) throw new InputError('This is not a Staffmor setup file.');
  if (input.version !== 1) throw new InputError('This setup file was made by a newer Staffmor. Update Staffmor, then try again.');
  const workType = workTypeById(input.workType == null ? 'company' : oneOf(input.workType, 'The kind of work', WORK_TYPES.map((w) => w.id)));
  const helpIds = workType.help.map((x) => x.id);
  if (input.helpFirst != null && !Array.isArray(input.helpFirst)) throw new InputError('What to help with first must be a list.');
  const helpFirst = [];
  for (const h of input.helpFirst ?? []) {
    oneOf(h, 'What to help with first', helpIds);
    if (!helpFirst.includes(h)) helpFirst.push(h);
  }
  const note = input.note == null ? '' : str(input.note, 'The note for your team', { max: 1000, multiline: true });
  const orgName = input.orgName == null || input.orgName === '' ? '' : orgFields({ name: input.orgName }, 'The organization').name;
  const template = templateById(workType.template);
  const refs = template.plan.seats.map((s) => s.ref);
  const merged = MERGED_REFS[template.id] || {};
  const current = (r) => (Object.hasOwn(merged, r) ? merged[r] : r);
  let keep = refs;
  const platforms = {};
  if (input.team != null) {
    obj(input.team, 'The team adjustments', ['keep', 'platforms']);
    if (input.team.keep != null) {
      if (!Array.isArray(input.team.keep)) throw new InputError('The seats to keep must be a list.');
      keep = [];
      for (const r of input.team.keep) {
        oneOf(r, 'A seat to keep', [...refs, ...Object.keys(merged)]);
        if (!keep.includes(current(r))) keep.push(current(r));
      }
    }
    if (input.team.platforms != null) {
      obj(input.team.platforms, 'The platform choices', [...refs, ...Object.keys(merged)]);
      for (const [r, p] of Object.entries(input.team.platforms)) {
        const choice = oneOf(p, 'The platform for ' + r, ['claude', 'chatgpt']);
        if (r === current(r) || !Object.hasOwn(input.team.platforms, current(r))) platforms[current(r)] = choice;
      }
    }
  }
  const assistant = input.assistant == null ? null : oneOf(input.assistant, 'The coding assistant', ASSISTANTS.map((a) => a.id));
  if (input.planIntent != null) oneOf(input.planIntent, 'The chosen plan', ['starter', 'team', 'organization']);
  if (input.source != null) str(input.source, 'The source', { max: 40 });
  if (input.savedAt != null) str(input.savedAt, 'The save time', { max: 40 });
  return { workType: workType.id, helpFirst, note, orgName, keep, platforms, assistant, templateId: template.id };
}

export function planFromAnswers(answers) {
  const template = templateById(answers.templateId);
  const plan = structuredClone(template.plan);
  const kept = new Set(answers.keep);
  const byRef = new Map(plan.seats.map((s) => [s.ref, s]));
  for (const seat of plan.seats) {
    let up = seat.reportsToRef;
    while (up != null && !kept.has(up)) up = byRef.get(up).reportsToRef;
    seat.reportsToRef = up;
    if (answers.platforms[seat.ref]) seat.platform = answers.platforms[seat.ref];
  }
  plan.seats = plan.seats.filter((s) => kept.has(s.ref));
  if (answers.orgName) plan.org.name = answers.orgName;
  const work = workTypeById(answers.workType);
  plan.org.setup = {
    workType: answers.workType,
    workTypeLabel: work.label,
    helpFirst: answers.helpFirst.map((id) => work.help.find((x) => x.id === id).label),
    note: answers.note,
    assistant: answers.assistant,
  };
  return plan;
}
