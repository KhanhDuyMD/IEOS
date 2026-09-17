import { vocabularyStatus, type VocabularyStatus } from '@ielts/shared';

export type VocabularyReviewCandidate = {
  id: string;
  masteryScore: number;
  nextReviewAt: Date | string | null;
  updatedAt: Date | string;
};

export type VocabularyReviewTransition = {
  status: VocabularyStatus;
  masteryScore: number;
  nextReviewAt: Date;
};

export function normalizeVocabularyAnswer(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase().replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '').replace(/\s+/g, ' ');
}

export function sortVocabularyForReview<T extends VocabularyReviewCandidate>(items: readonly T[], now = new Date()): T[] {
  const nowMs = now.getTime();
  const time = (value: Date | string | null): number => value === null ? Number.NEGATIVE_INFINITY : value instanceof Date ? value.getTime() : Date.parse(value);
  return [...items].sort((left, right) => {
    const leftDue = time(left.nextReviewAt) <= nowMs;
    const rightDue = time(right.nextReviewAt) <= nowMs;
    return Number(rightDue) - Number(leftDue)
      || left.masteryScore - right.masteryScore
      || time(left.nextReviewAt) - time(right.nextReviewAt)
      || time(left.updatedAt) - time(right.updatedAt)
      || left.id.localeCompare(right.id);
  });
}

export function reviewVocabularyProgress(status: VocabularyStatus, masteryScore: number, recalled: boolean, now = new Date()): VocabularyReviewTransition {
  const currentIndex = vocabularyStatus.indexOf(status);
  const nextIndex = recalled ? Math.min(vocabularyStatus.length - 1, currentIndex + 1) : Math.max(0, currentIndex - 1);
  const nextStatus = vocabularyStatus[nextIndex] ?? 'RECOGNISED';
  const nextMasteryScore = Math.max(0, Math.min(1, masteryScore + (recalled ? 0.12 : -0.15)));
  const intervalDays = recalled
    ? nextStatus === 'MASTERED' ? 21 : nextStatus === 'USABLE' ? 7 : nextStatus === 'RETRIEVABLE' ? 3 : 1
    : 1;
  return { status: nextStatus, masteryScore: nextMasteryScore, nextReviewAt: new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000) };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function exampleText(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  for (const key of ['text', 'sentence', 'example', 'context']) {
    if (typeof record[key] === 'string' && record[key].trim()) return record[key].trim();
  }
  return null;
}

export function buildVocabularyCloze(lemma: string, examplesJson: string): string | null {
  let raw: unknown;
  try {
    raw = JSON.parse(examplesJson) as unknown;
  } catch {
    return null;
  }
  if (!Array.isArray(raw)) return null;
  const pattern = new RegExp(`\\b${escapeRegExp(lemma.trim())}\\b`, 'i');
  for (const item of raw) {
    const example = exampleText(item);
    if (example && pattern.test(example)) return example.replace(pattern, '____');
  }
  return null;
}
