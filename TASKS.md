# Milestones

- [x] Protect Mock and Writing autosave races, Tutor reruns and job status, Task 2 recovery, and multiword vocabulary review; apply the verified Writing revision migration after a SQLite backup.
- [x] Fix Writing whitespace submission, Mock optional answers, derived exercise skills, due-queue IDs, concurrent vocabulary reviews, and Grammar/Diagnostic alternatives; repair the eight verified content rows after a checked SQLite backup.
- [x] Add one source-bound, Practice-only Reading lesson and five original exercises from the locally cataloged Improve Your IELTS Reading Skills Unit 5; validate, back up SQLite, import, and reindex FTS.
- [x] Preserve unfinished plans on refresh; use recent scored errors in the next plan; suppress unsupported transcript-only Speaking numeric scores; run a small isolated real-model Tutor evaluation.
- [x] Queue Diagnostic-created plans behind unfinished work and activate them when the active checklist completes.
- [x] Keep a queued Diagnostic plan ahead of a generic plan refresh after current work is finished.
- [x] Reconcile content tables and Exercise columns missing from the legacy migration chain without dropping existing rows.
- [ ] Implement and validate genuine audio-based Speaking assessment, constrain unsupported claims in generated prose, and evaluate Tutor quality across broader lessons/models.
- [x] Give Tutor a bounded, skill-specific learner context and an entry point for discussing existing Writing feedback; preserve questions when a Tutor request fails.
- [ ] Evaluate Tutor learning outcomes and factual reliability with real providers; improve Speaking feedback using appropriate audio evidence and add evidence-based plan adjustments that preserve ongoing work.
- [x] Add a daily-study Tutor entry based on the current saved task, with an explicit Mock-provider limitation.
- [ ] Extend daily guidance with validated learning outcomes, then separately improve Writing/Speaking feedback and evidence-based plan adjustment.
- [x] Protect Mock responses against stale tabs with client/server revision checks and focused coverage. Unsaved browser edits at expiry are not included in the result.
- [x] Score saved Mock responses at expiry; detect overlapping concurrent saves; avoid Listening band updates from Diagnostic strategy questions and exclude repeated Diagnostic questions from band evidence.
- [x] M0 Repository foundation and health endpoint
- [x] M1 SQLite domain persistence and seed
- [x] M2 Mock/OpenAI-compatible/Ollama provider boundary
- [x] M3 Core local UI
- [x] M4 AgentRun persistence, structured provider-output validation, and scoped read routes (LangGraph orchestration deferred)
- [x] M5 Writing Task 2 vertical slice
- [x] M6 Rewrite loop and draft comparison
- [x] M7 Error memory
- [x] M8 Adaptive planner
- [x] M9 Vocabulary memory
- [x] M10 Speaking Part 1 (text response + browser STT)
- [x] M11 Reading imported exercise loop
- [x] M12 Listening imported exercise loop
- [x] M13 Basic progress history
- [x] M14 Diagnostic baseline flow
- [x] M15 Mock test foundation (local verified form is READY; L/R raw scoring, W/S ungraded)
- [ ] M16 Semantic memory (lexical retrieval only; embeddings/semantic retrieval deferred)
- [x] M17 Local production distribution
- [x] M18 Portable offline Whisper bundle (local-only validation complete)
- [x] M19 Mock bank selection, leave-submit guard, sticky submit, and Speaking examiner path
- [x] M20 Branded logo/favicon, unified bilingual font, and delayed Mock timer start
- [x] M21 Vocabulary spaced review and Shadowing backend API/persistence
- [x] M22 Mock expiry/leave guards, route breadcrumb fix, and Playwright QA
- [x] M23 Backend request initialization and progress-query performance
- [x] M24 Lesson-before-practice flow with local source fallback
- [x] M25 Reset learning progress with confirmation and backup
- [x] M26 iOS Safari Shadowing code path (live microphone untested; LAN access disabled)
- [x] M27 Tray launcher localhost-only mode
- [x] M28 UI descriptions, Diagnostic history, Practice deduplication, and Progress layout
- [x] M29 Multi-question Diagnostic bank and Speaking local STT capture
- [x] M30 Shadowing manual playback
- [x] M31 Full Playwright audit and Shadowing long-list performance
- [x] M32 IELTS-style Mock Test interface
- [x] M33 VieNeu Listening TTS and catalog integration
- [x] M34 Tutor Diagnostic daily study plan
- [x] M35 Second open-content batch across all skills
- [x] M36 Cambridge 11 Test 1 Reading Practice-only partial import (37 verified questions; corrected candidate promoted to live after backup)
- [x] M37 Cambridge 3 Test 1 Listening Section 1 Practice-only import (5 original transcript-grounded questions; local audio hash verified)
- [x] M38 Three-source Practice expansion (18 original questions; targeted import after SQLite backup)
- [x] M39 Instructional lessons built from Cambridge 19, Achieve IELTS, and Barron's source pages
- [x] M40 Four source-based lesson additions (24 original Practice-only exercises; targeted import after SQLite backup)
- [x] M41 Mindset Unit 2 lessons (4 original Practice-only exercises; 6-sol audit and targeted import after SQLite backup)
- [x] M42 Nine unused Mindset Unit 3-8 sources added as Practice-only lessons (18 original exercises; targeted import after SQLite backup)
- [x] M43 Edmicro FTS Units 11, 08, and 09 (6 original Practice-only exercises; additive import)
- [x] M44 Edmicro FTS Units 10, 07, and 06 (6 original Practice-only exercises; additive SQLite import)
- [x] M45 IEOS composite Academic Mock form (80 source-verified Cambridge 11 L/R items plus five user-owned Writing/Speaking prompts)
- [x] M46 Lesson roadmap 5.0–7.0 (18 MAF-authored modules, 90 Practice-only MCQs, source-bound citations, durable self-reported progress, API/browser QA)
- [x] M47 Local dark theme with persistent Settings control and theme-aware site surfaces
- [x] M47 Site-wide light/dark theme (local preference, Settings control, root palette and surface overrides, responsive browser QA)

## Current evidence

- M42: nine original Practice-only lessons use distinct SHA-256-verified Mindset DOCX sources, exact unit/exercise locators, and author-created answers. All nine focused validators passed. An isolated SQLite copy then live SQLite received 9 lessons, 18 exercises, and 18 citations; learner-data counts and source rights remained unchanged, integrity and foreign-key checks passed. No Mock promotion or source passage was copied.
- M43: `unit-11-festivals.json` (`src-d3da048b5c0e87b8`), `unit-08-health-and-medicine.json` (`src-21ddbb6e7e2f0d55`), and `unit-09-language.json` (`src-c9a8b7e3fe1e623d`) in `content/derived/edmicro-fts-batch-20261001/`; each adds two original `practiceOnly` exercises. All three focused validators passed; additive live import left ContentSource at 140 and brought Lesson/Exercise/ContentCitation to 70/506/297. ContentChunk and all learner-data counts match immediate pre-import backup; `integrity_check=ok`, `foreign_key_check` empty. Rights override records user-stated local-only use, redistribution forbidden; not independently legally verified. Exercises remain `RESTRICTED`/`DERIVED_ONLY`.
- M44: three files in `content/derived/edmicro-fts-batch-20261002/` (Units 10, 07, 06), two original MCQs each, all `practiceOnly: true`; exercises `RESTRICTED`/`DERIVED_ONLY`. Focused validators and independent re-review passed. Imported after verified SQLite online backup: ContentSource/Lesson/Exercise/ContentCitation counts 140/73/512/312; `integrity_check=ok`, `foreign_key_check` empty, all learner-data counts unchanged. Only three target `ContentSource` rows had `sourceKind` corrected from stale `document` to catalog-correct `pdf` and `rightsNote` set to user-stated local-only basis; note is not independent license proof. No source questions/passages copied or Mock promotion; M44 focused validation only, no full-catalog validation claim. Workbook intentionally unchanged per request.
- M45: `content/forms/ieos-composite-mock-1.json` defines the separate `ieos-composite-academic-mock-1` form. It reuses Cambridge 11 Test 1 Listening/Reading with their original source provenance and records that source form ID, then adds two IEOS-owned Writing tasks and three Speaking parts with exact file hashes and exercise locators. All 85 rows passed importer dry-run (`readyForImport=true`) and were imported transactionally with `--no-backup`; no backup was created. Counts after import: ContentSource/Lesson/Exercise/ContentCitation 144/73/517/312; learner-data counts unchanged; SQLite `integrity_check=ok`, `foreign_key_check` empty. Live API and browser show READY with Listening/Reading 40/40, Writing 2/2 and Speaking 3/3.
- M39: each source batch now has a structured lesson body with paraphrased concepts, worked examples, and five-stage study steps. Targeted validation/import passed; exercise IDs/count, answers, citations, and Practice-only flags retained.
- M40: Cambridge 1 format-inspired summaries, Cambridge 13 tourism reading, Collins Grammar tenses, and Mindset Unit 7 reading evidence add 24 original items. All focused validators and 6-sol audits passed; targeted SQLite import verified (56 lessons, 478 exercises, 140 sources, 261 citations), integrity and foreign-key checks passed. Mindset official key/page map remain unverified; Collins cue extensions are explicitly author-created. No Mock promotion.
- M41: Mindset Unit 2 Grammar Exercise 2 supports 3 new adjective items; Reading Exercise 8 supports 1 stated-detail item. Focused validation and 6-sol low audit passed; imported after SQLite backup. Edmicro Junior 1/2 lacked verified exercise/key mapping; Cambridge 2 page/key alignment remained unresolved, so all three PDFs were skipped. No Mock promotion.
- Full-catalog validation remains red: 50 answer/transcript or audio-hash errors across 8 existing Open IELTS Listening/Speaking JSONs. M41, M42, and M43 files pass focused validation; unrelated drafts left unchanged.
- Cambridge 19 Reading, Achieve IELTS Reported Speech, and Barron's Natural World: 3 Practice-only lessons, 18 newly authored MCQs, source hashes/page locators, focused schema validation, and SQLite import verified. Cambridge 6/17 remain excluded; no Mock promotion.
- Cambridge 3 Test 1 Listening Section 1: five original transcript-grounded Practice-only questions imported after a verified SQLite online backup. The source question form was not extractable, so no original question wording was copied; local 7:09 audio is cataloged by SHA-256. Cambridge 6 excluded. Cambridge 4 question section and answer column are labelled Test 1/2 inconsistently. Selected-page Tesseract OCR recovered Cambridge 5 Test 1 Listening Q1–10 and its key, but question/answer formats conflict; neither candidate was imported.
- Cambridge 11 Test 1 Reading: 37 answer-verified questions across three Practice-only passage lessons; Q2/Q6/Q7 excluded from exact scoring. Passage text rebuilt with column order and OCR spelling checks. Promoted the corrected candidate after SQLite online backup and atomic replacement; 77 old citation rows replaced with 83 updated citations. Listening Q34 remains OCR-only, Writing/Speaking are not mapped into this form, and Mock remains DRAFT.
- Open listening pilot: LibriSpeech SLR12 CC BY 4.0; two lessons, four verified-transcript micro-listening questions, imported after a fresh SQLite backup. All four are Practice-only; Mock source rows unchanged. VOA/Commons candidates and OpenLearn/Common Voice/ELLLO not imported.
- SLR12 Practice expanded to four original transcript-grounded questions across the two existing utterances; local FLAC hashes match provenance and the 7.145-second clip boundary is corrected. Targeted import updated both lessons after backup; no new audio downloaded.
- Derived-content import sets `practiceOnly` only on explicitly flagged SLR12/SLR31 lessons; focused policy test passes. Full-catalog validation reports 50 pre-existing blockers across eight older lessons (38 transcript-answer mismatches, 12 missing audio hashes); all three LibriSpeech lessons pass targeted validation, so only the two SLR12 files were imported.
- Mini LibriSpeech SLR31 CC BY 4.0: one additional source, lesson and Practice-only micro-listening item imported after SHA-matched backup. Archive-paired transcript/answer and local FLAC hash checked; live browser playback not verified.
- Portable staging probe includes both verified FLAC clips with catalog root rebasing and manifest SHA checks; full bundle startup and Safari playback not verified.

- `pnpm run db:setup` passes.
- `pnpm run lint` passes.
- `pnpm run typecheck` passes.
- `pnpm run test` passes.
- `pnpm run build` passes after releasing the live Prisma engine lock.
- Baseline migration exists at `prisma/migrations/0001_init`.
- Browser/runtime smoke covers Learn routing, five imported skill queues, attempt persistence, tutor chat, and Speaking STT.
- Pre-M45 Mock readiness HTTP smoke on an isolated copy of the promoted DB returned `200/DRAFT`; blockers then were Writing Tasks 1/2 and Speaking Parts 1/2/3. The smoke server was stopped after the check.
- Cambridge 11/17 OCR pilot passes locally; Cambridge 17 remains excluded from Mock import where answer pairs are ambiguous.
- Cambridge OCR pilot now passes locally with Tesseract `5.5.3.20260724`: Cambridge 11 `146/146`, Cambridge 17 `144/144`, zero/short/unverified `0`; source PDFs unchanged.
- Local form candidates validated: Cambridge 11 Test 1 `40 Listening + 40 Reading`; Cambridge 17 Test 1 has ambiguous pair answers.
- Edmicro candidates imported: `2` verified Task 2 prompts and `3` complete Speaking Part 3 sets (`11` questions); no guessed prompts imported.
- Before M45, the 93-row Mock bank spanned separate forms and lacked Writing Task 1 and Speaking Parts 1/2; that state returned DRAFT. M45 adds a separately named composite form without relabeling Cambridge 11 as a complete source exam.
- Mock answer gate now requires a passing source-hash-bound manifest and checks each key against its cited source, page, question, locator, and extracted answer text; focused positive/negative check passes.
- Read-only Cambridge 11 answer-page audit maps 79/80 entries to page/question rows; Listening Q34 remains OCR/text-layer glyph-ambiguous and needs visual confirmation before future Mock import.
- Local portable bundle refreshed with current DB/server dist; isolated local smoke reports health `200` and Mock `READY`.
- Regression suite covers media security, durable Mock recordings, RAG retrieval, Mock ordering/expiry/scoring, Practice isolation, and tutor failures (`29` tests pass).
- Portable bundle `D:\IELTSCompass-portable` local isolated-PATH smoke passes: health/web/Mock `200`, Whisper offline self-check, `0` junctions, `42,551` immutable manifest hashes pass; `data\ielts.db` is mutable; clean-machine testing intentionally skipped.
- Cambridge 17 candidate is explicitly `EXCLUDED_FROM_IMPORT` because `IN EITHER ORDER` pairs remain unresolved; source PDF remains preserved.
- Vite production chunks are split below warning threshold: React `429 KB`, charts `369 KB`, main `120 KB`, router `30 KB`; no chunk-size warning.
- Portable staging includes `content/source_catalog.json` and `data/content/fulltext`; `pnpm deploy` restores workspace devDependencies after staging.
- Local media route serves catalog-allowlisted audio/PDF with range support; missing/traversal refs return `404`.
- Mock submit returns deterministic Listening/Reading results, Writing `UNGRADED`, and Speaking `ASSESSED` only after validated examiner output.
- Practice writing submit rejects Diagnostic sessions; Tutor citations verify source hash before grounding.
- Offline UI has no external font URL and Speaking uses local MediaRecorder/Whisper only.
- Mock Speaking recordings persist under `data/recordings` with `SpeakingRecording`, owner/session guards, playback, and HTTP range support; Writing remains `UNGRADED` while Speaking assessment is persisted when transcript scoring succeeds.
- Vocabulary review orders due/low-mastery items, validates cloze answers, and schedules the next review deterministically.
- Shadowing stores sentence-level captions and local attempts with replay paths; additive migration keeps existing `ContentChunkFts` tables intact.
- Shadowing YouTube caption retrieval uses IOS Innertube fallback; Playwright verified `ZlMvbjknrIg` with `190` English sentences.
- Playwright `1.61.0` is a root dev dependency; final Chromium smoke covers all routes, mobile overflow, Mock expiry/leave, Vocabulary focus, Shadowing controls, console errors, and local HTTP failures.
- Performance baseline/after: `/api/v1/progress` median `34.9ms` to `6.6ms`; `/api/v1/dashboard` current median `4.9ms`; initialization no longer repeats 8 upserts per request.
- Practice lesson flow: linked lessons open before Task; missing lessons query verified local FTS/content sources lazily; no-source state stays explicit and non-hallucinated.
- Reset profile flow: exact confirmation, local JSON backup, skill/progress reset; profile targets, provider, content and Shadowing preserved.
- Reset deletes all learner `StudySession` rows and cascaded attempts/assessments/writing/recording/error data.
- iOS Shadowing code path retains secure-context guidance, Safari `audio/mp4`/`.m4a` handling, STT input, and YouTube iframe seek commands; live microphone E2E is intentionally untested and LAN access is disabled.
- `IELTSCompass.exe` tray launcher opens localhost only; LAN mode is disabled because API has no authentication.
- Playwright WebKit desktop and iPhone 13 emulation smoke passed `/`, `/shadowing`, `/vocabulary/review`, and `/mock` against an isolated DB copy with no horizontal overflow or console errors; microphone and mutating import flow were not tested.

## 2026-10-05 Source expansion

- [x] Added seven provenance-bound, Practice-only lessons with 34 original exercises from unused Mindset Level 2 and Hacker IELTS sources; targeted validation, API visibility and SQLite integrity checks pass.
- [x] Added one more Practice-only lesson with four original Speaking exercises from an unused local source; source hash, page locators, derived-only policy, targeted validation and API linkage verified.
- [x] Added a text-only Listening table-completion strategy lesson from unused Mindset Level 2 Unit 8: four original exercises, derived-only provenance, targeted validation and canonical SQLite integrity checks pass.
- [x] Added a local derived-only Grammar lesson from unused Mindset Level 2 Unit 8 on likely versus hypothetical conditionals, with four original auto-markable exercises and source-hash provenance.
- [x] Added a text-only Listening note-reference Practice lesson from unused Mindset Unit 5, with four original exercises; scoped apart from Unit 7 Reading, source hash and schema verified.
- [x] Added `content/source-review-status.json` for all 871 catalog sources, distinguishing database/repository use, full-text availability and review disposition.
- [x] Audited Cambridge 6 Test 1 as a full-Mock candidate; did not promote it because four-skill coverage and exact question/audio mapping were not verified. Existing Cambridge 11 composite remains READY.
- [x] Added Cambridge 11 Test 3 as local Mock 2 with 85 items, an explicit Q8 date correction, full source/audio provenance and an opt-in form selector; dry-run/import/readiness pass with no backup, and Mock 1 data remains unchanged.
- [x] Audited Cambridge 10 Tests 1–4 as Mock candidates; held all four because their answer keys include order-free grouped answers the current scorer cannot represent.
- [x] Kept composite Mock Writing/Speaking prompts out of Practice while retaining source-derived Practice prompts.
- [ ] Continue reviewing the remaining unused catalog sources in small, rights- and evidence-checked Practice/Mock batches; do not promote Cambridge 1 Test 1, Cambridge 10 Tests 1–4, Cambridge 2 Test 1, or Cambridge 11 Tests 2/4 while their grouped answer formats remain unsupported. Cambridge 1 Tests 2–4 exceed the required 40 Listening items. Keep Cambridge 4 Test 1 on hold until its missing Section 1 audio and Reading key are verified.


## 2026-10-18 Source expansion

- [x] Added two Practice-only Mindset Level 2 Unit 6 lessons (Speaking and Writing) with six original rubric-based exercises; source hashes and Unit/Exercise locators checked; focused validation and canonical SQLite integrity passed.
- [x] Added Cambridge 12 Test 8 as local-only Mock 3 with 40 Listening, 40 Reading, two Writing and three Speaking items; page-key audit, no-group scoring check, 80/80 media checks, local audio route and READY readiness passed.
- [x] Re-audited Cambridge 11 Test 2; held it because six order-free answer groups are unsupported by the current scorer; no Test 2 items imported.

## 2026-10-19 Source expansion

- [x] Added five Practice-only lessons from Mindset Unit 8 Speaking/Writing, Mindset Unit 5 Speaking/Writing, and Edmicro Education vocabulary; 19 original exercises imported with source hashes, locators, supported answer formats, and Practice isolation.
- [x] Audited Cambridge 12 Tests 5–7, Cambridge 14 Test 4, Cambridge 15 Tests 1–4, Cambridge 17 Tests 1–4, Cambridge 3 Tests 1–4, Cambridge 2 Tests 2–3, and Cambridge 19 Tests 1–4; held tests with order-free/joint answer groups.
- [x] Kept Cambridge 4 Tests 2–4 on hold because the available PDF ends before the answer key; no Mock rows were imported from this sweep.
- [x] Reconciled source-status counts with canonical SQLite: 154 sources, 112 lessons, 860 exercises, 394 citations; content diffs left learner tables unchanged.
- [x] Added three more Practice-only lessons from Mindset Unit 6 Listening and Edmicro Unit 12 Science/Technology and Reported Speech; eight original exercises imported after hash, rights, skill, answer-format and targeted-validator checks.
- [x] Audited Cambridge 16 Test 1 (no-go: missing matching audio and three order-free groups) and Cambridge 14 Test 2 (no import: audio files are AAC/M4A in `.mp3` containers; Section 4 identity/playback remains unverified).
- [ ] Continue the remaining raster-source review. A deterministic scorer for joint unordered answer pairs would unblock the reviewed Cambridge tests.

## 2026-10-20 Source expansion

- [x] Added two Practice-only Edmicro Unit 6 Sports lessons for Vocabulary and Grammar, with four original exact-answer exercises; source hash, rights, skill mapping, locators, focused validators and canonical SQLite checks passed.
- [x] Audited Cambridge 18 Test 1 answer key; held it because Listening Q14-15, Q27-28 and Q29-30 are IN EITHER ORDER and the current scorer cannot represent those groups. Cambridge 14 Test 2 remains on hold for audio identity/container and playback verification.
- [x] Added two Practice-only Writing Task 2 lessons from Topics 2 (Animal rights) and 4 (Crime) in the previously unused Simon ideas source, with seven original exercises; source hash/locators, rubric handling, focused validation, Practice retrieval and SQLite integrity passed.
- [x] Audited Cambridge 10 Tests 1-2 as no-go: Listening answer groups are marked IN EITHER ORDER; Test 2 Reading Q23 requires two answers for one mark. Audio hash/ZIP integrity passed, but recording-to-section alignment is unverified; no Mock items imported.
- [x] Added two Practice-only Vocabulary lessons for Advertising and Volunteering from the remaining 20-topic source sections, with eight original MCQs; source hash/locators, focused validation, Practice retrieval and SQLite integrity passed. Current totals: 154 sources, 118 lessons, 879 exercises and 412 citations.
- [x] Screened Cambridge 12 Tests 1-2; the supplied PDF contents, answer keys and audio archive cover Tests 5-8 only. No Test 1-2 questions, keys or recordings were imported or mapped.
- [x] Added eight original Practice-only MCQs to four existing lessons (Sports Vocabulary/Grammar, Advertising, Volunteering); prior exercises remain unchanged. SQLite now has 887 exercises and 414 citations.
- [x] Screened Cambridge 13 Tests 2-3 as Mock candidates; both contain unsupported IN EITHER ORDER Listening pairs. Test 3 also lacks printed p.109, and the audio-to-section mapping remains unverified. No Mock rows imported.
- [x] Added eight more Practice-only MCQs to those four existing lessons, using remaining Sports and 20-topic source entries. Updated source locators against fulltext; SQLite now has 895 exercises and 418 citations.
- [x] Screened Cambridge 2 Test 4; held it out of full Mock because no same-form Speaking source is cataloged. Test 4 answer-key layout also remains unverified; no Mock rows imported.
- [x] Added eight Practice-only MCQs to four more existing lessons: Simon Animal Rights/Crime and Edmicro Education/Jobs & Study. Source hashes and locators checked; SQLite now has 903 exercises and 422 citations.
- [x] Kept Cambridge 13 Test 4 out of the Mock bank pending section-mapped audio and a full visual check of its answer key. No Mock items imported.
- [x] Round 4 added 12 original items: two MCQs each to existing Environment and Jobs/Study lessons, plus four-item Environment grammar and Careers lessons. Source hashes, locators, focused validation, and Practice/SQLite audit passed; totals reached 154 sources, 120 lessons, 915 exercises and 432 citations.
- [x] Round 5 added four MCQs each to the existing Family/Daily Routine and At Home lessons using verified Edmicro Unit 1 and Unit 2 sources. Source-specific exercise citations resolve correctly; the ten previous exercises' content and learner tables are unchanged. SQLite now has 923 exercises and 440 citations.
- [x] Re-audited Cambridge 14 Test 2: source PDF/ZIP hashes match, but all four target audio files are missing, AAC/M4A members are named `.mp3`, and section identity/browser playback remain unverified. Kept it on HOLD; no Mock rows or media imported.
- [x] Round 6 used five Luna (max) jobs with up to three concurrent workers: expanded Food, Movies/Hobbies, People and Family with 16 MCQs and added four Practice-only grammar lessons with 16 MCQs. Eight focused validators passed; Practice retrieval returned all 32 new items. SQLite totals: 154 sources, 124 lessons, 955 exercises, 489 citations.
- [x] Corrected derived importer source policy handling and per-exercise SHA/locator isolation. All source rights and 923 prior exercise content rows are preserved; four earlier Family exercise provenance locator lists were corrected. SQLite integrity/FK audit, 140 tests, lint, typecheck and build passed; canonical backup and audit artifacts retained under output/source-expansion-20261020-round6/.
- [x] Screened Cambridge 7 Tests 1-4 with independent parent PDF and audio hash/codec checks: Tests 2/4 have unsupported order-free Listening pairs; Tests 1/3 pass L40/R40/W2/S3 structure but remain on hold for audio content identity and browser playback. No Mock rows or media imported; Cambridge 12 Test 8 remains READY.
- [x] Round 7 used four Luna (max) jobs, up to three concurrent workers: 12 MCQs added to existing Work/Study, At Home and Transport/Places lessons, plus three Practice-only lessons with 12 MCQs. Six validators and Practice retrieval passed; SQLite totals: 154 sources, 127 lessons, 979 exercises, 523 citations. All 955 old exercise content rows and 26 other tables preserved; 6 old locator provenance lists corrected. Lint/typecheck, 140 tests, build and integrity/FK checks passed. Audit: output/source-expansion-20261020-round7/AUDIT.md.
- [x] Cambridge 8 Tests 1-4 independently screened: unsupported unordered key groups block every test; no Mock/media import. Existing Cambridge 12 Test 8 remains READY.
- [x] Round 8: four cx/gpt-6-luna(max) jobs via 9Router added 24 MCQs: 12 to existing Family/Daily Routine, Free Time/Hobbies and Food/Drink lessons and 12 in three new Practice-only lessons. SQLite totals: 154 sources, 130 lessons, 1003 exercises and 553 citations. Preserved all 979 prior exercise content rows, source rights and 26 other tables; 0 prior locator lists corrected. Six validators, Practice retrieval, 140 tests, lint/typecheck, build and integrity/FK checks passed. Audit: output/source-expansion-20261020-round8/AUDIT.md.
- [x] Cambridge 9 Tests 1-4 all have unsupported unordered answer groups; independent parent PDF review confirms all four blockers. No Mock/media import; Cambridge 12 Test 8 remains READY.
- [x] Added `improve-reading-unit5-summary-mapping.json`: one local-only, Practice-only Reading lesson with five original MCQs; verified source SHA/page locators, validated the focused JSON, backed up SQLite online, imported 1 lesson/5 exercises/7 citations, and rebuilt FTS. Source PDF text extraction was empty; OCR of Unit 5 pages supplied the strategy reference. No source passage or question was copied.
- [x] Added `lessons-for-ielts-reading-first-sentence-map.json`: one local-only, Practice-only Reading lesson with five original MCQs based on OCR/visually checked Education unit skill pages; verified source SHA/page locator, validated, backed up SQLite, imported and reindexed FTS without changing learner rows.
- [x] Added `aland-writing-unit1-question-planning.json`: one local-only, Practice-only Writing lesson with five original Task 2 planning MCQs from OCR/visually checked Unit 1 pages; validated, backed up SQLite, imported and reindexed FTS without changing learner rows.
- [x] Added `hacker-writing-task1-bar-chart-overview.json`: one local-only, Practice-only Writing lesson with five original bar-chart interpretation MCQs; source hash and printed p.62 locator verified, backed up SQLite, imported and indexed.
- [x] Added a second Reading lesson from `Improve Your IELTS Reading Skills` Unit 5 with five new section-mapping and summary-wordlist MCQs. Verified SHA and printed pages 38–40 via OCR/visual review, validated, backed up, imported and reindexed; learner rows unchanged.
- [ ] Continue reviewing unused sources; promote no Mock with unresolved answer groups or audio mapping.

## 2026-11-01 Source expansion

- [x] Added `content/derived/edmicro-unit10-conditionals-zero-first-order.json`: one Practice-only Foundation Grammar lesson and five original MCQs from unused Edmicro Unit 10 grammar (PDF pp.4–6). Hash and page images verified; SQLite backup, import, FTS and Practice API checks passed; learner tables were unchanged.
- [x] Added `content/derived/writing-task1-map-alternative-sites.json`: one Practice-only Writing lesson and five original MCQs from an unused Task 1 map source (PDF p.23). Hash, targeted validation, online backup, SQLite integrity/FK, FTS and Practice API checks passed; learner tables were unchanged.

## 2026-11-01 System audit remediation

- [x] Implemented the approved plan; full tests (38 files/208 tests), lint, typecheck, build, isolated Edge Writing autosave/reload smoke, SQLite backup tests (3/3), portable recording/hash/path checks, and temporary-schema reconciliation passed. Canonical DB SHA-256 stayed unchanged.
- [ ] Complete final 9Router reviewer post-check. The reviewer tool returned `Transport closed` on four attempts while local 9Router `/api/health` remained healthy; no substitute reviewer was used.
- [x] Static audit of Python form/OCR scripts, source hashes/locators, temp cleanup, DB access and output paths; validator self-checks PASS. Progress chart empty state verified in Edge; Shadowing error/permission cleanup paths reviewed statically.
- [ ] Shadowing runtime/microphone and real-provider smoke remain untested. Speaking check remains skipped per user request; provider smoke awaits a model and call limit.

## 2026-11-02 System audit remediation follow-up

- [x] Implemented remediation through T1-T13; pnpm test passed (45 files/272 tests), with lint, typecheck, and build passing. Python validator tests (3/3), catalog tests (1/1), backup tests (3/3), and portable/launcher PowerShell fixtures passed. Canonical SQLite was not written; SHA-256 remained C431059A2A463496AE569102B5066B9F6D68C14E1EFE3B57022E72B30EFA7E34.
- [x] Isolated Edge smoke: Mock draft survived a forced HTTP 503 and page reload; plan-linked Practice kept its `sessionId`, completed two attempts at 0.5 accuracy, and Learn/Mock showed no horizontal overflow at 390px.
- [ ] Follow-up remains open: full-catalog validation has 20 remaining errors (8 answer/transcript mismatches; 12 missing audio SHA); F10 is blocked. Two final 9Router reviewer calls did not return; Writing browser flow, two-tab stale conflict, and expiry analytics were not browser-tested.

## 2026-11-03 Verified audit finding remediation

- [x] Closed the directly reproduced Host/Origin and stored-provider-key redirect path, including case-insensitive API prefix bypass; linked Practice tasks to their assigned exercise IDs/session and ignored stale bank responses; fixed Writing task routing and accuracy percent display; added Writing retry recovery, shared Practice eligibility for Tutor/task pools, Grammar/Vocabulary target sync, and Diagnostic exact multi-blank scoring.
- [x] Full gates passed: 45 test files/308 tests, lint, typecheck, and build. Derived-content validator passed for 137 files/768 exercises; 12 WAV SHA-256 values were independently matched to catalog-resolved bytes.
- [x] Isolated Edge smoke on a temporary DB verified allocated and fallback exercise selection, plan session retention for Reading and Writing, 100% accuracy display, and no horizontal overflow at 390px. Canonical DB SHA-256 remained unchanged.
- [x] Closed final reviewer findings: case-insensitive API prefix bypass, stale Practice list responses, Lesson context leakage, Lesson quiz submission outside allocation, derived lesson routing, and lesson/exercise kind inference; regression tests cover them.
- [x] Final 9Router reviewer recheck found no actionable issue in the scoped code delta. Audio-to-transcript alignment was not independently re-transcribed; Writing autosave, stale two-tab Mock, expired-Mock, and full Lesson checkpoint browser flows remain untested.

## 2026-11-08 SQLite target unification (2026-11-07 plan, Task 1 only)

- [x] Compared operational setup/runtime/import/index paths and unified selection through one side-effect-free resolver: `DATABASE_URL` > `<IEOS_ROOT>/data/ielts.db` > checkout DB. Relative `file:` paths resolve against the checkout Prisma schema directory; raw percent, spaces and Unicode paths remain literal. Ambiguous URL/drive syntax is rejected without echoing credentials.
- [x] Routed prepare/generate/push/migrate/reconcile/seed/setup, runtime and seven importer/index scripts through the same absolute target; existing importer backups use that target's file path. Kept content roots, explicit backup/repair CLI arguments and portable snapshot selection unchanged. Adapted eight isolated schema fixtures and the preflight URL fixture.
- [x] Verified 13 resolver tests and 7 actual isolated stage tests, including private generation, repeated setup, per-client `PRAGMA database_list`, six precedence/cwd cases, learner-marker retention and unchanged sentinel/shared-client fingerprints. Full final gates passed: lint, typecheck, 48 test files/377 tests, and build. Build with absent disposable `DATABASE_URL`/`IEOS_ROOT` targets created neither a DB nor its parent directory. Independent scoped subagent review found no actionable issue.
- [x] Canonical SQLite was never opened by the application/test clients or written by setup/import. Its file SHA-256 before/after remains `4775292540965CB7F5ED123AD6EAF2D4124E2C883C8AA1AEA8F83119E85993EC`. Existing dirty changes were preserved; no migration/content repair was applied to live data.
- [x] Verified `ContentChunk` timestamp compatibility: SQLite `DATETIME DEFAULT CURRENT_TIMESTAMP` stores `YYYY-MM-DD HH:MM:SS` strings, which `prisma/schema.prisma` models as `String @default(dbgenerated("CURRENT_TIMESTAMP"))` (switching to `DateTime` triggers Prisma `P2023`; `findFirst()` succeeds as `String`).
- [x] Closed out `docs/superpowers/plans/2026-11-07-ieos-audit-remediation.md` (Tasks 1–7): unified SQLite target resolver, awaited startup Tutor recovery & schema preflight, optimistic concurrency/revision guards on Writing/Mock/Vocabulary/Error reviews, loopback Host/Origin & API-key redirect protection, Python resolver (`scripts/python.ts` + `requirements.txt`), verified backup (`data/backups/ielts-20261129-205638.db`) + `repair_derived_content.py` on `data/ielts.db` (61 derived lessons updated, 0 missing example strings, 0 conflicts), FTS5 rebuild (`3464` chunks), `content:validate` (`137` files / `137` lessons / `768` exercises), and `IELTSCompass.exe` rebuild (`packaging/build-exe.ps1`; `scripts/build_brand_assets.py` skipped because clipboard temp PNGs are absent).

## 2026-11-29 Step #3 Quality, Architecture & E2E Milestone

- [x] Implemented deterministic `PAIR_IN_EITHER_ORDER` scoring in `packages/core/src/mock-scoring.ts`, `apps/server/src/mock-service.ts`, and `scripts/forms/validate_mock_forms.py` with unit tests (`packages/core/src/mock-scoring.test.ts`, `apps/server/src/mock-service.test.ts`, `scripts/forms/test_validate_mock_forms.py`).
- [x] Extracted `MockPage.tsx`, `PracticePage.tsx`, `ShadowingPage.tsx`, and `shared-ui.tsx` from `apps/web/src/App.tsx` (4,369 → 2,124 lines).
- [x] Added isolated Playwright E2E smoke suite (`playwright.config.ts`, `tests/e2e/web-server.mjs` using `scripts/backup_sqlite.py`, `tests/e2e/smoke.spec.ts`, `vitest.config.ts`, `pnpm run test:e2e`).

## 2026-11-29 Refactor & Mock 4 (Cambridge 17 Test 1) Milestone

- [x] Split `apps/web/src/store.ts` (1,290 → 679 lines) into `store-api.ts`, `store-mock-storage.ts`, and `store-types.ts`; split `apps/server/src/mock-service.ts` (1,234 → 514 lines) into `mock-types.ts`, `mock-catalog.ts`, and `mock-results.ts`.
- [x] Built, validated (`readyForImport: true`, `fullMockReady: true`), backed up (`data/backups/ielts-pre-cam17.db`), and imported **Mock 4 (`cambridge-17-test-1`, 85 items)** into `data/ielts.db` (`Exercise: 1033 -> 1118`, `getMockReadiness` = `READY`, `getContentHealth` = `PASS` with 0 errors), wired into `apps/web/src/MockPage.tsx`, and verified with `pnpm test` (51/51 files, 418/418 tests), `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `unittest` (22/22).
- [x] Built, validated, backed up (`data/backups/ielts-pre-batch2.db`), and imported **Mock 5 (`cambridge-17-test-2`, 85 items)**, **Mock 6 (`cambridge-10-test-1`, 85 items)**, and **8 Mindset 2 Model Text Practice Writing lessons (32 original MCQs)** into `data/ielts.db` (`Lesson: 145`, `Exercise: 1324`, `ContentCitation: 1061`, `ContentChunk/Fts: 3764`), wired Mock 5 & Mock 6 into `apps/web/src/MockPage.tsx`, and verified with `pnpm test` (53/53 files, 424/424 tests), `pnpm lint`, `pnpm typecheck`, `pnpm --filter @ielts/web run build`, `pnpm run test:e2e` (4/4), and independent `@reviewer` sign-off.
- [x] Built, validated, backed up (`data/backups/ielts-pre-batch3.db`), and imported **Mock 7 (`cambridge-17-test-3`, 85 items)**, **Mock 8 (`cambridge-10-test-2`, 85 items)**, and **8 Collins Speaking & Hackers Listening Practice lessons (32 original MCQs)** into `data/ielts.db`, wired Mock 7 & Mock 8 into `apps/web/src/MockPage.tsx`, and rebuilt FTS5 (`3974` chunks).
- [x] Built, validated, backed up (`data/backups/ielts-pre-batch4.db`), and imported **Mock 9 (`cambridge-17-test-4`, 85 items)**, **Mock 10 (`cambridge-10-test-3`, 85 items)**, and **8 Basic Reading & Improve Writing Practice lessons (32 original MCQs)** into `data/ielts.db` (`Lesson: 161`, `Exercise: 1728`, `ContentChunk/Fts: 4184`), wired Mock 9 & Mock 10 into `apps/web/src/MockPage.tsx`, and verified with full test & Carbon review gates.
- [x] Built, validated, backed up (`data/backups/ielts-pre-batch5.db`), and imported **Mock 11 (`cambridge-10-test-4`, 85 items)**, **Mock 12 (`cambridge-11-test-2`, 85 items)**, and **8 Mindset 2 Student's Book Practice lessons (32 original MCQs)** into `data/ielts.db` (`Lesson: 169`, `Exercise: 1930`, `ContentChunk/Fts: 4394`), wired Mock 11 & Mock 12 into `apps/web/src/MockPage.tsx`, and verified with full test & Carbon review gates.
- [x] Built, validated, backed up (`data/backups/ielts-pre-batch6.db`), and imported **Mock 13 (`cambridge-11-test-4`, 85 items)**, **Mock 14 (`cambridge-3-test-1`, 85 items)**, and **8 Road to IELTS & Edmicro 5.5–7.5 Practice lessons (32 original MCQs)** into `data/ielts.db` (`Lesson: 177`, `Exercise: 2132`, `ContentChunk/Fts: 4604`), wired Mock 13 & Mock 14 into `apps/web/src/MockPage.tsx`, and verified with full test & Carbon review gates.
- [x] Built, validated, backed up (`data/backups/ielts-pre-batch7.db`), and imported **Mock 15 (`cambridge-18-test-1`, 85 items)**, **Mock 16 (`cambridge-19-test-1`, 85 items)**, and **8 Achieve IELTS / Collins / Speaking 31 Formulas / Simon & Band 9 Writing Practice lessons (32 original MCQs)** into `data/ielts.db` (`Lesson: 185`, `ContentChunk/Fts: 4814`), wired Mock 15 & Mock 16 into `apps/web/src/MockPage.tsx`, and verified with full test & Carbon review gates.
- [x] Optimized **Lesson Content & Study Plan**: added band-stage-aware objectives (`packages/core/src/planner.ts`) and uncompleted/rich/band-matched lesson selection (`apps/server/src/plan-execution-service.ts`), exposed all 167 `DERIVED` lessons via `GET /api/v1/lessons/library` and `LessonPage.tsx`, and enriched 12 short derived lessons with worked examples and guided steps (`content:import` + FTS `4814` chunks).
- [x] Upgraded **Learner UX, Content Systematization & Active AI Coaching**: added deterministic `bandTier` / `questionTypes` classification and Library filters (`lesson-roadmap-service.ts`, `LessonPage.tsx`); Mock `1–40` Question Navigator with flagging, Reading split-pane, and `Chỉ câu sai` review (`MockPage.tsx`, `MockPage.css`); `POST /api/v1/tutor/explain-mistake` + `POST /api/v1/tutor/upgrade-speaking` (`tutor-service.ts`, `app.ts`, `PracticePage.tsx`, `App.tsx`); and `dailyBrief` + **"Nhiệm vụ hôm nay"** SRS card (`plan-execution-service.ts`, `App.tsx`).
- [x] Completed **Full Remaining Source Ingestion & Organization (Batches 8–9)**: backed up (`data/backups/ielts-pre-batch8.db`), imported **Mock 17 (`cambridge-14-test-1`)**, **Mock 18 (`cambridge-5-test-1`)**, **Mock 19 (`cambridge-7-test-1`)**, **Mock 20 (`cambridge-2-test-1`)** (85 items each) + **12 Practice lessons (`remaining-skills-complete/`, 48 MCQs)** covering all remaining unused skill books (`197` lessons, `5,283` FTS chunks), and organized `MockPage.tsx` (`Cambridge 19 → 2`).
- [x] Completed **Batches 10–12 (Mock 21–29)**: backed up (`data/backups/ielts-pre-batch10.db`), imported **Mock 21 (`cambridge-13-test-1`)**, **Mock 22 (`cambridge-8-test-1`)**, **Mock 23 (`cambridge-1-test-1`)**, **Mock 24–26 (`cambridge-19-test-2..4`)**, and **Mock 27–29 (`cambridge-18-test-2..4`)** (85 items each) with local-only audio, rebuilt FTS5, and grouped all **29** Mock forms by Cambridge book (`<optgroup>`) in `apps/web/src/MockPage.tsx`.
