const tile = (id, title, request) => Object.freeze({ id, title, request });

export const STARTERS = Object.freeze({
  grow: tile('grow', 'Grow my business', 'Find three ways to bring in more customers this month, with the first step for each and who on the team takes it.'),
  build: tile('build', 'Build something', 'Build a simple [tool or page] that helps me [goal]. Start with the smallest version I can try today.'),
  research: tile('research', 'Research a decision', 'Help me decide [the decision]. Lay out the options, what each costs and risks, and your recommendation.'),
  plan: tile('plan', 'Plan my week', "Plan my week: what's due, what's waiting on me, and the three most useful things the team can finish by Friday."),
  write: tile('write', 'Draft something', 'Draft [the piece] for [who it is for]. Keep it short, and give me two versions to choose from.'),
});

const BY_WORK = {
  company: ['grow', 'build', 'research', 'plan'],
  business: ['grow', 'write', 'plan', 'research'],
  work: ['plan', 'research', 'write', 'build'],
  content: ['write', 'research', 'plan', 'grow'],
  software: ['build', 'research', 'plan', 'write'],
  sales: ['grow', 'research', 'write', 'plan'],
  general: ['build', 'research', 'plan', 'write'],
};
const BUILDS = /\b(engineer|engineering|developer|coding|code|software|product|platform|build|builds|infrastructure|release)/i;
const GROWS = /\b(sales|marketing|seo|growth|revenue|conversion|customers?|outreach)/i;

export function startersFor(snapshot) {
  const workType = snapshot.org.setup && snapshot.org.setup.workType;
  let ids = BY_WORK[workType];
  if (!ids) {
    const jobs = snapshot.seats.filter((s) => s.enabled).map((s) => s.name + ' ' + s.job + ' ' + (s.capabilities || []).join(' '));
    ids = [jobs.some((j) => GROWS.test(j)) && 'grow', jobs.some((j) => BUILDS.test(j)) && 'build', 'research', 'plan', 'write'].filter(Boolean).slice(0, 4);
  }
  return ids.map((id) => STARTERS[id]);
}
