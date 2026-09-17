# Architecture

```text
React/Vite -> Express API -> services -> repositories -> Prisma -> SQLite
                                      -> agents -> ai-core -> model provider
```

`packages/core` owns IELTS domain logic. `packages/shared` owns API DTOs and Zod schemas. `packages/ai-core` owns provider-specific calls. `apps/server` owns persistence and workflow orchestration. `apps/web` never calls a model directly.

SQLite remains authoritative. Agent output is validated before persistence. Local lexical retrieval uses SQLite FTS5; semantic embeddings remain deferred.

Writing submission flow:

```text
start session -> save response -> Examiner -> deterministic error analysis
              -> transaction: attempt, submission, assessment, errors, skill state, history
              -> refresh plan -> dashboard/progress/error notebook
```

Examiner input excludes current-session Tutor feedback. Tutor feedback is generated only after assessment data is stored.
