# Content Ingestion

Source catalog: `content/source_catalog.json`.

Derived content only. Original PDFs, DOCX, audio, archives, and spreadsheets stay outside repository. Do not copy full third-party pages, questions, answer keys, scripts, or audio into SQLite or committed content.

Every derived lesson/exercise must include:

- `sourceIds` and page/unit/track locator.
- source SHA-256 from `source_catalog.json`.
- `rightsStatus` and `storagePolicy`.
- `extractorVersion` and optional model/prompt version.
- paraphrased explanation or newly authored exercise, not verbatim reproduction.

## First batches

1. Edmicro Foundation 0-3.0 new: Units 1-12.
2. Mindset for IELTS Level 2: Unit 1 six-skill set.
3. Speaking Part 1: derive structures and original prompts from Unit 1; keep source locator.

Use `content/schema/derived-lesson.schema.json` for batch output. Validate before importing into Prisma.

Current validated output: 18 derived lessons, 133 original exercises.

With user rights confirmed, local full-text corpus is allowed under `data/content/fulltext/` (ignored by Git). Generate it with `python scripts/extract_fulltext.py`. XLSX extraction stores sheet metadata only; no raw learner response/PII.

Pending: broader Cambridge/test-bank ingestion and additional lesson batches after rights/page-level review.

After schema migration, import derived content with:

```powershell
pnpm run db:generate
pnpm run db:push
pnpm run content:import
```

Current SQLite import: 17 source records, 18 lessons, 133 exercises.

Current full-text manifest: 171 document sources, 0 extraction failures, 0 unprocessed sources. Audio remains metadata-only.

Parallel full-text workers write shard manifests under `data/content/fulltext/manifests/`; merge them with `python scripts/merge_fulltext_manifests.py`.
