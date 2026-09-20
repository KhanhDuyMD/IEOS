import { describe, expect, it, vi } from 'vitest';
import { buildMockAnalytics, getMockAnalytics, type MockAnalyticsSessionInput } from './mock-analytics-service';

const date = (value: string) => new Date(`${value}T00:00:00.000Z`);

function session(input: Partial<MockAnalyticsSessionInput> & Pick<MockAnalyticsSessionInput, 'id' | 'completedAt'>): MockAnalyticsSessionInput {
  return {
    id: input.id,
    mode: input.mode ?? 'MOCK',
    status: input.status ?? 'COMPLETED',
    completedAt: input.completedAt,
    createdAt: input.createdAt ?? input.completedAt ?? date('2026-01-01'),
    attempts: input.attempts ?? [],
  };
}

function attempt(skill: string, exerciseType: string, isCorrect: boolean | null, submittedAt: Date, answerKeyJson = '{}', answerText: string | null = null): MockAnalyticsSessionInput['attempts'][number] {
  return { isCorrect, answerText, answerJson: JSON.stringify({ answer: answerText }), submittedAt, exercise: { skill, exerciseType, answerKeyJson } };
}

describe('mock analytics', () => {
  it('keeps submitted L/R history deterministic, groups exercise types, and excludes W/S', () => {
    const result = buildMockAnalytics([
      session({
        id: 'later',
        completedAt: date('2026-01-03'),
        attempts: [
          attempt('READING', 'tfng', true, date('2026-01-03')),
          attempt('LISTENING', 'mcq', null, date('2026-01-03'), JSON.stringify({ answer: 'yes' }), 'YES'),
          attempt('WRITING', 'task-1', true, date('2026-01-03')),
        ],
      }),
      session({
        id: 'earlier',
        completedAt: date('2026-01-02'),
        attempts: [
          attempt('LISTENING', 'mcq', false, date('2026-01-02')),
          attempt('LISTENING', 'mcq', true, date('2026-01-02')),
          attempt('READING', 'tfng', false, date('2026-01-02')),
          attempt('SPEAKING', 'part-1', true, date('2026-01-02')),
        ],
      }),
      session({ id: 'active', completedAt: date('2026-01-04'), status: 'ACTIVE', attempts: [attempt('LISTENING', 'mcq', true, date('2026-01-04'))] }),
      session({ id: 'practice', completedAt: date('2026-01-05'), mode: 'PRACTICE', attempts: [attempt('LISTENING', 'mcq', true, date('2026-01-05'))] }),
    ]);

    expect(result.history.map((item) => item.sessionId)).toEqual(['earlier', 'later']);
    expect(result.history[0]?.sections.LISTENING).toMatchObject({ correct: 1, incorrect: 1, total: 2, accuracy: 0.5 });
    expect(result.history[0]?.sections.LISTENING.byExerciseType).toEqual([{ exerciseType: 'mcq', correct: 1, incorrect: 1, total: 2, accuracy: 0.5 }]);
    expect(result.latest?.sections.LISTENING).toMatchObject({ correct: 1, incorrect: 0, total: 1, accuracy: 1 });
    expect(Object.keys(result.latest?.sections ?? {})).toEqual(['LISTENING', 'READING']);
    expect(result.calibration).toEqual({ LISTENING: 'CALIBRATED', READING: 'CALIBRATED', WRITING: 'UNCALIBRATED', SPEAKING: 'UNCALIBRATED' });
    expect(result.timing).toEqual({ status: 'UNAVAILABLE', reason: 'SECTION_TIMING_NOT_PERSISTED' });
  });

  it('compares latest submitted mock against immediately previous mock', () => {
    const result = buildMockAnalytics([
      session({ id: 'one', completedAt: date('2026-02-01'), attempts: [attempt('LISTENING', 'mcq', true, date('2026-02-01')), attempt('READING', 'tfng', false, date('2026-02-01'))] }),
      session({ id: 'two', completedAt: date('2026-02-02'), attempts: [attempt('LISTENING', 'mcq', false, date('2026-02-02')), attempt('READING', 'tfng', true, date('2026-02-02')), attempt('READING', 'headings', true, date('2026-02-02'))] }),
    ]);

    expect(result.comparison).toMatchObject({
      previousSessionId: 'one',
      latestSessionId: 'two',
      sections: {
        LISTENING: { correctDelta: -1, incorrectDelta: 1, totalDelta: 0, accuracyDelta: -1 },
        READING: { correctDelta: 2, incorrectDelta: -1, totalDelta: 1, accuracyDelta: 1 },
      },
    });
    expect(result.comparison?.byExerciseType).toEqual([
      { section: 'LISTENING', exerciseType: 'mcq', correctDelta: -1, incorrectDelta: 1, totalDelta: 0, accuracyDelta: -1 },
      { section: 'READING', exerciseType: 'headings', correctDelta: 1, incorrectDelta: 0, totalDelta: 1, accuracyDelta: null },
      { section: 'READING', exerciseType: 'tfng', correctDelta: 1, incorrectDelta: -1, totalDelta: 0, accuracyDelta: 1 },
    ]);
  });

  it('loads only completed mock sessions for configured learner', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const result = await getMockAnalytics({ studySession: { findMany } } as never);

    expect(result.history).toEqual([]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { learnerId: 'local-learner', mode: 'MOCK', status: 'COMPLETED' } }));
  });
});
