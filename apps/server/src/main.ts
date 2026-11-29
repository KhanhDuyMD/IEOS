import express from 'express';
import { createServer as createHttpsServer } from 'node:https';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { createApp } from './app';
import { config } from './config';
import { databaseFilePath, prisma } from './db/client';
import { ensureLocalData, recoverExpiredWritingAssessments } from './repositories';
import { preflightDatabase } from './schema-preflight';
import { resumeDiagnosticStudyPlanJobs } from './tutor-service';

type CatalogFile = {
  sourceId: string;
  rootId: string;
  relativePath: string;
  absolutePath: string;
  kind: string;
  extension?: string;
  bytes?: number;
};

type SourceCatalog = {
  roots: Record<string, string>;
  files: CatalogFile[];
};

const approvedLocalRootIds = new Set(['ielts', 'edmicro', 'ieos-data-audio']);
const localContentQuerySchema = z.object({
  ref: z.string().trim().min(1).max(1000).optional(),
  sourceId: z.string().trim().min(1).max(120).optional(),
}).strict().refine((value) => Boolean(value.ref) !== Boolean(value.sourceId), 'Provide exactly one local content reference.');

const sourceIdSchema = z.string().trim().min(1).max(120);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseCatalog(value: unknown): SourceCatalog | null {
  if (!isRecord(value) || !isRecord(value.roots) || !Array.isArray(value.files)) return null;
  const roots = Object.fromEntries(Object.entries(value.roots).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim().length > 0));
  const files = value.files.flatMap((item): CatalogFile[] => {
    if (!isRecord(item) || typeof item.sourceId !== 'string' || typeof item.rootId !== 'string' || typeof item.relativePath !== 'string' || typeof item.absolutePath !== 'string' || typeof item.kind !== 'string') return [];
    const bytes = item.bytes;
    if (bytes !== undefined && (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 0)) return [];
    return [{ sourceId: item.sourceId, rootId: item.rootId, relativePath: item.relativePath, absolutePath: item.absolutePath, kind: item.kind, extension: typeof item.extension === 'string' ? item.extension : undefined, bytes }];
  });
  return { roots, files };
}

function loadCatalog(catalogPath: string): SourceCatalog | null {
  try {
    return parseCatalog(JSON.parse(readFileSync(catalogPath, 'utf8')) as unknown);
  } catch {
    return null;
  }
}

function samePath(left: string, right: string): boolean {
  return path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function resolveCatalogFile(catalog: SourceCatalog, entry: CatalogFile): string | null {
  if (!approvedLocalRootIds.has(entry.rootId)) return null;
  const rootValue = catalog.roots[entry.rootId];
  if (!rootValue) return null;
  const root = path.resolve(rootValue);
  const declared = path.resolve(entry.absolutePath);
  const expected = path.resolve(root, entry.relativePath);
  if (!samePath(declared, expected) || !isInside(root, declared)) return null;
  try {
    const rootReal = realpathSync(root);
    const fileReal = realpathSync(declared);
    const stats = statSync(fileReal);
    if (!stats.isFile() || !isInside(rootReal, fileReal)) return null;
    if (entry.bytes !== undefined && stats.size !== entry.bytes) return null;
    return fileReal;
  } catch {
    return null;
  }
}

function normalizeRelativeRef(value: string): string | null {
  const normalized = value.trim().replaceAll('\\', '/');
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)) return null;
  const segments = normalized.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.')) return null;
  return normalized;
}

function contentTypeFor(entry: CatalogFile): string {
  if (entry.kind.toLowerCase() === 'pdf') return 'application/pdf';
  const extension = (entry.extension || path.extname(entry.relativePath)).toLowerCase();
  return {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.oga': 'audio/ogg',
    '.opus': 'audio/opus',
    '.webm': 'audio/webm',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.flac': 'audio/flac',
  }[extension] ?? 'application/octet-stream';
}

function statusCode(error: unknown): number | null {
  if (!isRecord(error)) return null;
  const value = error.statusCode ?? error.status;
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

function catalogIndexes(catalog: SourceCatalog): { byId: Map<string, CatalogFile>; byRef: Map<string, CatalogFile> } {
  const byId = new Map<string, CatalogFile>();
  const byRef = new Map<string, CatalogFile>();
  const duplicateIds = new Set<string>();
  const duplicateRefs = new Set<string>();
  for (const entry of catalog.files) {
    if (duplicateIds.has(entry.sourceId)) continue;
    if (byId.has(entry.sourceId)) {
      byId.delete(entry.sourceId);
      duplicateIds.add(entry.sourceId);
    } else {
      byId.set(entry.sourceId, entry);
    }
    const ref = entry.relativePath.replaceAll('\\', '/');
    if (duplicateRefs.has(ref)) continue;
    if (byRef.has(ref)) {
      byRef.delete(ref);
      duplicateRefs.add(ref);
    } else {
      byRef.set(ref, entry);
    }
  }
  return { byId, byRef };
}

function sendLocalContent(res: express.Response, catalog: SourceCatalog | null, indexes: { byId: Map<string, CatalogFile>; byRef: Map<string, CatalogFile> }, key: string): void {
  if (!catalog) {
    res.status(503).json({ error: { code: 'LOCAL_CATALOG_UNAVAILABLE', message: 'Local content catalog is unavailable.' } });
    return;
  }
  const relativeRef = normalizeRelativeRef(key);
  const entry = indexes.byId.get(key) ?? (relativeRef ? indexes.byRef.get(relativeRef) : undefined);
  if (!entry || !['audio', 'pdf'].includes(entry.kind.toLowerCase())) {
    res.status(404).json({ error: { code: 'LOCAL_CONTENT_NOT_FOUND', message: 'Local content was not found.' } });
    return;
  }
  const filePath = resolveCatalogFile(catalog, entry);
  if (!filePath) {
    res.status(404).json({ error: { code: 'LOCAL_CONTENT_NOT_FOUND', message: 'Local content was not found.' } });
    return;
  }
  res.sendFile(filePath, {
    acceptRanges: true,
    cacheControl: false,
    dotfiles: 'deny',
    headers: { 'Content-Type': contentTypeFor(entry), 'X-Content-Type-Options': 'nosniff' },
  }, (error: unknown) => {
    if (!error || res.headersSent) return;
    const code = statusCode(error);
    if (code === 416) {
      res.status(416).end();
      return;
    }
    res.status(code === 404 ? 404 : 500).json({ error: { code: code === 404 ? 'LOCAL_CONTENT_NOT_FOUND' : 'LOCAL_CONTENT_READ_FAILED', message: code === 404 ? 'Local content was not found.' : 'Local content could not be read.' } });
  });
}

export function attachLocalContentRoutes(app: express.Express, catalogPath: string): void {
  const catalog = loadCatalog(catalogPath);
  const indexes = catalog ? catalogIndexes(catalog) : { byId: new Map<string, CatalogFile>(), byRef: new Map<string, CatalogFile>() };
  const handler = (req: express.Request, res: express.Response): void => {
    const parsed = localContentQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'INVALID_LOCAL_CONTENT_REQUEST', message: parsed.error.issues[0]?.message ?? 'Invalid local content request.' } });
      return;
    }
    sendLocalContent(res, catalog, indexes, parsed.data.ref ?? parsed.data.sourceId!);
  };
  const sourceHandler = (req: express.Request, res: express.Response): void => {
    const parsed = sourceIdSchema.safeParse(req.params.sourceId);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'INVALID_LOCAL_CONTENT_REQUEST', message: 'Invalid local content source ID.' } });
      return;
    }
    sendLocalContent(res, catalog, indexes, parsed.data);
  };
  app.get('/api/v1/local-content/:sourceId', sourceHandler);
  app.get('/api/v1/local-content', handler);
}

function isApiOrAssetPath(requestPath: string): boolean {
  const normalized = requestPath.replaceAll('\\', '/');
  return normalized === '/api' || normalized.startsWith('/api/') || ['/assets', '/content', '/data', '/media'].some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)) || path.posix.extname(normalized) !== '';
}

export function attachWebRoutes(app: express.Express, webRoot: string): void {
  if (!existsSync(webRoot)) return;
  app.use('/assets', express.static(path.join(webRoot, 'assets'), { fallthrough: true, immutable: true, maxAge: '1y' }));
  app.use(express.static(webRoot, { fallthrough: true, index: false, redirect: false }));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !isApiOrAssetPath(req.path) && req.accepts('html')) {
      res.sendFile(path.join(webRoot, 'index.html'));
      return;
    }
    next();
  });
}

export async function main(): Promise<void> {
  await preflightDatabase(prisma, databaseFilePath);
  await ensureLocalData(prisma);
  await recoverExpiredWritingAssessments(prisma);
  await resumeDiagnosticStudyPlanJobs(prisma);
  const app = createApp(prisma);
  const root = process.env.IEOS_ROOT ? path.resolve(process.env.IEOS_ROOT) : path.resolve(__dirname, '../../../');
  attachLocalContentRoutes(app, path.join(root, 'content', 'source_catalog.json'));
  const webRoot = path.resolve(__dirname, '../../web/dist');
  attachWebRoutes(app, webRoot);
  const tlsEnabled = Boolean(config.tlsKeyPath && config.tlsCertPath);
  const server = tlsEnabled
    ? createHttpsServer({ key: readFileSync(config.tlsKeyPath!), cert: readFileSync(config.tlsCertPath!) }, app).listen(config.port, config.host, () => {
      console.log(`IELTS server listening at https://${config.host}:${config.port}`);
    })
    : app.listen(config.port, config.host, () => {
      console.log(`IELTS server listening at http://${config.host}:${config.port}`);
    });
  const shutdown = async (): Promise<void> => {
    server.close();
    await prisma.$disconnect();
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

if (require.main === module) {
  main().catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exitCode = 1;
  });
}
