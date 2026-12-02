import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { setImmediate } from 'node:timers/promises';
import { afterEach, describe, expect, it } from 'vitest';

const projectRoot = path.resolve(__dirname, '..');
const roots: string[] = [];
const tsxLoader = pathToFileURL(require.resolve('tsx')).href;
type TargetCase = 'default' | 'root' | 'absolute' | 'relative' | 'both-absolute' | 'both-relative';

function writeJson(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
}

function fixture(kind: TargetCase) {
  const directory = mkdtempSync(path.join(tmpdir(), 'ieos-target Đường dẫn '));
  roots.push(directory);
  const root = path.join(directory, 'repository with spaces');
  const foreignCwd = path.join(directory, 'unrelated cwd Việt');
  mkdirSync(root, { recursive: true });
  mkdirSync(foreignCwd);
  for (const entry of [
    'prisma/schema.prisma', 'prisma/migrations', 'prisma/seed.ts',
    'apps/server/src/db/client.ts', 'apps/server/src/db/sqlite-target.ts',
    'apps/server/src/schema-preflight.ts', 'scripts/database.ts',
    'scripts/reconcile_content_schema.ts', 'scripts/import_derived_content.ts',
    'scripts/derived-content-policy.ts', 'scripts/python.ts', 'scripts/index_content.ts',
    'scripts/validate_derived_content.py', 'content/schema/derived-lesson.schema.json',
  ]) {
    const destination = path.join(root, entry);
    mkdirSync(path.dirname(destination), { recursive: true });
    cpSync(path.join(projectRoot, entry), destination, { recursive: true });
    if (['prisma/seed.ts', 'scripts/reconcile_content_schema.ts', 'scripts/import_derived_content.ts', 'scripts/index_content.ts'].includes(entry)) {
      // Instrument only disposable source copies: observe each stage's OWN client,
      // rather than inferring its connection from an independent read-only open.
      const source = readFileSync(destination, 'utf8');
      const probe = `
const originalDisconnect = prisma.$disconnect.bind(prisma);
prisma.$disconnect = async () => {
  try {
    const databases = await prisma.$queryRawUnsafe('PRAGMA database_list');
    require('node:fs').appendFileSync(process.env.IEOS_TEST_DATABASE_PROBES!, JSON.stringify({ stage: ${JSON.stringify(entry)}, databases }, (_key, value) => typeof value === 'bigint' ? value.toString() : value) + '\\n');
  } finally { await originalDisconnect(); }
};
`;
      const instrumented = source.replace('async function ', `${probe}\nasync function `);
      if (instrumented === source) throw new Error(`Could not instrument isolated stage ${entry}`);
      writeFileSync(destination, instrumented);
    }
  }
  // Generation is redirected into the copied fixture, never shared node_modules.
  const schemaPath = path.join(root, 'prisma/schema.prisma');
  const schema = readFileSync(schemaPath, 'utf8');
  const isolatedGenerator = schema.replace('provider = "prisma-client-js"', 'provider = "prisma-client-js"\n  output = "./generated-client"');
  if (isolatedGenerator === schema) throw new Error('Could not isolate Prisma generator output');
  writeFileSync(schemaPath, isolatedGenerator);
  symlinkSync(path.join(projectRoot, 'node_modules'), path.join(root, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  writeJson(path.join(root, 'package.json'), { name: 'isolated-database-target-fixture', private: true });
  const alternateRoot = path.join(directory, 'IEOS override 日本語');
  const urlTarget = path.join(directory, 'URL override tiếng Việt', 'chosen.sqlite');
  mkdirSync(path.dirname(urlTarget), { recursive: true });
  const probePath = path.join(directory, 'stage-probes.jsonl');
  const env: NodeJS.ProcessEnv = { ...process.env, PRISMA_GENERATE_SKIP_AUTOINSTALL: 'true', IEOS_TEST_DATABASE_PROBES: probePath };
  delete env.IEOS_ROOT;
  delete env.DATABASE_URL;
  const hasRoot = kind === 'root' || kind.startsWith('both-');
  if (hasRoot) env.IEOS_ROOT = alternateRoot;
  if (kind === 'absolute' || kind === 'both-absolute') env.DATABASE_URL = `file:${urlTarget.replaceAll('\\', '/')}`;
  if (kind === 'relative' || kind === 'both-relative') env.DATABASE_URL = `file:${path.relative(path.join(root, 'prisma'), urlTarget).replaceAll('\\', '/')}`;
  const target = kind === 'default' ? path.join(root, 'data/ielts.db')
    : kind === 'root' ? path.join(alternateRoot, 'data/ielts.db') : urlTarget;
  const sentinel = hasRoot && kind !== 'root' ? path.join(alternateRoot, 'data/ielts.db') : path.join(directory, 'sentinel.sqlite');
  mkdirSync(path.dirname(sentinel), { recursive: true });
  const database = new DatabaseSync(sentinel);
  database.exec("CREATE TABLE sentinel(value TEXT NOT NULL); INSERT INTO sentinel VALUES ('must remain unchanged');");
  database.close();
  const sentinelHash = createHash('sha256').update(readFileSync(sentinel)).digest('hex');
  function assertSentinel(): void {
    expect(createHash('sha256').update(readFileSync(sentinel)).digest('hex')).toBe(sentinelHash);
    for (const suffix of ['-wal', '-shm', '-journal']) expect(existsSync(`${sentinel}${suffix}`)).toBe(false);
  }
  async function run(script: string, args: string[] = [], cwd = foreignCwd): Promise<string> {
    await setImmediate();
    const result = spawnSync(process.execPath, ['--import', tsxLoader, path.join(root, script), ...args], {
      cwd, env, encoding: 'utf8', timeout: 120_000,
    });
    assertSentinel();
    expect(result.error, `${script}: ${result.stderr}`).toBeUndefined();
    expect(result.status, `${script}: ${result.stdout}\n${result.stderr}`).toBe(0);
    const probes = existsSync(probePath)
      ? readFileSync(probePath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line) as { stage: string; databases: Array<{ name: string; file: string }> })
      : [];
    for (const probe of probes) {
      expect(path.resolve(probe.databases.find((row) => row.name === 'main')!.file), probe.stage).toBe(path.resolve(target));
    }
    const expectedStages = script === 'scripts/database.ts'
      ? args[0] === 'setup' ? ['scripts/reconcile_content_schema.ts', 'prisma/seed.ts']
        : args[0] === 'migrate' ? ['scripts/reconcile_content_schema.ts']
          : args[0] === 'seed' ? ['prisma/seed.ts'] : []
      : script === 'runtime-probe.ts' ? [] : [script];
    for (const stage of expectedStages) expect(probes.some((probe) => probe.stage === stage), `Missing connected PRAGMA for ${stage}`).toBe(true);
    return result.stdout;
  }
  function inspect<T>(check: (database: DatabaseSync) => T): T {
    expect(existsSync(target)).toBe(true);
    const database = new DatabaseSync(target, { readOnly: true });
    try {
      const main = database.prepare('PRAGMA database_list').all().find((row) => row.name === 'main');
      expect(path.resolve(String(main?.file))).toBe(path.resolve(target));
      return check(database);
    } finally {
      database.close();
      assertSentinel();
    }
  }
  return { root, foreignCwd, env, target, run, inspect, assertSentinel };
}

function addContentFixture(root: string): void {
  writeJson(path.join(root, 'content/source_catalog.json'), { files: [{
    sourceId: 'target-fixture-source', fileName: 'Target fixture', kind: 'WEB', relativePath: 'fixture',
    rightsStatus: 'USER_OWNED', storagePolicy: 'DERIVED_ONLY',
  }] });
  writeJson(path.join(root, 'content/open_source_catalog.json'), { sources: [] });
  writeJson(path.join(root, 'content/rights_override.json'), { rightsStatus: 'LICENSED', storagePolicy: 'FULL_TEXT_ALLOWED', basis: 'Isolated test fixture' });
  writeJson(path.join(root, 'data/content/fulltext/manifest.json'), { files: [] });
  writeJson(path.join(root, 'content/derived/target-fixture.json'), {
    schemaVersion: 'derived-lesson-v1', id: 'target-fixture-lesson', title: 'Target fixture lesson', level: 'B1',
    skills: ['READING'], objectives: ['Verify isolated target'], concepts: [{ name: 'Target', explanation: 'Unique target fixture text.' }],
    steps: [{ type: 'teach', instruction: 'Read the fixture.' }], exercises: [],
    provenance: { sourceIds: ['target-fixture-source'], locators: ['page 1'], rightsStatus: 'USER_OWNED', storagePolicy: 'DERIVED_ONLY', method: 'manual', extractorVersion: 'test-v1' },
  });
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    try {
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Ignore transient Windows file lock during teardown.
    }
  }
});

describe('database stage target agreement on disposable SQLite databases', () => {
  it('actual generate creates no database and repeated setup preserves learner data', async () => {
    const f = fixture('both-relative');
    const generatedClientDirectory = path.dirname(require.resolve('.prisma/client/default', { paths: [path.dirname(require.resolve('@prisma/client'))] }));
    const sharedFiles = [
      require.resolve('@prisma/client'),
      ...['default.js', 'index.js', 'schema.prisma', 'package.json'].map((name) => path.join(generatedClientDirectory, name)),
      path.join(projectRoot, 'package.json'),
    ];
    const fingerprints = sharedFiles.map((file) => createHash('sha256').update(readFileSync(file)).digest('hex'));
    await f.run('scripts/database.ts', ['generate']);
    expect(existsSync(f.target)).toBe(false);
    expect(existsSync(path.join(f.root, 'prisma/generated-client/index.js'))).toBe(true);
    await f.run('scripts/database.ts', ['setup']);
    const writer = new DatabaseSync(f.target);
    try {
      writer.prepare('UPDATE LearnerProfile SET displayName = ? WHERE id = ?').run('Setup preserved 日本語', 'local-learner');
      writer.exec("CREATE TABLE setup_draft(value TEXT); INSERT INTO setup_draft VALUES ('exact setup draft');");
    } finally { writer.close(); }
    const migrations = f.inspect((db) => db.prepare('SELECT migration_name FROM _prisma_migrations ORDER BY migration_name').all());
    await f.run('scripts/database.ts', ['setup'], f.root);
    f.inspect((db) => {
      expect(db.prepare('SELECT displayName FROM LearnerProfile WHERE id = ?').get('local-learner')?.displayName).toBe('Setup preserved 日本語');
      expect(db.prepare('SELECT value FROM setup_draft').get()?.value).toBe('exact setup draft');
      expect(db.prepare('SELECT migration_name FROM _prisma_migrations ORDER BY migration_name').all()).toEqual(migrations);
    });
    expect(sharedFiles.map((file) => createHash('sha256').update(readFileSync(file)).digest('hex'))).toEqual(fingerprints);
  }, 180_000);

  it.each(['default', 'root', 'absolute', 'relative', 'both-absolute', 'both-relative'] as const)(
    '%s: prepare, migrate/reconcile, seed, import, index and runtime agree across cwd changes',
    async (kind) => {
      const f = fixture(kind);
      await f.run('scripts/database.ts', ['prepare']);
      f.inspect(() => undefined);
      await f.run('scripts/database.ts', ['migrate']);
      const migrations = f.inspect((db) => db.prepare('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name').all());
      expect(migrations.some((row) => row.migration_name === '0006_writing_draft_revision')).toBe(true);
      await f.run('scripts/database.ts', ['seed']);
      f.inspect((db) => expect(db.prepare('SELECT id FROM LearnerProfile WHERE id = ?').get('local-learner')).toBeDefined());
      const writer = new DatabaseSync(f.target);
      try {
        writer.exec("CREATE TABLE learner_sentinel(value TEXT); INSERT INTO learner_sentinel VALUES ('exact learner draft Đường dẫn');");
        writer.prepare('UPDATE LearnerProfile SET displayName = ? WHERE id = ?').run('Preserve learner 日本語', 'local-learner');
      } finally { writer.close(); }
      // Repeat setup's DB-writing stages from another cwd; do not regenerate the
      // shared generated client through the read-only dependency junction.
      for (const command of ['prepare', 'migrate', 'seed']) await f.run('scripts/database.ts', [command], f.root);
      f.inspect((db) => {
        expect(db.prepare('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name').all()).toEqual(migrations);
        expect(db.prepare('SELECT value FROM learner_sentinel').get()?.value).toBe('exact learner draft Đường dẫn');
        expect(db.prepare('SELECT displayName FROM LearnerProfile WHERE id = ?').get('local-learner')?.displayName).toBe('Preserve learner 日本語');
      });
      addContentFixture(f.root);
      await f.run('scripts/import_derived_content.ts', ['target-fixture.json']);
      f.inspect((db) => expect(db.prepare('SELECT id FROM Lesson WHERE id = ?').get('target-fixture-lesson')).toBeDefined());
      await f.run('scripts/index_content.ts', ['--replace']);
      f.inspect((db) => expect(Number(db.prepare('SELECT COUNT(*) AS count FROM ContentChunk WHERE origin_id = ?').get('target-fixture-lesson')?.count)).toBeGreaterThan(0));
      writeFileSync(path.join(f.root, 'runtime-probe.ts'), `
import { prisma, databaseFilePath } from './apps/server/src/db/client';
import { preflightDatabase } from './apps/server/src/schema-preflight';
async function main() {
  await preflightDatabase(prisma, databaseFilePath);
  console.log(JSON.stringify({ databaseFilePath, databases: await prisma.$queryRawUnsafe('PRAGMA database_list') }, (_key, value) => typeof value === 'bigint' ? value.toString() : value));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
`);
      const runtime = JSON.parse((await f.run('runtime-probe.ts')).trim()) as { databaseFilePath: string; databases: Array<{ name: string; file: string }> };
      expect(path.resolve(runtime.databaseFilePath)).toBe(path.resolve(f.target));
      expect(path.resolve(runtime.databases.find((row) => row.name === 'main')!.file)).toBe(path.resolve(f.target));
      f.assertSentinel();
      expect(existsSync(path.join(f.foreignCwd, 'data/ielts.db'))).toBe(false);
      if (kind !== 'default') expect(existsSync(path.join(f.root, 'data/ielts.db'))).toBe(false);
    }, 180_000,
  );
});
