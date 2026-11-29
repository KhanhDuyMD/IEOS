# Coding Rules

- Keep SQLite as source of truth. React calls HTTP API; agents do not call Prisma.
- Keep IELTS calculations, scoring, word counts, fingerprints, and planning deterministic.
- Validate external input with Zod. Validate critical model output with a schema.
- Do not log API keys, add authentication, add cloud infrastructure, or bind outside localhost.
- Preserve draft input and mark failed sessions when provider or schema validation fails.
- Add one focused test for non-trivial domain logic and run lint, typecheck, test, and build before marking work done.
- Update `TASKS.md` and `CHANGELOG.md` after milestone-level changes.

## Ruflo with Codex

- Use the Ruflo MCP tools already exposed in Codex; do not assume Claude Code CLI or its hooks are available.
- Codex reads project files and runs workspace commands. Ruflo `agent_execute` only receives its prompt, so pass the relevant file contents or findings (prompt limit: 10,000 characters) when delegating analysis; a registered agent alone has not read the repository.
- Keep filesystem and test execution in Codex unless a Ruflo tool explicitly returns evidence that it performed that operation.
