
const NON_TEXT_INPUT_TYPES = new Set([
  'button', 'checkbox', 'color', 'file', 'hidden',
  'image', 'radio', 'range', 'reset', 'submit',
]);

const DIRECT_TAP_EVENTS = new Set([
  'pointerdown', 'pointerup', 'touchstart', 'touchend',
  'mousedown', 'mouseup', 'click',
]);

export function isTextEntryElement(el) {
  if (!el || typeof el !== 'object') return false;
  if (typeof el.tagName !== 'string') return true;
  const tag = el.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const raw = el.type || (typeof el.getAttribute === 'function' ? el.getAttribute('type') : '') || 'text';
    return !NON_TEXT_INPUT_TYPES.has(String(raw).toLowerCase());
  }
  if (el.isContentEditable === true) return true;
  if (typeof el.getAttribute === 'function') {
    const ce = el.getAttribute('contenteditable');
    if (ce === '' || (typeof ce === 'string' && ['true', 'plaintext-only'].includes(ce.toLowerCase()))) return true;
  }
  return false;
}

export function focusText(el, options, extra) {
  if (!el || typeof el.focus !== 'function') return false;
  const run = () => {
    if (options !== undefined) el.focus(options);
    else el.focus();
    return true;
  };
  if (!isTextEntryElement(el)) return run();
  const doc = el.ownerDocument || globalThis.document || null;
  const win = doc?.defaultView || globalThis;
  const coarse = Boolean(win?.matchMedia?.('(pointer: coarse)').matches);
  if (!coarse) return run();
  if (extra?.preserveActive === true || Boolean(doc && doc.activeElement === el)) {
    return run();
  }
  const ev = win?.event ?? globalThis.event ?? null;
  const target = ev?.target || null;
  const directTap = Boolean(
    ev &&
    typeof ev.type === 'string' &&
    DIRECT_TAP_EVENTS.has(ev.type) &&
    target &&
    (target === el || (typeof el.contains === 'function' && el.contains(target)))
  );
  if (!directTap) return false;
  return run();
}

const guardedDocs = new WeakSet();

function preventPinchGesture(event) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
}

export function installNativeFeelGuards(doc = globalThis.document) {
  if (!doc || typeof doc.addEventListener !== 'function') return false;
  if (guardedDocs.has(doc)) return false;
  guardedDocs.add(doc);
  const opts = { passive: false };
  doc.addEventListener('gesturestart', preventPinchGesture, opts);
  doc.addEventListener('gesturechange', preventPinchGesture, opts);
  return true;
}
