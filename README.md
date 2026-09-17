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

Mock Provider works without internet. API server binds to `127.0.0.1:3210`.

Windows launcher: double-click `IELTSCompass.exe`. It uses IELTS Study logo/icon, starts local server in tray, opens browser, and exposes `Open` / `Exit` from tray menu. Requires .NET Framework 4.x, Node.js LTS, pnpm, and project path `D:\IEOS` (override with `IEOS_ROOT`). Rebuild with `pnpm run package:exe`.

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
