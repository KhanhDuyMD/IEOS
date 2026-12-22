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

const speakingBandSchema = z.number().min(0).max(9).refine((value) => Number.isInteger(value * 2), 'Band must use 0.5 increments');

export const speakingSegmentSchema = z.object({
  start: z.number(),
  end: z.number(),
  text: z.string(),
});
export type SpeakingSegmentSchema = z.infer<typeof speakingSegmentSchema>;

export const speakingFluencyMetricsSchema = z.object({
  wordCount: z.number().int().nonnegative(),
  durationSeconds: z.number().nonnegative(),
  wordsPerMinute: z.number().nonnegative(),
  pauseCount: z.number().int().nonnegative(),
  longestPauseSeconds: z.number().nonnegative(),
  pauseRatio: z.number().min(0).max(1),
  fillerCount: z.number().int().nonnegative(),
  fluencySignals: z.array(z.string()),
});
export type SpeakingFluencyMetricsSchema = z.infer<typeof speakingFluencyMetricsSchema>;

export const speakingAssessmentSchema = z.object({
  overallBand: speakingBandSchema.nullable(),
  fluencyCoherence: speakingBandSchema.nullable(),
  lexicalResource: speakingBandSchema,
  grammaticalRangeAccuracy: speakingBandSchema,
  pronunciation: speakingBandSchema.nullable(),
  confidence: z.number().min(0).max(1),
  strengths: z.array(z.string()).max(5),
  priorityProblems: z.array(z.string()).max(5),
  evidence: z.array(
    z.object({
      criterion: z.string(),
      excerpt: z.string(),
      explanation: z.string(),
    }),
  ).max(5),
  recommendedFocus: z.array(z.string()).max(3),
  fluencyMetrics: speakingFluencyMetricsSchema.optional(),
});
export type SpeakingAssessment = z.infer<typeof speakingAssessmentSchema>;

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

export const tutorMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(4000),
});
export type TutorMessage = z.infer<typeof tutorMessageSchema>;

export const tutorChatRequestSchema = z.object({
  skill: z.enum(skills),
  messages: z.array(tutorMessageSchema).min(1).max(20).refine(
    (messages) => messages.reduce((total, message) => total + message.content.length, 0) <= 20000,
    'Chat context is too long',
  ),
});
export type TutorChatRequest = z.infer<typeof tutorChatRequestSchema>;

export const tutorCitationSchema = z.object({
  chunkId: z.string(),
  sourceTitle: z.string(),
  sourcePath: z.string().nullable(),
  locator: z.string().nullable(),
  quote: z.string().max(1000),
  score: z.number(),
});
export type TutorCitation = z.infer<typeof tutorCitationSchema>;

export const tutorReplySchema = z.object({
  reply: z.string().trim().min(1).max(12000),
  grounded: z.boolean().default(false),
  citations: z.array(tutorCitationSchema).default([]),
});
export type TutorReply = z.infer<typeof tutorReplySchema>;

export const sttTranscriptSchema = z.object({
  text: z.string().max(20000),
  language: z.string().max(20),
  duration: z.number().nonnegative().nullable(),
  durationSeconds: z.number().nonnegative().optional(),
  segments: z.array(speakingSegmentSchema).optional(),
  fluencyMetrics: speakingFluencyMetricsSchema.optional(),
});
export type SttTranscript = z.infer<typeof sttTranscriptSchema>;

export const practiceAnswerSchema = z.object({
  answer: z.string().trim().min(1).max(20000),
  sessionId: z.string().trim().min(1).max(120).optional(),
});
export type PracticeAnswerInput = z.infer<typeof practiceAnswerSchema>;

export type PracticeExerciseSnapshot = {
  id: string;
  title: string;
  skill: Skill;
  exerciseType: string;
  promptMarkdown: string;
  options: string[];
  explanation: string;
  placeholder: string;
  media?: {
    kind: 'audio' | 'audio-script' | 'passage';
    url: string | null;
    transcript: string;
    startMs?: number;
    endMs?: number;
  };
  lesson: {
    title: string;
    bodyMarkdown: string;
    objectives: string[];
    sourceTitle?: string;
    sourcePath?: string | null;
    locator?: string | null;
    referenceOnly?: boolean;
  } | null;
};

export type PracticeAttemptSnapshot = {
  attemptId: string;
  sessionId: string;
  isCorrect: boolean | null;
  feedback: string;
};

export const diagnosticAnswerSchema = z.object({
  skill: z.enum(skills),
  exerciseId: z.string().trim().min(1).max(120),
  answer: z.string().trim().max(20000),
});
export const diagnosticSubmitSchema = z.object({
  answers: z.array(diagnosticAnswerSchema).max(16),
});
export type DiagnosticAnswer = z.infer<typeof diagnosticAnswerSchema>;
export type DiagnosticSubmitInput = z.infer<typeof diagnosticSubmitSchema>;

export const tutorStudyPlanDraftAllocationSchema = z.object({
  skill: z.enum(skills),
  minutes: z.number().int().min(5).max(60),
  objective: z.string().trim().min(1).max(300),
  reason: z.string().trim().min(1).max(500),
  lessonId: z.string().trim().min(1).nullable(),
  exerciseIds: z.array(z.string().trim().min(1)).min(2).max(3),
});
export const tutorStudyPlanDraftSchema = z.object({
  allocations: z.array(tutorStudyPlanDraftAllocationSchema).min(1).max(6),
});
export type TutorStudyPlanDraft = z.infer<typeof tutorStudyPlanDraftSchema>;

export const diagnosticStudyPlanRequestSchema = z.object({
  diagnosticId: z.string().trim().min(1).max(120).optional(),
}).strict();
export type DiagnosticStudyPlanRequest = z.infer<typeof diagnosticStudyPlanRequestSchema>;

export const studyPlanJobStatusSchema = z.enum(['QUEUED', 'RUNNING', 'TUTOR', 'FALLBACK', 'FAILED']);
export type StudyPlanJobStatus = z.infer<typeof studyPlanJobStatusSchema>;
export const planTaskActionSchema = z.object({
  durationSeconds: z.number().int().min(0).max(24 * 60 * 60).optional(),
  accuracy: z.number().min(0).max(1).nullable().optional(),
}).strict();
export type PlanTaskAction = z.infer<typeof planTaskActionSchema>;

export type DiagnosticItemSnapshot = {
  skill: Skill;
  sessionId: string;
  exercise: PracticeExerciseSnapshot;
};

export type DiagnosticStartSnapshot = {
  groupId: string;
  items: DiagnosticItemSnapshot[];
};

export type DiagnosticResultItem = {
  skill: Skill;
  isCorrect: boolean | null;
  feedback: string;
};

export type DiagnosticResultSnapshot = {
  groupId: string;
  status: 'COMPLETED';
  items: DiagnosticResultItem[];
  scored: number;
  total: number;
};

export const mockSkills = ['LISTENING', 'READING', 'WRITING', 'SPEAKING'] as const;
export type MockSkill = (typeof mockSkills)[number];

export const mockPartSchema = z.enum(['TASK_1', 'TASK_2', 'PART_1', 'PART_2', 'PART_3']);
export type MockPart = z.infer<typeof mockPartSchema>;

export const mockStimulusSchema = z.object({
  kind: z.enum(['AUDIO', 'PASSAGE']),
  ref: z.string().trim().min(1).max(1000),
});
export type MockStimulusRef = z.infer<typeof mockStimulusSchema>;

export const mockResponseItemSchema = z.object({
  exerciseId: z.string().trim().min(1).max(120),
  answer: z.string().max(20000).optional(),
  transcript: z.string().max(20000).optional(),
  recordingRef: z.string().trim().min(1).max(1000).optional(),
  part: mockPartSchema.optional(),
  fluencyMetrics: speakingFluencyMetricsSchema.optional(),
});
export type MockResponseItem = z.infer<typeof mockResponseItemSchema>;

export const mockResponseSchema = z.object({
  LISTENING: z.array(mockResponseItemSchema).max(40).default([]),
  READING: z.array(mockResponseItemSchema).max(40).default([]),
  WRITING: z.array(mockResponseItemSchema).max(2).default([]),
  SPEAKING: z.array(mockResponseItemSchema).max(3).default([]),
}).superRefine((response, context) => {
  for (const skill of mockSkills) {
    const seen = new Set<string>();
    response[skill].forEach((item, index) => {
      if (seen.has(item.exerciseId)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: [skill, index, 'exerciseId'], message: 'Duplicate exercise response.' });
      }
      seen.add(item.exerciseId);
    });
  }
});
export type MockResponse = z.infer<typeof mockResponseSchema>;

export const mockSessionRevisionSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const mockResponseRequestSchema = z.object({
  response: mockResponseSchema,
  expectedRevision: mockSessionRevisionSchema,
}).strict();
export type MockResponseRequest = z.infer<typeof mockResponseRequestSchema>;

export const mockSessionOptionsSchema = z.object({
  difficulty: z.number().finite().min(0).max(9).optional(),
  formId: z.string().trim().min(1).max(120).optional(),
  form: z.string().trim().min(1).max(120).optional(),
}).strict();
export type MockSessionOptions = z.infer<typeof mockSessionOptionsSchema>;

export const mockSessionCreateRequestSchema = z.union([
  z.object({ options: mockSessionOptionsSchema, start: z.boolean().optional() }).strict().transform(({ options, start }) => ({ options, start: start ?? true })),
  z.object({ start: z.boolean().optional() }).strict().transform(({ start }) => ({ options: {}, start: start ?? true })),
  mockSessionOptionsSchema.transform((options) => ({ options, start: true })),
]);
export type MockSessionCreateRequest = z.infer<typeof mockSessionCreateRequestSchema>;

export const mockLeaveRequestSchema = z.object({
  response: mockResponseSchema.optional(),
  expectedRevision: mockSessionRevisionSchema,
}).strict();
export type MockLeaveRequest = z.infer<typeof mockLeaveRequestSchema>;

const mockSectionCountsShape = {
  total: z.number().int().nonnegative(),
  answered: z.number().int().nonnegative(),
  unanswered: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
};

const mockScoredSectionResultSchema = z.object({
  ...mockSectionCountsShape,
  status: z.literal('SCORED'),
  correct: z.number().int().nonnegative(),
  incorrect: z.number().int().nonnegative(),
  incorrectExerciseIds: z.array(z.string()).optional(),
}).refine((value) => value.answered + value.unanswered + value.invalid === value.total, 'Mock section counts must add up to total.')
  .refine((value) => value.correct + value.incorrect === value.answered, 'Mock scored counts must add up to answered.');

const mockUngradedSectionResultSchema = z.object({
  ...mockSectionCountsShape,
  status: z.literal('UNGRADED'),
  correct: z.null(),
  incorrect: z.null(),
}).refine((value) => value.answered + value.unanswered + value.invalid === value.total, 'Mock section counts must add up to total.');

const mockAssessedSectionResultSchema = z.object({
  ...mockSectionCountsShape,
  status: z.literal('ASSESSED'),
  correct: z.null(),
  incorrect: z.null(),
  assessment: speakingAssessmentSchema,
}).refine((value) => value.answered + value.unanswered + value.invalid === value.total, 'Mock section counts must add up to total.');

const mockWritingAssessedSectionResultSchema = z.object({
  ...mockSectionCountsShape,
  status: z.literal('ASSESSED'),
  correct: z.null(),
  incorrect: z.null(),
  writingAssessment: writingAssessmentSchema,
}).refine((value) => value.answered + value.unanswered + value.invalid === value.total, 'Mock section counts must add up to total.');

export const mockSectionResultSchema = z.union([
  mockScoredSectionResultSchema,
  mockUngradedSectionResultSchema,
  mockAssessedSectionResultSchema,
  mockWritingAssessedSectionResultSchema,
]);
export type MockSectionResult = z.infer<typeof mockSectionResultSchema>;

const mockResultSectionsSchema = z.object({
  LISTENING: mockSectionResultSchema,
  READING: mockSectionResultSchema,
  WRITING: mockSectionResultSchema,
  SPEAKING: mockSectionResultSchema,
});

export const mockResultSchema = z.object({
  status: z.literal('SUBMITTED'),
  submittedAt: z.string().datetime(),
  sections: mockResultSectionsSchema,
  totals: z.object({
    total: z.number().int().nonnegative(),
    answered: z.number().int().nonnegative(),
    unanswered: z.number().int().nonnegative(),
    invalid: z.number().int().nonnegative(),
    scoredTotal: z.number().int().nonnegative(),
    correct: z.number().int().nonnegative(),
    incorrect: z.number().int().nonnegative(),
  }),
  tutorFeedback: z.string().optional(),
});
export type MockResult = z.infer<typeof mockResultSchema>;

export type MockQuestionSnapshot = {
  id: string;
  title: string;
  skill: MockSkill;
  exerciseType: string;
  promptMarkdown: string;
  part: MockPart | null;
  stimuli: MockStimulusRef[];
  options: string[];
};

export const mockQuestionSnapshotSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  skill: z.enum(mockSkills),
  exerciseType: z.string(),
  promptMarkdown: z.string(),
  part: mockPartSchema.nullable(),
  stimuli: z.array(mockStimulusSchema),
  options: z.array(z.string()),
});

export type MockReadinessSnapshot = {
  id: string;
  title: string;
  status: 'DRAFT' | 'READY';
  durationSeconds: number;
  sections: Array<{ skill: MockSkill; available: number; required: number; hasStimulus: boolean; stimulusRefs: MockStimulusRef[] }>;
  blockers: string[];
};

export type LessonRoadmapMetadata = {
  courseId: 'ielts-5-to-7';
  stage: 1 | 2 | 3;
  order: number;
  fromBand: number;
  toBand: number;
  minutes: number;
  prerequisites: string[];
  checkpoint: string;
};
export type LessonRoadmapSummary = {
  id: string;
  title: string;
  skill: Skill;
  objectives: string[];
  roadmap: LessonRoadmapMetadata;
  exerciseCount: number;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
};
export type LessonRoadmapDetail = LessonRoadmapSummary & {
  bodyMarkdown: string;
  references: Array<{ sourceId: string; title: string; sha256: string | null; locator: string }>;
  exercises: Array<{ id: string; type: string; prompt: string; options: string[] }>;
};
export type LessonBandTier = 'FOUNDATION' | 'BRIDGE' | 'TARGET';
export type LessonQuestionType =
  | 'TFNG_YNNG'
  | 'MATCHING'
  | 'COMPLETION'
  | 'MCQ'
  | 'MAP_DIAGRAM'
  | 'TASK_1'
  | 'TASK_2'
  | 'PART_1_3'
  | 'GRAMMAR_CORE'
  | 'VOCAB_CORE';

export type LessonLibrarySummary = {
  id: string;
  title: string;
  skill: Skill;
  lessonType: 'DERIVED';
  objectives: string[];
  summary: string;
  sourceTitle: string;
  readingMinutes: number;
  exerciseCount: number;
  bandTier: LessonBandTier;
  questionTypes: LessonQuestionType[];
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
};
export type LessonDetail = Omit<LessonRoadmapDetail, 'roadmap'> & {
  lessonType: 'ROADMAP' | 'DERIVED';
  roadmap: LessonRoadmapMetadata | null;
  sourceTitle?: string;
  bandTier?: LessonBandTier;
  questionTypes?: LessonQuestionType[];
};

export type ExplainMistakeRequest = {
  exerciseId?: string;
  skill: Skill;
  prompt: string;
  userAnswer: string;
  correctAnswer: string;
  passageOrTranscript?: string;
};

export type ExplainMistakeReply = {
  trapType: string;
  whyWrong: string;
  howToSpot: string;
  keyEvidence: string;
  mode: 'PROVIDER' | 'DETERMINISTIC_FALLBACK';
};

export type UpgradeSpeakingRequest = {
  part: 'PART_1' | 'PART_2' | 'PART_3';
  prompt: string;
  transcript: string;
};

export type UpgradeSpeakingReply = {
  upgradedResponse: string;
  keyUpgrades: Array<{ original: string; upgraded: string; reason: string }>;
  vocabularyCards: Array<{ lemma: string; meaning: string; example: string }>;
  mode: 'PROVIDER' | 'DETERMINISTIC_FALLBACK';
};

export type DailyStudyBrief = {
  headline: string;
  weakestSkill: Skill | null;
  dueVocabCount: number;
  activeErrorsCount: number;
  actionSteps: string[];
};

export type MockSessionSnapshot = {
  id: string;
  revision: number;
  status: 'CREATED' | 'ACTIVE' | 'EXPIRED' | 'SUBMITTED';
  options: MockSessionOptions;
  startedAt: string | null;
  expiresAt: string | null;
  remainingSeconds: number;
  durationSeconds: number;
  lastSavedAt: string | null;
  questions: Record<MockSkill, MockQuestionSnapshot[]>;
  response: MockResponse;
  result: MockResult | null;
};

export const mockSessionSnapshotSchema = z.object({
  id: z.string().min(1),
  revision: mockSessionRevisionSchema,
  status: z.enum(['CREATED', 'ACTIVE', 'EXPIRED', 'SUBMITTED']),
  options: mockSessionOptionsSchema.default({}),
  startedAt: z.string().datetime().nullable(),
  expiresAt: z.string().datetime().nullable(),
  remainingSeconds: z.number().int().nonnegative(),
  durationSeconds: z.number().int().positive(),
  lastSavedAt: z.string().datetime().nullable(),
  questions: z.object({
    LISTENING: z.array(mockQuestionSnapshotSchema),
    READING: z.array(mockQuestionSnapshotSchema),
    WRITING: z.array(mockQuestionSnapshotSchema),
    SPEAKING: z.array(mockQuestionSnapshotSchema),
  }),
  response: mockResponseSchema,
  result: mockResultSchema.nullable(),
});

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

export const vocabularyReviewAnswerSchema = z.object({
  answer: z.string().trim().min(1).max(160),
}).strict();
export type VocabularyReviewAnswer = z.infer<typeof vocabularyReviewAnswerSchema>;

export const vocabularyReviewItemSchema = z.object({
  id: z.string().min(1),
  lemma: z.string().min(1),
  partOfSpeech: z.string().nullable(),
  definition: z.string().min(1),
  definitionVi: z.string().nullable(),
  prompt: z.string().min(1),
  letterCount: z.number().int().positive(),
  status: z.enum(vocabularyStatus),
  masteryScore: z.number().min(0).max(1),
  nextReviewAt: z.string().datetime().nullable(),
});
export type VocabularyReviewItem = z.infer<typeof vocabularyReviewItemSchema>;

export const vocabularyReviewSnapshotSchema = z.object({
  items: z.array(vocabularyReviewItemSchema),
  dueCount: z.number().int().nonnegative(),
});
export type VocabularyReviewSnapshot = z.infer<typeof vocabularyReviewSnapshotSchema>;

export const vocabularyReviewResultSchema = z.object({
  id: z.string().min(1),
  correct: z.boolean(),
  expected: z.string().min(1),
  status: z.enum(vocabularyStatus),
  masteryScore: z.number().min(0).max(1),
  nextReviewAt: z.string().datetime(),
});
export type VocabularyReviewResult = z.infer<typeof vocabularyReviewResultSchema>;

export const shadowingCaptionSchema = z.object({
  id: z.string().trim().min(1).max(120),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().positive(),
  text: z.string().trim().min(1).max(500),
}).refine((value) => value.endMs > value.startMs, 'Shadowing caption end must follow start.');
export type ShadowingCaption = z.infer<typeof shadowingCaptionSchema>;

export const shadowingClipCreateSchema = z.object({
  youtubeUrl: z.string().trim().url().max(1000),
  title: z.string().trim().max(200).optional(),
  captionsText: z.string().max(500000).optional(),
}).strict();
export type ShadowingClipCreateInput = z.infer<typeof shadowingClipCreateSchema>;

export const shadowingClipSnapshotSchema = z.object({
  id: z.string().min(1),
  youtubeVideoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  sourceUrl: z.string().url(),
  title: z.string().nullable(),
  captions: z.array(shadowingCaptionSchema).min(1).max(500),
  createdAt: z.string().datetime(),
});
export type ShadowingClipSnapshot = z.infer<typeof shadowingClipSnapshotSchema>;

export const shadowingAttemptSnapshotSchema = z.object({
  id: z.string().min(1),
  clipId: z.string().min(1),
  captionId: z.string().min(1),
  targetText: z.string().min(1),
  status: z.enum(['ACTIVE', 'COMPLETED', 'FAILED']),
  recordingRef: z.string().startsWith('/api/v1/shadowing/attempts/').nullable(),
  transcript: z.string().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  error: z.string().nullable(),
});
export type ShadowingAttemptSnapshot = z.infer<typeof shadowingAttemptSnapshotSchema>;

export type PlanAllocation = {
  skill: Skill;
  minutes: number;
  priority: number;
  objective: string;
  reason: string;
  diagnosticId?: string;
  planMode?: 'TUTOR' | 'DETERMINISTIC_FALLBACK';
  taskId?: string;
  taskStatus?: 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'SKIPPED';
  taskStartedAt?: string | null;
  taskCompletedAt?: string | null;
  taskDurationSeconds?: number;
  taskAccuracy?: number | null;
  lesson?: {
    id: string;
    title: string;
    provenance: {
      sourceId: string;
      sourceTitle: string;
      rights: string;
      locator: string | null;
    };
  } | null;
  exercises?: Array<{
    id: string;
    title: string;
    type: string;
    provenance: {
      sourceId: string;
      sourceTitle: string;
      rights: string;
      locator: string | null;
    };
  }>;
};

export const planAllocationSchema = z.object({
  skill: z.enum(skills),
  minutes: z.number().int().positive(),
  priority: z.number().min(0).max(1),
  objective: z.string(),
  reason: z.string(),
  diagnosticId: z.string().optional(),
  planMode: z.enum(['TUTOR', 'DETERMINISTIC_FALLBACK']).optional(),
  taskId: z.string().optional(),
  taskStatus: z.enum(['PENDING', 'ACTIVE', 'COMPLETED', 'SKIPPED']).optional(),
  taskStartedAt: z.string().datetime().nullable().optional(),
  taskCompletedAt: z.string().datetime().nullable().optional(),
  taskDurationSeconds: z.number().int().min(0).optional(),
  taskAccuracy: z.number().min(0).max(1).nullable().optional(),
  lesson: z.object({
    id: z.string(),
    title: z.string(),
    provenance: z.object({
      sourceId: z.string(),
      sourceTitle: z.string(),
      rights: z.string(),
      locator: z.string().nullable(),
    }),
  }).nullable().optional(),
  exercises: z.array(z.object({
    id: z.string(),
    title: z.string(),
    type: z.string(),
    provenance: z.object({
      sourceId: z.string(),
      sourceTitle: z.string(),
      rights: z.string(),
      locator: z.string().nullable(),
    }),
  })).max(3).optional(),
});

export const studyPlanSnapshotSchema = z.object({
  id: z.string(),
  status: z.enum(['ACTIVE', 'COMPLETED', 'SUPERSEDED']),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  rationale: z.string(),
  diagnosticId: z.string().nullable(),
  mode: z.enum(['TUTOR', 'DETERMINISTIC_FALLBACK']).optional(),
  jobStatus: studyPlanJobStatusSchema.nullable().optional(),
  jobAttempts: z.number().int().min(0).optional(),
  fallbackReason: z.string().nullable().optional(),
  jobUpdatedAt: z.string().datetime().nullable().optional(),
  allocations: z.array(planAllocationSchema),
});
export type StudyPlanSnapshot = z.infer<typeof studyPlanSnapshotSchema>;

export type DashboardSnapshot = {
  profile: ProfileSnapshot;
  currentOverallBand: number;
  skills: SkillSnapshot[];
  plan: {
    id: string;
    startDate: string;
    endDate: string;
    rationale: string;
    diagnosticId: string | null;
    mode?: 'TUTOR' | 'DETERMINISTIC_FALLBACK';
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
