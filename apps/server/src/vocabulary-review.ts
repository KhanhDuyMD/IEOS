import type { PrismaClient } from '@prisma/client';
import {
  vocabularyReviewAnswerSchema,
  vocabularyReviewItemSchema,
  vocabularyReviewResultSchema,
  vocabularyReviewSnapshotSchema,
  type VocabularyReviewItem,
  type VocabularyReviewResult,
  type VocabularyReviewSnapshot,
} from '@ielts/shared';
import { buildVocabularyCloze, normalizeVocabularyAnswer, reviewVocabularyProgress, sortVocabularyForReview } from '@ielts/core';
import { config } from './config';
import { VocabularyReviewConflictError } from './vocabulary-review-conflict';

function parseJson(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown;
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function definitionVi(metadataJson: string): string | null {
  const metadata = parseJson(metadataJson);
  for (const key of ['definitionVi', 'vietnameseDefinition', 'meaningVi', 'translationVi']) {
    const value = metadata[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function reviewPrompt(lemma: string, definition: string, vietnamese: string | null, examplesJson: string): string {
  const cloze = buildVocabularyCloze(lemma, examplesJson);
  if (cloze) return cloze;
  return `Điền từ theo nghĩa: ${definition}${vietnamese ? ` · ${vietnamese}` : ''}`;
}

function reviewItem(row: { id: string; lemma: string; partOfSpeech: string | null; definition: string; metadataJson: string; examplesJson: string; status: string; masteryScore: number; nextReviewAt: Date | null }): VocabularyReviewItem {
  const vietnamese = definitionVi(row.metadataJson);
  return vocabularyReviewItemSchema.parse({
    id: row.id,
    lemma: row.lemma,
    partOfSpeech: row.partOfSpeech,
    definition: row.definition,
    definitionVi: vietnamese,
    prompt: reviewPrompt(row.lemma, row.definition, vietnamese, row.examplesJson),
    letterCount: Array.from(row.lemma).length,
    status: row.status,
    masteryScore: row.masteryScore,
    nextReviewAt: row.nextReviewAt?.toISOString() ?? null,
  });
}

function isDue(nextReviewAt: Date | null, now: Date): boolean {
  return nextReviewAt === null || nextReviewAt.getTime() <= now.getTime();
}

export async function getVocabularyReview(prisma: PrismaClient, limit = 10, now = new Date()): Promise<VocabularyReviewSnapshot> {
  const rows = await prisma.vocabularyItem.findMany({ where: { learnerId: config.learnerId }, orderBy: [{ masteryScore: 'asc' }, { nextReviewAt: 'asc' }, { updatedAt: 'asc' }, { id: 'asc' }] });
  const ordered = sortVocabularyForReview(rows, now);
  const due = ordered.filter((row) => isDue(row.nextReviewAt, now));
  due.sort((left, right) => (left.nextReviewAt?.getTime() ?? Number.NEGATIVE_INFINITY) - (right.nextReviewAt?.getTime() ?? Number.NEGATIVE_INFINITY) || left.masteryScore - right.masteryScore || left.id.localeCompare(right.id));
  const prioritized = [...due, ...ordered.filter((row) => !isDue(row.nextReviewAt, now))];
  const safeLimit = Math.max(1, Math.min(20, Math.floor(limit)));
  return vocabularyReviewSnapshotSchema.parse({
    items: prioritized.slice(0, safeLimit).map(reviewItem),
    dueCount: rows.filter((row) => isDue(row.nextReviewAt, now)).length,
  });
}

export async function submitVocabularyReview(prisma: PrismaClient, id: string, input: unknown, now = new Date()): Promise<VocabularyReviewResult> {
  const answer = vocabularyReviewAnswerSchema.parse(input);
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.vocabularyItem.findFirst({ where: { id, learnerId: config.learnerId } });
    if (!row) throw new Error('Vocabulary item not found');
    const correct = normalizeVocabularyAnswer(answer.answer) === normalizeVocabularyAnswer(row.lemma);
    const next = reviewVocabularyProgress(row.status, row.masteryScore, correct, now);
    const update = await prisma.vocabularyItem.updateMany({
      where: {
        id: row.id,
        learnerId: config.learnerId,
        status: row.status,
        masteryScore: row.masteryScore,
        timesRecalled: row.timesRecalled,
        timesUsedWriting: row.timesUsedWriting,
        nextReviewAt: row.nextReviewAt,
        updatedAt: row.updatedAt,
      },
      data: { status: next.status, masteryScore: next.masteryScore, timesRecalled: correct ? { increment: 1 } : undefined, nextReviewAt: next.nextReviewAt },
    });
    if (update.count === 1) {
      return vocabularyReviewResultSchema.parse({ id: row.id, correct, expected: row.lemma, status: next.status, masteryScore: next.masteryScore, nextReviewAt: next.nextReviewAt.toISOString() });
    }
  }
  throw new VocabularyReviewConflictError();
}
