
const REDUCED_MOTION = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULT_HANDLE = '.of-sheet-grab, .ss-top, .of-usage-head, .of-clis-head, .of-rail-title';

export function ensureSheetGrabber(el, doc = el?.ownerDocument) {
  if (!el || !doc) return null;
  let grab = el.querySelector(':scope > .of-sheet-grab');
  if (!grab) {
    grab = doc.createElement('div');
    grab.className = 'of-sheet-grab';
    grab.setAttribute('aria-hidden', 'true');
    const bar = doc.createElement('span');
    grab.appendChild(bar);
    el.prepend(grab);
  }
  return grab;
}

export function attachPullToDismiss(el, onClose, { handleSelector = DEFAULT_HANDLE, threshold = 72, velocity = 0.42, addGrabber = true, canDismiss = null } = {}) {
  if (!el || typeof onClose !== 'function') return el;
  if (addGrabber) ensureSheetGrabber(el);
  el.__pullDismissClose = onClose;
  el.__pullDismissCanDismiss = canDismiss;
  if (el.__pullDismissAttached) return el;
  el.__pullDismissAttached = true;

  let active = false;
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startAt = 0;
  let lastY = 0;

  const isScrollableAtTop = (target) => {
    if (typeof el.__pullDismissCanDismiss === 'function' && !el.__pullDismissCanDismiss(target)) return false;
    if (target && target.closest && target.closest(handleSelector)) return true;
    if ((el.scrollTop || 0) > 2) return false;
    let node = target;
    while (node && node !== el) {
      if (node.scrollTop > 2 && node.scrollHeight > node.clientHeight + 2) return false;
      node = node.parentElement;
    }
    return true;
  };

  const clearStyles = () => {
    el.style.transition = '';
    el.style.transform = '';
    el.style.opacity = '';
    el.style.willChange = '';
  };

  const finishClose = () => {
    const closeFn = el.__pullDismissClose;
    if (REDUCED_MOTION()) {
      clearStyles();
      closeFn?.();
      return;
    }
    el.style.transition = 'transform 160ms cubic-bezier(0.4, 0, 1, 1), opacity 160ms ease-out';
    el.style.transform = 'translate3d(0, 42%, 0)';
    el.style.opacity = '0';
    setTimeout(() => {
      clearStyles();
      closeFn?.();
    }, 155);
  };

  const snapBack = () => {
    if (REDUCED_MOTION()) {
      clearStyles();
      return;
    }
    el.style.transition = 'transform 190ms cubic-bezier(0.2, 0.9, 0.25, 1), opacity 190ms ease-out';
    el.style.transform = 'translate3d(0, 0, 0)';
    el.style.opacity = '1';
    setTimeout(clearStyles, 200);
  };

  el.addEventListener('touchstart', (e) => {
    if (!e.touches || e.touches.length !== 1) return;
    if (!isScrollableAtTop(e.target)) { active = false; return; }
    const t = e.touches[0];
    active = true;
    dragging = false;
    startX = t.clientX;
    startY = t.clientY;
    lastY = t.clientY;
    startAt = Date.now();
  }, { passive: true });

  el.addEventListener('touchmove', (e) => {
    if (!active || !e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;
    if (!dragging) {
      if (typeof el.__pullDismissCanDismiss === 'function' && !el.__pullDismissCanDismiss(e.target)) { active = false; return; }
      if (dy < -8 || Math.abs(dx) > Math.abs(dy) * 1.1) { active = false; return; }
      if (dy > 10 && dy > Math.abs(dx) * 1.15) {
        dragging = true;
        el.style.transition = 'none';
        el.style.willChange = 'transform, opacity';
      } else {
        return;
      }
    }
    if (e.cancelable) e.preventDefault();
    lastY = t.clientY;
    const offset = Math.max(0, dy);
    el.style.transform = 'translate3d(0, ' + Math.round(offset) + 'px, 0)';
    el.style.opacity = String(Math.max(0.55, 1 - offset / 460));
  }, { passive: false });

  const endTouch = () => {
    if (!active) return;
    active = false;
    if (!dragging) return;
    dragging = false;
    const dy = Math.max(0, lastY - startY);
    const dt = Math.max(16, Date.now() - startAt);
    const vy = dy / dt;
    if (dy >= threshold || (dy >= 32 && vy >= velocity)) {
      finishClose();
    } else {
      snapBack();
    }
  };

  el.addEventListener('touchend', endTouch, { passive: true });
  el.addEventListener('touchcancel', () => {
    active = false;
    if (dragging) { dragging = false; snapBack(); }
  }, { passive: true });

  if (el.tagName === 'DIALOG') {
    el.addEventListener('click', (e) => {
      if (e.target === el) el.__pullDismissClose?.();
    });
  }

  return el;
}
