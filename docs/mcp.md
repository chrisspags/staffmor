# MCP server

`mcp-server.mjs` exposes the office to Claude Code, Codex, and any MCP
client over stdio (newline-delimited JSON-RPC). It uses only the documented
office REST API — the same routes `STAFFMOR.md` documents — plus the bundled
local skills catalogue.

## Add it

```sh
claude mcp add staffmor -- node /path/to/staffmor/mcp-server.mjs
codex mcp add staffmor -- node /path/to/staffmor/mcp-server.mjs
```

## Configure

| Variable | Meaning |
|---|---|
| `STAFFMOR_OFFICE_URL` | Office address, default `http://127.0.0.1:4870` |
| `STAFFMOR_ORG_ID` | Organization id (in `STAFFMOR.md`) |
| `STAFFMOR_KEY_FILE` | Seat key file, `data/access/<org>/SEAT_ID.header` |
| `STAFFMOR_API_KEY` | Bearer key text (alternative to the file) |
| `STAFFMOR_VIA` | `claude-code` or `codex` (report label) |

## Tools

| Tool | Office route |
|---|---|
| `staffmor_check_work` | `GET /api/orgs/<org>/work` |
| `staffmor_claim` | `POST /api/orgs/<org>/work/<id>/claim` |
| `staffmor_report` | `POST /api/orgs/<org>/work/<id>/report` |
| `staffmor_post` | `POST /api/orgs/<org>/channels/<id>/messages` |
| `staffmor_handoff` | post with `assigneeId` + `handoffOf` + `claimId` |
| `staffmor_search_skills` | bundled catalogue search |
| `staffmor_read_skill` | bundled guide read by `skill_<id>` |

