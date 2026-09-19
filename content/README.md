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

Current validated output: 36 derived lessons, 255 original exercises.

With user rights confirmed, local full-text corpus is allowed under `data/content/fulltext/` (ignored by Git). Generate it with `python scripts/extract_fulltext.py`. XLSX extraction stores sheet metadata only; no raw learner response/PII.

Listening batch now has local VieNeu-TTS WAV assets with catalog references and byte-range serving. Broader Cambridge/test-bank ingestion remains pending rights/page-level review.

After schema migration, import derived content with:

```powershell
pnpm run db:generate
pnpm run db:push
pnpm run content:import
```

Current SQLite import: 134 source records, 36 lessons, 349 exercises.

Current full-text manifest: 171 document sources, 0 extraction failures, 0 unprocessed sources. Existing third-party audio remains metadata-only; generated open IELTS audio uses the local catalog root above.

Generate local Listening audio with VieNeu-TTS:

```powershell
& C:\Users\ntkdu\OpenMontage\third_party\VieNeu-TTS\.venv\Scripts\python.exe scripts/generate_open_listening_audio.py --root D:\IEOS --voice "Mai Anh" --backend onnx
python scripts/catalog_sources.py
```

Parallel full-text workers write shard manifests under `data/content/fulltext/manifests/`; merge them with `python scripts/merge_fulltext_manifests.py`.
