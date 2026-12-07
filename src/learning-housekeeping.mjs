export function learningHousekeeping({workspace, learningForOrg, schedule = setTimeout, unschedule = clearTimeout,
  intervalMs = 5000, idleMs = 15000} = {}) {
  if (!workspace || typeof learningForOrg !== 'function') throw new Error('Owning learning host required');
  let timer = null, running = null, closed = false, started = false, cursor = 0;
  const abort = new AbortController();
  const plan = ms => {
    if (closed || !started || timer) return;
    timer = schedule(loop, ms);
    timer?.unref?.();
  };
  async function pass() {
    if (closed) return {state: 'closed'};
    const orgs = workspace.list();
    if (!orgs.length) return {state: 'idle'};
    const org = orgs[cursor++ % orgs.length];
    const host = learningForOrg(org.id);
    if (!host) return {state: 'disabled'};
    return host.drain({signal: abort.signal});
  }
  async function loop() {
    timer = null;
    if (closed || running) return;
    running = pass();
    let result;
    try {result = await running;}
    catch {result = {state: 'held', code: 'LEARNING_HELD'};}
    finally {running = null;}
    plan(result?.processed ? intervalMs : idleMs);
  }
  return {
    start() {if (closed || started) return; started = true; plan(intervalMs);},
    status: () => ({started, closed, running: Boolean(running), scheduled: Boolean(timer)}),
    async close() {
      closed = true;
      abort.abort();
      if (timer) {unschedule(timer); timer = null;}
      if (running) {try {await running;} catch {}}
    },
  };
}
