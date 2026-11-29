import { statSync } from 'node:fs';
import type { PrismaClient } from '@prisma/client';

const revisionMigration = '0006_writing_draft_revision';

export async function preflightDatabase(prisma: PrismaClient, databasePath: string): Promise<void> {
  if (!statSync(databasePath, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Database file is missing or not a regular file at ${databasePath}. Create this exact SQLite file, apply the checked-in migrations to it explicitly, then restart.`);
  }

  await prisma.$connect();

  let migrations: { finished_at: Date | string | null; rolled_back_at: Date | string | null }[];
  try {
    migrations = await prisma.$queryRawUnsafe<typeof migrations>(
      'SELECT "finished_at", "rolled_back_at" FROM "_prisma_migrations" WHERE "migration_name" = ?',
      revisionMigration,
    );
  } catch (cause) {
    throw new Error(`Could not read Prisma migration history from ${databasePath}. Verify this SQLite database and apply the checked-in migrations to this exact path explicitly.`, { cause });
  }

  if (!migrations.some((migration) => migration.finished_at !== null && migration.rolled_back_at === null)) {
    throw new Error(`Database schema is incomplete: migration ${revisionMigration} is not recorded as successfully applied. Apply the checked-in migration explicitly to this database, then restart.`);
  }

  const columns = await prisma.$queryRawUnsafe<{ name: string }[]>('PRAGMA table_info("WritingSubmission")');
  if (!columns.some((column) => column.name === 'revision')) {
    throw new Error(`Database schema is inconsistent: ${revisionMigration} is recorded but WritingSubmission.revision is missing. Restore from a verified backup or repair the schema from prisma/migrations/${revisionMigration}/migration.sql before restarting.`);
  }
}
