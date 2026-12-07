import { createHash } from 'node:crypto';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const LOCAL_TRUSTED = 'LOCAL_TRUSTED';
export const DISPATCHABLE_STATUSES = Object.freeze(['REVIEWED_COMPACT_RECIPE', 'REVIEWED_ROLE_PROCEDURE', LOCAL_TRUSTED]);

export function isDispatchableStatus(status) {
  return DISPATCHABLE_STATUSES.includes(status);
}

function yamlEscape(value) {
  const s = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  return /^[A-Za-z0-9][A-Za-z0-9 ._/'-]*$/.test(s) ? s : JSON.stringify(s);
}

export function exportSkillMd(entry, guideText) {
  if (!entry || typeof entry.name !== 'string' || !entry.name.trim()) throw Error('A skill needs a name to export.');
  if (typeof guideText !== 'string' || !guideText.trim()) throw Error('A skill needs guide text to export.');
  const description = String(entry.purpose || entry.description || entry.name).replace(/\r?\n/g, ' ').trim();
  const front = ['---', 'name: ' + yamlEscape(entry.name), 'description: ' + yamlEscape(description), '---', ''].join('\n');
  return front + guideText.replace(/\s+$/, '') + '\n';
}

export function parseSkillMd(markdown) {
  if (typeof markdown !== 'string') throw Error('SKILL.md must be text.');
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(markdown);
  if (!m) throw Error('SKILL.md must start with YAML frontmatter (name and description).');
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    let v = kv[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      try { v = JSON.parse(v); } catch { v = v.slice(1, -1); }
    }
    meta[kv[1]] = v;
  }
  if (!meta.name || !meta.description) throw Error('SKILL.md frontmatter needs name and description.');
  const body = m[2].trim();
  if (!body) throw Error('SKILL.md needs a body.');
  return { name: String(meta.name), description: String(meta.description), body, meta };
}

export function importSkillMd(markdown, { ownerTrusted = false, publicId = null } = {}) {
  const { name, description, body } = parseSkillMd(markdown);
  const hash = sha256(body);
  const id = publicId || 'skill_' + hash.slice(0, 16);
  if (!/^skill_[a-f0-9]{16}$/.test(id)) throw Error('Imported skill id must be skill_ plus 16 hex characters.');
  return {
    entry: {
      key: id,
      publicId: id,
      name,
      purpose: description,
      description,
      origin: 'imported-skill-md',
      version: '1.0.0-local',
      status: ownerTrusted ? 'LOCAL_TRUSTED_RUNTIME_UNVERIFIED' : 'QUARANTINED_PENDING_CONTEXT_REVIEW',
      safetyStatus: ownerTrusted ? LOCAL_TRUSTED : 'QUARANTINED_PENDING_CONTEXT_REVIEW',
      dispatchEligible: Boolean(ownerTrusted),
      guideRef: { path: 'runtime/runtime-guides/' + id + '.txt', sha256: hash, version: '1.0.0-local' },
      source: { sourceId: 'skill-md:import', sourceSha256: hash },
    },
    guideText: body,
  };
}
