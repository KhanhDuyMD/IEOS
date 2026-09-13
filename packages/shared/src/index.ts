import { z } from 'zod';

export const skills = [
  'LISTENING',
  'READING',
  'WRITING',
  'SPEAKING',
  'GRAMMAR',
  'VOCABULARY',
] as const;
export type Skill = (typeof skills)[number];

export const studyModes = ['LEARN', 'PRACTICE', 'DIAGNOSTIC', 'MOCK', 'REVIEW'] as const;
export type StudyMode = (typeof studyModes)[number];

export const writingAssessmentSchema = z.object({
  overallBand: z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments'),
  taskResponse: z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments'),
  coherenceCohesion: z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments'),
  lexicalResource: z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments'),
  grammaticalRangeAccuracy: z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments'),
  confidence: z.number().min(0).max(1),
  strengths: z.array(z.string()).max(5),
  priorityProblems: z.array(z.string()).max(5),
  evidence: z.array(
    z.object({
      criterion: z.string(),
      excerpt: z.string(),
      explanation: z.string(),
    }),
  ),
  recommendedFocus: z.array(z.string()).max(3),
});
export type WritingAssessment = z.infer<typeof writingAssessmentSchema>;

export type WritingComparison = {
  beforeOverallBand: number;
  afterOverallBand: number;
  criteria: Array<{ criterion: string; before: number; after: number; delta: number }>;
  improved: string[];
  persistent: string[];
  resolved: string[];
};

export const writingSubmissionSchema = z.object({
  prompt: z.string().trim().min(20).max(2000),
  response: z.string().trim().min(50).max(20000),
  draftNumber: z.number().int().min(1).max(2).default(1),
});
export type WritingSubmissionInput = z.infer<typeof writingSubmissionSchema>;

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  nativeLanguage: z.string().trim().min(1).max(80).optional(),
  targetOverallBand: z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments').optional(),
  targetListeningBand: z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments').optional(),
  targetReadingBand: z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments').optional(),
  targetWritingBand: z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments').optional(),
  targetSpeakingBand: z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments').optional(),
  targetDate: z.string().date().nullable().optional(),
});
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

export const providerConfigSchema = z.object({
  name: z.string().trim().min(1).max(80),
  providerType: z.enum(['MOCK', 'OPENAI_COMPATIBLE', 'OLLAMA']),
  baseUrl: z.string().url().nullable().optional(),
  apiKey: z.string().max(500).nullable().optional(),
  strongModel: z.string().trim().min(1).max(160),
  fastModel: z.string().trim().min(1).max(160),
});
export type ProviderConfigInput = z.infer<typeof providerConfigSchema>;

export type SkillSnapshot = {
  skill: Skill;
  estimatedBand: number;
  targetBand: number;
  confidence: number;
  evidenceCount: number;
  lastPracticedAt: string | null;
};

export type ProfileSnapshot = {
  id: string;
  displayName: string;
  examType: 'ACADEMIC' | 'GENERAL_TRAINING';
  nativeLanguage: string;
  targetOverallBand: number;
  targetListeningBand: number;
  targetReadingBand: number;
  targetWritingBand: number;
  targetSpeakingBand: number;
  targetDate: string | null;
};

export type ErrorPatternSnapshot = {
  id: string;
  skill: Skill;
  category: string;
  subtype: string;
  occurrenceCount: number;
  masteryScore: number;
  status: 'ACTIVE' | 'IMPROVING' | 'MASTERED' | 'REGRESSED';
  lastSeenAt: string;
  sourceExcerpt: string;
  correction: string;
};

export const vocabularyStatus = ['RECOGNISED', 'UNDERSTOOD', 'RETRIEVABLE', 'USABLE', 'MASTERED'] as const;
export type VocabularyStatus = (typeof vocabularyStatus)[number];

export const vocabularyInputSchema = z.object({
  lemma: z.string().trim().min(2).max(80),
  definition: z.string().trim().min(2).max(500),
  partOfSpeech: z.string().trim().max(40).optional(),
});
export type VocabularyInput = z.infer<typeof vocabularyInputSchema>;

export type VocabularyItemSnapshot = {
  id: string;
  lemma: string;
  definition: string;
  partOfSpeech: string | null;
  status: VocabularyStatus;
  masteryScore: number;
  timesSeen: number;
  timesRecalled: number;
  nextReviewAt: string | null;
};

export type PlanAllocation = {
  skill: Skill;
  minutes: number;
  priority: number;
  objective: string;
  reason: string;
};

export type DashboardSnapshot = {
  profile: ProfileSnapshot;
  skills: SkillSnapshot[];
  plan: {
    id: string;
    startDate: string;
    endDate: string;
    rationale: string;
    allocations: PlanAllocation[];
  } | null;
  activeErrors: ErrorPatternSnapshot[];
  recentSessions: Array<{
    id: string;
    skill: Skill;
    mode: string;
    status: string;
    goal: string;
    completedAt: string | null;
  }>;
};
