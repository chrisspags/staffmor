import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { secretHit } from './papercuts.mjs';

export const SKILL_MAX_LINES = 500;
export const SKILL_WARN_LINES = 350;

const WEAK_RECOVERY_PATTERNS = [
  { label: 'try again', rx: /\btry\s+again\b/i },
  { label: 'just retry', rx: /\b(?:just\s+)?retry(?:\s+(?:it|the\s+\w+|once\s+more))?\.?$/im },
  { label: 'fix the error', rx: /\bfix\s+the\s+(?:error|issue|problem)\b/i },
  { label: 'handle appropriately', rx: /\bhandle\s+(?:appropriately|as\s+needed)\b/i },
  { label: 'troubleshoot as needed', rx: /\btroubleshoot\s+as\s+needed\b/i },
];

const MCP_SPRAWL_FILES = new Set(['.mcp.json', 'mcp.json', 'mcp_config.json']);

export function parseFrontmatter(text) {
  const clean = String(text || '').replace(/^\ufeff/, '');
  if (!clean.startsWith('---\n') && !clean.startsWith('---\r\n')) {
    return { ok: false, fields: {}, body: clean };
  }
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(clean);
  if (!match) return { ok: false, fields: {}, body: clean };
  const rawHead = match[1];
  const body = clean.slice(match[0].length);
  const fields = {};
  for (const line of rawHead.split(/\r?\n/)) {
    const kv = /^([a-zA-Z0-9_-]+):\s*(.*)$/.exec(line.trim());
    if (!kv) continue;
    let val = kv[2].trim();
    if (val.length >= 2 && ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))) {
      val = val.slice(1, -1);
    }
    fields[kv[1].toLowerCase()] = val;
  }
  return { ok: true, fields, body };
}

function collectLocalLinks(markdown) {
  const links = [];
  const rx = /\[[^\]]+\]\(([^)#\s]+)(?:#[^)]+)?\)/g;
  let m;
  while ((m = rx.exec(markdown)) !== null) {
    const target = m[1].trim();
    if (/^(?:https?:|mailto:|file:|\/)/i.test(target)) continue;
    links.push(target);
  }
  return [...new Set(links)];
}

function hasVerificationSignal(combinedText) {
  if (/```(?:bash|sh|zsh|shell|python|js|mjs|ts)?[\s\S]*?```/i.test(combinedText)) return true;
  if (/`(?:python3?|node|npm|git|curl|shasum|pytest|ruff|bash|zsh|\.\/)[^`]{3,}`/i.test(combinedText)) return true;
  if (/^#{1,4}\s+.*(?:verif|check|validation|proof|test)/im.test(combinedText)) return true;
  if (/\b(?:verify|verification|check|smoke|assert|exit\s+0|readback|recompute)\b/i.test(combinedText) && /`[^`]{4,}`/.test(combinedText)) return true;
  return false;
}

function hasRecoverySignal(combinedText) {
  const hasTable = /\|[^\n]*(?:fail|error|symptom|blocked|denied|refus|hold|timeout|stale|miss|problem)[^\n]*\|/i.test(combinedText) &&
    /\|[^\n]*(?:fix|recover|action|remedy|do|instead|fallback|stop|report)[^\n]*\|/i.test(combinedText);
  if (hasTable) return true;
  if (/^#{1,4}\s+.*(?:fail|recover|error|troubleshoot|fallback|edge)/im.test(combinedText)) return true;
  const ifRules = combinedText.match(/(?:^|\n)\s*[-*\d.]+\s*(?:If|When)\s+[^.\n]{8,}(?:→|->|:|,)\s*[^.\n]{8,}/gi) || [];
  if (ifRules.length >= 2) return true;
  return false;
}

export function lintSkillContent(content, { skillDir = null, filePath = null } = {}) {
  const errors = [];
  const warnings = [];
  const text = String(content || '');
  const lines = text.split(/\r?\n/);
  const lineCount = lines.length;

  if (lineCount >= SKILL_MAX_LINES) {
    errors.push({ rule: 'line-budget', message: `SKILL.md has ${lineCount} lines (hard limit is < ${SKILL_MAX_LINES}). Split reference detail into references/*.md.` });
  } else if (lineCount > SKILL_WARN_LINES) {
    warnings.push({ rule: 'line-budget', message: `SKILL.md has ${lineCount} lines (> ${SKILL_WARN_LINES}). Consider moving detail into references/*.md.` });
  }

  const sec = secretHit(text);
  if (sec) {
    errors.push({ rule: 'no-secrets', message: `Credential-like string detected (${sec}). Remove secrets from skill instructions.` });
  }

  const fm = parseFrontmatter(text);
  if (!fm.ok) {
    errors.push({ rule: 'frontmatter', message: 'Missing YAML frontmatter block (--- ... ---) at top of SKILL.md.' });
  } else {
    if (!fm.fields.name || !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(fm.fields.name)) {
      errors.push({ rule: 'frontmatter-name', message: `Frontmatter "name" must be lowercase kebab-case (got "${fm.fields.name || ''}").` });
    }
    if (!fm.fields.description || fm.fields.description.length < 20) {
      errors.push({ rule: 'frontmatter-description', message: 'Frontmatter "description" must be at least 20 characters and explain when to use the skill.' });
    }
  }

  const stepMatches = fm.body.match(/^\s*\d+\.\s+\S+/gm) || [];
  if (stepMatches.length < 2) {
    errors.push({ rule: 'numbered-steps', message: `Found ${stepMatches.length} numbered step(s); skills should define at least 2 numbered single-objective steps (1., 2., ...).` });
  }

  const localLinks = collectLocalLinks(fm.body);
  let refTexts = [];
  const brokenLinks = [];
  if (skillDir) {
    for (const rel of localLinks) {
      const resolved = path.resolve(skillDir, rel);
      if (!resolved.startsWith(path.resolve(skillDir))) continue;
      if (!fs.existsSync(resolved)) {
        brokenLinks.push(rel);
      } else if (rel.endsWith('.md')) {
        try {
          refTexts.push(fs.readFileSync(resolved, 'utf8'));
        } catch {}
      }
    }
    if (brokenLinks.length) {
      errors.push({ rule: 'broken-links', message: `Broken relative link(s) in SKILL.md: ${brokenLinks.join(', ')}` });
    }

    try {
      const stack = [skillDir];
      const mcpHits = [];
      while (stack.length) {
        const dir = stack.pop();
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          if (ent.name === '.git' || ent.name === 'node_modules') continue;
          const full = path.join(dir, ent.name);
          if (ent.isDirectory()) {
            stack.push(full);
          } else if (MCP_SPRAWL_FILES.has(ent.name.toLowerCase())) {
            mcpHits.push(path.relative(skillDir, full));
          }
        }
      }
      if (mcpHits.length) {
        errors.push({ rule: 'no-mcp-sprawl', message: `Embedded MCP config file(s) found inside skill folder (${mcpHits.join(', ')}). Keep MCP servers in runtime config, not per-skill.` });
      }
    } catch {}
  }

  if (/"mcpServers"\s*:/.test(fm.body)) {
    errors.push({ rule: 'no-mcp-sprawl', message: 'SKILL.md embeds a raw "mcpServers" config block. Reference existing runtime tools instead of spawning per-skill MCP servers.' });
  }

  const combined = [fm.body, ...refTexts].join('\n\n');

  if (!hasVerificationSignal(combined)) {
    warnings.push({ rule: 'verification-check', message: 'No concrete verification command or Verification section found in SKILL.md or linked references.' });
  }

  for (const pat of WEAK_RECOVERY_PATTERNS) {
    if (pat.rx.test(combined)) {
      errors.push({ rule: 'weak-recovery', message: `Useless recovery placeholder detected ("${pat.label}"). Replace with a concrete failure -> fix recovery action.` });
    }
  }
  if (!hasRecoverySignal(combined)) {
    warnings.push({ rule: 'recovery-table', message: 'No failure -> fix recovery table or explicit error-handling rules found in SKILL.md or linked references.' });
  }

  const status = errors.length ? 'fail' : warnings.length ? 'warn' : 'pass';
  return {
    name: fm.fields.name || (skillDir ? path.basename(skillDir) : path.basename(filePath || 'unknown')),
    tier: fm.fields.tier || null,
    description: fm.fields.description || '',
    filePath: filePath || (skillDir ? path.join(skillDir, 'SKILL.md') : null),
    lineCount,
    stepsCount: stepMatches.length,
    referenceCount: refTexts.length,
    status,
    ok: errors.length === 0,
    errors,
    warnings,
  };
}

export function lintSkillDirectory(skillDir) {
  const skillFile = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(skillFile)) {
    return {
      name: path.basename(skillDir),
      tier: null,
      description: '',
      filePath: skillFile,
      lineCount: 0,
      stepsCount: 0,
      referenceCount: 0,
      status: 'fail',
      ok: false,
      errors: [{ rule: 'missing-skill-md', message: 'Missing SKILL.md file in skill directory.' }],
      warnings: [],
    };
  }
  const content = fs.readFileSync(skillFile, 'utf8');
  return lintSkillContent(content, { skillDir, filePath: skillFile });
}

export function auditSkillsRoot(skillsRoot) {
  if (!skillsRoot || !fs.existsSync(skillsRoot)) {
    return { root: skillsRoot || null, available: false, summary: { total: 0, pass: 0, warn: 0, fail: 0 }, skills: [] };
  }
  const entries = fs.readdirSync(skillsRoot, { withFileTypes: true })
    .filter((d) => !d.name.startsWith('.') && (d.isDirectory() || d.isSymbolicLink()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const skills = [];
  for (const ent of entries) {
    const full = path.join(skillsRoot, ent.name);
    try {
      if (!fs.statSync(full).isDirectory()) continue;
    } catch {
      continue;
    }
    if (!fs.existsSync(path.join(full, 'SKILL.md'))) continue;
    skills.push(lintSkillDirectory(full));
  }
  const summary = {
    total: skills.length,
    pass: skills.filter((s) => s.status === 'pass').length,
    warn: skills.filter((s) => s.status === 'warn').length,
    fail: skills.filter((s) => s.status === 'fail').length,
  };
  return { root: skillsRoot, available: true, summary, skills };
}

async function pathExistsAsync(p) {
  try { await fsp.access(p); return true; } catch { return false; }
}

export async function lintSkillContentAsync(content, { skillDir = null, filePath = null } = {}) {
  const errors = [];
  const warnings = [];
  const text = String(content || '');
  const lines = text.split(/\r?\n/);
  const lineCount = lines.length;

  if (lineCount >= SKILL_MAX_LINES) {
    errors.push({ rule: 'line-budget', message: `SKILL.md has ${lineCount} lines (hard limit is < ${SKILL_MAX_LINES}). Split reference detail into references/*.md.` });
  } else if (lineCount > SKILL_WARN_LINES) {
    warnings.push({ rule: 'line-budget', message: `SKILL.md has ${lineCount} lines (> ${SKILL_WARN_LINES}). Consider moving detail into references/*.md.` });
  }

  const sec = secretHit(text);
  if (sec) {
    errors.push({ rule: 'no-secrets', message: `Credential-like string detected (${sec}). Remove secrets from skill instructions.` });
  }

  const fm = parseFrontmatter(text);
  if (!fm.ok) {
    errors.push({ rule: 'frontmatter', message: 'Missing YAML frontmatter block (--- ... ---) at top of SKILL.md.' });
  } else {
    if (!fm.fields.name || !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(fm.fields.name)) {
      errors.push({ rule: 'frontmatter-name', message: `Frontmatter "name" must be lowercase kebab-case (got "${fm.fields.name || ''}").` });
    }
    if (!fm.fields.description || fm.fields.description.length < 20) {
      errors.push({ rule: 'frontmatter-description', message: 'Frontmatter "description" must be at least 20 characters and explain when to use the skill.' });
    }
  }

  const stepMatches = fm.body.match(/^\s*\d+\.\s+\S+/gm) || [];
  if (stepMatches.length < 2) {
    errors.push({ rule: 'numbered-steps', message: `Found ${stepMatches.length} numbered step(s); skills should define at least 2 numbered single-objective steps (1., 2., ...).` });
  }

  const localLinks = collectLocalLinks(fm.body);
  const refTexts = [];
  const brokenLinks = [];
  if (skillDir) {
    const absSkillDir = path.resolve(skillDir);
    for (const rel of localLinks) {
      const resolved = path.resolve(skillDir, rel);
      if (!resolved.startsWith(absSkillDir)) continue;
      if (!(await pathExistsAsync(resolved))) {
        brokenLinks.push(rel);
      } else if (rel.endsWith('.md')) {
        try { refTexts.push(await fsp.readFile(resolved, 'utf8')); } catch {}
      }
    }
    if (brokenLinks.length) {
      errors.push({ rule: 'broken-links', message: `Broken relative link(s) in SKILL.md: ${brokenLinks.join(', ')}` });
    }
    try {
      const stack = [skillDir];
      const mcpHits = [];
      while (stack.length) {
        const dir = stack.pop();
        for (const ent of await fsp.readdir(dir, { withFileTypes: true })) {
          if (ent.name === '.git' || ent.name === 'node_modules') continue;
          const full = path.join(dir, ent.name);
          if (ent.isDirectory()) stack.push(full);
          else if (MCP_SPRAWL_FILES.has(ent.name.toLowerCase())) mcpHits.push(path.relative(skillDir, full));
        }
      }
      if (mcpHits.length) {
        errors.push({ rule: 'no-mcp-sprawl', message: `Embedded MCP config file(s) found inside skill folder (${mcpHits.join(', ')}). Keep MCP servers in runtime config, not per-skill.` });
      }
    } catch {}
  }

  if (/"mcpServers"\s*:/.test(fm.body)) {
    errors.push({ rule: 'no-mcp-sprawl', message: 'SKILL.md embeds a raw "mcpServers" config block. Reference existing runtime tools instead of spawning per-skill MCP servers.' });
  }

  const combined = [fm.body, ...refTexts].join('\n\n');
  if (!hasVerificationSignal(combined)) {
    warnings.push({ rule: 'verification-check', message: 'No concrete verification command or Verification section found in SKILL.md or linked references.' });
  }
  for (const pat of WEAK_RECOVERY_PATTERNS) {
    if (pat.rx.test(combined)) {
      errors.push({ rule: 'weak-recovery', message: `Useless recovery placeholder detected ("${pat.label}"). Replace with a concrete failure -> fix recovery action.` });
    }
  }
  if (!hasRecoverySignal(combined)) {
    warnings.push({ rule: 'recovery-table', message: 'No failure -> fix recovery table or explicit error-handling rules found in SKILL.md or linked references.' });
  }

  const status = errors.length ? 'fail' : warnings.length ? 'warn' : 'pass';
  return {
    name: fm.fields.name || (skillDir ? path.basename(skillDir) : path.basename(filePath || 'unknown')),
    tier: fm.fields.tier || null,
    description: fm.fields.description || '',
    filePath: filePath || (skillDir ? path.join(skillDir, 'SKILL.md') : null),
    lineCount,
    stepsCount: stepMatches.length,
    referenceCount: refTexts.length,
    status,
    ok: errors.length === 0,
    errors,
    warnings,
  };
}

export async function lintSkillDirectoryAsync(skillDir) {
  const skillFile = path.join(skillDir, 'SKILL.md');
  let content;
  try {
    content = await fsp.readFile(skillFile, 'utf8');
  } catch {
    return {
      name: path.basename(skillDir),
      tier: null,
      description: '',
      filePath: skillFile,
      lineCount: 0,
      stepsCount: 0,
      referenceCount: 0,
      status: 'fail',
      ok: false,
      errors: [{ rule: 'missing-skill-md', message: 'Missing SKILL.md file in skill directory.' }],
      warnings: [],
    };
  }
  return lintSkillContentAsync(content, { skillDir, filePath: skillFile });
}

export async function auditSkillsRootAsync(skillsRoot) {
  if (!skillsRoot) {
    return { root: null, available: false, summary: { total: 0, pass: 0, warn: 0, fail: 0 }, skills: [] };
  }
  let dirEntries;
  try {
    dirEntries = await fsp.readdir(skillsRoot, { withFileTypes: true });
  } catch {
    return { root: skillsRoot, available: false, summary: { total: 0, pass: 0, warn: 0, fail: 0 }, skills: [] };
  }
  const entries = dirEntries
    .filter((d) => !d.name.startsWith('.') && (d.isDirectory() || d.isSymbolicLink()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const checked = await Promise.all(entries.map(async (ent) => {
    const full = path.join(skillsRoot, ent.name);
    try {
      const st = await fsp.stat(full);
      if (!st.isDirectory()) return null;
    } catch { return null; }
    if (!(await pathExistsAsync(path.join(full, 'SKILL.md')))) return null;
    return lintSkillDirectoryAsync(full);
  }));
  const skills = checked.filter(Boolean);
  const summary = {
    total: skills.length,
    pass: skills.filter((s) => s.status === 'pass').length,
    warn: skills.filter((s) => s.status === 'warn').length,
    fail: skills.filter((s) => s.status === 'fail').length,
  };
  return { root: skillsRoot, available: true, summary, skills };
}
