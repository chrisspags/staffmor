import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SLUG = /^[a-z0-9][a-z0-9._:-]{0,99}$/;
const EFFORT = /^[a-z][a-z0-9_-]{0,19}$/;
let kept = { file: null, mtimeMs: -1, value: null };

export function codexModelsFile() {
  return path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'models_cache.json');
}

export function codexModels() {
  const file = codexModelsFile();
  let st;
  try { st = fs.statSync(file); } catch { return { models: [], source: null, error: 'Codex has not written its model list on this computer (' + file + ')' }; }
  if (kept.file === file && kept.mtimeMs === st.mtimeMs) return kept.value;
  let value;
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const models = [];
    for (const m of Array.isArray(j && j.models) ? j.models : []) {
      if (!m || typeof m.slug !== 'string' || !SLUG.test(m.slug) || m.visibility !== 'list') continue;
      const label = typeof m.display_name === 'string' && m.display_name.length <= 60 ? m.display_name.replace(/[\u0000-\u001f\u007f]/g, '') : m.slug;
      const efforts = [];
      for (const l of Array.isArray(m.supported_reasoning_levels) ? m.supported_reasoning_levels : []) if (l && typeof l.effort === 'string' && EFFORT.test(l.effort) && !efforts.includes(l.effort)) efforts.push(l.effort);
      const defaultEffort = typeof m.default_reasoning_level === 'string' && efforts.includes(m.default_reasoning_level) ? m.default_reasoning_level : null;
      if (!models.some((x) => x.id === m.slug)) models.push({ id: m.slug, label, efforts, defaultEffort });
    }
    const fetched = typeof j.fetched_at === 'string' && Number.isFinite(Date.parse(j.fetched_at)) ? new Date(j.fetched_at).toISOString() : null;
    value = { models, source: 'Codex’s model list' + (fetched ? ', fetched ' + fetched : ''), error: models.length ? null : 'Codex’s model list names no models' };
  } catch {
    value = { models: [], source: null, error: 'Codex’s model list could not be read' };
  }
  kept = { file, mtimeMs: st.mtimeMs, value };
  return value;
}
