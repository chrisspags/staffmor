import { digest, exactKeys, requireValue, strings } from './learning-policy.mjs';

export const CLOSEOUT_GUIDANCE = 'At an actual done/failed closeout, assess one reusable lesson inside the current turn. Supply finding, change, check, result, evidence and appliesTo, or lesson:null for routine work. Keep original evidence and scope; distinguish source tests from installed behavior and unknowns. No extra announcement, reflection job or automatic instruction change. Completion delivery never waits for learning processing. For a genuinely completed finite deliverable inside a continuing original assignment, report working with finiteCloseout:{version:1,key:<stable original finite result key>,state:done|failed,title:<completed scope>} and lesson, keeping the original clientId for retry. This closes only that finite result; never mark an unfinished umbrella done. Use original same-room message evidence, not external paths or routine release inference.';

export function normalizeAssessment(value) {
  if (value === undefined || value === null) return value;
  exactKeys(value, ['finding', 'change', 'check', 'result', 'evidence', 'appliesTo']);
  const result = {};
  for (const field of ['finding', 'change', 'check', 'result', 'appliesTo']) {
    const max = field === 'appliesTo' ? 200 : 400;
    requireValue(typeof value[field] === 'string' && value[field].trim().length > 0 && value[field].length <= max, 'INVALID_CLOSEOUT');
    result[field] = value[field].trim();
  }
  requireValue(Array.isArray(value.evidence) && value.evidence.length > 0 && value.evidence.length <= 3, 'INVALID_CLOSEOUT');
  result.evidence = value.evidence.map(ref => {
    requireValue(typeof ref === 'string' && ref.trim().length > 0 && ref.length <= 500, 'INVALID_CLOSEOUT');
    return ref.trim();
  });
  requireValue(new Set(result.evidence).size === result.evidence.length, 'INVALID_CLOSEOUT');
  return result;
}

export function proposalFor(lesson, referenceId, classification) {
  return {
    lessonKey: 'lesson_' + digest([lesson.finding, lesson.appliesTo]),
    polarity: 'procedure',
    evidenceIds: [referenceId],
    taskKinds: strings(classification?.taskKinds),
    requirements: classification?.requirements?.length ? strings(classification.requirements) : [],
    content: {
      when: lesson.appliesTo,
      do: lesson.change,
      avoid: 'Do not generalize beyond this scoped observation: ' + lesson.finding,
      check: lesson.check,
      limitation: 'Observed closeout: ' + lesson.result + ' This is proposed advice pending independent evaluation; it grants no permission and owner instructions take precedence.',
    },
  };
}
