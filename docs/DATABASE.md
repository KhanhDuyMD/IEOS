# Database

Prisma schema lives at `prisma/schema.prisma`; SQLite file lives at `data/ielts.db`.

Core relations:

- `LearnerProfile` owns `SkillState`, `StudyPlan`, `StudySession`, errors, memory, and provider profiles.
- `StudySession` owns `Attempt`, `Assessment`, `WritingSubmission`, recordings, errors, and agent runs.
- `ErrorEvent` is immutable evidence. `ErrorPattern` aggregates by `(learnerId, fingerprint)`.
- `SkillAssessmentHistory` preserves band evidence instead of overwriting history.

Setup:

```powershell
pnpm run db:setup
```

Fresh database migration path:

```powershell
pnpm run db:generate
pnpm run db:migrate
pnpm run db:seed
```

`prisma/migrations/0001_init` is the baseline migration. Existing databases created with `db:push` must be baselined before switching to `db:migrate`.

`db:prepare` creates an empty SQLite file first because Prisma's Windows schema engine does not create this relative-path file reliably in a fresh directory.
