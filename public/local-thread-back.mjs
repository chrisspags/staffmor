import { createNavigationGesture } from './office-navigation-gesture.mjs';
import { officeMotionTokens as tokens } from './office-motion-tokens.mjs';

export function createLocalThreadBack({ app, getScope, enabled, blocked, restoreParent, commit, changed }) {
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  let frame = 0, timer = 0, width = 0, prior = 0, layers = null, finishing = null, suppressUntil = 0;
  const model = createNavigationGesture({
    onFrame(view) {
      if (!view) { cleanup(); changed?.(); return; }
      if (!frame) frame = requestAnimationFrame(paint);
    },
    onCommit() { commit(); },
  });
  const trace = detail => app.dispatchEvent(new CustomEvent('staffmor-thread-motion', { detail: { ...detail, at: performance.now() } }));
  function elements() {
    const shell = app.querySelector('.office-console-shell');
    const current = shell?.querySelector('#thread-panel'), parent = shell?.querySelector('#workspace-reading');
    return shell && current && parent ? { shell, current, parent } : null;
  }
  function cleanup() {
    if (frame) cancelAnimationFrame(frame); frame = 0;
    clearTimeout(timer); timer = 0; finishing = null;
    if (layers) {
      delete layers.shell.dataset.officeMotion; delete layers.shell.dataset.officeMotionPhase;
      for (const name of ['progress', 'offset', 'duration']) layers.shell.style.removeProperty('--office-motion-' + name);
      delete layers.current.dataset.officeLayer; delete layers.parent.dataset.officeLayer;
      layers.current.inert = layers.currentInert;
      layers.parent.inert = layers.parentInert;
      if (layers.parentHidden === null) layers.parent.removeAttribute('aria-hidden');
      else layers.parent.setAttribute('aria-hidden', layers.parentHidden);
    }
    layers = null;
  }
  function paint() {
    frame = 0;
    const view = model.view;
    if (!view || !layers) return;
    if (view.scope !== getScope() || !enabled() || blocked() || !layers.current.isConnected) { abort(); return; }
    const { shell, current, parent } = layers;
    shell.dataset.officeMotion = 'back';
    shell.dataset.officeMotionPhase = view.phase === 'settling' ? 'settling' : 'tracking';
    current.dataset.officeLayer = 'thread-current'; parent.dataset.officeLayer = 'thread-parent';
    parent.inert = true; parent.setAttribute('aria-hidden', 'true');
    current.inert = view.phase === 'settling';
    const duration = reduced.matches ? 0 : Math.min(tokens.maximumSettleMs, Math.max(tokens.minimumSettleMs, Math.round(tokens.settleDurationMs * Math.abs(view.progress - prior))));
    shell.style.setProperty('--office-motion-progress', String(view.progress));
    shell.style.setProperty('--office-motion-offset', width * view.progress + 'px');
    shell.style.setProperty('--office-motion-duration', (view.phase === 'settling' ? duration : 0) + 'ms');
    if (!layers.parentRestored) { restoreParent(); layers.parentRestored = true; }
    prior = view.progress;
    trace({ phase: shell.dataset.officeMotionPhase, progress: prior, width, duration, scope: view.scope });
    if (view.phase === 'settling' && finishing !== view.token) {
      finishing = view.token;
      const finish = () => { timer = 0; const didCommit = model.finish(view.token, getScope()); trace({ phase: 'finished', committed: didCommit }); };
      if (reduced.matches) finish(); else timer = setTimeout(finish, duration + 20);
    }
  }
  function allowed(target) {
    return target?.closest('[data-thread-back-region]') && !target.closest('input,textarea,select,button,a,summary,pre,code,h1,h2,p,[contenteditable],[role=slider]');
  }
  const selected = () => document.getSelection()?.isCollapsed === false;
  const event = e => ({ pointerId: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, scope: getScope(), blocked: blocked() || !enabled(), selection: selected() });
  app.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || !enabled() || blocked() || !allowed(e.target) || e.clientX <= 24 || e.clientX >= innerWidth - 24 || selected()) return;
    const nodes = elements(); if (!nodes) return;
    width = nodes.current.getBoundingClientRect().width; prior = 0;
    if (!model.begin({ ...event(e), action: 'thread-back', width })) return;
    layers = { ...nodes, currentInert: nodes.current.inert, parentInert: nodes.parent.inert, parentHidden: nodes.parent.getAttribute('aria-hidden'), parentRestored: false };
    if (e.cancelable) e.preventDefault(); trace({ phase: 'armed', width });
  });
  app.addEventListener('pointermove', e => {
    if (!model.view || model.view.phase === 'settling') return;
    model.move(event(e));
    if (model.active) { suppressUntil = performance.now() + 350; app.setPointerCapture(e.pointerId); if (e.cancelable) e.preventDefault(); }
  }, { passive: false });
  app.addEventListener('pointerup', e => {
    if (!model.view) return;
    model.end(event(e));
    if (app.hasPointerCapture(e.pointerId)) app.releasePointerCapture(e.pointerId);
  });
  app.addEventListener('pointercancel', () => model.cancel());
  app.addEventListener('lostpointercapture', () => { if (model.view?.phase === 'dragging') model.cancel(); });
  app.addEventListener('click', e => {
    if (performance.now() < suppressUntil && allowed(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && model.view) { e.preventDefault(); e.stopImmediatePropagation(); abort(); trace({ phase: 'cancelled', reason: 'escape' }); }
  }, true);
  const abort = () => model.abort();
  const resize = () => { if (model.view) { abort(); trace({ phase: 'cancelled', reason: 'viewport' }); } };
  window.addEventListener('resize', resize); window.visualViewport?.addEventListener('resize', resize);
  window.visualViewport?.addEventListener('scroll', resize);
  document.addEventListener('compositionstart', abort);
  document.addEventListener('visibilitychange', () => { if (document.hidden) abort(); });
  return { abort, get previewing() { return Boolean(model.view); } };
}
