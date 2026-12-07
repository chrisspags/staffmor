# Setup

## Requirements

- Node.js 24.19 or newer (`node --version`).
- Your own Claude Code or Codex sign-in, if you want an agent to work.
  Staffmor itself needs no account and no licence for local use.

## First run (under 10 minutes)

1. Build a workspace:

   ```sh
   node setup.mjs ./my-office --describe "what your organization does"
   ```

   Options: `--name`, `--template` (`front-office`, `content-studio`,
   `software-team`, `sales-team`, `blank`), `--port N`, `--no-start`.

2. Open the printed address, for example `http://127.0.0.1:4870/`.
   Only this computer can reach it.

3. Create a task in the office. It appears in the work queue.

4. Connect an agent, either way:
   - **Pull (default):** open the workspace folder in Claude Code or Codex
     and say "Check Staffmor for work." The agent reads `STAFFMOR.md`,
     checks `GET /work`, claims, and reports.
   - **MCP:** `claude mcp add staffmor -- node <this folder>/mcp-server.mjs`
     (or `codex mcp add ...`), with `STAFFMOR_ORG_ID` and
     `STAFFMOR_KEY_FILE` set. See [docs/mcp.md](docs/mcp.md).

5. The agent reports `needs-owner` when it needs a decision. Answer the
   approval card in the office; the agent continues from your answer.

6. Install a skill: search skills in the office, or import a `SKILL.md`
   folder. Imported skills stay quarantined until you mark them
   `LOCAL_TRUSTED`.

## Simulator seats

For a first look with no keys, add a seat with the `simulator` connection
in the office. Simulator seats exercise the same queue, claim, report, and
approval flow without calling a model.

## Optional hosted features (off by default)

| Variable | Enables |
|---|---|
| `STAFFMOR_SERVICE_URL` | Cloud activation and relay (needs a licence) |
| `STAFFMOR_RELEASE_URL` | Hosted release checks |
| `STAFFMOR_PROFILE_URL` | Hosted skill-profile updates |
| `STAFFMOR_RELAY_ORIGINS` | Allowed relay origins (comma-separated) |

With none set, the office is fully local: bundled skills, no update checks,
no remote devices.

## Ports and data

- Default port: first free port from 4870. Override with `--port` or `PORT`.
- Data lives in the workspace `data/` folder. Back up the whole workspace
  folder while the office is stopped.
