import { PrismaClient } from '@prisma/client';
import { resolveSqliteTarget } from './sqlite-target';

const target = resolveSqliteTarget();
export const databaseFilePath = target.databaseFilePath;
const databaseUrl = target.databaseUrl;

export const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
