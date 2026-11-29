import type { PrismaClient, Skill as PrismaSkill } from '@prisma/client';
import type { Skill } from '@ielts/shared';
import { config } from './config';

function parseJson<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

function words(value: string | null): number {
  return value?.trim() ? value.trim().split(/\s+/).length : 0;
}

function evidenceSnapshot(transcript: string | null, durationMs: number | null, metadataJson: string) {
  const metadata = parseJson<{ originalTranscript?: string; editedTranscript?: string }>(metadataJson, {});
  const text = metadata.editedTranscript ?? transcript ?? null;
  const wordCount = words(text);
  return {
    transcript: text,
    originalTranscript: metadata.originalTranscript ?? transcript,
    editedTranscript: metadata.editedTranscript ?? null,
    wordCount,
    durationMs,
    wordsPerMinute: durationMs && durationMs > 0 ? Math.round(wordCount / (durationMs / 60000)) : null,
    pronunciation: null,
    assessmentStatus: 'UNGRADED' as const,
  };
}

export async function getTutorJobCenter(prisma: PrismaClient, diagnosticId: string) {
  const job = await prisma.studyPlan.findFirst({ where: { learnerId: config.learnerId, diagnosticId }, orderBy: { createdAt: 'desc' } });
  if (!job) return null;
  const run = await prisma.agentRun.findFirst({
    where: { learnerId: config.learnerId, agentRole: 'Tutor Planner', inputSummary: { contains: diagnosticId } },
    orderBy: { createdAt: 'desc' },
    select: { provider: true, model: true, status: true, latencyMs: true, errorMessage: true, createdAt: true },
  });
  return {
    id: job.id,
    diagnosticId,
    status: job.jobStatus ?? 'FAILED',
    attempts: job.jobAttempts,
    canRerun: job.status === 'ACTIVE' && job.jobStatus === 'FAILED' && job.allocationJson === '[]',
    fallbackReason: job.fallbackReason,
    updatedAt: job.jobUpdatedAt?.toISOString() ?? null,
    provider: run?.provider ?? null,
    model: run?.model ?? null,
    runStatus: run?.status ?? null,
    latencyMs: run?.latencyMs ?? null,
    runError: run?.errorMessage ?? null,
  };
}

export async function getDueQueue(prisma: PrismaClient) {
  const [plan, errors, vocabulary] = await Promise.all([
    prisma.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' } }),
    prisma.errorPattern.findMany({ where: { learnerId: config.learnerId, status: { not: 'MASTERED' } }, orderBy: [{ occurrenceCount: 'desc' }, { lastSeenAt: 'desc' }], take: 10 }),
    prisma.vocabularyItem.findMany({ where: { learnerId: config.learnerId, nextReviewAt: { lte: new Date() } }, orderBy: { nextReviewAt: 'asc' }, take: 10 }),
  ]);
  const items = [
    ...parseJson<Array<{ taskId?: string; skill?: Skill; objective?: string; reason?: string; minutes?: number; taskStatus?: string }>>(plan?.allocationJson ?? '[]', [])
      .map((item, index) => ({ ...item, taskId: item.taskId ?? `${plan?.diagnosticId ?? plan?.id}:${item.skill}:${index + 1}` }))
      .filter((item) => item.taskStatus !== 'COMPLETED' && item.taskStatus !== 'SKIPPED')
      .map((item) => ({ kind: 'PLAN', id: item.taskId, skill: item.skill ?? null, title: item.objective ?? 'Study plan task', reason: item.reason ?? 'Active study plan', minutes: item.minutes ?? 0, priority: 1 })),
    ...errors.map((item) => ({ kind: 'ERROR', id: item.id, skill: item.skill as Skill, title: `${item.category}: ${item.subtype}`, reason: parseJson<Array<{ correction?: string }>>(item.evidenceJson, [])[0]?.correction ?? item.subtype, minutes: 5, priority: 0.8 })),
    ...vocabulary.map((item) => ({ kind: 'VOCABULARY', id: item.id, skill: 'VOCABULARY' as const, title: item.lemma, reason: item.definition, minutes: 3, priority: 0.7 })),
  ];
  return { items: items.sort((left, right) => right.priority - left.priority || left.id.localeCompare(right.id)), generatedAt: new Date().toISOString() };
}

export async function getSpeakingEvidence(prisma: PrismaClient) {
  const [recordings, attempts] = await Promise.all([
    prisma.speakingRecording.findMany({ where: { session: { learnerId: config.learnerId } }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, sessionId: true, part: true, transcript: true, durationMs: true, metadataJson: true, createdAt: true, session: { select: { mode: true } } } }),
    prisma.shadowingAttempt.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, clipId: true, captionId: true, targetText: true, transcript: true, durationMs: true, metadataJson: true, status: true, createdAt: true } }),
  ]);
  return {
    recordings: recordings.map((item) => ({ id: item.id, sessionId: item.sessionId, part: item.part, audioRef: item.session.mode === 'MOCK' ? `/api/v1/mock/sessions/${encodeURIComponent(item.sessionId)}/recordings/${encodeURIComponent(item.id)}` : null, createdAt: item.createdAt.toISOString(), ...evidenceSnapshot(item.transcript, item.durationMs, item.metadataJson) })),
    shadowing: attempts.map((item) => ({ id: item.id, clipId: item.clipId, captionId: item.captionId, targetText: item.targetText, status: item.status, audioRef: `/api/v1/shadowing/attempts/${encodeURIComponent(item.id)}/audio`, createdAt: item.createdAt.toISOString(), ...evidenceSnapshot(item.transcript, item.durationMs, item.metadataJson) })),
  };
}

export async function reviseSpeakingEvidence(prisma: PrismaClient, id: string, transcript: string) {
  const value = transcript.trim();
  if (!value) throw new Error('Transcript is required');
  const recording = await prisma.speakingRecording.findUnique({ where: { id }, select: { transcript: true, metadataJson: true } });
  if (recording) {
    const metadata = parseJson<Record<string, unknown>>(recording.metadataJson, {});
    return prisma.speakingRecording.update({ where: { id }, data: { transcript: value, metadataJson: JSON.stringify({ ...metadata, originalTranscript: metadata.originalTranscript ?? recording.transcript, editedTranscript: value, revisedAt: new Date().toISOString() }) } });
  }
  const attempt = await prisma.shadowingAttempt.findFirst({ where: { id, learnerId: config.learnerId }, select: { transcript: true, metadataJson: true } });
  if (!attempt) throw new Error('Speaking evidence not found');
  const metadata = parseJson<Record<string, unknown>>(attempt.metadataJson, {});
  return prisma.shadowingAttempt.update({ where: { id }, data: { transcript: value, metadataJson: JSON.stringify({ ...metadata, originalTranscript: metadata.originalTranscript ?? attempt.transcript, editedTranscript: value, revisedAt: new Date().toISOString() }) } });
}

export type { PrismaSkill };
