import { PrismaClient } from '@prisma/client';
import path from 'node:path';

const root = process.env.IEOS_ROOT
  ? path.resolve(process.env.IEOS_ROOT)
  : path.resolve(__dirname, '../../../../');
const databasePath = path.join(root, 'data', 'ielts.db').replace(/\\/g, '/');
const databaseUrl = process.env.DATABASE_URL ?? `file:${databasePath}`;

export const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
