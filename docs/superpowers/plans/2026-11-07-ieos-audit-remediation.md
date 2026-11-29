# IEOS Audit Remediation Implementation Plan

**Goal:** Protect learner data and make Writing, Tutor, Mock analytics, error reviews, and imported lessons reflect their actual state.

**Architecture:** Keep SQLite as the source of truth and existing deterministic scoring. Use one resolved SQLite target for setup and runtime; handle concurrent writes with conditional updates. Repair imported content only through a reviewed, guarded operation on verified data.

**Tech stack:** TypeScript, React, Express, Prisma, SQLite, Vitest, Python content validation.

**Spec:** The seven reviewer findings and planning decisions in this chat, 2026-11-07. This document records their implementation scope.

## Global constraints

- Preserve the dirty working tree, learner data, content provenance, and restricted-content gates. Do not add cloud services, authentication, or non-local binding.
- Use temporary SQLite databases for migration, concurrency, browser, and repair tests. Do not run setup or import against the canonical DB during testing.
- Existing migration 0006 is already applied; do not recreate or blindly replay it. Before an authorized live data operation, stop writers and create a timestamped verified online backup.
- Keep historical unknowns unknown; do not rescore stored Mock results or fabricate lost review history.
- Implement the smallest shared fix, add focused regression tests, and run lint, typecheck, tests, and build before completion.

## Review focus

- `IEOS_ROOT` and `DATABASE_URL` point to distinct databases: every setup stage and runtime must agree, including paths with spaces and non-ASCII characters.
- An in-flight provider failure or stale callback must preserve the learner's exact draft and must not start a second Tutor worker.
- A saved but unassessed Draft 2 must never inherit Draft 1 feedback or review identity.
- Blank and historical unknown Mock responses must remain distinct; old answer keys must not be reapplied to history.
- Manually modified lesson bodies or source drift must be reported as conflicts, never overwritten by the example repair.

## Task 1 — Unify SQLite target resolution

**2026-11-08 current-state comparison:** Confirmed divergent targets in prepare, Prisma CLI/schema, seed and importer/indexer defaults; runtime also reported relative URLs using an `IEOS_ROOT`-dependent schema base. The scoped fix introduces a side-effect-free shared resolver plus a local-CLI wrapper. Content roots remain checkout-relative; explicit backup/repair arguments and portable snapshot selection are intentionally unchanged. Tasks 2–7 are outside this implementation. Verification results are recorded below after the isolated test and full-gate runs.

**Additional isolated finding:** Actual indexing on a freshly migrated test DB reproduced a pre-existing mismatch: migration 0002 declares `ContentChunk` timestamps as `DATETIME`, while the Prisma model exposes strings. The indexer now selects only the created ID (its result was unused), avoiding timestamp deserialization without changing defaults, schema or stored data. Broader timestamp typing/read compatibility is not resolved by this bounded workaround and needs separate review.

**Files:** `package.json`, `prisma/schema.prisma`, `prisma/seed.ts`, `apps/server/src/db/client.ts`, setup/reconciliation/import/index scripts and affected integration fixtures. Consider a small side-effect-free shared resolver and CLI wrapper only where required.

- [x] Add isolated failing tests for default path, `IEOS_ROOT`, absolute and relative `DATABASE_URL`, both variables, different working directories, spaces and non-ASCII paths. Place a sentinel in a second DB and assert it remains unchanged.
- [x] Preserve current runtime precedence: `DATABASE_URL`, then `<IEOS_ROOT>/data/ielts.db`, then repository DB. Resolve relative SQLite URLs consistently against the Prisma schema location. Make prepare, migrate, reconciliation, seed, importer, indexer and runtime use the same absolute target; generation/build must not create a database.
- [x] Adjust temporary schema fixtures that depend on the literal datasource. Verify repeated setup preserves learner rows and preflight still rejects incomplete schema.
- [x] Verify `PRAGMA database_list` for each stage on temporary databases. Run the focused tests and confirm the sentinel DB is unchanged.

**Isolated verification:** Resolver suite: 13 tests passed, including real Prisma connections to raw percent, space and Unicode paths. Stage suite: 7 tests passed (86.86 seconds): six environment matrices plus actual `generate` and repeated `setup` with fixture-local generated output. Copied seed/reconciliation/import/index scripts report their own client `PRAGMA database_list`; migration and prepare artifacts, runtime preflight and the target rows agree. Sentinel bytes/sidecars and shared-client fingerprints remain unchanged; repeated setup retains learner markers. The real derived importer and FTS indexer run; `db:push`, Mock/roadmap importers and a freshly generated client's runtime are not dynamically covered by this suite. **Final integration gates:** `pnpm run lint`, `pnpm run typecheck`, `pnpm run test` (48 files/377 tests, 123.10 seconds), and `pnpm run build` all exit 0. Build was given absent disposable `DATABASE_URL` and `IEOS_ROOT` targets and created neither a DB nor the target directory. Canonical SQLite was only file-hashed, never opened by an application/test DB client or written; before/after SHA-256 is `4775292540965CB7F5ED123AD6EAF2D4124E2C883C8AA1AEA8F83119E85993EC`. Independent scoped subagent review found no actionable defect. Initial harness-only Windows loader/bigint/RPC issues were fixed; actual migrated indexing initially failed on the pre-existing timestamp mismatch described above, then passed with the narrow ID-only result selection. No migration or content repair was applied to the canonical DB; Tasks 2–7 and the remaining integration checklist below are not marked complete by this Task 1 milestone.

## Task 2 — Finish Tutor recovery before listening

**Files:** `apps/server/src/main.ts`, `apps/server/src/tutor-service.ts`, startup and Tutor integration tests.

- [x] Add a test that holds recovery pending: neither HTTP nor HTTPS listener starts; a recovery failure fails startup.
- [x] Await recovery DB operations and dispatch before `listen`; keep provider work asynchronous after dispatch. Preserve existing conditional job claims.
- [x] With two clients on temporary SQLite, recover an interrupted job and compete with a request: assert one worker claim, one provider call and one persisted plan. Run Tutor reset and rerun tests.

This assumes one server process per database. Concurrent server processes require separate ownership/lease work and are outside this fix.

## Task 3 — Protect Error notebook reviews from lost updates

**Files:** `apps/server/src/repositories.ts`, `apps/server/src/app.ts`, repository tests and a focused SQLite integration test; consumers are the error-review API and web store.

- [x] Add a two-client stale-read regression: two correct reviews starting at mastery 0 must produce 0.5, not 0.25. Correct/incorrect interleavings must equal a valid serial outcome, including status and next review date.
- [x] Follow the existing vocabulary conditional-update pattern: match learner, ID and prior progression/scheduling fields, recompute from fresh state on conflict, retry at most three times, and return an explicit conflict if exhausted. Preserve existing `updateErrorMastery` rules.
- [x] Test wrong learner, saturation, exhaustion and a competing assessment update. Never repeat a provider call when retrying persistence.

## Task 4 — Pair Writing drafts with their assessments

**Files:** `apps/server/src/repositories.ts`, `apps/server/src/repositories.test.ts`, `apps/web/src/store.ts`, `apps/web/src/App.tsx` and relevant tests.

- [x] Test Draft 1 assessed followed by Draft 2 saved but unassessed, failed or in progress; also test both drafts assessed.
- [x] Select the latest submission first and its assessment by matching `draftNumber`. Return no current assessment, findings, review ID or comparison for unassessed Draft 2; calculate comparison only when both assessments exist.
- [x] Clear current feedback on Draft 2 hydration. If prior feedback is retained later, it must be separate and explicitly labelled Draft 1. Verify reload preserves Draft 2 text and revision.

## Task 5 — Protect Writing editor transitions

**Files:** `apps/web/src/App.tsx`, `apps/web/src/store.ts`, store tests and a browser regression.

- [x] Add delayed-request tests for initial recovery, session start, autosave, submission and provider failure. Verify text cannot be entered before a session or edited during assessment; a failed submission preserves exact saved text and enables retry.
- [x] Disable editing while initial recovery/start/submission is pending and while the recovered session is assessing. Do not allow a fresh start to clear a draft before recovery is known. Submit the captured session/draft/text snapshot only after save acknowledgement; cancel or suppress debounce/blur writes during assessment.
- [x] Confirm revision conflicts and failed autosaves block submission without deleting the draft. Run the existing delayed-acknowledgement tests and browser reload checks.

## Task 6 — Make Mock accuracy and coverage explicit

**Files:** `apps/server/src/mock-analytics-service.ts`, its tests, web analytics types and `MockAnalyticsPanel`; inspect Mock result snapshot and attempt persistence.

- [x] Test one correct response out of 40, all blank, invalid, expired and legacy results without a reliable denominator. Preserve unknown separately from unanswered.
- [x] For valid persisted result snapshots use `correct / total` as overall section accuracy and expose unanswered and invalid counts. Show 1/40 as 2.5%. Never regrade history using current keys.
- [x] For insufficient legacy snapshots return unknown overall accuracy instead of guessing; label exercise-type rates as graded-answer rates unless full coverage is known. Compare sessions only when denominators are compatible.
- [x] Update API types, UI labels and tests together. Timing remains a separate feature.

## Task 7 — Restore missing concept examples and reindex

**Files:** `scripts/import_derived_content.ts`, importer tests, a narrowly guarded repair script and tests, `scripts/index_content.ts`; verify Lesson and retrieval consumers.

- [x] Recount and validate the source-to-DB diff immediately before repair. Planner's read-only snapshot found 61 matching derived lessons, 533 example entries and 532 strings missing; 18 ROADMAP lessons are excluded. Treat these as snapshot counts, not a fixed update list.
- [x] Include each concept's examples in source order in generated Markdown; cover no examples, multiple examples and multiline text. Avoid changing lessons without examples.
- [x] Implement report-only by default. Require explicit DB target and verify source identity, ownership, validated input/hash and exact old-renderer body. Abort or report conflicts rather than overwrite manual changes. Update only eligible `Lesson.bodyMarkdown`, not exercises, citations or learner rows.
- [x] Rehearse on a verified SQLite copy. Assert an idempotent second run, unchanged unrelated rows and ROADMAP content, and rejection on drift. After authorized live repair and backup, rebuild the existing FTS index while the app is stopped; verify hashes and a search for example text. Restore the verified backup before restarting if the repair/index operation fails.

## Integration and verification

- [ ] Sequence Task 1 before live content repair; Task 4 before Task 5. Other tasks may be assigned independently only with non-overlapping files. Integrate shared `App.tsx`, `store.ts`, `repositories.ts` and tests sequentially.
- [ ] Run focused regressions, then `pnpm run lint`, `pnpm run typecheck`, `pnpm run test` and `pnpm run build` serially. Record exit codes and test counts.
- [ ] On an isolated migrated DB, smoke-test desktop and 390px: Writing start/save/reload/failure, partial Mock analytics, Error notebook review, lesson examples and Tutor recovery/retrieval.
- [ ] Recheck SQLite integrity, foreign keys, migration history and unrelated data against the pre-operation backup. Update `TASKS.md` and `CHANGELOG.md` with verified results. Request a read-only 9Router review of the final changes and resolve actionable findings.
