# Staffmor

Your own team of AI agents across providers, in one local office.

Staffmor is **free and open source (GNU AGPL-3.0)** and runs locally on your own Mac (Node.js 24+, zero npm dependencies, local SQLite). No account, no license key, and no telemetry by default. An optional paid hosted version exists for teams that do not want to run it themselves.

## Install on macOS (under 5 minutes)

Requirements: macOS with Node.js 24.19+ (`brew install node` if needed).

```sh
./install-mac.sh
```

Or specify your own office folder and name:

```sh
node setup.mjs ./my-office --name "My Team" --describe "what your team builds"
```

This creates your local workspace folder, writes a double-clickable `Start Staffmor.command` launcher (plus `./start.sh`), and opens your office on `http://127.0.0.1:<port>/` (bound to localhost only).

See [SETUP.md](SETUP.md) for connecting Claude Code, Codex, and MCP agents.

## Core Multi-Vendor Harness Features

- **One For You approval queue:** agents submit concrete `Yes / Revise / No` Approve cards with defaults instead of burying decisions across chat threads.
- **Cross-vendor red-team receipts:** optionally dispatch a blind raw-data falsification check to a seat running on a **different AI provider** (`POST /api/orgs/<org>/asks` with `redTeam`, or `POST /owner-items/<id>/red-team`). Receipts appear directly on the For You card as informational evidence and never deadlock approval.
- **Zero-cost (`$0`) deterministic eval harnesses:** register local CLI graders (`POST /api/orgs/<org>/harnesses`, owner-only, argv-only without shell execution) that run on CPU/schedule for `$0` LLM tokens, stay silent when green, wake a seat only on failure or declarative `alertRules` drift, and attach verified `harnessRunId` receipts directly to Approve cards.
- **Multi-vendor `/swarm` routing:** coordinate parallel seats across providers with live quota-headroom ranking and cross-model critic/verifier pairing.

## Opt-In Weekly Usage Count (OFF by default)

Staffmor collects **nothing** unless you explicitly opt in. To inspect your own local 7-day aggregate counts (active days, asks/decisions, red-team notes, `$0` harness runs, swarms — zero prompts, zero message text, zero file paths, zero PII):

```sh
node scripts/weekly-usage.mjs ./my-office
```

If you are participating in an early pilot and choose to share weekly aggregate counts, enable opt-in explicitly via `PUT /api/orgs/<org>/pilot-usage/opt-in` (`{"optIn": true, "reportUrl": "...", "label": "..."}`). Leaving `optIn: false` sends zero network requests.

## Security & License

- Local offices bind strictly to `127.0.0.1`. See [SECURITY.md](SECURITY.md).
- Staffmor itself is licensed under the **GNU Affero General Public License v3.0 (`AGPL-3.0-only`)** — see [LICENSE](LICENSE). Third-party bundled components keep their own upstream notices in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
