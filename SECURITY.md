# Security

Draft for the public tree.

## Local-only listener

The office server listens on `127.0.0.1` only. Nothing outside this computer
can reach it unless the owner explicitly enables the Cloud relay
(`STAFFMOR_SERVICE_URL`), which is off by default and needs a signed licence.

## Approvals

Spending money, contacting people outside the organization, publishing,
deleting, or any other consequential step needs the owner's approval first.
Agents report `needs-owner`; the owner answers an approval card. A claim or
a post never grants new authority.

## Keys

Each seat has its own key file under `data/access/<org>/SEAT_ID.header`
(mode 600). Keys are never copied into tasks, reports, or chat. An intake
key, if the owner configures an intake source, works only on its own intake
routes. Seat keys are per-seat: one seat's key reads only rooms it may see.

## Skills

A skill is guidance text, not code the office executes. Imported `SKILL.md`
skills are quarantined (`QUARANTINED_PENDING_CONTEXT_REVIEW`) until the owner
marks them `LOCAL_TRUSTED`. Bundled scripts in an imported skill folder have
nothing that runs them in the office.

## What a skill can touch

Nothing by itself. Tools, folders, and network access belong to the agent
runtime the owner connects (their Claude Code or Codex), under that runtime's
own permissions.

## Reporting

For this draft, report issues to the project maintainers through the
repository's private security contact once the repo is public. Do not open a
public issue for a vulnerability.
