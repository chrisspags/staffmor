export const NOT_SAVED = "That screenshot hadn't saved yet. Drop it again.";

export function filesFromDrop(dt) {
  const files = [...(dt?.files || [])];
  if (files.length) return { files, via: 'files' };
  const out = [];
  for (const it of [...(dt?.items || [])]) {
    if (it?.kind !== 'file') continue;
    let f = null; try { f = it.getAsFile(); } catch { f = null; }
    if (f) out.push(f);
  }
  return { files: out, via: out.length ? 'items' : 'none' };
}

export function dropShape(dt, where) {
  const cut = (s, n) => String(s ?? '').slice(0, n);
  return {
    where: cut(where, 24),
    types: [...(dt?.types || [])].slice(0, 8).map((t) => cut(t, 64)),
    files: Math.min(dt?.files?.length || 0, 99),
    items: [...(dt?.items || [])].slice(0, 8).map((i) => ({ kind: cut(i?.kind, 16), type: cut(i?.type, 64) })),
  };
}
