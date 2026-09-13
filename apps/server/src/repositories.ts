import type { PrismaClient, Skill as PrismaSkill } from '@prisma/client';
import type {
  DashboardSnapshot,
  ErrorPatternSnapshot,
  ProfileSnapshot,
  ProfileUpdate,
  ProviderConfigInput,
  Skill,
  SkillSnapshot,
  VocabularyInput,
  VocabularyItemSnapshot,
} from '@ielts/shared';
import { updateErrorMastery, updateVocabularyProgress } from '@ielts/core';
import { config } from './config';

const allSkills: PrismaSkill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'];

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function toProfileSnapshot(profile: {
  id: string;
  displayName: string;
  examType: 'ACADEMIC' | 'GENERAL_TRAINING';
  nativeLanguage: string;
  targetOverallBand: number;
  targetListeningBand: number;
  targetReadingBand: number;
  targetWritingBand: number;
  targetSpeakingBand: number;
  targetDate: Date | null;
}): ProfileSnapshot {
  return {
    id: profile.id,
    displayName: profile.displayName,
    examType: profile.examType,
    nativeLanguage: profile.nativeLanguage,
    targetOverallBand: profile.targetOverallBand,
    targetListeningBand: profile.targetListeningBand,
    targetReadingBand: profile.targetReadingBand,
    targetWritingBand: profile.targetWritingBand,
    targetSpeakingBand: profile.targetSpeakingBand,
    targetDate: profile.targetDate?.toISOString() ?? null,
  };
}

export async function ensureLocalData(prisma: PrismaClient): Promise<void> {
  const learner = await prisma.learnerProfile.upsert({
    where: { id: config.learnerId },
    update: {},
    create: { id: config.learnerId, displayName: 'Learner', nativeLanguage: 'Vietnamese' },
  });
  const targets: Record<PrismaSkill, number> = {
    LISTENING: learner.targetListeningBand,
    READING: learner.targetReadingBand,
    WRITING: learner.targetWritingBand,
    SPEAKING: learner.targetSpeakingBand,
    GRAMMAR: learner.targetWritingBand,
    VOCABULARY: learner.targetWritingBand,
  };
  for (const skill of allSkills) {
    await prisma.skillState.upsert({
      where: { learnerId_skill: { learnerId: learner.id, skill } },
      update: { targetBand: targets[skill] },
      create: { learnerId: learner.id, skill, targetBand: targets[skill] },
    });
  }
  await prisma.modelProfile.upsert({
    where: { id: 'mock-profile' },
    update: {},
    create: {
      id: 'mock-profile',
      learnerId: learner.id,
      name: 'Local Mock',
      providerType: 'MOCK',
      strongModel: 'mock-ielts-examiner',
      fastModel: 'mock-ielts-tutor',
      isActive: true,
    },
  });
}

export async function getProfile(prisma: PrismaClient): Promise<{ profile: ProfileSnapshot; skills: SkillSnapshot[] }> {
  const profile = await prisma.learnerProfile.findUniqueOrThrow({
    where: { id: config.learnerId },
    include: { skills: { orderBy: { skill: 'asc' } } },
  });
  return {
    profile: toProfileSnapshot(profile),
    skills: profile.skills.map((skill) => ({
      skill: skill.skill as Skill,
      estimatedBand: skill.estimatedBand,
      targetBand: skill.targetBand,
      confidence: skill.confidence,
      evidenceCount: skill.evidenceCount,
      lastPracticedAt: skill.lastPracticedAt?.toISOString() ?? null,
    })),
  };
}

export async function updateProfile(prisma: PrismaClient, input: ProfileUpdate): Promise<void> {
  const data = {
    ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
    ...(input.nativeLanguage === undefined ? {} : { nativeLanguage: input.nativeLanguage }),
    ...(input.targetOverallBand === undefined ? {} : { targetOverallBand: input.targetOverallBand }),
    ...(input.targetListeningBand === undefined ? {} : { targetListeningBand: input.targetListeningBand }),
    ...(input.targetReadingBand === undefined ? {} : { targetReadingBand: input.targetReadingBand }),
    ...(input.targetWritingBand === undefined ? {} : { targetWritingBand: input.targetWritingBand }),
    ...(input.targetSpeakingBand === undefined ? {} : { targetSpeakingBand: input.targetSpeakingBand }),
    ...(input.targetDate === undefined ? {} : { targetDate: input.targetDate ? new Date(input.targetDate) : null }),
  };
  await prisma.$transaction(async (tx) => {
    await tx.learnerProfile.update({ where: { id: config.learnerId }, data });
    const targetBySkill: Partial<Record<PrismaSkill, number>> = {
      LISTENING: input.targetListeningBand,
      READING: input.targetReadingBand,
      WRITING: input.targetWritingBand,
      SPEAKING: input.targetSpeakingBand,
    };
    for (const [skill, targetBand] of Object.entries(targetBySkill)) {
      if (targetBand !== undefined) {
        await tx.skillState.update({ where: { learnerId_skill: { learnerId: config.learnerId, skill: skill as PrismaSkill } }, data: { targetBand } });
      }
    }
  });
}

export async function getProviderConfig(prisma: PrismaClient): Promise<ProviderConfigInput | null> {
  const profile = await prisma.modelProfile.findFirst({ where: { isActive: true }, orderBy: { updatedAt: 'desc' } });
  if (!profile) return null;
  return {
    name: profile.name,
    providerType: profile.providerType,
    baseUrl: profile.baseUrl,
    apiKey: profile.apiKey,
    strongModel: profile.strongModel,
    fastModel: profile.fastModel,
  };
}

export async function saveProviderConfig(prisma: PrismaClient, input: ProviderConfigInput): Promise<void> {
  await prisma.$transaction([
    prisma.modelProfile.updateMany({ where: { isActive: true }, data: { isActive: false } }),
    prisma.modelProfile.upsert({
      where: { id: 'local-provider' },
      update: { ...input, isActive: true, learnerId: config.learnerId },
      create: { id: 'local-provider', ...input, isActive: true, learnerId: config.learnerId },
    }),
  ]);
}

export async function getDashboard(prisma: PrismaClient): Promise<DashboardSnapshot> {
  const { profile, skills } = await getProfile(prisma);
  const [plan, patterns, sessions] = await Promise.all([
    prisma.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' } }),
    prisma.errorPattern.findMany({ where: { learnerId: config.learnerId, status: { not: 'MASTERED' } }, orderBy: [{ occurrenceCount: 'desc' }, { lastSeenAt: 'desc' }], take: 6 }),
    prisma.studySession.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'desc' }, take: 6 }),
  ]);
  const activeErrors: ErrorPatternSnapshot[] = patterns.map((pattern) => {
    const evidence = parseJson<Array<{ sourceExcerpt?: string; correction?: string }>>(pattern.evidenceJson, []);
    return {
      id: pattern.id,
      skill: pattern.skill as Skill,
      category: pattern.category,
      subtype: pattern.subtype,
      occurrenceCount: pattern.occurrenceCount,
      masteryScore: pattern.masteryScore,
      status: pattern.status,
      lastSeenAt: pattern.lastSeenAt.toISOString(),
      sourceExcerpt: evidence[0]?.sourceExcerpt ?? '',
      correction: evidence[0]?.correction ?? '',
    };
  });
  return {
    profile,
    skills,
    plan: plan
      ? {
          id: plan.id,
          startDate: plan.startDate.toISOString(),
          endDate: plan.endDate.toISOString(),
          rationale: plan.rationaleJson,
          allocations: parseJson(plan.allocationJson, []),
        }
      : null,
    activeErrors,
    recentSessions: sessions.map((session) => ({
      id: session.id,
      skill: session.skill as Skill,
      mode: session.mode,
      status: session.status,
      goal: session.goal,
      completedAt: session.completedAt?.toISOString() ?? null,
    })),
  };
}

export async function getWritingExercise(prisma: PrismaClient) {
  return prisma.exercise.upsert({
    where: { id: 'writing-task-2-environment' },
    update: {},
    create: {
      id: 'writing-task-2-environment',
      skill: 'WRITING',
      exerciseType: 'TASK_2',
      title: 'Environment and individual responsibility',
      promptMarkdown: 'Some people believe that individuals cannot do much to improve the environment. Others argue that individual action is essential. Discuss both views and give your own opinion.',
      difficulty: 6.5,
      source: 'SYSTEM',
      tagsJson: '["task-2","opinion","environment"]',
    },
  });
}

export async function startWritingSession(prisma: PrismaClient) {
  const exercise = await getWritingExercise(prisma);
  return prisma.studySession.create({
    data: {
      learnerId: config.learnerId,
      skill: 'WRITING',
      mode: 'PRACTICE',
      goal: 'Develop one clear Task 2 response with supported ideas',
      status: 'WAITING_FOR_USER',
      startedAt: new Date(),
      metadataJson: JSON.stringify({ exerciseId: exercise.id }),
    },
    select: { id: true, goal: true, status: true, startedAt: true },
  });
}

export async function getErrorPatterns(prisma: PrismaClient): Promise<ErrorPatternSnapshot[]> {
  const patterns = await prisma.errorPattern.findMany({ where: { learnerId: config.learnerId }, orderBy: { lastSeenAt: 'desc' }, take: 50 });
  return patterns.map((pattern) => {
    const evidence = parseJson<Array<{ sourceExcerpt?: string; correction?: string }>>(pattern.evidenceJson, []);
    return {
      id: pattern.id,
      skill: pattern.skill as Skill,
      category: pattern.category,
      subtype: pattern.subtype,
      occurrenceCount: pattern.occurrenceCount,
      masteryScore: pattern.masteryScore,
      status: pattern.status,
      lastSeenAt: pattern.lastSeenAt.toISOString(),
      sourceExcerpt: evidence[0]?.sourceExcerpt ?? '',
      correction: evidence[0]?.correction ?? '',
    };
  });
}

export async function reviewErrorPattern(prisma: PrismaClient, id: string, correct: boolean) {
  const pattern = await prisma.errorPattern.findFirst({ where: { id, learnerId: config.learnerId } });
  if (!pattern) throw new Error('Error pattern not found');
  const next = updateErrorMastery(pattern.masteryScore, pattern.status, correct);
  const days = correct ? (next.status === 'MASTERED' ? 14 : 3) : 1;
  return prisma.errorPattern.update({
    where: { id: pattern.id },
    data: {
      masteryScore: next.masteryScore,
      status: next.status,
      nextReviewAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    },
    select: { id: true, masteryScore: true, status: true, nextReviewAt: true },
  });
}

function vocabularySnapshot(item: { id: string; lemma: string; definition: string; partOfSpeech: string | null; status: 'RECOGNISED' | 'UNDERSTOOD' | 'RETRIEVABLE' | 'USABLE' | 'MASTERED'; masteryScore: number; timesSeen: number; timesRecalled: number; nextReviewAt: Date | null }): VocabularyItemSnapshot {
  return { id: item.id, lemma: item.lemma, definition: item.definition, partOfSpeech: item.partOfSpeech, status: item.status, masteryScore: item.masteryScore, timesSeen: item.timesSeen, timesRecalled: item.timesRecalled, nextReviewAt: item.nextReviewAt?.toISOString() ?? null };
}

export async function getVocabulary(prisma: PrismaClient): Promise<VocabularyItemSnapshot[]> {
  const items = await prisma.vocabularyItem.findMany({ where: { learnerId: config.learnerId }, orderBy: [{ nextReviewAt: 'asc' }, { updatedAt: 'desc' }], take: 100 });
  return items.map(vocabularySnapshot);
}

export async function addVocabulary(prisma: PrismaClient, input: VocabularyInput, source = 'manual'): Promise<VocabularyItemSnapshot> {
  const lemma = input.lemma.toLowerCase();
  const item = await prisma.vocabularyItem.upsert({
    where: { learnerId_lemma: { learnerId: config.learnerId, lemma } },
    update: { timesSeen: { increment: 1 }, lastSeenAt: new Date(), metadataJson: JSON.stringify({ source }) },
    create: { learnerId: config.learnerId, lemma, definition: input.definition, partOfSpeech: input.partOfSpeech, timesSeen: 1, lastSeenAt: new Date(), metadataJson: JSON.stringify({ source }) },
  });
  return vocabularySnapshot(item);
}

const commonWords = new Set('about after again against almost among because before being between could every from have into might other should their there these those through under which while without'.split(' '));

export async function extractVocabulary(prisma: PrismaClient, text: string): Promise<VocabularyItemSnapshot[]> {
  const words = [...new Set((text.toLowerCase().match(/[a-z]{7,}/g) ?? []).filter((word) => !commonWords.has(word)))].slice(0, 8);
  const items: VocabularyItemSnapshot[] = [];
  for (const lemma of words) items.push(await addVocabulary(prisma, { lemma, definition: 'Review meaning in the source context.' }, 'text-extraction'));
  return items;
}

export async function reviewVocabulary(prisma: PrismaClient, id: string, recalled: boolean, used: boolean): Promise<VocabularyItemSnapshot> {
  const item = await prisma.vocabularyItem.findFirst({ where: { id, learnerId: config.learnerId } });
  if (!item) throw new Error('Vocabulary item not found');
  const next = updateVocabularyProgress(item.status, item.masteryScore, recalled, used);
  const intervalDays = next.status === 'MASTERED' ? 21 : recalled ? 3 : 1;
  const updated = await prisma.vocabularyItem.update({ where: { id }, data: { status: next.status, masteryScore: next.masteryScore, timesRecalled: recalled ? { increment: 1 } : undefined, timesUsedWriting: used ? { increment: 1 } : undefined, nextReviewAt: new Date(Date.now() + intervalDays * 24 * 60 * 60 * 1000) } });
  return vocabularySnapshot(updated);
}

export async function getProgress(prisma: PrismaClient) {
  const skills = await prisma.skillState.findMany({ where: { learnerId: config.learnerId }, orderBy: { skill: 'asc' } });
  const history = await prisma.skillAssessmentHistory.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'asc' }, take: 100 });
  const sessions = await prisma.studySession.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'desc' }, take: 30 });
  return {
    skills: skills.map((skill) => ({ skill: skill.skill as Skill, band: skill.estimatedBand, target: skill.targetBand, confidence: skill.confidence })),
    history: history.map((item) => ({ skill: item.skill as Skill, band: item.band, createdAt: item.createdAt.toISOString() })),
    activity: sessions.map((session) => ({ date: session.createdAt.toISOString(), skill: session.skill as Skill, status: session.status })),
  };
}
