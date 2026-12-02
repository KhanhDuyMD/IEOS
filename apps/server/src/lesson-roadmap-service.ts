import type { PrismaClient } from '@prisma/client';
import type { LessonDetail, LessonLibrarySummary, LessonRoadmapDetail, LessonRoadmapMetadata, LessonRoadmapSummary, Skill } from '@ielts/shared';
import { z } from 'zod';
import { config } from './config';

export const lessonRoadmapMetadataSchema = z.object({
  courseId: z.literal('ielts-5-to-7'), stage: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  order: z.number().int().min(1).max(18), fromBand: z.number().min(5).max(7), toBand: z.number().min(5).max(7),
  minutes: z.number().int().min(15).max(180), prerequisites: z.array(z.string().min(1)), checkpoint: z.string().min(20),
}).strict().refine((value) => value.toBand > value.fromBand, 'Target band must be greater than entry band.');
export const lessonRoadmapIdSchema = z.string().regex(/^roadmap-s[123]-(listening|reading|writing|speaking|grammar|vocabulary)$/);
export const lessonAnyIdSchema = z.string().trim().min(2).max(160).regex(/^[a-zA-Z0-9._:-]+$/);
export const lessonProgressInputSchema = z.object({ status: z.enum(['IN_PROGRESS', 'COMPLETED']) }).strict();

export class LessonRoadmapError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function json<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}
export function roadmapMetadata(value: string): LessonRoadmapMetadata | null {
  const result = lessonRoadmapMetadataSchema.safeParse(json<{ roadmap?: unknown }>(value, {}).roadmap);
  return result.success ? result.data : null;
}

async function progressByLesson(prisma: PrismaClient): Promise<Map<string, LessonRoadmapSummary['status']>> {
  const sessions = await prisma.studySession.findMany({
    where: { learnerId: config.learnerId, mode: 'LEARN', metadataJson: { contains: '"kind":"lesson-roadmap"' } },
    select: { status: true, metadataJson: true },
  });
  return new Map(sessions.flatMap((session) => {
    const metadata = json<{ kind?: string; lessonId?: string }>(session.metadataJson, {});
    return metadata.kind === 'lesson-roadmap' && metadata.lessonId
      ? [[metadata.lessonId, session.status === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS'] as const] : [];
  }));
}

export async function listRoadmapLessons(prisma: PrismaClient): Promise<LessonRoadmapSummary[]> {
  const [lessons, progress] = await Promise.all([
    prisma.lesson.findMany({ where: { lessonType: 'ROADMAP' }, include: { _count: { select: { exercises: true } } } }),
    progressByLesson(prisma),
  ]);
  return lessons.flatMap((lesson) => {
    const roadmap = roadmapMetadata(lesson.provenanceJson);
    return roadmap && lesson.skill ? [{ id: lesson.id, title: lesson.title, skill: lesson.skill as Skill,
      objectives: json<string[]>(lesson.objectivesJson, []), roadmap, exerciseCount: lesson._count.exercises,
      status: progress.get(lesson.id) ?? 'NOT_STARTED' }] : [];
  }).sort((left, right) => left.roadmap.order - right.roadmap.order);
}

export async function getRoadmapLesson(prisma: PrismaClient, id: string): Promise<LessonRoadmapDetail> {
  const lesson = await prisma.lesson.findFirst({ where: { id, lessonType: 'ROADMAP' }, include: {
    exercises: { orderBy: { externalId: 'asc' } }, citations: { include: { contentSource: true } },
  } });
  const roadmap = lesson && roadmapMetadata(lesson.provenanceJson);
  if (!lesson || !roadmap || !lesson.skill) throw new LessonRoadmapError(404, 'Không tìm thấy bài Lesson trong lộ trình.');
  const progress = await progressByLesson(prisma);
  return { id: lesson.id, title: lesson.title, skill: lesson.skill as Skill, objectives: json<string[]>(lesson.objectivesJson, []), roadmap,
    exerciseCount: lesson.exercises.length, status: progress.get(id) ?? 'NOT_STARTED', bodyMarkdown: lesson.bodyMarkdown,
    references: lesson.citations.map((citation) => ({ sourceId: citation.contentSource.catalogSourceId, title: citation.contentSource.title,
      sha256: citation.contentSource.sha256, locator: citation.locator ?? '' })),
    exercises: lesson.exercises.map((exercise) => ({ id: exercise.id, type: exercise.exerciseType, prompt: exercise.promptMarkdown,
      options: json<{ options?: string[] }>(exercise.payloadJson, {}).options ?? [] })),
  };
}

function lessonSummaryFromBody(bodyMarkdown: string): { summary: string; readingMinutes: number } {
  const lines = bodyMarkdown.replaceAll('\r\n', '\n').split('\n').map((line) => line.trim());
  const firstParagraph = lines.find((line) => line.length > 20 && !line.startsWith('#') && !line.startsWith('-') && !line.startsWith('|')) ?? '';
  const words = bodyMarkdown.trim().split(/\s+/).filter(Boolean).length;
  return {
    summary: firstParagraph.length > 180 ? `${firstParagraph.slice(0, 177).trim()}...` : firstParagraph,
    readingMinutes: Math.max(5, Math.min(45, Math.round(words / 60) * 5 || 10)),
  };
}

export async function listLibraryLessons(prisma: PrismaClient): Promise<LessonLibrarySummary[]> {
  const [lessons, progress] = await Promise.all([
    prisma.lesson.findMany({
      where: { lessonType: 'DERIVED' },
      include: { _count: { select: { exercises: true } }, contentSource: { select: { title: true } } },
      orderBy: [{ skill: 'asc' }, { title: 'asc' }],
    }),
    progressByLesson(prisma),
  ]);
  return lessons.flatMap((lesson) => {
    if (!lesson.skill) return [];
    const { summary, readingMinutes } = lessonSummaryFromBody(lesson.bodyMarkdown);
    return [{
      id: lesson.id,
      title: lesson.title,
      skill: lesson.skill as Skill,
      lessonType: 'DERIVED' as const,
      objectives: json<string[]>(lesson.objectivesJson, []),
      summary,
      sourceTitle: lesson.contentSource?.title ?? 'Tài liệu IELTS nội bộ',
      readingMinutes,
      exerciseCount: lesson._count.exercises,
      status: progress.get(lesson.id) ?? 'NOT_STARTED',
    }];
  });
}

export async function getAnyLesson(prisma: PrismaClient, id: string): Promise<LessonDetail> {
  const lesson = await prisma.lesson.findFirst({
    where: { id, lessonType: { in: ['ROADMAP', 'DERIVED'] } },
    include: {
      exercises: { orderBy: { externalId: 'asc' } },
      citations: { include: { contentSource: true } },
      contentSource: { select: { title: true } },
    },
  });
  if (!lesson || !lesson.skill) throw new LessonRoadmapError(404, 'Không tìm thấy bài Lesson.');
  const roadmap = lesson.lessonType === 'ROADMAP' ? roadmapMetadata(lesson.provenanceJson) : null;
  if (lesson.lessonType === 'ROADMAP' && !roadmap) throw new LessonRoadmapError(404, 'Không tìm thấy bài Lesson trong lộ trình.');
  const progress = await progressByLesson(prisma);
  return {
    id: lesson.id,
    title: lesson.title,
    skill: lesson.skill as Skill,
    lessonType: lesson.lessonType === 'ROADMAP' ? 'ROADMAP' : 'DERIVED',
    objectives: json<string[]>(lesson.objectivesJson, []),
    roadmap,
    sourceTitle: lesson.contentSource?.title ?? undefined,
    exerciseCount: lesson.exercises.length,
    status: progress.get(id) ?? 'NOT_STARTED',
    bodyMarkdown: lesson.bodyMarkdown,
    references: lesson.citations.map((citation) => ({
      sourceId: citation.contentSource.catalogSourceId,
      title: citation.contentSource.title,
      sha256: citation.contentSource.sha256,
      locator: citation.locator ?? '',
    })),
    exercises: lesson.exercises.map((exercise) => ({
      id: exercise.id,
      type: exercise.exerciseType,
      prompt: exercise.promptMarkdown,
      options: json<{ options?: string[] }>(exercise.payloadJson, {}).options ?? [],
    })),
  };
}

export async function saveLessonProgress(prisma: PrismaClient, id: string, status: 'IN_PROGRESS' | 'COMPLETED') {
  const lesson = await prisma.lesson.findFirst({ where: { id, lessonType: { in: ['ROADMAP', 'DERIVED'] } } });
  if (!lesson || !lesson.skill || (lesson.lessonType === 'ROADMAP' && !roadmapMetadata(lesson.provenanceJson))) {
    throw new LessonRoadmapError(404, 'Không tìm thấy bài Lesson.');
  }
  const now = new Date();
  const data = { status: status === 'COMPLETED' ? 'COMPLETED' as const : 'ACTIVE' as const,
    completedAt: status === 'COMPLETED' ? now : null, metadataJson: JSON.stringify({ kind: 'lesson-roadmap', lessonId: id, selfReported: true }) };
  const session = await prisma.studySession.upsert({
    where: { id: `lesson-roadmap-${config.learnerId}-${id}` },
    update: status === 'COMPLETED' ? data : {},
    create: { id: `lesson-roadmap-${config.learnerId}-${id}`, learnerId: config.learnerId, skill: lesson.skill,
      mode: 'LEARN', goal: lesson.title, startedAt: now, ...data },
  });
  return { lessonId: id, status: session.status === 'COMPLETED' ? 'COMPLETED' as const : 'IN_PROGRESS' as const };
}
