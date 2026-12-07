const help = (id, label) => ({ id, label });

export const ASSISTANTS = Object.freeze([
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' },
]);

export const FIRST_CHOICES = Object.freeze([
  { label: 'Start something', workType: 'company' },
  { label: 'Grow my business', workType: 'business' },
  { label: 'Get more done at work', workType: 'work' },
]);

export const WORK_TYPES = Object.freeze([
  { id: 'company', label: 'Starting or growing a company', template: 'company-starter', help: [help('marketing', 'Marketing and SEO'), help('revenue', 'Pricing, sales and revenue'), help('product', 'Building the product'), help('platform', 'Backend, integrations and reliability')] },
  { id: 'work', label: 'Getting more done at work', template: 'work-team', help: [help('research', 'Research'), help('writing', 'Writing and editing'), help('planning', 'Planning and follow-up'), help('numbers', 'Numbers and reporting')] },
  { id: 'business', label: 'Running a small business', template: 'front-office', help: [help('customers', 'Answering customers'), help('books', 'Bookkeeping'), help('marketing', 'Marketing'), help('operations', 'Scheduling and operations')] },
  { id: 'content', label: 'Content or media', template: 'content-studio', help: [help('research', 'Research'), help('writing', 'Writing'), help('social', 'Social posts'), help('calendar', 'Editing and the calendar')] },
  { id: 'software', label: 'Building software', template: 'software-team', help: [help('features', 'New features'), help('testing', 'Testing'), help('docs', 'Documentation'), help('releases', 'Releases')] },
  { id: 'sales', label: 'Sales and business development', template: 'sales-team', help: [help('prospects', 'Prospect research'), help('outreach', 'Outreach'), help('pipeline', 'Pipeline reporting')] },
  { id: 'general', label: 'Something else', template: 'company-starter', help: [help('research', 'Research'), help('writing', 'Writing'), help('planning', 'Planning'), help('coding', 'Coding')] },
]);

