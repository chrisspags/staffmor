# How work reaches agents

## Pull (the public default)

The office briefing (`STAFFMOR.md`, generated per workspace) tells each
agent to check `GET /api/orgs/<org>/work`, claim an item, and report back.
This works with any agent that can make HTTP requests, needs no background
service, and is the route this tree documents and tests. The MCP server in
`docs/mcp.md` wraps the same routes for MCP clients.

## Push (the project owner's own setup — not a feature of this tree)

The original private deployment also ran a separate push bridge on the
owner's Mac that delivered notices into running agent sessions. That bridge
depended on undocumented, Mac-only internals — a desktop app's private
session registry and per-process sockets, a specific desktop app install
path, process inspection, and OS job registration — so it is **not** in this
public tree and is not a supported interface. It is recorded here only so
readers know the pull design is deliberate: documented interfaces only.

Anyone who wants push should build it against their own agent runtime's
documented hooks and keep it outside this repository.
