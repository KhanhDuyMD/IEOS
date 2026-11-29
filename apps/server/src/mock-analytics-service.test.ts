import { describe, expect, it, vi } from 'vitest';
import { buildMockAnalytics, getMockAnalytics, type MockAnalyticsSessionInput } from './mock-analytics-service';

const date = (value: string) => new Date(`${value}T00:00:00.000Z`);

function scoredResultMetadata(
  listening: { total: number; answered: number; unanswered: number; invalid: number; correct: number; incorrect: number },
  reading: { total: number; answered: number; unanswered: number; invalid: number; correct: number; incorrect: number },
  extra: Record<string, unknown> = {},
): string {
  return JSON.stringify({
    ...extra,
    result: {
      status: 'SUBMITTED',
      submittedAt: '2026-01-01T00:00:00.000Z',
      sections: {
        LISTENING: { status: 'SCORED', ...listening },
        READING: { status: 'SCORED', ...reading },
        WRITING: { status: 'UNGRADED', total: 2, answered: 0, unanswered: 2, invalid: 0, correct: null, incorrect: null },
        SPEAKING: { status: 'UNGRADED', total: 3, answered: 0, unanswered: 3, invalid: 0, correct: null, incorrect: null },
      },
      totals: {
        total: listening.total + reading.total + 5,
        answered: listening.answered + reading.answered,
        unanswered: listening.unanswered + reading.unanswered + 5,
        invalid: listening.invalid + reading.invalid,
        scoredTotal: listening.total + reading.total,
        correct: listening.correct + reading.correct,
        incorrect: listening.incorrect + reading.incorrect,
      },
    },
  });
}

function session(input: Partial<MockAnalyticsSessionInput> & Pick<MockAnalyticsSessionInput, 'id' | 'completedAt'>): MockAnalyticsSessionInput {
  return {
    id: input.id,
    mode: input.mode ?? 'MOCK',
    status: input.status ?? 'COMPLETED',
    completedAt: input.completedAt,
    createdAt: input.createdAt ?? input.completedAt ?? date('2026-01-01'),
    metadataJson: input.metadataJson ?? '{}',
    attempts: input.attempts ?? [],
  };
}

function attempt(skill: string, exerciseType: string, isCorrect: boolean | null, submittedAt: Date, answerKeyJson = '{}', answerText: string | null = null, answerJson?: string): MockAnalyticsSessionInput['attempts'][number] {
  return {
    isCorrect,
    answerText,
    answerJson: answerJson ?? JSON.stringify({ answer: answerText }),
    submittedAt,
    exercise: { skill, exerciseType, answerKeyJson },
  };
}

describe('mock analytics', () => {
  it('scores 1 correct out of 40 (39 blank) as 0.025 (2.5%) using the persisted result snapshot', () => {
    const result = buildMockAnalytics([
      session({
        id: 'one-of-forty',
        completedAt: date('2026-01-02'),
        metadataJson: scoredResultMetadata(
          { total: 40, answered: 1, unanswered: 39, invalid: 0, correct: 1, incorrect: 0 },
          { total: 40, answered: 0, unanswered: 40, invalid: 0, correct: 0, incorrect: 0 },
        ),
        attempts: [
          attempt('LISTENING', 'mcq', true, date('2026-01-02'), JSON.stringify({ answer: 'A' }), 'A'),
        ],
      }),
    ]);

    expect(result.latest?.sections.LISTENING).toMatchObject({
      correct: 1,
      incorrect: 0,
      unanswered: 39,
      invalid: 0,
      total: 40,
      accuracy: 0.025,
    });
    expect(result.latest?.sections.LISTENING.byExerciseType).toEqual([
      {
        exerciseType: 'mcq',
        correct: 1,
        incorrect: 0,
        unanswered: 0,
        invalid: 0,
        total: 1,
        accuracy: 1,
        rateLabel: 'graded-answer rates',
      },
    ]);
    expect(result.latest?.sections.READING).toMatchObject({
      correct: 0,
      incorrect: 0,
      unanswered: 40,
      invalid: 0,
      total: 40,
      accuracy: 0,
      rateLabel: 'accuracy',
      byExerciseType: [],
    });
  });

  it('handles all-blank and invalid responses in persisted result snapshots without inflating accuracy', () => {
    const result = buildMockAnalytics([
      session({
        id: 'blank-and-invalid',
        completedAt: date('2026-01-03'),
        metadataJson: scoredResultMetadata(
          { total: 40, answered: 0, unanswered: 40, invalid: 0, correct: 0, incorrect: 0 },
          { total: 40, answered: 2, unanswered: 36, invalid: 2, correct: 1, incorrect: 1 },
        ),
        attempts: [
          attempt('READING', 'tfng', true, date('2026-01-03'), JSON.stringify({ answer: 'TRUE' }), 'TRUE'),
          attempt('READING', 'tfng', false, date('2026-01-03'), JSON.stringify({ answer: 'FALSE' }), 'TRUE'),
          attempt('READING', 'mcq', null, date('2026-01-03'), '{}', 'A'),
          attempt('READING', 'mcq', null, date('2026-01-03'), JSON.stringify({ answer: 'B' }), null, JSON.stringify({ transcript: 'non-answer content' })),
        ],
      }),
    ]);

    expect(result.latest?.sections.LISTENING).toEqual({
      correct: 0,
      incorrect: 0,
      unanswered: 40,
      invalid: 0,
      total: 40,
      accuracy: 0,
      rateLabel: 'accuracy',
      byExerciseType: [],
    });
    expect(result.latest?.sections.READING).toMatchObject({
      correct: 1,
      incorrect: 1,
      unanswered: 36,
      invalid: 2,
      total: 40,
      accuracy: 0.025,
      rateLabel: 'accuracy',
    });
    expect(result.latest?.sections.READING.byExerciseType).toEqual([
      { exerciseType: 'mcq', correct: 0, incorrect: 0, unanswered: 0, invalid: 2, total: 2, accuracy: null, rateLabel: 'graded-answer rates' },
      { exerciseType: 'tfng', correct: 1, incorrect: 1, unanswered: 0, invalid: 0, total: 2, accuracy: 0.5, rateLabel: 'graded-answer rates' },
    ]);
  });

  it('keeps submitted L/R history deterministic, groups exercise types, and excludes W/S', () => {
    const result = buildMockAnalytics([
      session({
        id: 'later',
        completedAt: date('2026-01-03'),
        metadataJson: scoredResultMetadata(
          { total: 40, answered: 1, unanswered: 39, invalid: 0, correct: 1, incorrect: 0 },
          { total: 40, answered: 1, unanswered: 39, invalid: 0, correct: 1, incorrect: 0 },
        ),
        attempts: [
          attempt('READING', 'tfng', true, date('2026-01-03')),
          attempt('LISTENING', 'mcq', true, date('2026-01-03'), JSON.stringify({ answer: 'yes' }), 'YES'),
          attempt('WRITING', 'task-1', true, date('2026-01-03')),
        ],
      }),
      session({
        id: 'earlier',
        completedAt: date('2026-01-02'),
        metadataJson: scoredResultMetadata(
          { total: 40, answered: 2, unanswered: 38, invalid: 0, correct: 1, incorrect: 1 },
          { total: 40, answered: 1, unanswered: 39, invalid: 0, correct: 0, incorrect: 1 },
        ),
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
    expect(result.history[0]?.sections.LISTENING).toMatchObject({ correct: 1, incorrect: 1, unanswered: 38, invalid: 0, total: 40, accuracy: 0.025 });
    expect(result.history[0]?.sections.LISTENING.byExerciseType).toEqual([{ exerciseType: 'mcq', correct: 1, incorrect: 1, total: 2, accuracy: 0.5, unanswered: 0, invalid: 0, rateLabel: 'graded-answer rates' }]);
    expect(result.latest?.sections.LISTENING).toMatchObject({ correct: 1, incorrect: 0, unanswered: 39, invalid: 0, total: 40, accuracy: 0.025 });
    expect(Object.keys(result.latest?.sections ?? {})).toEqual(['LISTENING', 'READING']);
    expect(result.calibration).toEqual({ LISTENING: 'CALIBRATED', READING: 'CALIBRATED', WRITING: 'UNCALIBRATED', SPEAKING: 'UNCALIBRATED' });
    expect(result.timing).toEqual({ status: 'UNAVAILABLE', reason: 'SECTION_TIMING_NOT_PERSISTED' });
  });

  it('compares latest submitted mock against immediately previous mock only when denominators are compatible', () => {
    const result = buildMockAnalytics([
      session({
        id: 'one',
        completedAt: date('2026-02-01'),
        metadataJson: scoredResultMetadata(
          { total: 40, answered: 1, unanswered: 39, invalid: 0, correct: 1, incorrect: 0 },
          { total: 40, answered: 1, unanswered: 39, invalid: 0, correct: 0, incorrect: 1 },
        ),
        attempts: [
          attempt('LISTENING', 'mcq', true, date('2026-02-01')),
          attempt('READING', 'tfng', false, date('2026-02-01')),
        ],
      }),
      session({
        id: 'two',
        completedAt: date('2026-02-02'),
        metadataJson: scoredResultMetadata(
          { total: 40, answered: 1, unanswered: 39, invalid: 0, correct: 0, incorrect: 1 },
          { total: 40, answered: 2, unanswered: 38, invalid: 0, correct: 2, incorrect: 0 },
        ),
        attempts: [
          attempt('LISTENING', 'mcq', false, date('2026-02-02')),
          attempt('READING', 'tfng', true, date('2026-02-02')),
          attempt('READING', 'headings', true, date('2026-02-02')),
        ],
      }),
    ]);

    expect(result.comparison).toMatchObject({
      previousSessionId: 'one',
      latestSessionId: 'two',
      sections: {
        LISTENING: { correctDelta: -1, incorrectDelta: 1, totalDelta: 0, accuracyDelta: -0.025 },
        READING: { correctDelta: 2, incorrectDelta: -1, totalDelta: 0, accuracyDelta: 0.05 },
      },
    });
    expect(result.comparison?.byExerciseType).toEqual([
      { section: 'LISTENING', exerciseType: 'mcq', correctDelta: -1, incorrectDelta: 1, totalDelta: 0, accuracyDelta: -1 },
      { section: 'READING', exerciseType: 'headings', correctDelta: 1, incorrectDelta: 0, totalDelta: 1, accuracyDelta: null },
      { section: 'READING', exerciseType: 'tfng', correctDelta: 1, incorrectDelta: -1, totalDelta: 0, accuracyDelta: 1 },
    ]);
  });

  it('returns null accuracyDelta when comparing a legacy session without a reliable denominator against a full snapshot session', () => {
    const result = buildMockAnalytics([
      session({
        id: 'legacy-session',
        completedAt: date('2026-02-01'),
        attempts: [
          attempt('LISTENING', 'mcq', true, date('2026-02-01')),
          attempt('READING', 'tfng', true, date('2026-02-01')),
        ],
      }),
      session({
        id: 'snapshot-session',
        completedAt: date('2026-02-02'),
        metadataJson: scoredResultMetadata(
          { total: 40, answered: 1, unanswered: 39, invalid: 0, correct: 1, incorrect: 0 },
          { total: 40, answered: 2, unanswered: 38, invalid: 0, correct: 1, incorrect: 1 },
        ),
        attempts: [
          attempt('LISTENING', 'mcq', true, date('2026-02-02')),
          attempt('READING', 'tfng', true, date('2026-02-02')),
          attempt('READING', 'tfng', false, date('2026-02-02')),
        ],
      }),
    ]);

    expect(result.previous?.sections.LISTENING).toMatchObject({
      correct: 1,
      incorrect: 0,
      unanswered: 0,
      invalid: 0,
      total: 1,
      accuracy: null,
      rateLabel: 'accuracy',
    });
    expect(result.previous?.sections.LISTENING.byExerciseType).toEqual([
      { exerciseType: 'mcq', correct: 1, incorrect: 0, unanswered: 0, invalid: 0, total: 1, accuracy: 1, rateLabel: 'graded-answer rates' },
    ]);
    expect(result.comparison).toMatchObject({
      previousSessionId: 'legacy-session',
      latestSessionId: 'snapshot-session',
      sections: {
        LISTENING: { correctDelta: 0, incorrectDelta: 0, totalDelta: 39, accuracyDelta: null },
        READING: { correctDelta: 0, incorrectDelta: 1, totalDelta: 39, accuracyDelta: null },
      },
    });
    expect(result.comparison?.byExerciseType).toEqual([
      { section: 'LISTENING', exerciseType: 'mcq', correctDelta: 0, incorrectDelta: 0, totalDelta: 0, accuracyDelta: 0 },
      { section: 'READING', exerciseType: 'tfng', correctDelta: 0, incorrectDelta: 1, totalDelta: 1, accuracyDelta: null },
    ]);
  });

  it('keeps stored Mock correctness when exercise key changes and preserves legacy unknown separately from unanswered', () => {
    const changedKey = attempt('LISTENING', 'mcq', false, date('2026-02-03'), JSON.stringify({ answer: 'no' }), 'yes');
    changedKey.exercise.answerKeyJson = JSON.stringify({ answer: 'yes' });
    const legacyUnknown = attempt('READING', 'tfng', null, date('2026-02-03'), JSON.stringify({ answer: 'yes' }), 'yes');
    const legacyUnanswered = attempt('READING', 'mcq', null, date('2026-02-03'), JSON.stringify({ answer: 'yes' }), null);

    const result = buildMockAnalytics([
      session({
        id: 'after-key-change',
        completedAt: date('2026-02-03'),
        attempts: [changedKey, legacyUnknown, legacyUnanswered],
      }),
    ]);

    expect(result.latest?.sections.LISTENING).toMatchObject({
      correct: 0,
      incorrect: 1,
      unanswered: 0,
      invalid: 0,
      total: 1,
      accuracy: null,
      byExerciseType: [{ exerciseType: 'mcq', correct: 0, incorrect: 1, unanswered: 0, invalid: 0, total: 1, accuracy: 0 }],
    });
    expect(result.latest?.sections.READING).toMatchObject({
      correct: 0,
      incorrect: 0,
      unanswered: 1,
      invalid: 0,
      total: 2,
      accuracy: null,
      byExerciseType: [
        { exerciseType: 'mcq', correct: 0, incorrect: 0, unanswered: 1, invalid: 0, total: 1, accuracy: null },
        { exerciseType: 'tfng', correct: 0, incorrect: 0, unanswered: 0, invalid: 0, total: 1, accuracy: null },
      ],
    });
  });

  it('includes only expired sessions with saved objective results once and marks them expired', () => {
    const expired = Object.assign(session({ id: 'expired-with-result', completedAt: date('2026-03-01'), status: 'ABANDONED', attempts: [
      attempt('READING', 'tfng', false, date('2026-03-01')),
    ] }), { metadataJson: JSON.stringify({
      expiredAt: '2026-03-01T00:00:00.000Z',
      result: {
        status: 'SUBMITTED',
        submittedAt: '2026-03-01T00:00:00.000Z',
        sections: {
          LISTENING: { status: 'SCORED', total: 40, answered: 0, unanswered: 40, invalid: 0, correct: 0, incorrect: 0 },
          READING: { status: 'SCORED', total: 40, answered: 1, unanswered: 39, invalid: 0, correct: 0, incorrect: 1 },
          WRITING: { status: 'UNGRADED', total: 2, answered: 0, unanswered: 2, invalid: 0, correct: null, incorrect: null },
          SPEAKING: { status: 'UNGRADED', total: 3, answered: 0, unanswered: 3, invalid: 0, correct: null, incorrect: null },
        },
        totals: { total: 85, answered: 1, unanswered: 84, invalid: 0, scoredTotal: 80, correct: 0, incorrect: 1 },
      },
    }) });
    const abandonedWithoutExpiry = Object.assign(session({ id: 'abandoned', completedAt: date('2026-03-02'), status: 'ABANDONED' }), {
      metadataJson: JSON.stringify({ result: { status: 'SUBMITTED' } }),
    });
    const expiredWithoutResult = Object.assign(session({ id: 'expired-without-result', completedAt: date('2026-03-03'), status: 'ABANDONED' }), {
      metadataJson: JSON.stringify({ expiredAt: '2026-03-03T00:00:00.000Z' }),
    });

    const result = buildMockAnalytics([expired, abandonedWithoutExpiry, expiredWithoutResult]);

    expect(result.history.map((item) => item.sessionId)).toEqual(['expired-with-result']);
    expect(result.history).toMatchObject([{
      status: 'EXPIRED',
      sections: {
        LISTENING: { correct: 0, incorrect: 0, unanswered: 40, invalid: 0, total: 40, accuracy: 0 },
        READING: { correct: 0, incorrect: 1, unanswered: 39, invalid: 0, total: 40, accuracy: 0 },
      },
    }]);
    expect(result.calibration.SPEAKING).toBe('UNCALIBRATED');
  });

  it('loads completed and potentially expired mock sessions for configured learner', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const result = await getMockAnalytics({ studySession: { findMany } } as never);

    expect(result.history).toEqual([]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { learnerId: 'local-learner', mode: 'MOCK', status: { in: ['COMPLETED', 'ABANDONED'] } },
      select: expect.objectContaining({ metadataJson: true }),
    }));
  });
});
