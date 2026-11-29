import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = process.env.IEOS_E2E_PORT || '3299';

const tempDir = mkdtempSync(path.join(os.tmpdir(), 'ieos-e2e-'));
const tempDb = path.join(tempDir, 'ielts.db');
execFileSync(process.env.IEOS_PYTHON?.trim() || 'python', [path.join(root, 'scripts', 'backup_sqlite.py'), path.join(root, 'data', 'ielts.db'), tempDb], {
  cwd: root,
  stdio: 'inherit',
});

const server = spawn(process.execPath, [path.join(root, 'apps/server/dist/main.js')], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: port,
    IEOS_ROOT: root,
    DATABASE_URL: `file:${tempDb.replaceAll('\\', '/')}`,
  },
});

let cleaned = false;
function cleanup() {
  if (cleaned) return;
  cleaned = true;
  if (!server.killed) {
    server.kill('SIGTERM');
  }
  try {
    rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // Ignore transient Windows file lock during teardown.
  }
}

process.on('SIGINT', () => {
  cleanup();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(0);
});
process.on('exit', cleanup);

server.on('exit', (code) => {
  cleanup();
  process.exit(code ?? 1);
});
