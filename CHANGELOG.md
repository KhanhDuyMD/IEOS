# Changelog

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
