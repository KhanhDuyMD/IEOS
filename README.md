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

Database guard: `db:setup` runs tracked Prisma migrations, additively reconciles the legacy content schema, then seeds. The reconciliation preserves existing rows and can be rerun. Back up the selected database before migration work; `pnpm run db:push` stays explicit and is not part of normal setup.

SQLite target: setup commands, seed, runtime, content importers and the FTS indexer share one resolver: `DATABASE_URL` first, otherwise `<IEOS_ROOT>/data/ielts.db`, otherwise this checkout's `data/ielts.db`. A relative `file:` path is resolved against this checkout's `prisma` directory, regardless of the command's working directory or `IEOS_ROOT`. Use raw Prisma paths, for example `$env:DATABASE_URL = 'file:D:/IEOS sandbox/học tập.sqlite'`; spaces, Unicode and percent characters are literal, not URL-decoded. Authority-style `file://` URLs, query/fragment syntax and ambiguous Windows drive-relative paths are rejected. Content source paths stay checkout-relative; explicit backup/repair database arguments and portable staging snapshots retain their existing meaning. `db:generate` and `build` do not prepare or connect to a database. Direct Prisma CLI calls require an explicit `DATABASE_URL`; prefer the `db:*` commands above.

Tutor planning: refreshing a plan preserves unfinished tasks. A Diagnostic-created plan waits in the queue and starts when the current plan is finished. Transcript-only Speaking feedback leaves overall band, acoustic fluency and pronunciation ungraded.

Open `http://127.0.0.1:5173`.

Mock Provider works without internet. API server defaults to `127.0.0.1:3210`.
Server and launcher bind to localhost only. `IEOS_HOST` cannot enable LAN access; no authentication exists.

Windows launcher: double-click `IELTSCompass.exe`. Tray menu exposes `Open` / `Exit`. Requires .NET Framework 4.x, Node.js LTS, pnpm, and project path `D:\IEOS` (override with `IEOS_ROOT`). Rebuild with `pnpm run package:exe`.

## Checks

```powershell
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

## Scope

Implemented: local profile, SQLite persistence, provider boundary, dashboard, adaptive plan, six-skill Practice, Band 5.0–7.0 Lesson Roadmap (`/lessons`), imported lesson/exercise loops, Diagnostic baseline, Academic Mock exams (Mock 1–3), multi-draft Writing Task 2 assessment, Speaking browser & local Whisper STT, YouTube Shadowing, Tutor RAG chat, structured agent logs, error notebook, progress history, and Settings (with light/dark theme).

Deferred: semantic embeddings, `PAIR_IN_EITHER_ORDER` Mock scoring / full Cambridge test-bank ingestion, and optional Writing Examiner grading inside Mock exams.

See `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT.md`, and `TASKS.md`.
