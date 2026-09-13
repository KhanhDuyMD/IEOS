# Coding Rules

- Keep SQLite as source of truth. React calls HTTP API; agents do not call Prisma.
- Keep IELTS calculations, scoring, word counts, fingerprints, and planning deterministic.
- Validate external input with Zod. Validate critical model output with a schema.
- Do not log API keys, add authentication, add cloud infrastructure, or bind outside localhost.
- Preserve draft input and mark failed sessions when provider or schema validation fails.
- Add one focused test for non-trivial domain logic and run lint, typecheck, test, and build before marking work done.
- Update `TASKS.md` and `CHANGELOG.md` after milestone-level changes.
