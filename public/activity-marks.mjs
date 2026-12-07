export const ACTIVITY = Object.freeze({
 working:{label:'Working',shape:'<path d="M6.1 4.2a8 8 0 1 1-2 10.1"/><circle cx="6.1" cy="4.2" r="1.5" fill="currentColor" stroke="none"/>'},
 idle:{label:'Idle',shape:'<circle cx="12" cy="12" r="8"/>'},
 waiting:{label:'Waiting for approval',shape:'<circle cx="12" cy="12" r="8"/><path d="M9.5 9v6m5-6v6"/>'},
 disconnected:{label:'Disconnected',shape:'<circle cx="12" cy="12" r="8"/><path d="m6.4 6.4 11.2 11.2"/>'},
 unknown:{label:'Unknown',shape:'<circle cx="12" cy="12" r="8" stroke-dasharray="1 3"/><path d="M9 12h6"/>'}
});
export function activitySvg(state){const key=Object.hasOwn(ACTIVITY,state)?state:'unknown';return `<svg class="rail-activity-mark" data-activity="${key}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ACTIVITY[key].shape}</svg>`;}
