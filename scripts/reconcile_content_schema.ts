import { prisma } from '../apps/server/src/db/client';

const tables = [
  `CREATE TABLE IF NOT EXISTS "ContentSource" (
    "id" TEXT NOT NULL PRIMARY KEY, "catalogSourceId" TEXT NOT NULL, "title" TEXT NOT NULL,
    "author" TEXT, "publisher" TEXT, "edition" TEXT, "sourceKind" TEXT NOT NULL, "sourcePath" TEXT, "sha256" TEXT,
    "rightsStatus" TEXT NOT NULL DEFAULT 'UNKNOWN', "storagePolicy" TEXT NOT NULL DEFAULT 'DERIVED_ONLY',
    "licenseName" TEXT, "licenseUrl" TEXT, "rightsNote" TEXT, "metadataJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "Lesson" (
    "id" TEXT NOT NULL PRIMARY KEY, "contentSourceId" TEXT, "title" TEXT NOT NULL, "skill" TEXT,
    "lessonType" TEXT NOT NULL, "bodyMarkdown" TEXT NOT NULL, "objectivesJson" TEXT NOT NULL DEFAULT '[]',
    "provenanceJson" TEXT NOT NULL DEFAULT '{}', "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Lesson_contentSourceId_fkey" FOREIGN KEY ("contentSourceId") REFERENCES "ContentSource" ("id") ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "ContentCitation" (
    "id" TEXT NOT NULL PRIMARY KEY, "contentSourceId" TEXT NOT NULL, "lessonId" TEXT, "exerciseId" TEXT,
    "pageStart" INTEGER, "pageEnd" INTEGER, "locator" TEXT, "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContentCitation_contentSourceId_fkey" FOREIGN KEY ("contentSourceId") REFERENCES "ContentSource" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ContentCitation_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ContentCitation_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
] as const;

async function columns(table: string): Promise<Set<string>> {
  const rows = await prisma.$queryRawUnsafe<Array<{ name: string }>>(`PRAGMA table_info("${table}")`);
  return new Set(rows.map((row) => row.name));
}

async function addColumnIfMissing(column: string, definition: string): Promise<void> {
  if (!(await columns('Exercise')).has(column)) await prisma.$executeRawUnsafe(`ALTER TABLE "Exercise" ADD COLUMN "${column}" ${definition}`);
}

async function addWritingSubmissionRevisionIfMissing(): Promise<void> {
  if (!(await columns('WritingSubmission')).has('revision')) {
    await prisma.$executeRawUnsafe('ALTER TABLE "WritingSubmission" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0');
  }
}

async function main(): Promise<void> {
  for (const sql of tables) await prisma.$executeRawUnsafe(sql);
  for (const [column, definition] of [
    ['externalId', 'TEXT'],
    ['lessonId', 'TEXT REFERENCES Lesson(id) ON DELETE SET NULL ON UPDATE CASCADE'],
    ['contentSourceId', 'TEXT REFERENCES ContentSource(id) ON DELETE SET NULL ON UPDATE CASCADE'],
    ['rubricJson', `TEXT NOT NULL DEFAULT '{}'`],
    ['provenanceJson', `TEXT NOT NULL DEFAULT '{}'`],
  ]) await addColumnIfMissing(column, definition);
  await addWritingSubmissionRevisionIfMissing();
  for (const sql of [
    'CREATE UNIQUE INDEX IF NOT EXISTS "Exercise_externalId_key" ON "Exercise"("externalId")',
    'CREATE INDEX IF NOT EXISTS "Exercise_lessonId_idx" ON "Exercise"("lessonId")',
    'CREATE INDEX IF NOT EXISTS "Exercise_contentSourceId_idx" ON "Exercise"("contentSourceId")',
    'CREATE UNIQUE INDEX IF NOT EXISTS "ContentSource_catalogSourceId_key" ON "ContentSource"("catalogSourceId")',
    'CREATE INDEX IF NOT EXISTS "Lesson_contentSourceId_idx" ON "Lesson"("contentSourceId")',
    'CREATE INDEX IF NOT EXISTS "Lesson_skill_createdAt_idx" ON "Lesson"("skill", "createdAt")',
    'CREATE INDEX IF NOT EXISTS "ContentCitation_contentSourceId_pageStart_idx" ON "ContentCitation"("contentSourceId", "pageStart")',
    'CREATE INDEX IF NOT EXISTS "ContentCitation_lessonId_idx" ON "ContentCitation"("lessonId")',
    'CREATE INDEX IF NOT EXISTS "ContentCitation_exerciseId_idx" ON "ContentCitation"("exerciseId")',
  ]) await prisma.$executeRawUnsafe(sql);
}

void main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Content schema reconciliation failed'}\n`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
