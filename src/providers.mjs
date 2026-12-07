
export const PLATFORMS = Object.freeze({
  claude: Object.freeze({ id: 'claude', label: 'Claude', maker: 'Anthropic' }),
  chatgpt: Object.freeze({ id: 'chatgpt', label: 'ChatGPT', maker: 'OpenAI' }),
  connector: Object.freeze({ id: 'connector', label: 'Another agent', maker: '' }),
  unassigned: Object.freeze({ id: 'unassigned', label: 'Not chosen', maker: '' }),
});
export const PLATFORM_IDS = Object.keys(PLATFORMS);

const ALL = PLATFORM_IDS;

export const CONNECTIONS = Object.freeze([
  {
    id: 'assistant',
    label: 'Your own app on this computer (Claude Code or Codex)',
    platforms: ALL,
    available: true,
    runsWork: true,
    description: 'Claude seats are worked by Claude Code and ChatGPT seats by Codex, each with your own account, when you open this workspace folder in it and ask it to check Staffmor for work. If you use only one of them, it covers the whole team.',
  },
  {
    id: 'simulator',
    label: 'Simulator (routing check)',
    platforms: ALL,
    available: true,
    runsWork: false,
    description: 'Confirms an assignment or handoff reached the seat. No AI model is called and no work is done.',
  },
  {
    id: 'claude-account',
    label: 'Claude account sign-in',
    platforms: ['claude'],
    available: false,
    runsWork: true,
    description: 'Planned: connect your own Claude account where Anthropic supports sign-in for third-party apps. Not available in this preview.',
  },
  {
    id: 'anthropic-api',
    label: 'Anthropic API key',
    platforms: ['claude'],
    available: false,
    runsWork: true,
    description: 'Planned: run the seat on Claude models through the Anthropic API with your own key and usage. An API key is not a Claude.ai subscription. Not available in this preview.',
  },
  {
    id: 'chatgpt-account',
    label: 'ChatGPT account sign-in',
    platforms: ['chatgpt'],
    available: false,
    runsWork: true,
    description: 'Planned where OpenAI offers approved Sign in with ChatGPT for third-party apps (currently limited to approved partners). Not available in this preview.',
  },
  {
    id: 'openai-api',
    label: 'OpenAI API key',
    platforms: ['chatgpt'],
    available: false,
    runsWork: true,
    description: 'Planned: run the seat on OpenAI models through the OpenAI API with your own key and usage. An API key is not a ChatGPT subscription. Not available in this preview.',
  },
]);

export const connectionById = (id) => CONNECTIONS.find((c) => c.id === id) || null;

export const platformLabel = (id) => (PLATFORMS[id] || PLATFORMS.unassigned).label;
const platformNote = (seat) => (seat && seat.platform && seat.platform !== 'unassigned' ? ' (' + platformLabel(seat.platform) + ' seat)' : '');
const seatLabel = (seat) => seat.name + platformNote(seat);

export const DELIVERY_STATES = Object.freeze(['waiting-for-assistant', 'simulated', 'handed-off', 'working', 'needs-owner', 'done', 'failed']);

export function deliverTo(seat, { from = null } = {}) {
  if (seat && seat.runtime === 'simulator') {
    return {
      state: 'simulated',
      reportedBy: 'simulator',
      detail: 'Routing check only: the simulator confirmed delivery. No AI model ran.',
      note: from
        ? 'Simulated routing check: ' + seatLabel(seat) + ' received this task with its context, handed off from ' + seatLabel(from) +
          '. No AI model was called and no work was done.'
        : 'Simulated routing check: this assignment reached ' + seat.name + "'s inbox" + platformNote(seat) + '. No AI model was called and no work was done.',
    };
  }
  const who = seat ? seat.name : 'Staffmor';
  return {
    state: 'waiting-for-assistant',
    reportedBy: 'staffmor',
    detail: 'Saved for ' + who + '. Nothing runs until your coding assistant picks it up: open this workspace folder in Claude Code or Codex and ask it to check Staffmor for work.',
    note: null,
  };
}
