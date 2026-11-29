import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { resolveSqliteTarget } from '../apps/server/src/db/sqlite-target';

const root = path.resolve(__dirname, '..');
const schemaPath = path.join(root, 'prisma', 'schema.prisma');
const command = process.argv[2];
const commands = ['generate', 'prepare', 'push', 'migrate', 'seed', 'setup'];
if (!command || !commands.includes(command)) {
  throw new Error(`Expected database command: ${commands.join(', ')}`);
}
const target = resolveSqliteTarget({ schemaPath });
const env = { ...process.env, DATABASE_URL: target.databaseUrl };

function run(moduleId: string, args: string[]): void {
  const result = spawnSync(process.execPath, [require.resolve(moduleId), ...args], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Database subprocess failed (${result.status ?? result.signal})`);
}
function prepare(): void {
  fs.mkdirSync(path.dirname(target.databaseFilePath), { recursive: true });
  fs.closeSync(fs.openSync(target.databaseFilePath, 'a'));
}
function generate(): void {
  // Generation does not prepare, connect to, or otherwise open the database.
  run('prisma/build/index.js', ['generate', '--schema', schemaPath]);
}
function migrate(): void {
  prepare();
  run('prisma/build/index.js', ['migrate', 'deploy', '--schema', schemaPath]);
  run('tsx/cli', [path.join(root, 'scripts', 'reconcile_content_schema.ts')]);
}
function seed(): void {
  run('tsx/cli', [path.join(root, 'prisma', 'seed.ts')]);
}
switch (command) {
  case 'generate': generate(); break;
  case 'prepare': prepare(); break;
  case 'push':
    prepare();
    run('prisma/build/index.js', ['db', 'push', '--schema', schemaPath]);
    break;
  case 'migrate': migrate(); break;
  case 'seed': seed(); break;
  case 'setup': generate(); migrate(); seed(); break;
}
