
let supportsDisplayTransition;

export function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (typeof window === 'undefined' || !window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

export function supportsTopLayerExit() {
  return Boolean(typeof window !== 'undefined' && window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

function prefersReducedMotion() {
  return Boolean(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function prepareTopLayerDialog(dialog, onDismiss, { lightDismissFallback = true } = {}) {
  if (!dialog) return;
  try { dialog.setAttribute('closedby', 'any'); } catch {   }
  if (typeof onDismiss === 'function') {
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      onDismiss();
    });
    if (lightDismissFallback && (typeof HTMLDialogElement === 'undefined' || !('closedBy' in HTMLDialogElement.prototype))) {
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        const inside = r.top <= event.clientY && event.clientY <= r.bottom && r.left <= event.clientX && event.clientX <= r.right;
        if (!inside) onDismiss();
      });
    }
  }
}

export function closeTopLayer(dialog, finishClose, { immediate = false } = {}) {
  const done = () => {
    if (dialog) delete dialog.dataset.mwgClosing;
    if (typeof finishClose === 'function') finishClose();
  };
  if (!dialog || immediate || !dialog.isConnected || typeof dialog.getAnimations !== 'function' || prefersReducedMotion()) {
    done();
    return Promise.resolve();
  }
  if (dialog.dataset.mwgClosing === '1') return Promise.resolve();
  dialog.dataset.mwgClosing = '1';

  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const anims = dialog.getAnimations({ subtree: true });
    if (!anims.length) {
      dialog.removeAttribute('data-closing');
      done();
      return Promise.resolve();
    }
    return Promise.race([
      Promise.allSettled(anims.map((a) => a.finished)),
      new Promise((r) => setTimeout(r, 320)),
    ]).then(() => {
      dialog.removeAttribute('data-closing');
      done();
    });
  }

  try { if (dialog.open) dialog.close(); } catch {   }
  const anims = dialog.getAnimations({ subtree: true });
  if (!anims.length) {
    done();
    return Promise.resolve();
  }
  return Promise.race([
    Promise.allSettled(anims.map((a) => a.finished)),
    new Promise((r) => setTimeout(r, 280)),
  ]).then(done);
}

export function supportsPopover() {
  return typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
}

export function hidePopoverSafe(panel) {
  if (!panel) return;
  if (supportsPopover() && typeof panel.hidePopover === 'function') {
    try { if (panel.matches(':popover-open')) panel.hidePopover(); } catch {   }
    return;
  }
  panel.classList.remove(':popover-open');
}

export function isPopoverOpen(panel) {
  if (!panel) return false;
  if (supportsPopover()) {
    try { return panel.matches(':popover-open'); } catch { return false; }
  }
  return panel.classList.contains(':popover-open');
}

let popoverFallbackBound = false;
function ensurePopoverFallbackListeners() {
  if (popoverFallbackBound || typeof document === 'undefined') return;
  popoverFallbackBound = true;
  document.addEventListener('pointerdown', (e) => {
    for (const panel of document.querySelectorAll('.\\:popover-open')) {
      const fb = panel.__popoverFallback;
      if (!fb || !panel.isConnected) continue;
      if (!panel.contains(e.target) && !fb.trigger?.contains(e.target)) fb.setOpen(false);
    }
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const panel of document.querySelectorAll('.\\:popover-open')) {
      const fb = panel.__popoverFallback;
      if (!fb || !panel.isConnected) continue;
      e.preventDefault();
      fb.setOpen(false);
      fb.trigger?.focus?.({ preventScroll: true });
    }
  });
}

export function bindPopoverFallback(trigger, panel, onToggle) {
  if (!trigger || !panel || supportsPopover()) return;
  ensurePopoverFallbackListeners();
  const setOpen = (next) => {
    const was = panel.classList.contains(':popover-open');
    if (was === next) return;
    panel.classList.toggle(':popover-open', next);
    if (typeof onToggle === 'function') onToggle({ newState: next ? 'open' : 'closed', oldState: was ? 'open' : 'closed', currentTarget: panel });
  };
  panel.__popoverFallback = { trigger, setOpen };
  trigger.addEventListener('click', (e) => {
    e.preventDefault();
    setOpen(!panel.classList.contains(':popover-open'));
  });
}
