# Changelog

## Unreleased

- Added **Mock 4 (`cambridge-17-test-1`, 85 items: 40L incl. `PAIR_IN_EITHER_ORDER` L15–20 & `ALTERNATIVES` L10, 40R incl. `PAIR_IN_EITHER_ORDER` R23–26, 2W, 3S)** from local `src-cf31513ddd0f9427.txt` and `Audio cam 17.zip` (`scripts/import_cambridge_17_test1_assets.py`, `scripts/import_cambridge_17_test1_manifest.py`, `scripts/import_cambridge_17_test1_mock.ts`, `scripts/import_cambridge_17_test1_mock.test.ts`), cataloged 4 extracted MP3s in `content/source_catalog.json`, backed up `data/ielts.db` (`data/backups/ielts-pre-cam17.db`), imported 85 rows (`Exercise: 1033 -> 1118`, `getContentHealth` 0 errors), and wired `Mock 4 · Cambridge 17 Test 1` in `apps/web/src/MockPage.tsx`.
- Added deterministic `PAIR_IN_EITHER_ORDER` scoring (`packages/core/src/mock-scoring.ts`, `apps/server/src/mock-service.ts`, `scripts/forms/validate_mock_forms.py`) with unit tests; extracted `MockPage`, `PracticePage`, `ShadowingPage`, and `shared-ui` from `apps/web/src/App.tsx` (reducing `App.tsx` from 4,369 to 2,124 lines); and added an isolated Playwright E2E smoke suite (`playwright.config.ts`, `tests/e2e/web-server.mjs`, `tests/e2e/smoke.spec.ts`, `pnpm run test:e2e`) using a WAL-safe temporary SQLite snapshot.
- Closed out the 2026-11-07 remediation plan and workspace hygiene: replaced hardcoded `py -3.13` calls with `scripts/python.ts` (`IEOS_PYTHON` or `python`), added `requirements.txt` (`jsonschema`, `pillow`), verified `ContentChunk` timestamp string compatibility in `prisma/schema.prisma`, backed up `data/ielts.db` (`data/backups/ielts-20261129-205638.db`), ran `repair_derived_content.py` (61 derived lessons updated, 0 missing example strings, 0 conflicts), rebuilt FTS5 (`3464` chunks), passed `content:validate` (`137` files / `137` lessons / `768` exercises), rebuilt `IELTSCompass.exe` via `packaging/build-exe.ps1`, and synced `TASKS.md` and `README.md`.
- Unified SQLite target selection for setup commands, runtime, seed, reconciliation and all operational TypeScript import/index scripts. `DATABASE_URL` takes precedence over `IEOS_ROOT` and checkout defaults; relative raw `file:` paths use the checkout Prisma schema directory, independent of cwd. Backups follow the same selected file, while explicit repair/backup arguments and portable snapshots retain their safety semantics. Added 13 resolver and 7 isolated stage tests with real migrations, repeated setup, import/index/runtime probes, learner/sentinel preservation, spaces/Unicode/percent paths and private generation. Fixed indexer creation on freshly migrated tables by selecting only the unused result's ID, avoiding a pre-existing timestamp type mismatch without changing stored timestamps or schema. Final lint, typecheck, 48 test files/377 tests and build pass; build creates no database target. Canonical DB SHA-256 is unchanged (`4775292540965CB7F5ED123AD6EAF2D4124E2C883C8AA1AEA8F83119E85993EC`). Independent scoped subagent review found no actionable issue. Broader timestamp read compatibility and Tasks 2–7 remain separate; no live migration/import/repair was run.
- Fixed Mock and Writing autosave races, Task 2 session recovery, Tutor rerun concurrency and status display, and multiword vocabulary review. Applied migration 0006 after a verified SQLite backup; preflight and integrity checks passed, and 29 existing data tables matched the backup. Verified 357 tests, lint, typecheck, and build; a previous loaded test run timed out and passed on rerun. 9Router reviewed the final Tutor race guards.
- Fixed Writing submission whitespace, Mock optional-answer scoring, derived exercise skills, due-queue task IDs, concurrent vocabulary reviews, and Grammar/Diagnostic accepted alternatives. Repaired seven exercise skills and one Grammar answer with a verified SQLite backup; attempt counts remained unchanged. Verified 332 tests, lint, typecheck, build, and 137 derived lessons; 9Router reviewed the fixes and repair safeguards. SQLite lock timeouts may still surface as HTTP 500.
- Follow-up fixes close the direct audit findings: local Host/Origin and provider-key destination checks, case-insensitive API guard, plan-linked exercise selection/session routing including Lesson checkpoint IDs and derived-lesson routing, stale Practice-load response fencing, Writing recovery retry, shared Practice eligibility for Tutor/task planning, profile target sync, Diagnostic multi-blank scoring, and Plan accuracy formatting. Verified 45 test files/308 tests, lint, typecheck, and build. The derived-content validator passes (137 files/768 exercises); all 12 WAV hashes match their catalog-resolved files. Edge smoke verified allocated and fallback exercise selection plus Reading/Writing Plan session routing on a temporary DB, with no horizontal overflow at 390px. Canonical SQLite remains unchanged. Final reviewer recheck found no actionable issue in the scoped delta. Audio-to-transcript alignment has not been independently re-transcribed.
- Remediated the 2026-11-01 system-audit findings across Writing draft persistence/retry, deterministic assessment scoring, Mock deadline/history, Practice eligibility/scoring, Tutor allocation, Vocabulary due ordering, concurrent plan operations, Pino redaction, SQLite online backup, and portable recordings. Full gates passed (38 test files/208 tests, lint, typecheck, build); isolated Edge smoke verified Writing autosave survives reload. No migration, import, provider call, or write touched the canonical DB. Final 9Router review is pending because its tool returned `Transport closed`; Speaking check was skipped per user request.
- Added a local-only, Practice-only Writing lesson with five original MCQs for comparing alternative locations on a Task 1 map. Verified the unused source hash and PDF p.23; all map details and answers are newly authored.
- Added a local-only, Practice-only Foundation Grammar lesson from unused Edmicro IELTS 0–3.0 Unit 10, with five original questions on zero/first conditionals and clause punctuation. Verified the source hash and PDF pages 4–6; no source exercise or answer key was copied.
- Added a Practice-only Reading lesson and five original exercises based on Unit 5 summary and section-mapping strategies in the cataloged local Improve Your IELTS Reading Skills PDF. Source hash and page locators were checked; no source passage or exercise was copied. The SQLite online backup and import counts are recorded in `data/backups` and `content/README.md`.
- Added a second Practice-only Reading lesson with five original questions about skimming first sentences and mapping paragraph roles, based on printed pages 9–10 of the unused local IELTS Lessons for Reading PDF. OCR and visual review confirmed the skill locator; no source passage, heading list or question was copied.
- Added a Practice-only Writing lesson with five original Task 2 planning MCQs based on Unit 1 of the unused local Aland IELTS Writing Skills PDF. OCR and visual review confirmed the source pages; all prompts and examples are original.
- Added a Practice-only Task 1 lesson with five original bar-chart data questions based on the unused Hacker IELTS Writing source. The printed section page and source hash were checked; chart data and questions are new.
- Focused Reading imports from two previously unused local sources added 2 Practice-only lessons, 10 original MCQs and 14 provenance citations. Both source hashes matched the catalog; SQLite backups and learner-row checks passed. FTS now indexes both lessons and excludes stale full-text chunks whose stored rights policy forbids full-text storage.
- Rebuilt the local FTS index after import. Tutor search can find the new lesson; 333 stale full-text chunks for sources marked `RESTRICTED`/`DERIVED_ONLY` were removed after a verified backup.
- The Windows derived-content importer now invokes the documented Python 3.13 validator, avoiding failure when `python` resolves to an environment without `jsonschema`.
- Plan refresh now retains active plans with unfinished tasks and uses a bounded count of recent incorrect objective attempts when generating the next plan. Transcript-only Speaking responses suppress overall, acoustic-fluency and pronunciation bands in service and Mock snapshots, including historical results; lexical/grammar estimates and generated text remain unvalidated. A small isolated 9Router evaluation used two authored roadmap grammar questions and a synthetic Speaking transcript; it did not assess audio or validate model reliability generally.
- Diagnostic-generated plans now wait behind unfinished study tasks and are activated after the active checklist finishes. Database setup now runs an additive schema reconciliation for content tables and Exercise columns omitted from legacy migration files.
- Tutor chat now receives a bounded summary of the selected skill's target, evidenced provisional estimate, up to three recurring error categories, and counts from up to five recent objective attempts. Short follow-up retrieval includes the preceding learner question. Its prompt requests actionable practice and avoids pronunciation or overall Speaking claims from transcript alone. Retrieved sources are not presented as proof that each claim is grounded. Tutor displays the data sent to the selected provider, preserves unsent text on failure, and can discuss existing uncalibrated Writing feedback. This does not validate model claims or introduce automatic plan adjustment.
- Added a daily-study Tutor entry that prioritizes an active task, then a pending task, and prepares a question using the saved task objective. Mock Tutor replies are labeled as demonstrations; plan changes and AI assessment behavior are unchanged.
- Mock expiry now scores responses saved before the deadline. Version checks reject stale saves and submissions, while keeping the affected tab's draft available to copy. Diagnostic avoids updating Listening band from strategy questions and prioritizes unused questions; repeated questions do not update band. Older saved band estimates are preserved. Unsent edits at expiry cannot be recovered by the server.
- Added a local dark theme toggle in Settings with pre-render persistence. The current light palette remains the default; app surfaces, forms, selection states, charts and waveforms follow theme tokens. No backend, database or dependencies changed. Lint, typecheck, 132 tests and web build pass; browser checks covered Settings, dashboard, Practice, Mock, Progress and mobile layout.
- Added a site-wide dark theme selectable in Settings. The default light palette stays unchanged; the selected theme persists locally across reloads and updates the browser theme color. Dark styles cover app surfaces and controls, and chart/waveform colors follow theme tokens. No backend, SQLite, or dependency changes. Lint, typecheck, 132 tests, and web build pass; browser review covered Settings, dashboard, Practice, Mock, Progress, and a 390px viewport.
- Added `/lessons`: three curriculum stages from 5.0 to 7.0, six skills per stage, 18 instructional modules and 90 original Practice-only MCQs based on 21 local references. MAF workers authored the modules; independent audits and Codex checks repaired ambiguous keys, missing passage context, encoding errors and repeated basic Listening material. Added filters, search, source links, deterministic quiz feedback and completion persistence without changing band state. Imported transactionally without a new backup. Lint, typecheck, 132 tests, build, source validation, all 90 API keys and desktop/mobile browser flows passed; existing content and learner rows retain their pre-import hashes. Mock remains READY 40/40/2/3. Band ranges are curriculum targets, not certification.
- Added IEOS composite Academic Mock form `ieos-composite-academic-mock-1`: 40 Cambridge 11 Listening + 40 Reading items retain their source form provenance; two IEOS-owned Writing prompts and three Speaking parts carry file hashes and exercise locators. The 85-row importer gate passed, and the canonical SQLite transaction ran with `--no-backup` per request. Mock readiness now shows READY at 40/40/2/3; learner records unchanged; SQLite integrity and foreign-key checks pass.
- Added Edmicro FTS batch `content/derived/edmicro-fts-batch-20261002/` (Units 10, 07, and 06): three original Practice-only lessons, six MCQs; exercises remain `RESTRICTED`/`DERIVED_ONLY`. Focused validators and independent re-review passed; imported after verified SQLite online backup. Counts: 140 sources, 73 lessons, 512 exercises, 312 citations; `integrity_check=ok`, `foreign_key_check` empty, learner-data counts unchanged. Only three target `ContentSource` rows had `sourceKind` corrected from stale `document` to catalog-correct `pdf` and `rightsNote` set to user-stated local-only basis; note is not independent license proof. No source questions/passages copied or Mock promotion. Workbook intentionally unchanged per request. M44 focused validation only; 50 unrelated full-catalog errors remain, with no full-catalog validation claim.
- Added Edmicro FTS batch `content/derived/edmicro-fts-batch-20261001/`: Units 11 Festivals, 08 Health and Medicine, and 09 Language; six original Practice-only exercises. Three focused validators and additive live import passed. Counts: 140 sources, 70 lessons, 506 exercises, 297 citations; `ContentChunk` and learner-data counts unchanged from immediate pre-import backup; `integrity_check=ok`, `foreign_key_check` empty. Rights override records user-stated local-only use with redistribution forbidden; legal status not independently verified. Exercises remain `RESTRICTED`/`DERIVED_ONLY`; workbook still needs separate update. Full-catalog validation blockers remain unchanged.
- Added nine original Practice-only Mindset Unit 3-8 Reading/Grammar lessons (18 MCQs) from previously FTS-only sources. Verified each source SHA-256, source-unit locator and author-created answer; focused validation, isolated SQLite trial and targeted live import passed after an online backup. Source rights and learner data remained unchanged; no Mock promotion. Full-catalog validation still reports the same 50 pre-existing errors across eight Open IELTS drafts.
- Added two Mindset Unit 2 local-derived Practice-only lessons (3 hobby-adjective items and 1 reading-detail item). Answers map directly to source definitions/passages; no official answer key in the DOCX. Focused validation, 6-sol low audit, and targeted SQLite import after online backup passed. Edmicro Junior 1/2 and Cambridge 2 were skipped for insufficient verified exercise/key or page mapping. No Mock promotion. Full-catalog validation still reports 50 answer/transcript mismatches in 8 existing Open IELTS Listening/Speaking drafts; left unchanged.
- Added four local-only Practice lessons (24 original exercises): Cambridge 1 format-inspired summary practice, Cambridge 13 tourism reading, Collins Grammar tense practice, and Mindset Unit 7 reading evidence. Focused validation, source provenance, answer audit, backup, and SQLite import passed. Mindset's official key/page map remain unverified; Collins's "up to now"/"so far" cues are author-created extensions. No original source question/key or passage reproduced; no Mock promotion or redistribution.
- Added 3 source-derived Practice-only lessons and 18 original MCQs from Cambridge 19 Reading, Achieve IELTS Reported Speech, and Barron's Natural World vocabulary. Page/hash provenance, focused validation, SQLite import, and answer-option mappings verified; no Mock promotion or verbatim source questions.
- Expanded those three records into instructional lessons with paraphrased concept explanations, original worked examples, and guided-to-independent steps. Reimported lesson bodies while retaining all 18 Practice-only questions and their IDs.
- Added Cambridge 3 Test 1 Listening Section 1 as five original transcript-grounded Practice-only questions with a local, SHA-verified audio asset. Cambridge 6 remains excluded; Cambridge 4's Test 1/2 answer columns conflict, and Cambridge 5 OCR reveals an unresolved question/key mismatch. Neither was imported; no Mock content added.
- Promoted corrected Cambridge 11 Test 1 Reading to live SQLite after an online backup and atomic replacement. Kept 37 answer-verified questions across three Practice-only lessons; excluded Q2/Q6/Q7 and replaced 77 stale citation rows with 83 updated citations. Mock readiness remains DRAFT.
- Added one attributed LibriSpeech CC BY 4.0 micro-listening Practice item with local FLAC and verified transcript; flagged it outside Mock selection without changing Mock readiness. Other candidates remain unimported until transcript, answer mapping, and source provenance are verified.
- Added a second, source-paired Mini LibriSpeech CC BY 4.0 micro-listening Practice item. VOA/Commons remain unverified; OpenLearn/Common Voice/ELLLO remain excluded.
- Expanded SLR12 Practice to four transcript-grounded questions across two lessons; hashes and locators retained, 7.145-second clip boundary corrected. Imported after a fresh SQLite backup; all four are `practiceOnly: true`, with no Mock promotion or audio download.
- Derived-content imports now mark only explicitly flagged lessons `practiceOnly`; other imported exercises remain Mock-eligible.
- Mock eligibility now excludes Practice-only rows and requires a passing source-hash-bound answer manifest, per-question answer/source/page/question mapping, stimulus hashes, and one complete form. Current 93-row bank fails preflight: Writing and Speaking are split across forms, Speaking Parts 1/2 are absent; no new Mock content imported. Cambridge 11 Listening Q34 still has a PDF text-layer glyph ambiguity; visually confirm before future import.
- Staged both verified FLAC clips with hash checks and portable catalog rebasing; full portable runtime remains unverified.

## 2026-09-20

- Corrected milestone status: M4 AgentRun persistence, structured provider-output validation, and scoped read routes are delivered; LangGraph orchestration remains deferred. M16 remains unchecked with lexical retrieval only; embeddings/semantic retrieval remain deferred.
- Disabled unauthenticated LAN mode; server and Windows launcher bind to localhost only.
- Locked assessment calibration until validated independent rubric evidence exists; local review remains available.
- Verified Playwright WebKit desktop/mobile route smoke on an isolated DB copy; microphone flow remains intentionally untested.

## 2026-09-16

- Added white-framed IELTS Study logo, browser favicon, and one local `Segoe UI` font family for English/Vietnamese UI consistency.
- Split Mock flow into `Tạo bộ đề` and `Bắt đầu làm bài`; prepared forms do not consume exam time until explicit start, and submit appears only during active tests.
- Added backend Vocabulary spaced review and Shadowing sentence/caption persistence APIs with focused tests and additive SQLite migration.
- Added Vocabulary cloze review UI with per-letter inputs and deterministic due ordering, plus Shadowing page with sentence playback, recording, replay, waveform, and local STT status.
- Fixed YouTube caption retrieval with an IOS Innertube fallback; verified video `ZlMvbjknrIg` loads `190` English sentences.
- Fixed Mock expiry controls and duplicate leave submission guard, corrected `/vocabulary/review` breadcrumb, and pinned `playwright@1.61.0` for repeatable browser QA.
- Reduced backend request overhead by caching local-data initialization per Prisma client and parallelizing independent progress reads; verified `/api/v1/progress` median latency dropped from `34.9ms` to `6.6ms`.
- Added lesson-before-practice flow; missing lesson content now uses verified local FTS citations through a lazy API fallback, with explicit no-source state.
- Added Settings reset for learning progress with exact confirmation and automatic local backup under `data/backups/`.
- Reset now clears all recent learner sessions and dependent attempts/assessments/recordings; profile/provider/content/Shadowing remain.
- Added iOS Safari Shadowing support: HTTPS guidance, `audio/mp4`/M4A upload and playback, Safari microphone errors, and iframe `seekTo` support.
- Added tray-logo menu toggle for LAN HTTPS mode; launcher persists mode and starts server with LAN/TLS environment settings.
- Refined page descriptions and Progress layout, removed Mock General Training, restored latest Diagnostic result, and removed duplicated Practice lesson headings; Playwright desktop/mobile smoke passes.
- Expanded Diagnostic to a bank-backed `3/3/1/3/3/3` question set, added server-side completeness checks, and connected Speaking recording to local Whisper transcript capture.
- Disabled Shadowing iframe autoplay; YouTube playback now starts only after `Nghe câu` or `Nghe lại`.
- Audited all web routes with Playwright desktop/mobile; constrained long Shadowing caption lists and parallelized safe backend reads without changing SQLite data.
- Reworked Mock Test into an IELTS-style exam shell with section tabs, timer, question navigator, answer progress, and fixed submit action.
- Added VieNeu-TTS local WAV generation for the open Listening batch, catalog registration, range serving, and Practice audio/transcript controls.
- Added Tutor Diagnostic planning: structured plan generation, provenance-checked lessons/exercises, deterministic fallback, idempotent API, and dashboard/Learn display.
- Added second open-content batch across all skills: 6 lessons and 40 exercises with metadata, provenance, and rights status.

## 2026-09-15

- Added difficulty/form-aware Mock bank selection with locked question IDs/options in session metadata and idempotent leave-submit handling.
- Added `Tạo bộ đề`, sticky `Hoàn thành phần thi và nộp`, browser leave warning, pagehide keepalive submit, and local audio playback fallback.
- Added schema-validated Speaking STT examiner scoring with safe retry logs, SQLite `Assessment`, and explicit `UNGRADED` fallback on provider failure.

## 2026-09-13

- Initialized pnpm TypeScript workspace for IELTS Compass.
- Added Prisma SQLite learner domain and idempotent seed.
- Added Mock, OpenAI-compatible, and Ollama provider adapters.
- Added dashboard, Learn, Practice, Progress, Error notebook, and Settings routes.
- Added Writing Task 2 submission, structured assessment, agent logging, error aggregation, skill history, and adaptive plan refresh.
- Added independent Draft 2 submission/comparison and deterministic Error notebook review states.
- Added vocabulary extraction, duplicate lemma aggregation, review progression, and Vocabulary UI.
- Added production static serving, `pnpm start`, Windows starter, and API-key-free JSON backup export.
- Redesigned web UI as an evidence-first study cockpit with dark rail, bento dashboard, responsive bottom navigation, accessible focus states, and mobile overflow fixes.
- Applied ordered accessibility pass: mobile drawer focus management, semantic results/chart data, pending form states, contrast, focus rings, safe-area navigation, and reduced-motion behavior.
- Added `IELTSCompass.exe` Windows tray launcher with `Open` and `Exit` menu actions.
- Added source catalog for 855 ebook/audio files plus 18 validated derived lessons and 133 original exercises with provenance and restricted-rights flags.
- Added local licensed full-text extraction pipeline and imported derived content into SQLite (`17` sources, `18` lessons, `133` exercises).
- Completed parallel full-text extraction: `171/171` document sources, `0` failures, merged manifest.
- Added user-provided IELTS Study logo to web shell and custom `.ico` for `IELTSCompass.exe` and tray icon.
- Replaced IExpress payload launcher with native WinForms `.exe` carrying the custom Explorer icon and tray process.

## 2026-09-14

- Switched web theme to IELTS Study logo-derived blue/cyan palette and increased readable UI text sizes.
- Added independent Learn mode section selection with optional Recall and configurable starting section.
- Fixed Learn mode step status layout so `Đang thực hiện` stays on one line across responsive widths.
- Added `Bắt đầu phần này` CTA with routes for Recall, practice, Assessment, Feedback, and an inline Lesson start state.
- Expanded Practice with six skill choices and added provider-backed IELTS Tutor chat with schema-validated replies.
- Replaced non-Writing practice demos with SQLite-backed imported lessons, exercises, and persisted attempts across five skills.
- Added real exercise queues, lesson notes, next-exercise navigation, and direct Learn-page routing into Practice.
- Added browser-native STT controls for Speaking prompts, transcript editing, and tutor submission flow.
- Completed Practice audit: all imported skill queues, daily-start routing, per-skill target fields, and dynamic dashboard date.
- Added Diagnostic baseline flow across six skills with persisted sessions, attempts, raw objective results, and skill history updates.
- Added local Whisper adapter (`faster-whisper`, CPU `int8`, offline model loading) behind `/api/v1/stt/transcribe`; portable runtime bundling remains open.
- Added metadata-only SQLite FTS5 content index and tutor citations; raw full text stays outside SQLite.
- Hardened RAG indexing/retrieval with explicit replace guard, skill-first filtering, range-based rehydration, and surfaced retrieval errors.
- Added four-skill Mock runner UI with server timer, autosave, audio/passage references, submit flow, and fail-safe DRAFT readiness gate.
- Hardened Cambridge pilot extraction provenance and quality gates; unresolved zero/short pages remain blocked from import.
- Added RAG and Mock regression tests for citation rehydration, skill filtering, and server-deadline expiry.
- Added guarded portable-folder staging and launcher runtime selection; Prisma now resolves local DB from `IEOS_ROOT` for staged runs.
- Built and smoke-tested `D:\IELTSCompass-portable` with physical Node dependencies, Python/faster-whisper runtime, model cache, generated Prisma client, copied SQLite DB, launcher, and manifest.
- Marked portable SQLite DB mutable in manifest and verified isolated-PATH startup without workspace runtimes or model cache.
- Added local Cambridge 11/17 form candidate manifests and read-only Mock readiness validator; only source-verified items are eligible for later import.
- Enabled verified local Tesseract OCR pilot for Cambridge 11/17; both extraction gates pass without modifying source PDFs or SQLite.
- Imported verified local Mock content additively with DB backup: Cambridge 11 Listening/Reading, Edmicro Task 2, and Speaking Part 3; Mock readiness now `READY`.
- Refreshed local portable bundle database/server output and verified Mock `READY` on the same machine.
- Added catalog-allowlisted local audio/PDF serving with range support, path traversal protection, and asset-safe SPA fallback.
- Added deterministic Mock raw scoring for Listening/Reading, explicit ungraded Writing/Speaking result states, and persisted result metadata.
- Fixed Practice session recovery to ignore Diagnostic Writing sessions; added mode-aware Learn routing and UI retry/error states.
- Removed external Google Fonts for offline use; added Mock result display, local Speaking recording/STT, serialized autosave, and async error notices.
- Completed reliability hardening: catalog-allowlisted media, exact Mock part composition, safe SPA fallback, Practice/Diagnostic session isolation, RAG hash verification, and local-only Speaking STT.
- Excluded Cambridge 17 from import with explicit provenance status because unresolved `IN EITHER ORDER` answer pairs cannot be assigned safely.
- Added real Vite manual chunk splitting; production build no longer emits the 500 kB chunk warning.
- Added durable local Mock Speaking recording storage/playback with `SpeakingRecording`, atomic writes, owner/session validation, range support, and Whisper transcript autosave.
- Kept Writing/Speaking Mock band conversion disabled until validated examiner rubric/provider exists; raw result remains explicit and non-misleading.

## 2026-10-05

- Enriched local Practice data with seven new lessons and 34 original exercises covering Writing, Speaking, Reading and text-strategy Listening. All are `practiceOnly=true` with source hashes and locators.
- Added one more source-grounded, Practice-only Speaking lesson with four original exercises; it is stored as derived-only local content and linked to its source pages.
- Added a source-status inventory covering all 871 catalog entries, including empty full-text extraction files and current Mock-candidate review state.
- Kept the existing four-skill composite Mock unchanged at READY; Cambridge 6 Test 1 was not promoted without complete four-skill evidence.
- Added local Cambridge 11 Test 3 adaptation as Mock 2 with 85 questions; corrected the Reading Q8 date discrepancy and recorded its source locators. Mock 2 is READY and selectable; import ran with no backup.
- Kept imported composite Mock Writing/Speaking items out of the Practice API without removing source-derived Practice prompts.
- Preserved Mock 1 as READY. Cambridge 11 Tests 2 and 4 remain blocked by order-free answer groups the current scorer cannot represent.
- Added a local derived-only Mindset Level 2 Unit 8 Listening lesson on table-completion strategy with four original, text-only exercises; source hash, locator, validation and database integrity checks pass.
- Audited Cambridge 10 Tests 1–4 and did not import them as Mock forms because their order-free grouped answers are unsupported by the current scorer.
- Screened Cambridge 2/4 Test 1 as unused Mock candidates; Cambridge 2 is NO-GO after visual key review found order-free Listening groups (Q7–8, Q16–18, Q19–20) and Reading Q10–11, while Cambridge 4 remains on hold for missing Test 1 Section 1 audio and Reading-key evidence.
- Added a local derived-only Mindset Level 2 Unit 8 Grammar lesson contrasting likely and hypothetical conditionals, with four original exercises; source hash, locator and canonical database integrity verified.
- Added a local derived-only Mindset Unit 5 Listening note-reference lesson with four original text-only exercises; hash, Unit 5 locator, Practice retrieval and database integrity verified.
- Screened Cambridge 1 Tests 1–4: Test 1 has an order-free Reading group; Tests 2–4 exceed 40 Listening items, so none were imported as Mock forms.

## 2026-10-19

- Added five source-grounded Practice-only lessons from Mindset Units 5 and 8 plus Edmicro Education vocabulary, with 19 original exercises and explicit source provenance.
- Verified targeted imports and SQLite integrity; content totals are 154 sources, 109 lessons, 852 exercises and 385 citations.
- Audited Cambridge candidates in books 2, 3, 4, 12, 14, 15, 17 and 19. No additional full Mock was eligible because reviewed tests include order-free/joint scoring groups or have incomplete answer-key scans.
- Added three more Practice-only lessons from Mindset Unit 6 Listening and Edmicro Unit 12 Science/Technology and Reported Speech, with eight original exercises. Source hashes and derived-only item rights match; all targeted validators and Practice repository retrieval pass. SQLite now has 154 sources, 112 lessons, 860 exercises and 394 citations.
- Audited Cambridge 16 Test 1 as no-go for missing audio plus order-free groups. Cambridge 14 Test 2 has complete four-skill structure and clean answer keys, but remains unimported because its AAC/M4A files use `.mp3` names and Section 4 audio identity/playback is unresolved.

## 2026-10-20

- Added two Practice-only lessons from Edmicro Unit 6 Sports with four original exercises; the source hash, derived-only item rights, skill assignments, targeted validators, Practice retrieval and SQLite integrity passed. Current counts: 154 sources, 114 lessons, 864 exercises and 400 citations.
- Audited Cambridge 18 Test 1 and held it because three Listening pairs are marked IN EITHER ORDER. Cambridge 14 Test 2 remains unimported pending audio identity and playback verification; Cambridge 12 Test 8 stays READY.
- Added two Practice-only Writing Task 2 lessons from the unused Simon ideas source (Animal rights and Crime), with seven original exercises. Focused validators and Practice retrieval passed; SQLite is now 154 sources, 116 lessons, 871 exercises and 406 citations.
- Audited Cambridge 10 Tests 1-2 as no-go because their answer keys require unsupported order-free Listening groups; Test 2 Reading Q23 also requires both words for one mark. Audio archive CRC passed, but recording-to-section alignment remains unverified; no Mock items imported.
- Added two Practice-only Vocabulary lessons from the 20-topic source for Advertising and Volunteering, with eight original exercises. Focused validators and Practice retrieval passed; SQLite is now 154 sources, 118 lessons, 879 exercises and 412 citations.
- Screened Cambridge 12 Tests 1-2 as unavailable in the supplied source set: the PDF, answer keys and ZIP contain only Tests 5-8. No Mock data was added.
- Added eight original Practice-only MCQs across four existing lessons (Sports Vocabulary/Grammar, Advertising, Volunteering); the previous exercise IDs and content remain unchanged. SQLite totals are 154 sources, 118 lessons, 887 exercises and 414 citations.
- Screened Cambridge 13 Tests 2-3 and held both out of Mock: their Listening keys contain IN EITHER ORDER pairs, Test 3 lacks printed p.109, and audio-to-section alignment is unverified.
- Added eight further Practice-only MCQs across the same four existing lessons, using remaining Sports and Advertising/Volunteering entries. Corrected source locators against the current fulltext; totals are 154 sources, 118 lessons, 895 exercises and 418 citations.
- Screened Cambridge 2 Test 4 and held it out of full Mock because the catalog contains no same-form Speaking source. The answer-key layout was not visually verified, and no Mock rows were imported.
- Added eight Practice-only MCQs to existing Simon Animal Rights/Crime and Edmicro Education/Jobs & Study lessons. Source hashes, exact locators, derived-only rights, Practice retrieval and SQLite integrity passed; totals are 154 sources, 118 lessons, 903 exercises and 422 citations.
- Kept Cambridge 13 Test 4 out of Mock pending section-mapped audio and visual answer-key verification; no Mock rows imported.
- Added 12 source-grounded exercises in round 4: two each to the existing Environment and Jobs/Study lessons, plus four-item Environment grammar and Careers lessons. Focused validation, source hashes/locators, and canonical SQLite integrity passed; totals reached 154 sources, 120 lessons, 915 exercises and 432 citations.
- Added eight MCQs from verified Edmicro Unit 1 and Unit 2 sources to the existing Family/Daily Routine and At Home lessons. Exercise-level citations now retain each actual source; prior exercise content, source rights and learner tables remain unchanged. SQLite totals are 154 sources, 120 lessons, 923 exercises and 440 citations.
- Re-audited Cambridge 14 Test 2 and kept it on HOLD: all four target audio files are absent, AAC/M4A members carry `.mp3` names while the local route selects `audio/mpeg`, and section identity/browser playback remain unverified. No Mock rows or media imported.
- Round 6 added 32 original MCQs from four previously unused Edmicro sources: 16 questions across existing Food, Hobbies, People and Family lessons, and 16 in four new Practice-only grammar lessons. Five jobs used cx/gpt-6-luna(max), with up to three workers running concurrently; parent audited, corrected ambiguous questions and imported all files. SQLite now has 154 sources, 124 lessons, 955 exercises and 489 citations.
- Derived import now preserves source rights and keeps each exercise's SHA and locators aligned with its actual source. Corrected four prior Family provenance locator lists while retaining all 923 prior exercise content rows and all learner data. Eight validators, Practice retrieval, 140 tests, lint, typecheck, build and SQLite integrity/FK checks passed; pre-import backups and an independent audit report were retained.
- Cambridge 7 Tests 2/4 are no-go because Listening Q29-30 and Q35-36 respectively use IN EITHER ORDER. Tests 1/3 have verified L40/R40/W2/S3 structure and remain on hold until audio content is mapped to sections and playback is verified. No Mock content imported; existing Cambridge 12 Test 8 readiness remains READY.


- Round 7 used four Luna (max) jobs, up to three concurrent workers: 12 MCQs added to existing Work/Study, At Home and Transport/Places lessons, plus three Practice-only lessons with 12 MCQs. Six validators and Practice retrieval passed; SQLite totals: 154 sources, 127 lessons, 979 exercises, 523 citations. All 955 old exercise content rows and 26 other tables preserved; 6 old locator provenance lists corrected. Lint/typecheck, 140 tests, build and integrity/FK checks passed. Audit: output/source-expansion-20261020-round7/AUDIT.md.
- Cambridge 8 Tests 1-4 independently screened: unsupported unordered key groups block every test; no Mock/media import. Existing Cambridge 12 Test 8 remains READY.

- Round 8: four cx/gpt-6-luna(max) jobs via 9Router added 24 MCQs: 12 to existing Family/Daily Routine, Free Time/Hobbies and Food/Drink lessons and 12 in three new Practice-only lessons. SQLite totals: 154 sources, 130 lessons, 1003 exercises and 553 citations. Preserved all 979 prior exercise content rows, source rights and 26 other tables; 0 prior locator lists corrected. Six validators, Practice retrieval, 140 tests, lint/typecheck, build and integrity/FK checks passed. Audit: output/source-expansion-20261020-round8/AUDIT.md.
- Cambridge 9 Tests 1-4 all have unsupported unordered answer groups; independent parent PDF review confirms all four blockers. No Mock/media import; Cambridge 12 Test 8 remains READY.

## 2026-10-18

- Added two Practice-only Mindset Level 2 Unit 6 lessons with six new Speaking/Writing exercises and updated the source review inventory.
- Added four local Cambridge 12 Test 8 audio copies and imported Mock 3 (L40/R40/W2/S3); source hashes, page keys and media refs verified; readiness is READY and Mock 1/2 plus learner data remain unchanged.
- Kept Cambridge 11 Test 2 out of the Mock bank because its answer key contains six order-free groups the per-question scorer cannot represent.
