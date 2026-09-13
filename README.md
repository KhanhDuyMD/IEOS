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

## Checks

```powershell
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

## Scope

Implemented: local profile, SQLite persistence, provider boundary, dashboard, adaptive plan, Writing Task 2 assessment, structured agent logs, error notebook, progress history, settings.

Deferred: Speaking, Reading, Listening, semantic retrieval, complete mock test, production packaging.

See `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT.md`, and `TASKS.md`.
