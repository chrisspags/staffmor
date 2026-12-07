import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { InputError } from './validate.mjs';

const refuse = (code, message) => new InputError(message, { status: 409, code });
const START_MS = 20 * 1000;
const launchFixed = (args) => spawn('/usr/bin/open', args, { stdio: 'ignore' });
const AWAY_STATES = new Set(['starting', 'uncertain', 'covering', 'away', 'cover-lost']);
const PROBLEMS = {
  'needs-permission': 'Staffmor Lock needs permission to block the keyboard while it covers your screen. In System Settings › Privacy & Security › Accessibility, turn on Staffmor Lock, then choose Lock and keep working again.',
  failed: 'Staffmor Lock didn’t start, so your screen isn’t covered. Try again.',
  uncertain: 'Staffmor Lock is slow to start. It can still cover your screen; nothing else starts until it answers or quits.',
  'cover-lost': 'Staffmor Lock closed while you were away, without being unlocked.',
};

export function awayManager({ work, appPath, origin, platform = process.platform, launch = launchFixed, now = () => Date.now(), token = () => randomBytes(32).toString('hex'), wait = setTimeout, unwait = clearTimeout } = {}) {
  let session = null;
  const iso = (t) => new Date(t).toISOString();
  const busy = () => Boolean(session && (session.running || ['starting', 'uncertain', 'covering', 'away'].includes(session.state)));

  function settle(state, reason) {
    if (session.timer) unwait(session.timer);
    session.timer = null;
    session.state = state;
    session.reason = reason;
    if (!AWAY_STATES.has(state)) {
      session.token = null;
      session.ended = iso(now());
    }
  }

  return {
    check() {
      if (platform !== 'darwin') return { supported: false, why: 'Lock and keep working is available on a Mac for now.' };
      if (!fs.existsSync(appPath)) return { supported: false, why: 'Staffmor Lock is missing from this copy of Staffmor. Install Staffmor again to get it.' };
      return { supported: true };
    },
    start() {
      if (busy()) throw refuse('ALREADY_AWAY', 'Staffmor Lock is already covering your screen, or still starting.');
      const can = this.check();
      if (!can.supported) throw refuse('CANNOT_LOCK', can.why);
      const t = token();
      session = { state: 'starting', since: iso(now()), ended: null, reason: null, token: t, timer: null, running: true };
      const mine = session;
      const child = launch(['-W', '-n', '-a', appPath, '--args', '--office', origin(), '--token', t]);
      const gone = () => {
        if (session !== mine) return;
        mine.running = false;
        if (['starting', 'uncertain', 'covering'].includes(mine.state)) settle('failed', 'quit-before-locking');
        else if (mine.state === 'away') settle('cover-lost', 'quit-without-unlock');
      };
      child.once?.('exit', gone);
      child.once?.('error', gone);
      session.timer = wait(() => {
        if (session === mine && mine.state === 'starting') settle('uncertain', 'slow-to-start');
      }, START_MS);
      return this.status();
    },
    helper(t, event) {
      const current = session && session.token;
      if (typeof t !== 'string' || !current || t.length !== current.length || !timingSafeEqual(Buffer.from(t), Buffer.from(current))) {
        throw new InputError('Not this office’s lock.', { status: 403, code: 'NOT_THIS_LOCK' });
      }
      const s = session.state;
      const wrong = () => refuse('OUT_OF_ORDER', 'Not now.');
      if (event === 'hello') {
        if (s !== 'starting' && s !== 'uncertain') throw wrong();
        settle('covering', null);
      } else if (event === 'locked') {
        if (s !== 'covering') throw wrong();
        settle('away', null);
      } else if (event === 'unlocked') {
        if (s !== 'covering' && s !== 'away') throw wrong();
        settle('back', 'unlocked');
      } else if (event === 'needs-accessibility') settle('needs-permission', 'accessibility');
      else if (event === 'failed') settle('failed', 'could-not-cover');
      else throw new InputError('Unknown event.');
      return { ok: true };
    },
    back() {
      if (busy()) throw refuse('COVER_RUNNING', 'Unlock Staffmor Lock with Touch ID or your password.');
      if (session && session.state === 'cover-lost') settle('back', 'owner-returned');
      return this.status();
    },
    status() {
      if (!session) return { state: 'idle' };
      const w = work();
      return {
        state: session.state,
        away: AWAY_STATES.has(session.state),
        since: session.since,
        ended: session.ended,
        reason: session.reason,
        ...(PROBLEMS[session.state] ? { problem: PROBLEMS[session.state] } : {}),
        finished: w.finishedSince(session.since),
        stillWorking: w.inProgress,
        needsYou: w.needsOwner,
      };
    },
    close() {
      if (session && session.timer) unwait(session.timer);
    },
  };
}
