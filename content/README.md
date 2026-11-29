# Content Ingestion

Source catalog: `content/source_catalog.json`.
Open-license registry: `content/open_source_catalog.json`. Use it for CC/Public Domain sources; do not mark open material as `LICENSED`.

Derived content only. Original PDFs, DOCX, audio, archives, and spreadsheets stay outside repository. Do not copy full third-party pages, questions, answer keys, scripts, or audio into SQLite or committed content.

Every derived lesson/exercise must include:

- `sourceIds` and page/unit/track locator.
- source SHA-256 from `source_catalog.json`.
- `rightsStatus` and `storagePolicy`.
- `extractorVersion` and optional model/prompt version.
- paraphrased explanation or newly authored exercise, not verbatim reproduction.
- New exercises should include metadata for skill, part, difficulty, target band, source locator, rights, answer-key kind, and explanation.

## First batches

1. Edmicro Foundation 0-3.0 new: Units 1-12.
2. Mindset for IELTS Level 2: Unit 1 six-skill set.
3. Speaking Part 1: derive structures and original prompts from Unit 1; keep source locator.

Use `content/schema/derived-lesson.schema.json` for batch output. Validate before importing into Prisma.

Current repository inventory: 137 derived lesson JSONs, 768 exercises, and 95 lessons explicitly marked `practiceOnly`. Canonical SQLite contains 158 ContentSource rows, 136 Lesson rows, 1033 Exercise rows, and 593 ContentCitation rows; these are separate repository and database counts. The last full-catalog audit recorded 50 answer/transcript or audio-hash errors across 8 existing Open IELTS Listening/Speaking drafts; round 8 validated its six targeted files.

M43 Edmicro FTS batch `content/derived/edmicro-fts-batch-20261001/`: `unit-11-festivals.json` (`sourceId` `src-d3da048b5c0e87b8`, SHA-256 `b098f26ae213079f423083c4a0376edc89b285ef7f3612a077a7bad7fd8aa1f0`); `unit-08-health-and-medicine.json` (`sourceId` `src-21ddbb6e7e2f0d55`, SHA-256 `645f44a466adda73712233def2e348660cc35c736bc31ba90c90755cbc622db1`); `unit-09-language.json` (`sourceId` `src-c9a8b7e3fe1e623d`, SHA-256 `f0468977a3a4fdec229926e120a26f92d5387bde645b4fe5cbf900eb0222e7fc`). Each has two original exercises, all `practiceOnly: true`; source locators and hashes validated. `rights_override.json` records user-stated local-only use with redistribution forbidden; legal status was not independently verified. Exercises remain `RESTRICTED`/`DERIVED_ONLY`.

M44 Edmicro FTS batch `content/derived/edmicro-fts-batch-20261002/`: `unit-10-internet-and-technology.json` (`sourceId` `src-9254df7008bcfe36`, SHA-256 `f3bbd13b0b9ceabf570905f612ec5ac4a455c52926af05336362ee85de790eeb`); `unit-07-jobs-work-and-study.json` (`sourceId` `src-148f9401f53782d9`, SHA-256 `108a243f5f052a314c2f28e317eef5ccc2e9a82b6447e74fd0b936b26bc3db55`); `unit-06-transport-and-places.json` (`sourceId` `src-3ad54c32fa2a6b84`, SHA-256 `59c1239765a7ff76c67f7d53e71ad7621b7b4a603b434a1870cab9c20372fed9`). Each has two original MCQs and `practiceOnly: true`; exercises remain `RESTRICTED`/`DERIVED_ONLY`. Focused validators and independent re-review passed. No source questions/passages copied or Mock promotion. Imported after verified SQLite online backup: 140 sources, 73 lessons, 512 exercises, 312 citations; `integrity_check=ok`, `foreign_key_check` empty, all learner-data counts unchanged. Only the three target `ContentSource` rows had `sourceKind` corrected from stale `document` to catalog-correct `pdf` and `rightsNote` set to the user-stated local-only basis; this note is not independent license proof. M44 had focused validation only; no full-catalog validation claimed. Workbook intentionally unchanged per request.

With user rights confirmed, local full-text corpus is allowed under `data/content/fulltext/` (ignored by Git). Generate it with `python scripts/extract_fulltext.py`. XLSX extraction stores sheet metadata only; no raw learner response/PII.

Listening batch now has local VieNeu-TTS WAV assets with catalog references and byte-range serving. Broader Cambridge/test-bank ingestion remains pending page-level provenance and answer-mapping review.

Open-audio pilot: LibriSpeech SLR12 (CC BY 4.0), one 4.92-second FLAC utterance and one original micro-listening item. Audio is local-only under `data/content/audio/librispeech-listening/`; the clip is Practice, not a full IELTS Mock. Attribute LibriSpeech/OpenSLR and the CC BY 4.0 license when redistributing.
SLR12 Practice now has two original transcript-grounded questions per existing local utterance (four total); both FLAC hashes and full-clip locators were checked. SLR12/SLR31 and the new Mindset Unit 3-8 lessons explicitly set `practiceOnly: true`; other lessons retain their own import policy. No audio was downloaded or promoted to Mock.
Mini LibriSpeech SLR31 (CC BY 4.0) adds one 3.65-second FLAC utterance and original Practice micro-listening item under `data/content/audio/minilibrispeech-listening/`. Attribute Mini LibriSpeech/OpenSLR and link the CC BY 4.0 license. Neither clip is a full IELTS Mock item.
Cambridge 3 Test 1 Listening Section 1 adds five original Practice-only questions. Its 7:09 MP3 stays under ignored local `data/content/audio/cambridge3-listening/`; only short answer-bearing transcript excerpts are stored, not the full script. No Cambridge 6 or Mock items were added.
Cambridge 19 Reading Passage 3, Achieve IELTS Reported Speech, and Barron's Natural World add 18 newly authored, Practice-only questions with source-page and SHA-256 provenance; no original source questions were copied.
Those three records now include instructional concepts, original worked examples, and staged lesson steps; the existing 18 Practice-only questions remain attached.
Cambridge 1 adds format-inspired summary practice with original mini-texts; Cambridge 13 uses the destination-platform passage; Collins adds tense practice with author-created extensions; Mindset Unit 7 adds six self-keyed reading questions (official key and page map unverified). 24 new exercises total, all Practice-only; no original source question/key or passage reproduced.
Mindset Unit 2 Grammar & Vocabulary Exercise 2 adds three original hobby-adjective items; Unit 2 Reading Exercise 8 adds one source-supported detail item. Edmicro Junior 1/2 and Cambridge 2 remain unimported because exercise/key or page mapping was not verified.
Nine Mindset Unit 3-8 source texts now support nine local Practice-only lessons and 18 original MCQs. Their answers come from new prompts or rule-based examples, not official coursebook keys; all nine source hashes were checked against the current files and targeted imports passed after an online SQLite backup.
Portable staging checks both FLAC hashes and rebases the local-audio catalog root; an isolated staging probe passed. Full bundle startup and Safari playback remain unverified. Original audio stays outside Git.
VOA and Wikimedia Commons have audio candidates but their transcript-answer audit is incomplete; OpenLearn, Common Voice, and ELLLO are link-only or blocked by asset-specific rights/terms. Do not import those candidates as verified exercises.

After schema migration, import derived content with:

```powershell
pnpm run db:generate
pnpm run db:migrate
pnpm run content:import
```

Latest content import: 158 source records, 134 lessons, 1023 exercises, 581 citations.

`improve-reading-unit5-summary-mapping.json` adds one Practice-only lesson and five original MCQs from the Unit 5 Reading-strategy sections of `Improve-Your-IELTS-Reading-Skills.pdf` (source `src-624fd01c786c4f12`, SHA-256 verified). The source is used under the user-stated local-only rights override; redistribution is forbidden. The PDF text extractor returned empty, so the relevant Unit 5 pages were checked with local OCR. All examples, mini-texts, answer keys and explanations are newly written; no source passage or question is stored.

`lessons-for-ielts-reading-first-sentence-map.json` adds one Practice-only lesson and five original MCQs from the Education unit skills section in `IELTS Lessons for Reading.pdf` (source `src-0d070741998ecb4d`, SHA-256 verified). Printed pages 9–10 were OCR-checked and visually reviewed. The material supports the method only: all paragraph summaries, mini-texts, questions and keys are original. Redistribution remains forbidden under the local-only rights override.

`aland-writing-unit1-question-planning.json` adds one Practice-only Writing lesson and five original Task 2 planning MCQs from Unit 1 of `Improve your IELTS Writing Skill - Aland IELTS.pdf` (source `src-94614a236ef6b821`, SHA-256 verified). Printed pages 9–12 were OCR-checked and visually reviewed. Items teach prompt parsing, causes vs. solutions, recommendation strength, and linker functions using new scenarios; the book's questions and examples are not copied.

`hacker-writing-task1-bar-chart-overview.json` adds one Practice-only Writing lesson and five original Task 1 bar-chart MCQs from the local Hacker IELTS Writing book (source `src-34b43d0f266fd9b1`, SHA-256 verified). The printed p.62 section heading was visually checked; all chart values and items are new.

Four Reading/Writing lessons have now been derived from previously unused local IELTS/Edmicro sources; all lesson, exercise and answer-key wording is newly authored. The first import increased ContentSource/Lesson/Exercise/ContentCitation from 154/130/1003/553 to 155/131/1008/560; the three follow-up imports increased them to 158/134/1023/581. Learner rows were unchanged. FTS has 3,452 chunks and returns all four lessons. Its first rebuild removed 333 stale full-text chunks for sources marked `RESTRICTED`/`DERIVED_ONLY` and preserved all other previous chunk IDs. Backups were created before each import under `data/backups/`.

Current full-text manifest: 171 document sources, 0 extraction failures, 0 unprocessed sources. Existing third-party audio remains metadata-only; generated open IELTS audio uses the local catalog root above.

FTS currently indexes 3,464 chunks. The initial rebuild removed 333 full-text chunks from sources marked `RESTRICTED`/`DERIVED_ONLY`; permitted pre-existing chunks retained their IDs. The four Reading/Writing lessons, conditional lesson and alternative-site map lesson are searchable. Backups for the earlier imports are `data/backups/ielts-before-reading-enrichment-20261101T085311Z.sqlite`, `data/backups/ielts-before-reading-enrichment-2-20261101T090452Z.sqlite`, and `data/backups/ielts-before-writing-enrichment-20261101T091724Z.sqlite`; later backups are `data/backups/ielts-before-edmicro-unit10-conditionals-20261101T102023Z.sqlite` and `data/backups/ielts-before-map-alternative-sites-20261101T104055Z.sqlite`. Learner-table counts and SQLite integrity/foreign-key checks remain unchanged/clean.

`edmicro-unit10-conditionals-zero-first-order.json` adds one local-only, Practice-only Foundation Grammar lesson with five original questions on zero/first conditionals and clause punctuation. Source `src-86c7698c8bd950da` matched SHA-256 `233a4a77330d7e77682b8a0ac9de2db28d81e96c01829732f0abbb3155ab4d7f`; Unit 10 grammar on PDF pages 4–6 was visually checked. The earlier skip applied to overlapping travel vocabulary only. No source examples, exercises, or answer key were copied; redistribution remains forbidden. Import added 1 lesson, 5 exercises and 6 citations; the Practice API returned all five items and FTS finds the lesson and exercises.

`writing-task1-map-alternative-sites.json` adds one local-only, Practice-only Writing lesson with five original MCQs on comparing proposed map locations. Source `src-190d14976c4fa1b3` matched SHA-256 `8dbfa79667158f2119839fca95f305c46409e8eb039d76e72389e0f312435069`; PDF p.23 was reviewed for site-position, transport-access and nearby-settlement comparison. This complements the existing lesson on changes across time. No source map facts, prompt, model response or answer key were copied; redistribution remains forbidden. Import added 1 lesson, 5 exercises and 6 citations; the Practice API returned all five items and FTS finds the lesson and exercises.

Generate local Listening audio with VieNeu-TTS:

```powershell
& C:\Users\ntkdu\OpenMontage\third_party\VieNeu-TTS\.venv\Scripts\python.exe scripts/generate_open_listening_audio.py --root D:\IEOS --voice "Mai Anh" --backend onnx
python scripts/catalog_sources.py
```

Parallel full-text workers write shard manifests under `data/content/fulltext/manifests/`; merge them with `python scripts/merge_fulltext_manifests.py`.

## Lesson roadmap 5.0–7.0

`derived/roadmap-5-7/` contains 18 local-only, Practice-only modules across Listening, Reading, Writing, Speaking, Grammar and Vocabulary. `lesson-roadmap/plan.json` records the curriculum; `worker-roster.json` and `audit.json` record worker and verification evidence. Band ranges describe curriculum targets, not assessed scores.

Validate with `py -3.13 scripts/validate_lesson_roadmap.py`. Preview import with `pnpm exec tsx scripts/import_lesson_roadmap.ts`; apply with `--import`. The importer checks raw/catalog/DB source hashes, source locators and row ownership, then writes one canonical SQLite transaction without creating a backup. Printed Listening rehearsals are explicitly reading practice; independent listening uses existing local Practice audio.
