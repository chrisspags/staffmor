export function createThreadReads({ request, changed = () => {} }) {
  const cache = new Map();
  let identity = null, generation = 0, view = null;
  const key = x => JSON.stringify([x.orgId, x.memberId, x.channelId, x.rootId]);
  return {
    enter(next) {
      identity = next; generation++;
      view = next ? { identity: next, phase: 'loading', data: cache.get(key(next)) || null, error: null } : null;
    },
    get view() { return view; },
    async load(next = identity) {
      if (!next || next !== identity) return false;
      const ticket = ++generation;
      view = { ...view, phase: 'loading', error: null };
      changed();
      try {
        const data = await request(next);
        if (next !== identity || ticket !== generation) return false;
        if (!data?.root || data.root.id !== next.rootId || data.root.channelId !== next.channelId ||
            !Array.isArray(data.replies) || data.replies.some(m => m.channelId !== next.channelId || m.replyTo !== next.rootId)) {
          throw Error('The thread response does not match this conversation.');
        }
        cache.set(key(next), data);
        view = { identity: next, phase: 'ready', data, error: null };
        changed(); return true;
      } catch (error) {
        if (next !== identity || ticket !== generation) return false;
        const inaccessible = [403, 404].includes(error.status);
        if (inaccessible) cache.delete(key(next));
        view = { ...view, phase: 'failed', data: inaccessible ? null : view.data, error: error.message };
        changed(); return false;
      }
    },
  };
}

export const threadDraftKey = (channelId, rootId) => rootId ? channelId + ':thread:' + rootId : channelId;
