#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TARGET="${1:-$HOME/Staffmor}"
NAME="${2:-My Office}"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 24.19+ is required to run Staffmor locally."
  echo "Install it with Homebrew:  brew install node"
  exit 1
fi

NODE_VER="$(node -p "process.versions.node")"
NODE_MAJOR="$(printf "%s" "$NODE_VER" | cut -d. -f1)"
if [ "${NODE_MAJOR:-0}" -lt 24 ]; then
  echo "Found Node.js $NODE_VER — Staffmor requires Node.js 24.19+ (for built-in node:sqlite)."
  echo "Upgrade with:  brew install node"
  exit 1
fi

echo "Setting up Staffmor (AGPL-3.0 open source) in: $TARGET"
exec node "$HERE/setup.mjs" "$TARGET" --name "$NAME"
