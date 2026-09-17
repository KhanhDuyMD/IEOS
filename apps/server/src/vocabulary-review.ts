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
  const rows = await prisma.vocabularyItem.findMany({ where: { learnerId: config.learnerId }, orderBy: [{ masteryScore: 'asc' }, { nextReviewAt: 'asc' }, { updatedAt: 'asc' }, { id: 'asc' }], take: 100 });
  const ordered = sortVocabularyForReview(rows, now);
  const safeLimit = Math.max(1, Math.min(20, Math.floor(limit)));
  return vocabularyReviewSnapshotSchema.parse({
    items: ordered.slice(0, safeLimit).map(reviewItem),
    dueCount: rows.filter((row) => isDue(row.nextReviewAt, now)).length,
  });
}

export async function submitVocabularyReview(prisma: PrismaClient, id: string, input: unknown, now = new Date()): Promise<VocabularyReviewResult> {
  const answer = vocabularyReviewAnswerSchema.parse(input);
  const row = await prisma.vocabularyItem.findFirst({ where: { id, learnerId: config.learnerId } });
  if (!row) throw new Error('Vocabulary item not found');
  const correct = normalizeVocabularyAnswer(answer.answer) === normalizeVocabularyAnswer(row.lemma);
  const next = reviewVocabularyProgress(row.status, row.masteryScore, correct, now);
  const updated = await prisma.vocabularyItem.update({ where: { id: row.id }, data: { status: next.status, masteryScore: next.masteryScore, timesRecalled: correct ? { increment: 1 } : undefined, nextReviewAt: next.nextReviewAt } });
  return vocabularyReviewResultSchema.parse({ id: updated.id, correct, expected: updated.lemma, status: updated.status, masteryScore: updated.masteryScore, nextReviewAt: updated.nextReviewAt?.toISOString() });
}
