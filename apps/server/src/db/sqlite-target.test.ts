import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { resolveSqliteTarget } from './sqlite-target';

const schemaPath = path.resolve(__dirname, '../../../../prisma/schema.prisma');

describe('resolveSqliteTarget', () => {
  it('defaults to the checkout independently of cwd without creating directories', () => {
    const target = resolveSqliteTarget({ env: {} });
    expect(target.databaseFilePath).toBe(path.resolve(path.dirname(schemaPath), '../data/ielts.db'));
    expect(resolveSqliteTarget({ env: {}, schemaPath })).toEqual(target);
  });

  it('uses IEOS_ROOT only when DATABASE_URL is absent', () => {
    const root = path.join(os.tmpdir(), 'IEOS target Việt 空');
    expect(resolveSqliteTarget({ env: { IEOS_ROOT: root }, schemaPath }).databaseFilePath)
      .toBe(path.join(root, 'data', 'ielts.db'));
    expect(resolveSqliteTarget({ env: { IEOS_ROOT: root, DATABASE_URL: 'file:../relative 20% Việt.db' }, schemaPath }).databaseFilePath)
      .toBe(path.resolve(path.dirname(schemaPath), '../relative 20% Việt.db'));
  });

  it('retains raw percent escapes, spaces and Unicode for relative and absolute paths', () => {
    for (const name of ['literal%20space.db', 'literal%25.db', 'space Việt 空.db']) {
      const absolute = path.join(os.tmpdir(), name);
      const result = resolveSqliteTarget({ env: { DATABASE_URL: `file:${absolute}` }, schemaPath });
      expect(result.databaseFilePath).toBe(absolute);
      expect(result.databaseUrl).toBe(`file:${absolute.replace(/\\/g, '/')}`);
      expect(resolveSqliteTarget({ env: { DATABASE_URL: `file:${name}` }, schemaPath }).databaseFilePath)
        .toBe(path.join(path.dirname(schemaPath), name));
    }
  });

  it('rejects ambiguous paths inherited from root or schema as well as drive-relative URLs', () => {
    for (const suffix of ['bad?name', 'bad#name', 'bad\0name']) {
      expect(() => resolveSqliteTarget({ env: { IEOS_ROOT: path.join(os.tmpdir(), suffix) } })).toThrow(/SQLite target/);
      expect(() => resolveSqliteTarget({ env: { DATABASE_URL: 'file:relative.db' }, schemaPath: path.join(os.tmpdir(), suffix, 'schema.prisma') })).toThrow(/SQLite target/);
    }
    expect(() => resolveSqliteTarget({ env: { DATABASE_URL: 'file:C:relative.db' } })).toThrow(/drive-relative/);
    expect(() => resolveSqliteTarget({ env: { DATABASE_URL: 'file:C:' } })).toThrow(/drive-relative/);
  });

  it.each(['postgresql://secret@host/db', '', 'file:', 'file://host/db', 'file:///tmp/db', 'file:test.db?mode=memory', 'file:test.db#fragment', 'file:bad\0.db'])('rejects unsupported or ambiguous URL syntax without echoing credentials (%s)', (databaseUrl) => {
    expect(() => resolveSqliteTarget({ env: { DATABASE_URL: databaseUrl } })).toThrow(/DATABASE_URL/);
    try { resolveSqliteTarget({ env: { DATABASE_URL: databaseUrl } }); } catch (error) {
      expect(String(error)).not.toContain('secret');
    }
  });

  it('matches the actual Prisma opened file for raw percent, spaces and Unicode', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ieos-target-'));
    try {
      for (const name of ['literal%20name.db', 'literal%25name.db', 'space Việt 空.db']) {
        const target = resolveSqliteTarget({ env: { DATABASE_URL: `file:${path.join(root, name)}` } });
        const prisma = new PrismaClient({ datasources: { db: { url: target.databaseUrl } } });
        try {
          const databases = await prisma.$queryRawUnsafe<Array<{ name: string; file: string }>>('PRAGMA database_list');
          expect(path.resolve(databases.find((database) => database.name === 'main')!.file)).toBe(target.databaseFilePath);
          expect(fs.existsSync(target.databaseFilePath)).toBe(true);
        } finally { await prisma.$disconnect(); }
      }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
