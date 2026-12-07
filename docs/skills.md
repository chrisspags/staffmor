# Skills

- Bundled: only reviewed, dispatchable catalogue entries ship. Quarantined
  entries are not in this tree.
- Export: `exportSkillMd(entry, guideText)` in `src/catalog/skill-md.mjs`
  renders an entry as agentskills.io `SKILL.md` (frontmatter + body).
- Import: `importSkillMd(markdown, { ownerTrusted })`. Without the owner's
  explicit trust the entry is `QUARANTINED_PENDING_CONTEXT_REVIEW` and
  cannot be dispatched. With it, the entry is `LOCAL_TRUSTED` and
  dispatchable in this office only.
- A skill is guidance text. Import never executes bundled scripts.
