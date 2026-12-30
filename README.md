# Berrione

Cross-platform desktop duplicate file finder built with **Rust** (`berrione-core`) and **Tauri v2 + React/TypeScript** (`berrione-desktop` + `ui`). Finds exact duplicates across **Computer folders**, **USB / external drives**, and **Google Drive** with zero unnecessary cloud downloads and Trash-first deletion safety.

## Key Capabilities

- **Multi-Source Exact Deduplication**:
  - **Local Computer**: Recursive directory scanning with glob exclusions, hidden file filters, symlink loop safety, and Unix same-inode hardlink exclusion.
  - **USB & External Drives**: Auto-detects removable/external volumes across macOS, Linux, and Windows with live refresh and free-space indicators.
  - **Google Drive (OAuth 2.0 PKCE + API v3)**: System-browser sign-in with tokens stored in the OS keychain (`keyring`). Matches Drive-to-Drive and Computer/USB-to-Drive duplicates using Google Drive's native `sha256Checksum` / `md5Checksum` — **zero cloud file downloads**.
- **Fast Multi-Stage Hashing Pipeline**:
  1. Group all sources by exact byte size (eliminates unique files with zero I/O).
  2. Partial **BLAKE3** (first 4 KiB + last 4 KiB) for Local/USB-only size collisions.
  3. Full streaming **BLAKE3** (Local/USB) or streaming **SHA-256 / MD5** (cross-source Drive matches) in parallel with cooperative cancellation.
- **Safe Cleanup Guardrails**:
  - Defaults to **Move to Trash** (OS Trash for Computer/USB; Drive Trash for Google Drive).
  - **Smart Select** rules (`Prefer Computer`, `Keep Newest`, `Keep Oldest`, `Keep Shortest Path`).
  - **Last-Copy Protection** prevents accidentally deleting every copy in a duplicate group unless explicitly overridden.

## Project Structure

- `crates/berrione-core`: Pure Rust domain engine (`#![forbid(unsafe_code)]`), scanners, multi-stage hasher, dedup engine, safe cleanup executor, and `wiremock` integration tests.
- `crates/berrione-desktop`: Tauri v2 shell, typed IPC commands, RFC 8252 OAuth 2.0 PKCE + OS keychain, and `berrione-e2e-server` (test-only HTTP/SSE bridge).
- `ui`: React 19 + TypeScript + Tailwind CSS v4 frontend, Vitest unit/component tests, and Playwright E2E tests.
- `.github/workflows/ci.yml`: Cross-platform GitHub Actions CI (fmt, Clippy, Rust tests on Linux/macOS/Windows, Frontend lint/typecheck/unit, Playwright E2E, and multi-OS desktop compilation).

## Development

### Prerequisites
- Rust stable toolchain (`1.85+`)
- Node.js (`22+`) and `pnpm`

### Running Locally

```bash
# 1. Build the frontend bundle (embedded into the desktop binary by default)
cd ui && pnpm install && pnpm build && cd ..

# 2. Launch the desktop app (serves embedded ui/dist via Tauri custom-protocol)
cargo run -p berrione-desktop
```

For live frontend hot-reload during UI development, run Vite in one terminal (`pnpm --dir ui dev`) and launch Tauri without `custom-protocol` in another (`cargo run -p berrione-desktop --no-default-features`).

### Running Tests Locally

```bash
# Rust formatting, Clippy, unit & wiremock integration tests
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace --all-features

# Frontend typecheck, lint, unit tests, and build
cd ui
pnpm install
pnpm typecheck && pnpm lint && pnpm test && pnpm build

# Full-stack Playwright E2E tests (live Rust engine + mock Google Drive)
pnpm exec playwright install chromium
pnpm test:e2e
```

### Google Drive OAuth Setup (Live Desktop Usage)
Create an OAuth 2.0 **Desktop App** client in Google Cloud Console with the Google Drive API enabled, then either:
- Set `BERRIONE_GDRIVE_CLIENT_ID` (and optionally `BERRIONE_GDRIVE_CLIENT_SECRET`) in your environment before launching the app, or
- Enter the Client ID directly in the **Connect Google Drive** modal in the app.
