export function priorityState() {
  const boards = new Map();
  const edits = new Map();
  const board = (orgId) => boards.get(orgId) || { priorities: null, error: null };
  const load = async (orgId, get) => {
    try {
      const priorities = await get();
      boards.set(orgId, { priorities, error: null });
    } catch (e) {
      boards.set(orgId, { priorities: board(orgId).priorities, error: e.message || 'Your priorities could not be loaded.' });
    }
  };
  return {
    priorities: (orgId) => board(orgId).priorities,
    loadError: (orgId) => board(orgId).error,
    edit: (orgId) => edits.get(orgId) || null,
    load,

    startEdit(orgId, clientId) {
      const p = board(orgId).priorities;
      if (!p) return null;
      const edit = { orgId, clientId, baseRevision: p.revision, items: p.items.map((x) => ({ slot: x.slot, title: x.title, note: x.note })), saving: false, error: null };
      edits.set(orgId, edit);
      return edit;
    },
    cancelEdit(orgId) {
      edits.delete(orgId);
    },

    async save(orgId, { put, reload, newKey }) {
      const edit = edits.get(orgId);
      if (!edit || edit.saving) return { saved: false };
      edit.saving = true;
      edit.error = null;
      try {
        const r = await put({ clientId: edit.clientId, baseRevision: edit.baseRevision, items: edit.items });
        boards.set(orgId, { priorities: r.priorities, error: null });
        if (edits.get(orgId) === edit) edits.delete(orgId);
        return { saved: true, changed: r.changed };
      } catch (e) {
        edit.saving = false;
        if (e.code === 'PRIORITIES_CHANGED') {
          edit.error = 'They changed in another window. Your text is kept: reload them, then save again.';
          await load(orgId, reload);
          const p = board(orgId).priorities;
          if (p) {
            edit.baseRevision = p.revision;
            edit.clientId = newKey();
          }
        } else edit.error = e.message;
        return { saved: false, error: edit.error };
      }
    },
  };
}
