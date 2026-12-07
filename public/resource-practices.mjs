export const RESOURCE_PRACTICES=Object.freeze({
 format:'staffmor.resource-practices',version:1,
 capabilities:Object.freeze({read:'existing authenticated coordination API',commands:'original assigned task and current claim',routineEvents:'durable resource ledger',currentMode:'read from current server; never inferred',cutover:'not automatic',pause:'no process-kill or text-triggered pause'}),
 rules:Object.freeze([
  'Read current resource authority before machine-heavy work. Shadow, unavailable, stale or expired state never proves availability; retain the existing safety guard.',
  'Use your own enabled seat, original assigned task, current work claim, revision/generation and bounded lease. Preserve the exact command retry identity; reconcile an uncertain receipt before running work.',
  'Only an established enforced authority permits quiet structured claim/renew/release without chat posts. Until equivalent admission and cleanup are verified, preserve the original guard and historical records.',
  'Release only your own exact reservation after its operation and children finish, with the original cleanup receipt. Expiry requires verified recovery, never automatic takeover or foreign process interruption.',
  'For an urgent need, recheck the actual holder and send one specific deduplicated request at the authorized original route. A request is not an interruption or permission expansion.',
  'Use on-demand or bounded foreground reads. Pause supported hidden activity reads, recover the same original pending receipt on return, and retain foreground responsiveness.',
  'Use concise relevant authorized context: current requirements, recorded evidence and superseded advice remain distinct. Keep private project context within its scope; do not load all history merely to resume.',
  'Report only original saved, queued, delivered or acknowledged states proven by receipts. An offline or unbound actor is not working, paused or finished. Readiness and guidance are not actual execution.'
 ])
});
export function resourcePracticesText({api=null}={}){
 const endpoint=api?api+'/coordination/resources':'/api/orgs/<org>/coordination/resources';
 return [
  '# Staffmor resource practices v'+RESOURCE_PRACTICES.version+' (pointer)',
  '',
  'The live resource authority governs: GET '+endpoint+' with your own seat\'s key, before machine-heavy work. Shadow/unavailable/stale never proves availability.',
  'Use your own seat, task, claim and lease; release only your own reservation, after your children finish, with the cleanup receipt. Full contract: app/public/resource-practices.mjs.',
  '',
 ].join('\n');
}
