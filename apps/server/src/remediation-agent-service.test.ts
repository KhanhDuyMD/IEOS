import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

const mocks = vi.hoisted(() => ({
  getProviderConfig: vi.fn(),
  recordAgentRun: vi.fn(),
  structured: vi.fn(),
  createProvider: vi.fn(),
}));

vi.mock('@ielts/ai-core', () => ({
  createProvider: mocks.createProvider,
}));
vi.mock('./agent-log', () => ({ recordAgentRun: mocks.recordAgentRun }));
vi.mock('./repositories', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./repositories')>();
  return { ...actual, getProviderConfig: mocks.getProviderConfig };
});

import { buildRemediationPlan, remediationRequestSchema } from './remediation-agent-service';

function createPrismaMock(overrides?: {
  attempts?: unknown[];
  errorPatterns?: unknown[];
  lessons?: unknown[];
  completedSessions?: unknown[];
}): PrismaClient {
  return {
    attempt: { findMany: vi.fn().mockResolvedValue(overrides?.attempts ?? []) },
    errorPattern: { findMany: vi.fn().mockResolvedValue(overrides?.errorPatterns ?? []) },
    lesson: { findMany: vi.fn().mockResolvedValue(overrides?.lessons ?? []) },
    studySession: { findMany: vi.fn().mockResolvedValue(overrides?.completedSessions ?? []) },
  } as unknown as PrismaClient;
}

describe('remediation-agent-service', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getProviderConfig.mockResolvedValue(null);
    mocks.recordAgentRun.mockResolvedValue(undefined);
    mocks.createProvider.mockReturnValue({
      type: 'MOCK',
      model: 'mock-ielts',
      structured: mocks.structured,
    });
  });

  it('validates request defaults with remediationRequestSchema', () => {
    expect(remediationRequestSchema.parse({})).toEqual({
      source: 'RECENT',
      maxLessons: 3,
    });
  });

  it('returns deterministic Vietnamese fallback on empty history and prefers uncompleted DERIVED lessons', async () => {
    const prisma = createPrismaMock({
      lessons: [
        {
          id: 'roadmap-1',
          title: 'Lộ trình cơ bản',
          skill: 'READING',
          lessonType: 'ROADMAP',
          objectivesJson: '["Đọc hiểu"]',
          bodyMarkdown: 'Nội dung lộ trình',
          _count: { exercises: 3 },
        },
        {
          id: 'derived-completed',
          title: 'Reading: Skimming',
          skill: 'READING',
          lessonType: 'DERIVED',
          objectivesJson: '["Skimming"]',
          bodyMarkdown: 'Skim paragraphs quickly',
          _count: { exercises: 4 },
        },
        {
          id: 'derived-uncompleted',
          title: 'Reading: Inference and Attitude',
          skill: 'READING',
          lessonType: 'DERIVED',
          objectivesJson: '["Identify writer attitude"]',
          bodyMarkdown: 'Detect hedging and inference cues.',
          _count: { exercises: 5 },
        },
      ],
      completedSessions: [
        { metadataJson: JSON.stringify({ kind: 'lesson-roadmap', lessonId: 'derived-completed' }) },
      ],
    });

    const result = await buildRemediationPlan(prisma, { source: 'RECENT', maxLessons: 2 });

    expect(result.weakSignals).toEqual([]);
    expect(result.provider).toEqual({
      type: 'MOCK',
      model: 'mock-ielts',
      mode: 'DETERMINISTIC_FALLBACK',
    });
    expect(result.diagnosis).toContain('Chưa ghi nhận lỗi sai gần đây');
    expect(result.actionSteps.length).toBeGreaterThanOrEqual(2);
    expect(result.recommendedLessons).toHaveLength(2);
    expect(result.recommendedLessons[0]!.id).toBe('derived-uncompleted');
    expect(mocks.structured).not.toHaveBeenCalled();
  });

  it('matches weak signals from attempts and error patterns to select targeted lessons', async () => {
    const prisma = createPrismaMock({
      attempts: [
        {
          id: 'att-1',
          sessionId: 'mock-sess-1',
          metadataJson: JSON.stringify({ mock: true, skill: 'READING' }),
          session: { mode: 'MOCK', skill: 'LISTENING' },
          exercise: {
            id: 'ex-1',
            skill: 'READING',
            exerciseType: 'tfng',
            title: 'True False Not Given: Hedging & Negation',
            promptMarkdown: 'Decide if the statement agrees with the passage.',
            tagsJson: '["tfng","hedging"]',
          },
        },
      ],
      errorPatterns: [
        {
          id: 'ep-1',
          skill: 'READING',
          category: 'comprehension',
          subtype: 'tfng hedging trap',
          occurrenceCount: 4,
        },
      ],
      lessons: [
        {
          id: 'grammar-modals',
          title: 'Grammar: Modals of Obligation',
          skill: 'GRAMMAR',
          lessonType: 'DERIVED',
          objectivesJson: '["Use modals"]',
          bodyMarkdown: 'Must, have to, should.',
          _count: { exercises: 4 },
        },
        {
          id: 'reading-maps',
          title: 'Reading: Flowcharts and Maps',
          skill: 'READING',
          lessonType: 'DERIVED',
          objectivesJson: '["Read diagrams"]',
          bodyMarkdown: 'Follow spatial markers.',
          _count: { exercises: 4 },
        },
        {
          id: 'reading-tfng-hedging',
          title: 'Reading Nuance: Indirect Negation and Hedging in TFNG',
          skill: 'READING',
          lessonType: 'DERIVED',
          objectivesJson: '["Avoid TFNG hedging traps"]',
          bodyMarkdown: 'Pay attention to hedging qualifiers in TFNG questions.',
          _count: { exercises: 6 },
        },
      ],
    });

    const result = await buildRemediationPlan(prisma, {
      source: 'MOCK',
      sessionId: 'mock-sess-1',
      maxLessons: 2,
    });

    expect(result.weakSignals.length).toBeGreaterThanOrEqual(2);
    expect(result.weakSignals[0]).toMatchObject({
      skill: 'READING',
      source: 'ERROR_PATTERN',
      count: 4,
    });
    expect(result.recommendedLessons[0]).toMatchObject({
      id: 'reading-tfng-hedging',
      skill: 'READING',
      exerciseCount: 6,
    });
    expect(result.recommendedLessons[0]!.reason).toContain('Reading');
    expect(result.diagnosis).toContain('bài thi thử (Mock)');
  });

  it('logs AgentRun with RemediationCoach role and survives logging errors or provider failures', async () => {
    mocks.getProviderConfig.mockResolvedValue({
      name: 'openai',
      providerType: 'OPENAI_COMPATIBLE',
      baseUrl: 'http://localhost:11434/v1',
      apiKey: 'secret',
      strongModel: 'gpt-4o',
      fastModel: 'gpt-4o-mini',
    });
    mocks.createProvider.mockReturnValue({
      type: 'OPENAI_COMPATIBLE',
      model: 'gpt-4o-mini',
      structured: mocks.structured,
    });
    mocks.structured.mockRejectedValue(new Error('Provider timeout'));
    mocks.recordAgentRun.mockRejectedValue(new Error('DB write failed'));

    const prisma = createPrismaMock({
      lessons: [
        {
          id: 'writing-cohesion',
          title: 'Writing Task 2: Cohesion',
          skill: 'WRITING',
          lessonType: 'DERIVED',
          objectivesJson: '["Improve cohesion"]',
          bodyMarkdown: 'Linking devices.',
          _count: { exercises: 3 },
        },
      ],
    });

    const result = await buildRemediationPlan(prisma, { source: 'PRACTICE', skill: 'WRITING', maxLessons: 1 });

    expect(result.provider.mode).toBe('DETERMINISTIC_FALLBACK');
    expect(result.recommendedLessons).toHaveLength(1);
    expect(mocks.recordAgentRun).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        agentRole: 'RemediationCoach',
        promptVersion: 'remediation-coach-v1',
        provider: 'OPENAI_COMPATIBLE',
        model: 'gpt-4o-mini',
        status: 'FALLBACK',
        errorMessage: 'Provider timeout',
        trace: expect.objectContaining({
          source: 'PRACTICE',
          skill: 'WRITING',
          maxLessons: 1,
          recommendedLessonIds: ['writing-cohesion'],
          mode: 'DETERMINISTIC_FALLBACK',
        }),
      }),
    );
  });

  it('uses validated live provider output when non-mock provider succeeds', async () => {
    mocks.getProviderConfig.mockResolvedValue({
      name: 'ollama',
      providerType: 'OLLAMA',
      baseUrl: 'http://127.0.0.1:11434',
      apiKey: null,
      strongModel: 'qwen2.5:14b',
      fastModel: 'qwen2.5:7b',
    });
    mocks.createProvider.mockReturnValue({
      type: 'OLLAMA',
      model: 'qwen2.5:7b',
      structured: mocks.structured,
    });
    mocks.structured.mockResolvedValue({
      diagnosis: 'Bạn đang gặp khó khăn ở dạng bài Listening Map Labelling do chưa quen định hướng không gian.',
      actionSteps: [
        'Học ngay bài Listening: Multi-level Maps để nắm từ vựng chỉ phương hướng.',
        'Nghe lại đoạn audio sai và ghi chú các từ chỉ vị trí trước khi chọn đáp án.',
      ],
    });

    const prisma = createPrismaMock({
      lessons: [
        {
          id: 'listening-maps',
          title: 'Listening: Multi-level Maps',
          skill: 'LISTENING',
          lessonType: 'DERIVED',
          objectivesJson: '["Map labelling"]',
          bodyMarkdown: 'Follow spatial cues.',
          _count: { exercises: 4 },
        },
      ],
    });

    const result = await buildRemediationPlan(prisma, { source: 'RECENT', skill: 'LISTENING', maxLessons: 1 });

    expect(result.provider).toEqual({
      type: 'OLLAMA',
      model: 'qwen2.5:7b',
      mode: 'PROVIDER',
    });
    expect(result.diagnosis).toContain('Listening Map Labelling');
    expect(result.actionSteps).toHaveLength(2);
    expect(mocks.recordAgentRun).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        agentRole: 'RemediationCoach',
        promptVersion: 'remediation-coach-v1',
        status: 'SUCCESS',
      }),
    );
  });
});
