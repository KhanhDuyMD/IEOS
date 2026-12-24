import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** Create a temporary SQLite database holding the Prisma schema and no rows. */
export function createEmptyTestDatabase(prefix: string): { root: string; datasourceUrl: string } {
  const projectRoot = path.resolve(__dirname, '..');
  const schemaSql = execFileSync(process.execPath, [
    require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', path.join(projectRoot, 'prisma', 'schema.prisma'), '--script',
  ], { cwd: projectRoot, encoding: 'utf8' });
  const root = mkdtempSync(path.join(tmpdir(), prefix));
  const databasePath = path.join(root, 'ielts.db');
  const database = new DatabaseSync(databasePath);
  try {
    database.exec(schemaSql);
  } finally {
    database.close();
  }
  return { root, datasourceUrl: `file:${databasePath.replace(/\\/g, '/')}` };
}
