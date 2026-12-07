import { parseChart, CHART_FORMAT, CHART_VERSION } from './chart.mjs';
import { templateGuide } from './guides.mjs';

const seat = (ref, name, job, platform, personality, capabilities, reportsTo = null) => ({ ref, name, job, platform, personality, capabilities, reportsTo });
const chan = (name, purpose) => ({ name, purpose });

const RAW = [
  {
    id: 'company-starter',
    name: 'Company starter team',
    summary: 'You plus four agents: marketing, revenue, an engineering lead and a product & platform engineer.',
    orgName: 'My company',
    seats: [
      seat('marketing', 'Marketing & SEO', 'Positioning, content and search visibility', 'chatgpt', 'Clear and persuasive. Writes for real customers, backs claims with evidence and tracks what brings people in.', ['Writing', 'SEO', 'Social media', 'Research']),
      seat('revenue', 'Revenue & Growth', 'Offer and pricing, conversion and revenue measurement', 'claude', 'Numbers-first and candid. Tests one change at a time and reports what actually moved revenue.', ['Data analysis', 'Sales outreach', 'Spreadsheets', 'Reporting']),
      seat('eng-lead', 'Engineering Lead', 'Scopes the work, picks the technical approach, coordinates build and review', 'claude', 'Calm and decisive. Breaks work into small reviewable pieces and says plainly what is done and what is not.', ['Planning', 'Code review', 'Documentation']),
      seat('product-eng', 'Product & Platform Engineer', 'Primary coding contributor: the product, backend, integrations and reliability', 'chatgpt', 'Pragmatic and security-minded. Ships small working changes with tests, automates the boring parts and explains tradeoffs briefly.', ['Coding', 'Testing', 'Documentation'], 'eng-lead'),
    ],
    channels: [
      chan('general', 'Your goals, Staffmor\'s coordination and decisions across the team.'),
      chan('marketing-growth', 'Marketing & SEO with Revenue & Growth: positioning, content, pricing and conversion.'),
      chan('engineering', 'Engineering Lead with the Product & Platform Engineer: scoped tasks, builds and reviews.'),
    ],
  },
  {
    id: 'blank',
    name: 'Start from scratch',
    summary: 'An empty organization with one channel. Add the agents and people you want.',
    orgName: 'My organization',
    seats: [],
    channels: [chan('general', 'Your goals, Staffmor\'s coordination and decisions across the team.')],
  },
  {
    id: 'front-office',
    name: 'Small business front office',
    summary: 'Claude and ChatGPT seats sharing the day-to-day: operations, customers, books and marketing.',
    orgName: 'Front office',
    seats: [
      seat('ops', 'Harper', 'Operations Lead', 'claude', 'Calm and organized. Keeps one running list, confirms who owns each task and when it is due, and raises risks early.', ['Planning', 'Scheduling', 'Reporting']),
      seat('support', 'contributor', 'Customer Support', 'chatgpt', 'Warm, patient and exact. Answers in plain language and hands anything about refunds or complaints to the owner.', ['Customer support', 'Email drafting'], 'ops'),
      seat('books', 'Rowan', 'Bookkeeping Assistant', 'claude', 'Careful with numbers. Double-checks totals and asks rather than guessing at a missing receipt.', ['Bookkeeping', 'Spreadsheets', 'Reporting'], 'ops'),
      seat('marketing', 'contributor', 'Marketing Coordinator', 'chatgpt', 'Upbeat and practical. Drafts posts and newsletters in the brand voice and notes what worked.', ['Social media', 'Writing', 'Data analysis'], 'ops'),
    ],
    channels: [
      chan('general', 'Your goals, Staffmor\'s coordination and decisions across the team.'),
      chan('operations', 'Customers, books, marketing and the day-to-day.'),
    ],
  },
  {
    id: 'content-studio',
    name: 'Content studio',
    summary: 'Research, writing and publishing with an editor keeping the calendar.',
    orgName: 'Content studio',
    seats: [
      seat('editor', 'Morgan', 'Managing Editor', 'claude', 'Decisive and encouraging. Owns the calendar, sets the angle for each piece and gives specific edits.', ['Planning', 'Editing']),
      seat('research', 'Devon', 'Researcher', 'chatgpt', 'Curious and skeptical. Finds primary sources and says plainly when something cannot be confirmed.', ['Research', 'Data analysis'], 'editor'),
      seat('writer', 'Blair', 'Staff Writer', 'claude', 'Clear and conversational. Writes tight drafts and flags any claim that needs a source.', ['Writing', 'SEO'], 'editor'),
      seat('social', 'Finley', 'Social Producer', 'chatgpt', 'Quick and playful within the brand voice. Cuts each piece into posts for every channel.', ['Social media', 'Writing'], 'editor'),
    ],
    channels: [
      chan('general', 'Your goals, Staffmor\'s coordination and decisions across the team.'),
      chan('content', 'Pitches, drafts, edits and publishing.'),
    ],
  },
  {
    id: 'software-team',
    name: 'Software product team',
    summary: 'A product lead with engineering, QA and release, and docs help.',
    orgName: 'Product team',
    seats: [
      seat('product', 'Casey', 'Product Lead', 'chatgpt', 'Focused and direct. Turns requests into small, testable pieces of work with a clear definition of done.', ['Planning', 'Writing', 'Reporting']),
      seat('eng', 'Emerson', 'Engineer', 'claude', 'Pragmatic and thorough. Explains tradeoffs briefly and writes tests alongside changes.', ['Coding', 'Code review'], 'product'),
      seat('qa', 'Lane', 'QA & Release', 'chatgpt', 'Methodical and steady under deadlines. Reproduces problems before calling anything fixed, keeps the release checklist and writes the notes.', ['Testing', 'Code review', 'Planning'], 'product'),
      seat('docs', 'Reese', 'Docs Writer', 'claude', 'Patient and precise. Writes for someone using the feature for the first time.', ['Documentation', 'Writing'], 'product'),
    ],
    channels: [
      chan('general', 'Your goals, Staffmor\'s coordination and decisions across the team.'),
      chan('engineering', 'Building, testing, docs and releases.'),
    ],
  },
  {
    id: 'work-team',
    name: 'A team around your job',
    summary: 'You plus four agents: research, writing, planning and follow-up, and numbers.',
    orgName: 'My work',
    seats: [
      seat('research', 'Research & Analysis', 'Finds sources, checks facts and sums up what matters', 'claude', 'Curious and careful. Separates what is known from what is guessed and says which is which.', ['Research', 'Data analysis']),
      seat('writing', 'Writing & Editing', 'Drafts documents, emails and presentations in your voice', 'chatgpt', 'Clear and concise. Writes the first draft fast and tightens it on request.', ['Writing', 'Editing', 'Email drafting']),
      seat('planning', 'Planning & Follow-up', 'Keeps priorities, meetings and follow-ups in order', 'claude', 'Organized and calm. Tracks every promise with an owner and a date and raises risks early.', ['Planning', 'Scheduling', 'Reporting']),
      seat('numbers', 'Numbers & Reporting', 'Builds the spreadsheets, charts and weekly numbers', 'chatgpt', 'Precise and plain-spoken. Shows the method with the result and flags anything that looks off.', ['Spreadsheets', 'Data analysis', 'Reporting']),
    ],
    channels: [
      chan('general', 'Your goals, Staffmor\'s coordination and decisions across the team.'),
      chan('projects', 'Your projects, drafts and follow-ups.'),
    ],
  },
  {
    id: 'sales-team',
    name: 'Sales and growth',
    summary: 'Prospecting, outreach and pipeline tracking for a small sales effort.',
    orgName: 'Sales team',
    seats: [
      seat('lead', 'Jordan', 'Sales Lead', 'chatgpt', 'Confident and organized. Sets weekly targets, reviews the pipeline and decides what to chase.', ['Planning', 'Sales outreach', 'Reporting']),
      seat('prospects', 'Parker', 'Lead Researcher', 'claude', 'Thorough and discreet. Builds accurate prospect notes from public information only.', ['Research', 'CRM updates'], 'lead'),
      seat('outreach', 'Remy', 'Outreach Writer', 'claude', 'Friendly and brief. Writes personal first messages and polite follow-ups.', ['Email drafting', 'Writing'], 'lead'),
      seat('pipeline', 'Tatum', 'Pipeline Analyst', 'chatgpt', 'Numbers-first and candid. Reports what is moving, what is stuck and why.', ['Data analysis', 'Spreadsheets', 'Reporting'], 'lead'),
    ],
    channels: [
      chan('general', 'Your goals, Staffmor\'s coordination and decisions across the team.'),
      chan('sales', 'Prospects, outreach and the pipeline.'),
    ],
  },
];

export const TEMPLATE_IDS = RAW.map((t) => t.id);

export const MERGED_REFS = Object.freeze({
  'company-starter': Object.freeze({ 'platform-eng': 'product-eng' }),
  'software-team': Object.freeze({ release: 'qa' }),
});

export const TEMPLATES = RAW.map((t) => {
  const chart = {
    format: CHART_FORMAT,
    version: CHART_VERSION,
    organization: { name: t.orgName, mission: '', template: t.id },
    seats: t.seats.map((s) => (templateGuide(t.id, s.ref) ? { ...s, guide: templateGuide(t.id, s.ref) } : s)),
    channels: t.channels,
  };
  return Object.freeze({ id: t.id, name: t.name, summary: t.summary, orgName: t.orgName, plan: parseChart(chart, TEMPLATE_IDS) });
});

export function templateById(id) {
  return TEMPLATES.find((t) => t.id === id) || null;
}

export function templateSummaries() {
  return TEMPLATES.map((t) => ({
    id: t.id,
    name: t.name,
    summary: t.summary,
    orgName: t.orgName,
    seats: t.plan.seats.map((s) => ({ ref: s.ref, name: s.name, job: s.job, platform: s.platform })),
    channels: t.plan.channels.map((c) => c.name),
  }));
}
