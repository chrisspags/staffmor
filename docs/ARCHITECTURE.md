# Architecture & Frontend Freeze

## Local-First Core
Staffmor runs as a zero-dependency Node.js 24 server (`server.mjs`, `setup.mjs`) backed by local SQLite (`node:sqlite`).
Local offices bind strictly to `127.0.0.1` and require no account, license, or hosted service.

## Frontend Freeze
- **Single canonical web client:** the unified JavaScript PWA in `public/` (`app.js`, modular views, service worker `sw.js`, and the small pure-logic WebAssembly door `public/staffmor-core.wasm` for deterministic state helpers).
- **Retired:** the experimental full Rust-WASM web client (`rs/index.html`) is retired and not shipped.
- **Remote access (optional Cloud):** phones and remote browsers connect through an outbound stateless WebSocket reverse tunnel to a broker that streams this exact live PWA directly from the local office, eliminating any separate hosted frontend.

## Build Editions (OpenAI P7 Compliance)
- `src/build-edition.mjs` stamps `BUILD_EDITION = 'oss'` in this open-source repository.
- Commercial hosted/paid packages stamp `'paid'` and require either the owner's API key or manual coding sessions.
