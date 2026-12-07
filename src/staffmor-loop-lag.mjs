export function createLoopLag({ log = (...a) => console.error('[staffmor]', ...a), thresholdMs = 2000, intervalMs = 250 } = {}) {
  let step = 'idle', last = Date.now(), timer = null;
  const check = (now = Date.now()) => {
    const stall = now - last;
    last = now;
    if (stall > thresholdMs) log('LOOP_LAG', 'step=' + step, 'stall=' + stall + 'ms');
    return stall;
  };
  const named = (name, fn) => function (...args) {
    const label = String(name || 'idle');
    const prev = step;
    step = label;
    const t0 = Date.now();
    try {
      return fn.apply(this, args);
    } finally {
      const now = Date.now();
      const syncMs = now - t0;
      if (syncMs > thresholdMs) {
        log('LOOP_LAG', 'step=' + label, 'stall=' + syncMs + 'ms');
        last = now;
      }
      step = prev;
    }
  };
  const setStep = (name) => {
    const next = String(name || 'idle');
    if (next !== step) {
      if (timer) {
        const now = Date.now();
        const stall = now - last;
        if (stall > thresholdMs) {
          log('LOOP_LAG', 'step=' + step, 'stall=' + stall + 'ms');
          last = now;
        }
      }
      step = next;
    }
  };
  return {
    setStep, get step() { return step; }, check, named,
    start() { if (timer) return; last = Date.now(); timer = setInterval(() => check(), intervalMs); timer.unref?.(); },
    stop() { if (timer) clearInterval(timer); timer = null; },
  };
}
export const loopLag = createLoopLag();
