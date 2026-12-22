import type { PrismaClient } from '@prisma/client';
import type { Skill } from '@ielts/shared';
import { config } from './config';
import { expandIeltsConcepts } from './retrieval-service';

export type LearnerWeaknessesSummary = {
  patterns: Array<{
    category: string;
    subtype: string;
    occurrenceCount: number;
    masteryScore: number;
    status: string;
  }>;
  recentIncorrectAttempts: Array<{
    id: string;
    exerciseId: string;
    exerciseTitle: string;
    exerciseType: string;
    submittedAt: string | null;
  }>;
};

export type RecommendedLesson = {
  id: string;
  title: string;
  skill: Skill | null;
};

export type DueVocabularySummary = {
  dueCount: number;
  samples: string[];
};

export type TutorToolContext = {
  weaknesses: LearnerWeaknessesSummary;
  recommendedLessons: RecommendedLesson[];
  dueVocabulary: DueVocabularySummary;
  toolsUsed: string[];
};

function normalizeKeywords(value: string): string[] {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((term) => term.length > 1);
}

/** Look up top active ErrorPattern rows and recent incorrect attempts for the learner and skill. */
export async function lookupLearnerWeaknesses(
  prisma: PrismaClient,
  skill: Skill,
  limit = 5,
): Promise<LearnerWeaknessesSummary> {
  const safeLimit = Math.max(1, Math.min(limit, 20));
  const [patterns, attempts] = await Promise.all([
    typeof prisma.errorPattern?.findMany === 'function'
      ? prisma.errorPattern.findMany({
          where: { learnerId: config.learnerId, skill, status: { not: 'MASTERED' } },
          orderBy: [{ occurrenceCount: 'desc' }, { lastSeenAt: 'desc' }],
          take: safeLimit,
          select: { category: true, subtype: true, occurrenceCount: true, masteryScore: true, status: true },
        })
      : Promise.resolve([]),
    typeof prisma.attempt?.findMany === 'function'
      ? prisma.attempt.findMany({
          where: {
            session: { learnerId: config.learnerId },
            submittedAt: { not: null },
            isCorrect: false,
            OR: [
              { session: { mode: { not: 'MOCK' }, skill } },
              { session: { mode: 'MOCK' }, exercise: { skill } },
              { session: { mode: 'MOCK' }, metadataJson: { contains: `"skill":"${skill}"` } },
            ],
          },
          orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
          take: safeLimit,
          select: {
            id: true,
            exerciseId: true,
            submittedAt: true,
            exercise: { select: { title: true, exerciseType: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  return {
    patterns: patterns.map((pattern) => ({
      category: pattern.category,
      subtype: pattern.subtype,
      occurrenceCount: pattern.occurrenceCount,
      masteryScore: pattern.masteryScore,
      status: pattern.status,
    })),
    recentIncorrectAttempts: attempts.map((attempt) => ({
      id: attempt.id,
      exerciseId: attempt.exerciseId,
      exerciseTitle: attempt.exercise?.title ?? attempt.exerciseId,
      exerciseType: attempt.exercise?.exerciseType ?? 'unknown',
      submittedAt: attempt.submittedAt ? attempt.submittedAt.toISOString() : null,
    })),
  };
}

/** Search SQLite lessons matching query and expanded IELTS concepts, preferring DERIVED lessons. */
export async function searchRecommendedLessons(
  prisma: PrismaClient,
  query: string,
  skill: Skill,
  limit = 3,
): Promise<RecommendedLesson[]> {
  if (typeof prisma.lesson?.findMany !== 'function') return [];
  const safeLimit = Math.max(1, Math.min(limit, 10));
  const rawTerms = new Set(normalizeKeywords(query));
  const expandedTerms = new Set(
    expandIeltsConcepts(query).flatMap((concept) => normalizeKeywords(concept)),
  );
  if (rawTerms.size === 0 && expandedTerms.size === 0) return [];

  const lessons = await prisma.lesson.findMany({
    where: { OR: [{ skill }, { skill: null }] },
    select: { id: true, title: true, skill: true, lessonType: true, objectivesJson: true },
    take: 100,
  });

  const scored = lessons
    .map((lesson) => {
      const searchable = new Set(normalizeKeywords(`${lesson.title} ${lesson.objectivesJson}`));
      let rawHits = 0;
      for (const term of rawTerms) {
        if (searchable.has(term)) rawHits += 1;
      }
      let expandedHits = 0;
      for (const term of expandedTerms) {
        if (searchable.has(term)) expandedHits += 1;
      }
      const totalHits = rawHits * 2 + expandedHits;
      if (totalHits === 0) return null;
      const derivedBonus = lesson.lessonType === 'DERIVED' ? 10 : 0;
      const skillBonus = lesson.skill === skill ? 2 : 0;
      return {
        id: lesson.id,
        title: lesson.title,
        skill: (lesson.skill ?? null) as Skill | null,
        score: derivedBonus + skillBonus + totalHits,
      };
    })
    .filter((item): item is { id: string; title: string; skill: Skill | null; score: number } => item !== null)
    .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
    .slice(0, safeLimit);

  return scored.map(({ id, title, skill: lessonSkill }) => ({ id, title, skill: lessonSkill }));
}

/** Return count and sample lemmas of VocabularyItem cards currently due for review. */
export async function getDueVocabularySummary(
  prisma: PrismaClient,
  limit = 5,
): Promise<DueVocabularySummary> {
  if (typeof prisma.vocabularyItem?.findMany !== 'function') {
    return { dueCount: 0, samples: [] };
  }
  const safeLimit = Math.max(1, Math.min(limit, 20));
  const now = new Date();
  const where = { learnerId: config.learnerId, nextReviewAt: { lte: now } };
  const [items, counted] = await Promise.all([
    prisma.vocabularyItem.findMany({
      where,
      orderBy: [{ nextReviewAt: 'asc' }, { id: 'asc' }],
      take: safeLimit,
      select: { lemma: true },
    }),
    typeof prisma.vocabularyItem.count === 'function'
      ? prisma.vocabularyItem.count({ where })
      : Promise.resolve<number | null>(null),
  ]);
  return {
    dueCount: counted ?? items.length,
    samples: items.map((item) => item.lemma),
  };
}

/** Gather bounded read-only learner weaknesses, recommended lessons, and due vocabulary summary for Tutor. */
export async function gatherTutorToolContext(
  prisma: PrismaClient,
  query: string,
  skill: Skill,
): Promise<TutorToolContext> {
  const toolsUsed: string[] = [];
  if (typeof prisma.errorPattern?.findMany === 'function' || typeof prisma.attempt?.findMany === 'function') {
    toolsUsed.push('lookupLearnerWeaknesses');
  }
  if (typeof prisma.lesson?.findMany === 'function') {
    toolsUsed.push('searchRecommendedLessons');
  }
  if (typeof prisma.vocabularyItem?.findMany === 'function') {
    toolsUsed.push('getDueVocabularySummary');
  }

  const [weaknesses, recommendedLessons, dueVocabulary] = await Promise.all([
    lookupLearnerWeaknesses(prisma, skill),
    searchRecommendedLessons(prisma, query, skill),
    getDueVocabularySummary(prisma),
  ]);

  return {
    weaknesses,
    recommendedLessons,
    dueVocabulary,
    toolsUsed,
  };
}
