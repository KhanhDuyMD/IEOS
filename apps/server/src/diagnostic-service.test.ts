import { describe, expect, it, vi } from 'vitest';
import type { PracticeExerciseSnapshot, Skill } from '@ielts/shared';
import { diagnosticSubmitSchema } from '@ielts/shared';
import { completeDiagnostic, startDiagnostic } from './diagnostic-service';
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
    LISTENING: ['mcq', 'short-answer', 'error-correction', 'mcq'].map((type, index) => exercise(`listening-${index + 1}`, 'LISTENING', type)),
    READING: ['mcq', 'short-answer', 'error-correction', 'mcq'].map((type, index) => exercise(`reading-${index + 1}`, 'READING', type)),
    WRITING: [exercise('writing-1', 'WRITING', 'writing-prompt'), exercise('writing-2', 'WRITING', 'writing-prompt')],
    SPEAKING: [1, 2, 3, 4].map((index) => exercise(`speaking-${index}`, 'SPEAKING', 'speaking-prompt')),
    GRAMMAR: ['mcq', 'short-answer', 'error-correction', 'mcq'].map((type, index) => exercise(`grammar-${index + 1}`, 'GRAMMAR', type)),
    VOCABULARY: ['mcq', 'short-answer'].map((type, index) => exercise(`vocabulary-${index + 1}`, 'VOCABULARY', type)),
  };
}

function prismaFor(bank: Record<Skill, PracticeExerciseSnapshot[]>) {
  type FakeSession = Record<string, unknown> & { attempts: Array<Record<string, unknown>> };
  const sessions: FakeSession[] = [];
  const attempts: Array<Record<string, unknown>> = [];
  const exercises = new Map(Object.values(bank).flat().map((item) => [item.id, item]));
  const tx = {
      studySession: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const session: FakeSession = { ...data, id: `session-${String(data.skill).toLowerCase()}`, startedAt: new Date('2026-09-18T00:00:00.000Z'), attempts: [] };
        sessions.push(session);
        return session;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const session = sessions.find((item) => item.id === where.id);
        if (session) Object.assign(session, data);
        return session;
      }),
    },
    exercise: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const item = exercises.get(where.id);
        return item ? { id: item.id, skill: item.skill, exerciseType: item.exerciseType, answerKeyJson: JSON.stringify({ answer: 'correct' }) } : null;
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
      findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'skill-state', estimatedBand: 5, confidence: 0.2, evidenceCount: 0 }),
      update: vi.fn().mockResolvedValue({}),
    },
    skillAssessmentHistory: { create: vi.fn().mockResolvedValue({}) },
  };
  return {
    sessions,
    attempts,
    tx,
    prisma: {
      studySession: { findMany: vi.fn().mockImplementation(async () => sessions) },
      attempt: { findMany: vi.fn(async ({ where }: { where: { sessionId: { in: string[] } } }) => attempts.filter((item) => where.sessionId.in.includes(String(item.sessionId)))) },
      $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx),
    },
  };
}

describe('Diagnostic service', () => {
  it('selects the requested bank questions, preserves session metadata, and accepts 16 answers', async () => {
    const bank = diagnosticBank();
    getPracticeExercisesMock.mockImplementation(async (_prisma, skill) => bank[skill as Skill]);
    const fixture = prismaFor(bank);

    const snapshot = await startDiagnostic(fixture.prisma as never);
    const counts = Object.fromEntries([...new Set(snapshot.items.map((item) => item.skill))].map((skill) => [skill, snapshot.items.filter((item) => item.skill === skill).length]));

    expect(counts).toMatchObject({ LISTENING: 3, READING: 3, WRITING: 1, SPEAKING: 3, GRAMMAR: 3, VOCABULARY: 2 });
    expect(fixture.sessions).toHaveLength(6);
    for (const session of fixture.sessions) {
      const metadata = JSON.parse(String(session.metadataJson)) as { exerciseIds: string[] };
      expect(metadata.exerciseIds).toEqual(snapshot.items.filter((item) => item.skill === session.skill).map((item) => item.exercise.id));
    }

    const answers = [...snapshot.items].reverse().map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' }));
    const result = await completeDiagnostic(fixture.prisma as never, snapshot.groupId, { answers });

    expect(result).toMatchObject({ total: 15, scored: 11 });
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
});
