# IELTS Compass

Local-first IELTS Academic tutor targeting Overall 7.0.

Current MVP path:

```text
SQLite learner state -> adaptive plan -> Writing Task 2 -> structured assessment -> error memory
```

## Run

Requirements: Node.js LTS and pnpm.

```powershell
pnpm install
pnpm run db:setup
pnpm run dev
```

Open `http://127.0.0.1:5173`.

Mock Provider works without internet. API server defaults to `127.0.0.1:3210`.
For trusted home-LAN access, set `IEOS_HOST=0.0.0.0` and open `http://<laptop-ip>:3210` from phone; allow TCP `3210` only on Windows Firewall `Private` profile. Do not expose port to WAN/Public networks; app has no authentication.

iPhone Safari microphone requires HTTPS. LAN launcher uses `certs\lan-key.pem` and `certs\lan-cert.pem`; open `https://<laptop-ip>:3210`. Install `certs\mkcert-rootCA.pem` on iPhone, then enable it under Settings > General > About > Certificate Trust Settings before recording. `mkcert` is a local development certificate, not a public certificate.

Windows launcher: double-click `IELTSCompass.exe`. Right-click tray logo to toggle `Enable LAN (HTTPS)` / `Disable LAN (HTTPS)`; LAN mode persists per Windows user and requires `certs\lan-key.pem` plus `certs\lan-cert.pem`. It exposes `Open` / `Exit` from tray menu. Requires .NET Framework 4.x, Node.js LTS, pnpm, and project path `D:\IEOS` (override with `IEOS_ROOT`). Rebuild with `pnpm run package:exe`.

## Checks

```powershell
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

## Scope

Implemented: local profile, SQLite persistence, provider boundary, dashboard, adaptive plan, six-skill Practice, imported lesson/exercise loops, Diagnostic baseline, Writing Task 2 assessment, Speaking browser STT, Tutor chat, structured agent logs, error notebook, progress history, settings.

Deferred: portable Whisper runtime/model bundling, semantic embeddings, complete mock test, and full Cambridge/test-bank ingestion.

See `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT.md`, and `TASKS.md`.
