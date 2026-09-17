CREATE TABLE "ContentChunk" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "content_source_id" TEXT,
    "origin_kind" TEXT NOT NULL,
    "origin_id" TEXT NOT NULL,
    "fts_rowid" INTEGER NOT NULL,
    "skill" TEXT,
    "ordinal" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "locator" TEXT,
    "text_path" TEXT,
    "char_start" INTEGER NOT NULL,
    "char_end" INTEGER NOT NULL,
    "text_hash" TEXT NOT NULL,
    "word_count" INTEGER NOT NULL,
    "index_version" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContentChunk_content_source_id_fkey" FOREIGN KEY ("content_source_id") REFERENCES "ContentSource" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ContentChunk_fts_rowid_key" ON "ContentChunk"("fts_rowid");
CREATE UNIQUE INDEX "ContentChunk_origin_kind_origin_id_ordinal_key" ON "ContentChunk"("origin_kind", "origin_id", "ordinal");
CREATE INDEX "ContentChunk_source_idx" ON "ContentChunk"("content_source_id");
CREATE INDEX "ContentChunk_skill_idx" ON "ContentChunk"("skill");

CREATE VIRTUAL TABLE "ContentChunkFts" USING fts5(
    title,
    body,
    content = '',
    contentless_delete = 1,
    tokenize = 'unicode61 remove_diacritics 2'
);
