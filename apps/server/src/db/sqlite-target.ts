import path from 'node:path';

/** Prisma SQLite URLs are raw file paths, not percent-decoded WHATWG URLs. */
export function resolveSqliteTarget(options: {
  env?: NodeJS.ProcessEnv;
  schemaPath?: string;
} = {}): { databaseFilePath: string; databaseUrl: string } {
  const env = options.env ?? process.env;
  const schemaPath = path.resolve(options.schemaPath ?? path.resolve(__dirname, '../../../../prisma/schema.prisma'));
  let databaseFilePath: string;
  if (env.DATABASE_URL !== undefined) {
    if (!env.DATABASE_URL.startsWith('file:') || env.DATABASE_URL.length === 5) {
      throw new Error('DATABASE_URL must be a non-empty Prisma SQLite file: path');
    }
    const rawPath = env.DATABASE_URL.slice(5);
    if (rawPath.includes('?') || rawPath.includes('#')) {
      throw new Error('DATABASE_URL query and fragment syntax is not supported; use an unambiguous SQLite path');
    }
    // Authority URLs are ambiguous with Prisma's raw path syntax. Fail closed.
    if (rawPath.startsWith('//') || rawPath.startsWith('\\\\') || rawPath.includes('\0')) {
      throw new Error('DATABASE_URL must use a local raw file: path, not a file:// URL');
    }
    if (/^[a-z]:[^\\/]/i.test(rawPath) || /^[a-z]:$/i.test(rawPath)) {
      throw new Error('DATABASE_URL must not use a drive-relative path');
    }
    databaseFilePath = path.resolve(path.dirname(schemaPath), rawPath);
  } else {
    const root = env.IEOS_ROOT ? path.resolve(env.IEOS_ROOT) : path.resolve(path.dirname(schemaPath), '..');
    databaseFilePath = path.join(root, 'data', 'ielts.db');
  }
  if (/[?#\0]/.test(databaseFilePath) || databaseFilePath.startsWith('\\\\') || databaseFilePath.startsWith('//')) {
    throw new Error('SQLite target must be an unambiguous local path without query or fragment syntax');
  }
  return { databaseFilePath, databaseUrl: `file:${databaseFilePath.replace(/\\/g, '/')}` };
}
