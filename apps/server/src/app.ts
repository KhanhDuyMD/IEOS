import express from 'express';
import pinoHttp from 'pino-http';
import { z } from 'zod';
import { createProvider } from '@ielts/ai-core';
import { profileUpdateSchema, providerConfigSchema, vocabularyInputSchema } from '@ielts/shared';
import { completeWritingSubmission } from './assessment-service';
import { logger } from './logger';
import {
  ensureLocalData,
  getDashboard,
  getErrorPatterns,
  getProgress,
  getProfile,
  getProviderConfig,
  getWritingExercise,
  addVocabulary,
  extractVocabulary,
  getVocabulary,
  reviewErrorPattern,
  reviewVocabulary,
  saveProviderConfig,
  startWritingSession,
  updateProfile,
} from './repositories';
import { ensureStudyPlan, refreshStudyPlan } from './planner-service';
import type { PrismaClient } from '@prisma/client';

const writingSubmissionRequestSchema = z.object({
  response: z.string().trim().min(50).max(20000),
  draftNumber: z.number().int().min(1).max(2).default(1),
});
const errorReviewSchema = z.object({ correct: z.boolean() });
const vocabularyReviewSchema = z.object({ recalled: z.boolean(), used: z.boolean().default(false) });
const vocabularyExtractSchema = z.object({ text: z.string().trim().min(10).max(20000) });

export function createApp(prisma: PrismaClient): express.Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(pinoHttp({ logger }));

  app.get('/api/v1/health', (_req, res) => res.json({ status: 'ok' }));

  app.get('/api/v1/profile', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getProfile(prisma));
  });

  app.patch('/api/v1/profile', async (req, res) => {
    const input = profileUpdateSchema.parse(req.body);
    await ensureLocalData(prisma);
    await updateProfile(prisma, input);
    res.json(await getProfile(prisma));
  });

  app.get('/api/v1/dashboard', async (_req, res) => {
    await ensureLocalData(prisma);
    await ensureStudyPlan(prisma);
    res.json(await getDashboard(prisma));
  });

  app.post('/api/v1/plans/refresh', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await refreshStudyPlan(prisma));
  });

  app.get('/api/v1/practice/writing/exercise', async (_req, res) => {
    await ensureLocalData(prisma);
    const exercise = await getWritingExercise(prisma);
    res.json({ id: exercise.id, title: exercise.title, promptMarkdown: exercise.promptMarkdown, skill: exercise.skill, exerciseType: exercise.exerciseType });
  });

  app.post('/api/v1/practice/writing/sessions', async (_req, res) => {
    await ensureLocalData(prisma);
    const session = await startWritingSession(prisma);
    res.status(201).json(session);
  });

  app.post('/api/v1/practice/writing/sessions/:sessionId/submit', async (req, res) => {
    const input = writingSubmissionRequestSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.status(201).json(await completeWritingSubmission(prisma, req.params.sessionId, input.response, input.draftNumber));
  });

  app.get('/api/v1/errors', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json({ patterns: await getErrorPatterns(prisma) });
  });

  app.post('/api/v1/errors/:id/review', async (req, res) => {
    const input = errorReviewSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await reviewErrorPattern(prisma, req.params.id, input.correct));
  });

  app.get('/api/v1/vocabulary', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json({ items: await getVocabulary(prisma) });
  });

  app.post('/api/v1/vocabulary', async (req, res) => {
    const input = vocabularyInputSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.status(201).json(await addVocabulary(prisma, input));
  });

  app.post('/api/v1/vocabulary/extract', async (req, res) => {
    const input = vocabularyExtractSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.status(201).json({ items: await extractVocabulary(prisma, input.text) });
  });

  app.post('/api/v1/vocabulary/:id/review', async (req, res) => {
    const input = vocabularyReviewSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await reviewVocabulary(prisma, req.params.id, input.recalled, input.used));
  });

  app.get('/api/v1/progress', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getProgress(prisma));
  });

  app.get('/api/v1/settings/provider', async (_req, res) => {
    await ensureLocalData(prisma);
    const provider = await getProviderConfig(prisma);
    res.json({
      provider: provider
        ? { ...provider, apiKey: provider.apiKey ? 'configured' : null, apiKeyConfigured: Boolean(provider.apiKey) }
        : { name: 'Local Mock', providerType: 'MOCK', baseUrl: null, apiKey: null, apiKeyConfigured: false, strongModel: 'mock-ielts-examiner', fastModel: 'mock-ielts-tutor' },
    });
  });

  app.put('/api/v1/settings/provider', async (req, res) => {
    const input = providerConfigSchema.parse(req.body);
    await ensureLocalData(prisma);
    const current = await getProviderConfig(prisma);
    const next = { ...input, apiKey: input.apiKey === 'configured' ? current?.apiKey ?? null : input.apiKey ?? null };
    await saveProviderConfig(prisma, next);
    res.json({ provider: { ...next, apiKey: next.apiKey ? 'configured' : null, apiKeyConfigured: Boolean(next.apiKey) } });
  });

  app.post('/api/v1/settings/provider/test', async (req, res) => {
    const input = providerConfigSchema.parse(req.body);
    await ensureLocalData(prisma);
    const current = await getProviderConfig(prisma);
    const apiKey = input.apiKey === 'configured' ? current?.apiKey ?? null : input.apiKey;
    const provider = createProvider({ providerType: input.providerType, strongModel: input.strongModel, baseUrl: input.baseUrl, apiKey });
    res.json(await provider.testConnection());
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    void next;
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: error.issues[0]?.message ?? 'Invalid request.' } });
    }
    const message = error instanceof Error ? error.message : 'Unexpected server error.';
    logger.error({ error }, 'Request failed');
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message } });
  });

  return app;
}
