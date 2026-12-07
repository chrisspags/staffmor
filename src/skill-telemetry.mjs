import fsp from 'node:fs/promises';
import path from 'node:path';
import { auditSkillsRootAsync } from './skill-lint.mjs';

const SKILL_AUDIT_TTL_MS = 60_000;
const _skillAuditCache = new Map();
const _skillAuditInflight = new Map();

export function clearSkillAuditCache() {
  _skillAuditCache.clear();
  _skillAuditInflight.clear();
}

async function getCachedSkillsAudit(auditDir, ttlMs = SKILL_AUDIT_TTL_MS) {
  if (!auditDir) {
    return { available: false, summary: { total: 0, pass: 0, warn: 0, fail: 0 }, skills: [] };
  }
  const now = Date.now();
  const cached = _skillAuditCache.get(auditDir);
  if (cached && ttlMs > 0 && now - cached.at < ttlMs) return cached.result;
  let pending = _skillAuditInflight.get(auditDir);
  if (!pending) {
    pending = auditSkillsRootAsync(auditDir)
      .then((result) => {
        if (ttlMs > 0) _skillAuditCache.set(auditDir, { at: Date.now(), result });
        return result;
      })
      .finally(() => {
        if (_skillAuditInflight.get(auditDir) === pending) _skillAuditInflight.delete(auditDir);
      });
    _skillAuditInflight.set(auditDir, pending);
  }
  return pending;
}

export const DEFAULT_SHARED_SKILLS_DIR = '';
export const DEFAULT_SKILL_TIERS = {
  'team-evidence-review': 'always-on',
  'team-release-handoff': 'always-on',
  'team-delivery-diagnosis': 'core',
  'team-write-spec': 'core',
  'team-explore-unknowns': 'core',
  'team-compare-screenshots': 'domain',
  'team-auto-research': 'domain',
  'team-seo-publishing': 'domain',
  'team-email-growth': 'domain',
};

function median(values) {
  const nums = values.filter((n) => Number.isFinite(n) && n >= 0).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : Math.round((nums[mid - 1] + nums[mid]) / 2);
}

function cleanSkillName(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

export function resolveSkillUsageFile(dataDir, override) {
  if (override) return override;
  if (process.env.STAFFMOR_SKILL_USAGE_FILE) return process.env.STAFFMOR_SKILL_USAGE_FILE;
  return path.join(dataDir || '.', 'skill-usage.jsonl');
}

export function resolveSharedSkillsDir(override) {
  return override || process.env.STAFFMOR_SHARED_SKILLS_DIR || DEFAULT_SHARED_SKILLS_DIR;
}

export async function recordSkillRun(filePath, input = {}) {
  const skill = cleanSkillName(input.skill || input.name);
  if (!skill) {
    const err = new Error('Field "skill" is required.');
    err.status = 400;
    err.code = 'INVALID_SKILL_RUN';
    throw err;
  }
  const durationMs = input.durationMs == null ? null : Math.max(0, Math.round(Number(input.durationMs)));
  const costUsd = input.costUsd == null ? null : Math.max(0, Number(input.costUsd));
  const inputTokens = input.inputTokens == null ? null : Math.max(0, Math.round(Number(input.inputTokens)));
  const outputTokens = input.outputTokens == null ? null : Math.max(0, Math.round(Number(input.outputTokens)));
  const rec = {
    ts: typeof input.ts === 'string' && input.ts.trim() ? input.ts.trim() : new Date().toISOString(),
    skill,
    tier: typeof input.tier === 'string' && input.tier.trim() ? input.tier.trim().toLowerCase() : (DEFAULT_SKILL_TIERS[skill] || 'domain'),
    seat: String(input.seat || 'owner').trim().slice(0, 60),
    runtime: String(input.runtime || 'staffmor').trim().toLowerCase().slice(0, 40),
    ok: input.ok !== false,
    durationMs: Number.isFinite(durationMs) ? durationMs : null,
    costUsd: Number.isFinite(costUsd) ? Number(costUsd.toFixed(6)) : null,
    inputTokens: Number.isFinite(inputTokens) ? inputTokens : null,
    outputTokens: Number.isFinite(outputTokens) ? outputTokens : null,
    source: String(input.source || 'api').trim().slice(0, 40),
  };
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await fsp.appendFile(filePath, JSON.stringify(rec) + '\n', 'utf8');
  return rec;
}

async function readEventsAsync(filePath) {
  let raw;
  try {
    raw = await fsp.readFile(filePath, 'utf8');
  } catch {
    return [];
  }
  const rows = [];
  for (const line of raw.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    try {
      const obj = JSON.parse(t);
      if (obj && typeof obj === 'object' && obj.skill) rows.push(obj);
    } catch {}
  }
  return rows;
}

export async function summarizeSkillUsage({ usageFile, sharedSkillsDir = null, includeZeroRunSkills = true, auditCacheTtlMs = SKILL_AUDIT_TTL_MS } = {}) {
  const auditDir = resolveSharedSkillsDir(sharedSkillsDir);
  const [events, audit] = await Promise.all([
    usageFile ? readEventsAsync(usageFile) : Promise.resolve([]),
    auditDir ? getCachedSkillsAudit(auditDir, auditCacheTtlMs) : Promise.resolve({ skills: [], errors: [], warnings: [] }),
  ]);
  const lintBySkill = new Map(audit.skills.map((s) => [cleanSkillName(s.name), s]));

  const bySkill = new Map();
  const ensure = (name) => {
    const key = cleanSkillName(name);
    if (!bySkill.has(key)) {
      const lint = lintBySkill.get(key) || null;
      bySkill.set(key, {
        skill: key,
        tier: (lint && lint.tier) || DEFAULT_SKILL_TIERS[key] || 'domain',
        runs: 0,
        okCount: 0,
        failCount: 0,
        durations: [],
        costs: [],
        seats: new Set(),
        runtimes: new Set(),
        lastUsedAt: null,
        lintStatus: lint ? lint.status : null,
        lineCount: lint ? lint.lineCount : null,
        lintWarnings: lint ? lint.warnings.length : 0,
        lintErrors: lint ? lint.errors.length : 0,
      });
    }
    return bySkill.get(key);
  };

  if (includeZeroRunSkills) {
    for (const s of audit.skills) ensure(s.name);
  }

  let totalCostUsd = 0;
  let totalOk = 0;
  const allDurations = [];
  let trackedSince = null;

  for (const ev of events) {
    const row = ensure(ev.skill);
    if (ev.tier && row.tier === 'domain' && !DEFAULT_SKILL_TIERS[row.skill]) row.tier = String(ev.tier).toLowerCase();
    row.runs++;
    if (ev.ok !== false) {
      row.okCount++;
      totalOk++;
    } else {
      row.failCount++;
    }
    if (Number.isFinite(ev.durationMs) && ev.durationMs >= 0) {
      row.durations.push(ev.durationMs);
      allDurations.push(ev.durationMs);
    }
    if (Number.isFinite(ev.costUsd) && ev.costUsd >= 0) {
      row.costs.push(ev.costUsd);
      totalCostUsd += ev.costUsd;
    }
    if (ev.seat) row.seats.add(String(ev.seat));
    if (ev.runtime) row.runtimes.add(String(ev.runtime));
    if (ev.ts) {
      if (!row.lastUsedAt || ev.ts > row.lastUsedAt) row.lastUsedAt = ev.ts;
      if (!trackedSince || ev.ts < trackedSince) trackedSince = ev.ts;
    }
  }

  const skills = [...bySkill.values()].map((r) => {
    const sumCost = r.costs.reduce((a, b) => a + b, 0);
    return {
      skill: r.skill,
      tier: r.tier,
      runs: r.runs,
      okCount: r.okCount,
      failCount: r.failCount,
      successRate: r.runs ? Math.round((r.okCount / r.runs) * 100) : null,
      medianDurationMs: median(r.durations),
      avgCostUsd: r.costs.length ? Number((sumCost / r.costs.length).toFixed(4)) : null,
      totalCostUsd: r.costs.length ? Number(sumCost.toFixed(4)) : 0,
      seats: [...r.seats],
      runtimes: [...r.runtimes],
      lastUsedAt: r.lastUsedAt,
      lintStatus: r.lintStatus,
      lineCount: r.lineCount,
      lintWarnings: r.lintWarnings,
      lintErrors: r.lintErrors,
    };
  });

  skills.sort((a, b) => b.runs - a.runs || String(b.lastUsedAt || '').localeCompare(String(a.lastUsedAt || '')) || a.skill.localeCompare(b.skill));

  return {
    summary: {
      totalRuns: events.length,
      activeSkills: skills.filter((s) => s.runs > 0).length,
      trackedSkills: skills.length,
      avgSuccessRate: events.length ? Math.round((totalOk / events.length) * 100) : null,
      medianDurationMs: median(allDurations),
      totalCostUsd: Number(totalCostUsd.toFixed(4)),
      trackedSince,
      lint: audit.summary,
    },
    skills,
  };
}
