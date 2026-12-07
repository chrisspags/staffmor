const positiveCount = value => Number.isSafeInteger(value) && value > 0;

export function createStaffmorArrivals({h, button, avatar = '/office/art/staffmor-avatar.png', art = '/office/art/'}) {
  return function arrivals({count, phase = 'idle', revealing = false, latestAvailable = false, onLatest, onRetry, key = 'arrivals'}) {
    if (phase === 'failed') {
      if (typeof onRetry !== 'function') return null;
      return h('div', {class: 'staffmor-arrivals staffmor-arrivals-recovery', 'data-feedback-key': key, 'data-arrivals-phase': 'failed'},
        h('span', {class: 'staffmor-arrivals-concern', 'aria-hidden': 'true'},
          h('img', {src: art + 'staffmor-concern.webp', alt: '', decoding: 'async'})),
        h('span', {class: 'staffmor-arrivals-error'}, 'Couldn’t show the updates.'),
        button('Retry', onRetry, {class: 'staffmor-arrivals-retry', 'data-focus': 'staffmor-arrivals:' + key + ':retry'}));
    }
    if (!positiveCount(count) && !(count == null && latestAvailable === true)) return null;
    if (typeof onLatest !== 'function') return null;
    const label = positiveCount(count) ? count + ' new ' + (count === 1 ? 'update' : 'updates') : 'Show latest updates';
    return h('div', {class: 'staffmor-arrivals', 'data-feedback-key': key, 'data-arrivals-phase': revealing ? 'revealing' : 'ready'},
      button([
        h('img', {class: 'staffmor-arrivals-avatar', src: avatar, alt: '', width: 24, height: 24, decoding: 'async', 'aria-hidden': 'true'}),
        h('span', {class: 'staffmor-arrivals-label'}, label)
      ], onLatest, {class: 'staffmor-arrivals-action', disabled: revealing === true,
        'aria-busy': revealing === true ? 'true' : null, 'data-focus': 'staffmor-arrivals:' + key + ':latest'}));
  };
}

export function createStaffmorCaughtUp({h}) {
  return function caughtUp({confirmed = false, boundaryKey, key = 'caught-up'}) {
    if (confirmed !== true || typeof boundaryKey !== 'string' || !boundaryKey) return null;
    return h('div', {class: 'staffmor-batch-boundary', 'data-feedback-key': key,
      'data-read-boundary': boundaryKey, 'aria-label': 'All caught up with this batch'},
      h('span', {class: 'staffmor-batch-boundary-label'}, 'All caught up'));
  };
}

export function createStaffmorAwaitingWork({h}) {
  return function awaitingWork({confirmed = false}) {
    return confirmed === true ? h('span', {class: 'staffmor-awaiting-work'}, 'Awaiting work') : null;
  };
}
