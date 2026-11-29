import { describe, expect, it, vi } from 'vitest';
import type { PracticeExerciseSnapshot, Skill } from '@ielts/shared';
import { diagnosticSubmitSchema } from '@ielts/shared';
import { completeDiagnostic, completeDiagnosticRetest, startDiagnostic, startDiagnosticRetest } from './diagnostic-service';
import { getPracticeExercises } from './repositories';

vi.mock('./repositories', () => ({ getPracticeExercises: vi.fn() }));

const getPracticeExercisesMock = vi.mocked(getPracticeExercises);
const enqueueDiagnosticStudyPlanMock = vi.hoisted(() => vi.fn().mockResolvedValue({}));

vi.mock('./tutor-service', () => ({ enqueueDiagnosticStudyPlan: enqueueDiagnosticStudyPlanMock }));

function exercise(id: string, skill: Skill, exerciseType: string): PracticeExerciseSnapshot {
  return {
    id,
    title: id,
    skill,
    exerciseType,
    promptMarkdown: id,
    options: [],
    explanation: '',
    placeholder: '',
    lesson: null,
  };
}

function diagnosticBank(): Record<Skill, PracticeExerciseSnapshot[]> {
  return {
    LISTENING: [
      { ...exercise('listening-audio', 'LISTENING', 'mcq'), media: { kind: 'audio', url: '/audio/listening.mp3', transcript: 'spoken words' } },
      ...['mcq', 'short-answer', 'error-correction', 'mcq'].map((type, index) => exercise(`listening-${index + 1}`, 'LISTENING', type)),
    ],
    READING: ['mcq', 'short-answer', 'error-correction', 'mcq'].map((type, index) => exercise(`reading-${index + 1}`, 'READING', type)),
    WRITING: [exercise('writing-1', 'WRITING', 'writing-prompt'), exercise('writing-2', 'WRITING', 'writing-prompt')],
    SPEAKING: [1, 2, 3, 4].map((index) => exercise(`speaking-${index}`, 'SPEAKING', 'speaking-prompt')),
    GRAMMAR: ['mcq', 'short-answer', 'error-correction', 'mcq'].map((type, index) => exercise(`grammar-${index + 1}`, 'GRAMMAR', type)),
    VOCABULARY: ['mcq', 'short-answer'].map((type, index) => exercise(`vocabulary-${index + 1}`, 'VOCABULARY', type)),
  };
}

function prismaFor(bank: Record<Skill, PracticeExerciseSnapshot[]>, answerKeys: Record<string, { answer: unknown; kind?: string }> = {}) {
  type FakeSession = Record<string, unknown> & { attempts: Array<Record<string, unknown>> };
  const sessions: FakeSession[] = [];
  const attempts: Array<Record<string, unknown>> = [];
  const exercises = new Map(Object.values(bank).flat().map((item) => [item.id, item]));
  const tx = {
      studySession: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const priorSessions = sessions.filter((item) => item.skill === data.skill).length;
        const session: FakeSession = { ...data, id: `session-${String(data.skill).toLowerCase()}${priorSessions ? `-${priorSessions + 1}` : ''}`, startedAt: new Date('2026-09-18T00:00:00.000Z'), attempts: [] };
        sessions.push(session);
        return session;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const session = sessions.find((item) => item.id === where.id);
        if (session) Object.assign(session, data);
        return session;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id: string | { in: string[] }; status?: string }; data: Record<string, unknown> }) => {
        const ids = typeof where.id === 'string' ? [where.id] : where.id.in;
        const matched = sessions.filter((item) => ids.includes(String(item.id)) && (!where.status || item.status === where.status));
        matched.forEach((item) => Object.assign(item, data));
        return { count: matched.length };
      }),
      findMany: vi.fn(async () => sessions),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => sessions.find((item) => item.id === where.id) ?? null),
    },
    exercise: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const item = exercises.get(where.id);
        const answerKey = answerKeys[where.id] ?? { answer: 'correct' };
        return item ? {
          id: item.id,
          skill: item.skill,
          exerciseType: item.exerciseType,
          answerKeyJson: JSON.stringify({ answer: answerKey.answer }),
          payloadJson: JSON.stringify({ metadata: { answerKey: { kind: answerKey.kind } } }),
        } : null;
      }),
    },
    attempt: {
      findMany: vi.fn(async ({ where }: { where: { sessionId: { in: string[] } } }) => attempts.filter((item) => where.sessionId.in.includes(String(item.sessionId)))),
      findUnique: vi.fn(async ({ where }: { where: { sessionId_draftNumber: { sessionId: string; draftNumber: number } } }) => attempts.find((item) => item.sessionId === where.sessionId_draftNumber.sessionId && item.draftNumber === where.sessionId_draftNumber.draftNumber) ?? null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const attempt = { id: `attempt-${attempts.length + 1}`, ...data };
        attempts.push(attempt);
        const session = sessions.find((item) => item.id === data.sessionId);
        session?.attempts.push(attempt);
        return attempt;
      }),
    },
    skillState: {
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { learnerId_skill: { skill: string } } }) => ({ id: where.learnerId_skill.skill.toLowerCase(), estimatedBand: 5, confidence: 0.2, evidenceCount: 0 })),
      update: vi.fn().mockResolvedValue({}),
    },
    skillAssessmentHistory: { create: vi.fn().mockResolvedValue({}) },
  };
  return {
    sessions,
    attempts,
    tx,
    prisma: {
      studySession: {
        create: tx.studySession.create,
        findMany: vi.fn().mockImplementation(async () => sessions),
        findFirst: vi.fn(async ({ where }: { where: { status?: string; metadataJson: { contains: string } } }) => sessions.find((item) => (!where.status || item.status === where.status) && String(item.metadataJson).includes(where.metadataJson.contains)) ?? null),
      },
      attempt: { findMany: vi.fn(async ({ where }: { where: { sessionId: { in: string[] } } }) => attempts.filter((item) => where.sessionId.in.includes(String(item.sessionId)))) },
      $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => {
        const sessionStates = new Map(sessions.map((session) => [session, { ...session, attempts: [...session.attempts] }]));
        const attemptState = [...attempts];
        try {
          return await callback(tx);
        } catch (error) {
          for (const [session, state] of sessionStates) Object.assign(session, state);
          sessions.splice(0, sessions.length, ...sessionStates.keys());
          attempts.splice(0, attempts.length, ...attemptState);
          throw error;
        }
      },
    },
  };
}

describe('Diagnostic service', () => {
  it('prefers previously unused questions when starting another baseline', async () => {
    const bank = diagnosticBank();
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const fixture = prismaFor(bank);
    const first = await startDiagnostic(fixture.prisma as never);
    const second = await startDiagnostic(fixture.prisma as never);
    const prior = new Set(first.items.filter((item) => item.skill === 'READING').map((item) => item.exercise.id));
    expect(second.items.filter((item) => item.skill === 'READING')[0]?.exercise.id).not.toBe([...prior][0]);
    expect(prior.has(second.items.filter((item) => item.skill === 'READING')[0]!.exercise.id)).toBe(false);
  });
  it('selects the requested bank questions, preserves session metadata, and accepts 16 answers', async () => {
    const bank = diagnosticBank();
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const fixture = prismaFor(bank);

    const snapshot = await startDiagnostic(fixture.prisma as never);
    const counts = Object.fromEntries([...new Set(snapshot.items.map((item) => item.skill))].map((skill) => [skill, snapshot.items.filter((item) => item.skill === skill).length]));

    expect(counts).toMatchObject({ LISTENING: 3, READING: 3, WRITING: 1, SPEAKING: 3, GRAMMAR: 3, VOCABULARY: 2 });
    expect(snapshot.items.some((item) => item.exercise.id === 'listening-audio')).toBe(false);
    expect(fixture.sessions).toHaveLength(6);
    for (const session of fixture.sessions) {
      const metadata = JSON.parse(String(session.metadataJson)) as { exerciseIds: string[] };
      expect(metadata.exerciseIds).toEqual(snapshot.items.filter((item) => item.skill === session.skill).map((item) => item.exercise.id));
    }

    const answers = [...snapshot.items].reverse().map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' }));
    const result = await completeDiagnostic(fixture.prisma as never, snapshot.groupId, { answers });

    expect(result).toMatchObject({ total: 15, scored: 8 });
    const listeningResults = result.items.filter((item) => item.skill === 'LISTENING');
    expect(listeningResults.every((item) => item.isCorrect === null && item.feedback.includes('Không cập nhật band Listening'))).toBe(true);
    expect(fixture.tx.skillState.update.mock.calls.some(([argument]) => argument.where.id === 'listening')).toBe(false);

    const retest = await startDiagnosticRetest(fixture.prisma as never, 'LISTENING');
    expect(retest.items.map((item) => item.exercise.id)).toEqual(['listening-4', 'listening-1', 'listening-2']);
    const retestResult = await completeDiagnosticRetest(fixture.prisma as never, retest.groupId, {
      answers: retest.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' })),
    });
    expect(retestResult).toMatchObject({ scored: 0, total: 3 });
    expect(retestResult.items.every((item) => item.isCorrect === null && item.feedback.includes('Không cập nhật band Listening'))).toBe(true);
    expect(fixture.tx.skillState.update.mock.calls.some(([argument]) => argument.where.id === 'listening')).toBe(false);
    expect(enqueueDiagnosticStudyPlanMock).toHaveBeenCalledWith(fixture.prisma, snapshot.groupId);
    expect(fixture.attempts.filter((attempt) => attempt.sessionId === 'session-listening').map((attempt) => attempt.draftNumber).sort()).toEqual([1, 2, 3]);
    expect(fixture.attempts.filter((attempt) => attempt.sessionId === 'session-speaking').every((attempt) => attempt.isCorrect === null)).toBe(true);
    expect(() => diagnosticSubmitSchema.parse({ answers: Array.from({ length: 16 }, (_, index) => ({ skill: 'LISTENING', exerciseId: `exercise-${index}`, answer: 'x' })) })).not.toThrow();
    expect(() => diagnosticSubmitSchema.parse({ answers: Array.from({ length: 17 }, (_, index) => ({ skill: 'LISTENING', exerciseId: `exercise-${index}`, answer: 'x' })) })).toThrow();
  });

  it('rejects an answer whose exercise belongs to another skill session', async () => {
    const bank = diagnosticBank();
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const fixture = prismaFor(bank);
    const snapshot = await startDiagnostic(fixture.prisma as never);
    const writing = snapshot.items.find((item) => item.skill === 'WRITING')!;

    await expect(completeDiagnostic(fixture.prisma as never, snapshot.groupId, {
      answers: [{ skill: 'LISTENING', exerciseId: writing.exercise.id, answer: 'x' }],
    })).rejects.toThrow('Diagnostic exercise is not part of this session');
  });

  it('returns Diagnostic result without waiting for Tutor planner completion', async () => {
    const bank = diagnosticBank();
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    enqueueDiagnosticStudyPlanMock.mockReturnValueOnce(new Promise(() => undefined));
    const fixture = prismaFor(bank);
    const snapshot = await startDiagnostic(fixture.prisma as never);
    const answers = snapshot.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' }));

    await expect(completeDiagnostic(fixture.prisma as never, snapshot.groupId, { answers })).resolves.toMatchObject({ status: 'COMPLETED' });
  });

  it('returns persisted result when Diagnostic is submitted twice', async () => {
    const bank = diagnosticBank();
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const fixture = prismaFor(bank);
    const snapshot = await startDiagnostic(fixture.prisma as never);
    const answers = snapshot.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' }));

    const first = await completeDiagnostic(fixture.prisma as never, snapshot.groupId, { answers });
    const stateUpdates = fixture.tx.skillState.update.mock.calls.length;
    const historyWrites = fixture.tx.skillAssessmentHistory.create.mock.calls.length;
    const second = await completeDiagnostic(fixture.prisma as never, snapshot.groupId, { answers });

    expect(second).toEqual(first);
    expect(fixture.tx.skillState.update).toHaveBeenCalledTimes(stateUpdates);
    expect(fixture.tx.skillAssessmentHistory.create).toHaveBeenCalledTimes(historyWrites);
  });

  it('rejects incomplete submissions before completing sessions', async () => {
    const bank = diagnosticBank();
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const fixture = prismaFor(bank);
    const snapshot = await startDiagnostic(fixture.prisma as never);
    const answers = snapshot.items.slice(0, -1).map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' }));

    await expect(completeDiagnostic(fixture.prisma as never, snapshot.groupId, { answers })).rejects.toThrow('Diagnostic answers incomplete');
    expect(fixture.tx.studySession.update).not.toHaveBeenCalled();
  });

  it('prefers unused retest questions and excludes repeated answers from band evidence', async () => {
    const bank = diagnosticBank();
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const fixture = prismaFor(bank);
    await startDiagnostic(fixture.prisma as never);
    const retest = await startDiagnosticRetest(fixture.prisma as never, 'READING');

    expect(retest.items.map((item) => item.exercise.id)).toEqual(['reading-4', 'reading-1', 'reading-2']);
    const retestSession = fixture.sessions.find((item) => String(item.metadataJson).includes(retest.groupId))!;
    expect(JSON.parse(String(retestSession.metadataJson)).repeatedExerciseIds).toEqual(['reading-1', 'reading-2']);
    const readingUpdatesBefore = fixture.tx.skillState.update.mock.calls.filter(([argument]) => argument.where.id === 'reading').length;

    const result = await completeDiagnosticRetest(fixture.prisma as never, retest.groupId, {
      answers: retest.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' })),
    });

    expect(result).toMatchObject({ scored: 1, total: 3 });
    expect(result.items[0]).toMatchObject({ isCorrect: true, feedback: 'Đúng.' });
    expect(result.items.slice(1).every((item) => item.isCorrect === null && item.feedback.includes('đã dùng ở Diagnostic trước'))).toBe(true);
    expect(fixture.tx.skillState.update.mock.calls.filter(([argument]) => argument.where.id === 'reading')).toHaveLength(readingUpdatesBefore + 1);
  });

  it('does not update band when retest has only previously used questions', async () => {
    const bank = diagnosticBank();
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const fixture = prismaFor(bank);
    await startDiagnostic(fixture.prisma as never);
    const retest = await startDiagnosticRetest(fixture.prisma as never, 'VOCABULARY');
    const vocabularyUpdatesBefore = fixture.tx.skillState.update.mock.calls.filter(([argument]) => argument.where.id === 'vocabulary').length;

    const result = await completeDiagnosticRetest(fixture.prisma as never, retest.groupId, {
      answers: retest.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' })),
    });

    expect(result).toMatchObject({ scored: 0, total: 2 });
    expect(result.items.every((item) => item.isCorrect === null && item.feedback.includes('đã dùng ở Diagnostic trước'))).toBe(true);
    expect(fixture.tx.skillState.update.mock.calls.filter(([argument]) => argument.where.id === 'vocabulary')).toHaveLength(vocabularyUpdatesBefore);
  });

  it('reports unavailable Listening audio when no text-only question can be presented', async () => {
    const bank = diagnosticBank();
    bank.LISTENING = [bank.LISTENING[0]!];
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const fixture = prismaFor(bank);
    const snapshot = await startDiagnostic(fixture.prisma as never);
    expect(snapshot.items.some((item) => item.skill === 'LISTENING')).toBe(false);

    const result = await completeDiagnostic(fixture.prisma as never, snapshot.groupId, {
      answers: snapshot.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' })),
    });

    expect(result.items.some((item) => item.skill === 'LISTENING')).toBe(false);
    expect(result.total).toBe(snapshot.items.length);
    expect(fixture.tx.skillState.update.mock.calls.some(([argument]) => argument.where.id === 'listening')).toBe(false);

    const retest = await startDiagnosticRetest(fixture.prisma as never, 'LISTENING');
    const retestResult = await completeDiagnosticRetest(fixture.prisma as never, retest.groupId, { answers: [] });
    expect(retestResult).toMatchObject({ items: [], total: 0, scored: 0 });
  });

  it('scores exact multi-blank answers and preserves legacy parsing and unscored skills', async () => {
    const bank = diagnosticBank();
    bank.GRAMMAR[0] = { ...bank.GRAMMAR[0]!, id: 'unit-04-ex-06' };
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const answer = ['photographer', 'factory', 'shifts'];
    const fixture = prismaFor(bank, {
      'unit-04-ex-06': { answer, kind: 'exact' },
      'grammar-2': { answer, kind: 'exact' },
      'grammar-3': { answer, kind: 'exact' },
      'vocabulary-1': { answer, kind: 'exact' },
      'vocabulary-2': { answer },
      'reading-1': { answer },
      'reading-2': { answer },
      'reading-3': { answer },
    });
    const snapshot = await startDiagnostic(fixture.prisma as never);
    const submitted: Record<string, string> = {
      'unit-04-ex-06': 'photographer; factory; shifts',
      'grammar-2': 'factory; photographer; shifts',
      'grammar-3': 'photographer; factory',
      'vocabulary-1': 'photographer; factory; shifts; extra',
      'vocabulary-2': 'photographer,factory,shifts',
      'reading-1': '["photographer","factory","shifts"]',
      'reading-2': 'photographer|factory|shifts',
      'reading-3': 'photographer\nfactory\nshifts',
    };

    const result = await completeDiagnostic(fixture.prisma as never, snapshot.groupId, {
      answers: snapshot.items.map((item) => ({
        skill: item.skill,
        exerciseId: item.exercise.id,
        answer: submitted[item.exercise.id] ?? 'correct',
      })),
    });
    const correctness = new Map(fixture.attempts.map((attempt) => [attempt.exerciseId, attempt.isCorrect]));

    expect(correctness.get('unit-04-ex-06')).toBe(true);
    expect(correctness.get('grammar-2')).toBe(false);
    expect(correctness.get('grammar-3')).toBe(false);
    expect(correctness.get('vocabulary-1')).toBe(false);
    expect(correctness.get('vocabulary-2')).toBe(true);
    expect(correctness.get('reading-1')).toBe(true);
    expect(correctness.get('reading-2')).toBe(true);
    expect(correctness.get('reading-3')).toBe(true);
    expect(result.items.filter((item) => ['LISTENING', 'WRITING', 'SPEAKING'].includes(item.skill)).every((item) => item.isCorrect === null)).toBe(true);
    expect(fixture.tx.skillState.update.mock.calls.some(([argument]) => ['listening', 'writing', 'speaking'].includes(argument.where.id))).toBe(false);
  });

  it('scores exact multi-answer fields separated by commas, pipes, and newlines', async () => {
    const bank = diagnosticBank();
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const answer = ['photographer', 'factory', 'shifts'];
    const fixture = prismaFor(bank, {
      'grammar-1': { answer, kind: 'exact' },
      'grammar-2': { answer, kind: 'exact' },
      'grammar-3': { answer, kind: 'exact' },
    });
    const snapshot = await startDiagnostic(fixture.prisma as never);
    const submitted = {
      'grammar-1': 'photographer,factory,shifts',
      'grammar-2': 'photographer|factory|shifts',
      'grammar-3': 'photographer\nfactory\nshifts',
    };

    await completeDiagnostic(fixture.prisma as never, snapshot.groupId, {
      answers: snapshot.items.map((item) => ({
        skill: item.skill,
        exerciseId: item.exercise.id,
        answer: submitted[item.exercise.id as keyof typeof submitted] ?? 'correct',
      })),
    });

    const correctness = new Map(fixture.attempts.map((attempt) => [attempt.exerciseId, attempt.isCorrect]));
    expect(correctness.get('grammar-1')).toBe(true);
    expect(correctness.get('grammar-2')).toBe(true);
    expect(correctness.get('grammar-3')).toBe(true);
  });

  it('accepts declared grammar alternatives', async () => {
    const bank = diagnosticBank();
    bank.GRAMMAR[0] = { ...bank.GRAMMAR[0]!, id: 'health-edu-grammar-02' };
    bank.GRAMMAR[1] = { ...bank.GRAMMAR[1]!, id: 'health-edu-grammar-02-to' };
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const answer = ['maintain', 'to maintain'];
    const fixture = prismaFor(bank, {
      'health-edu-grammar-02': { answer, kind: 'accepted' },
      'health-edu-grammar-02-to': { answer, kind: 'accepted' },
    });
    const snapshot = await startDiagnostic(fixture.prisma as never);
    const submitted = { 'health-edu-grammar-02': 'maintain', 'health-edu-grammar-02-to': 'to maintain' };

    await completeDiagnostic(fixture.prisma as never, snapshot.groupId, {
      answers: snapshot.items.map((item) => ({
        skill: item.skill,
        exerciseId: item.exercise.id,
        answer: submitted[item.exercise.id as keyof typeof submitted] ?? 'correct',
      })),
    });

    const correctness = new Map(fixture.attempts.map((attempt) => [attempt.exerciseId, attempt.isCorrect]));
    expect(correctness.get('health-edu-grammar-02')).toBe(true);
    expect(correctness.get('health-edu-grammar-02-to')).toBe(true);
  });
});
