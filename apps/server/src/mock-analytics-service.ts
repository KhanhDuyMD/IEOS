import type { PrismaClient } from '@prisma/client';
import { mockResultSchema } from '@ielts/shared';
import { config } from './config';

export const mockAnalyticsSections = ['LISTENING', 'READING'] as const;
export type MockAnalyticsSection = (typeof mockAnalyticsSections)[number];

export type MockAnalyticsAttemptInput = {
  isCorrect: boolean | null;
  answerText: string | null;
  answerJson: string;
  submittedAt: Date | null;
  exercise: {
    skill: string;
    exerciseType: string;
    answerKeyJson: string;
  };
};

export type MockAnalyticsSessionInput = {
  id: string;
  mode: string;
  status: string;
  completedAt: Date | null;
  createdAt: Date;
  metadataJson: string;
  attempts: MockAnalyticsAttemptInput[];
};

type ResultType = 'CORRECT' | 'INCORRECT' | 'UNANSWERED' | 'INVALID' | 'UNKNOWN';

type Counts = {
  correct: number;
  incorrect: number;
  unanswered: number;
  invalid: number;
  total: number;
  accuracy: number | null;
  rateLabel: string;
};

type ExerciseTypeCounts = Counts & { exerciseType: string };

export type MockAnalyticsSectionSummary = Counts & {
  byExerciseType: ExerciseTypeCounts[];
};

export type MockAnalyticsHistoryItem = {
  sessionId: string;
  status: 'COMPLETED' | 'EXPIRED';
  submittedAt: string | null;
  sections: Record<MockAnalyticsSection, MockAnalyticsSectionSummary>;
};

type Change = {
  correctDelta: number;
  incorrectDelta: number;
  totalDelta: number;
  accuracyDelta: number | null;
};

export type MockAnalyticsComparison = {
  previousSessionId: string;
  latestSessionId: string;
  sections: Record<MockAnalyticsSection, Change>;
  byExerciseType: Array<Change & { section: MockAnalyticsSection; exerciseType: string }>;
};

export type MockAnalytics = {
  calibration: {
    LISTENING: 'CALIBRATED';
    READING: 'CALIBRATED';
    WRITING: 'UNCALIBRATED';
    SPEAKING: 'UNCALIBRATED';
  };
  timing: {
    status: 'UNAVAILABLE';
    reason: 'SECTION_TIMING_NOT_PERSISTED';
  };
  history: MockAnalyticsHistoryItem[];
  previous: MockAnalyticsHistoryItem | null;
  latest: MockAnalyticsHistoryItem | null;
  comparison: MockAnalyticsComparison | null;
};

type ScoredSectionSnapshot = {
  total: number;
  answered: number;
  unanswered: number;
  invalid: number;
  correct: number;
  incorrect: number;
};

function parseJson(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function scoredResultSnapshot(metadataJson: string): Record<MockAnalyticsSection, ScoredSectionSnapshot> | null {
  const metadata = parseJson(metadataJson);
  const result = mockResultSchema.safeParse(metadata.result);
  if (!result.success) return null;
  const listening = result.data.sections.LISTENING;
  const reading = result.data.sections.READING;
  if (listening.status !== 'SCORED' || reading.status !== 'SCORED') return null;
  return { LISTENING: listening, READING: reading };
}

function hasExpiredObjectiveResult(session: MockAnalyticsSessionInput): boolean {
  if (session.status !== 'ABANDONED') return false;
  const metadata = parseJson(session.metadataJson);
  if (typeof metadata.expiredAt !== 'string' || !metadata.expiredAt.trim()) return false;
  return scoredResultSnapshot(session.metadataJson) !== null;
}

function hasAttemptContent(attempt: MockAnalyticsAttemptInput): boolean {
  if (attempt.answerText?.trim()) return true;
  const raw = parseJson(attempt.answerJson);
  return [raw.answer, raw.transcript, raw.recordingRef].some(
    (value) => (typeof value === 'string' && value.trim().length > 0) || (typeof value === 'number' && Number.isFinite(value)),
  );
}

function answerFromAttempt(attempt: MockAnalyticsAttemptInput): string | null {
  if (attempt.answerText?.trim()) return attempt.answerText.trim();
  const answer = parseJson(attempt.answerJson).answer;
  if (typeof answer === 'string' && answer.trim()) return answer.trim();
  if (typeof answer === 'number' && Number.isFinite(answer)) return String(answer);
  return null;
}

function emptyCounts(): Counts {
  return { correct: 0, incorrect: 0, unanswered: 0, invalid: 0, total: 0, accuracy: null, rateLabel: 'accuracy' };
}

function addAttemptScore(counts: Counts, result: ResultType): void {
  counts.total += 1;
  if (result === 'CORRECT') counts.correct += 1;
  else if (result === 'INCORRECT') counts.incorrect += 1;
  else if (result === 'UNANSWERED') counts.unanswered += 1;
  else if (result === 'INVALID') counts.invalid += 1;
}

function finalizeExerciseTypeCounts(counts: Counts, fullCoverage: boolean): void {
  counts.rateLabel = fullCoverage ? 'accuracy' : 'graded-answer rates';
  if (fullCoverage) {
    counts.accuracy = counts.total > 0 ? counts.correct / counts.total : null;
    return;
  }
  const graded = counts.correct + counts.incorrect;
  counts.accuracy = graded > 0 && graded === counts.total ? counts.correct / graded : null;
}

function scoreAttempt(attempt: MockAnalyticsAttemptInput, hasReliableSnapshot: boolean): ResultType {
  if (typeof attempt.isCorrect === 'boolean') return attempt.isCorrect ? 'CORRECT' : 'INCORRECT';

  const answer = answerFromAttempt(attempt);
  if (!answer) {
    return hasAttemptContent(attempt) ? 'INVALID' : 'UNANSWERED';
  }

  // Never regrade historical Mock attempts against current answer keys.
  return hasReliableSnapshot ? 'INVALID' : 'UNKNOWN';
}

function summarize(
  attempts: MockAnalyticsAttemptInput[],
  metadataJson: string,
): Record<MockAnalyticsSection, MockAnalyticsSectionSummary> {
  const snapshotBySection = scoredResultSnapshot(metadataJson);
  const hasReliableSnapshot = snapshotBySection !== null;
  const sections = {} as Record<MockAnalyticsSection, MockAnalyticsSectionSummary>;
  const groups = new Map<MockAnalyticsSection, Map<string, Counts>>();
  for (const section of mockAnalyticsSections) {
    sections[section] = { ...emptyCounts(), byExerciseType: [] };
    groups.set(section, new Map());
  }

  for (const attempt of attempts) {
    if (!attempt.submittedAt || !mockAnalyticsSections.includes(attempt.exercise.skill as MockAnalyticsSection)) continue;
    const section = attempt.exercise.skill as MockAnalyticsSection;
    const result = scoreAttempt(attempt, hasReliableSnapshot);
    const group = groups.get(section)!;
    const counts = group.get(attempt.exercise.exerciseType) ?? emptyCounts();
    addAttemptScore(counts, result);
    group.set(attempt.exercise.exerciseType, counts);
    addAttemptScore(sections[section], result);
  }

  for (const section of mockAnalyticsSections) {
    const sectionSnapshot = snapshotBySection?.[section] ?? null;
    const group = groups.get(section)!;
    const fullTypeCoverage = sectionSnapshot !== null
      && sections[section].total === sectionSnapshot.total
      && sections[section].correct === sectionSnapshot.correct
      && sections[section].incorrect === sectionSnapshot.incorrect
      && sections[section].unanswered === sectionSnapshot.unanswered
      && sections[section].invalid === sectionSnapshot.invalid;

    if (sectionSnapshot) {
      sections[section] = {
        correct: sectionSnapshot.correct,
        incorrect: sectionSnapshot.incorrect,
        unanswered: sectionSnapshot.unanswered,
        invalid: sectionSnapshot.invalid,
        total: sectionSnapshot.total,
        accuracy: sectionSnapshot.total > 0 ? sectionSnapshot.correct / sectionSnapshot.total : null,
        byExerciseType: [],
        rateLabel: 'accuracy',
      };
    } else {
      sections[section].accuracy = null;
    }

    sections[section].byExerciseType = [...group.entries()]
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
      .map(([exerciseType, counts]) => {
        finalizeExerciseTypeCounts(counts, fullTypeCoverage);
        return { exerciseType, ...counts };
      });
  }
  return sections;
}

function historyItem(session: MockAnalyticsSessionInput): MockAnalyticsHistoryItem {
  return {
    sessionId: session.id,
    status: session.status === 'ABANDONED' ? 'EXPIRED' : 'COMPLETED',
    submittedAt: session.completedAt?.toISOString() ?? null,
    sections: summarize(session.attempts, session.metadataJson),
  };
}

function compatibleDenominator(before: Counts, after: Counts): boolean {
  return before.accuracy !== null && after.accuracy !== null && before.total > 0 && before.total === after.total;
}

function change(before: Counts, after: Counts): Change {
  return {
    correctDelta: after.correct - before.correct,
    incorrectDelta: after.incorrect - before.incorrect,
    totalDelta: after.total - before.total,
    accuracyDelta: compatibleDenominator(before, after) ? after.accuracy! - before.accuracy! : null,
  };
}

function compare(previous: MockAnalyticsHistoryItem, latest: MockAnalyticsHistoryItem): MockAnalyticsComparison {
  const byExerciseType: MockAnalyticsComparison['byExerciseType'] = [];
  for (const section of mockAnalyticsSections) {
    const previousTypes = new Map(previous.sections[section].byExerciseType.map((item) => [item.exerciseType, item]));
    const latestTypes = new Map(latest.sections[section].byExerciseType.map((item) => [item.exerciseType, item]));
    const types = new Set([...previousTypes.keys(), ...latestTypes.keys()]);
    for (const exerciseType of [...types].sort((left, right) => left < right ? -1 : left > right ? 1 : 0)) {
      byExerciseType.push({ section, exerciseType, ...change(previousTypes.get(exerciseType) ?? emptyCounts(), latestTypes.get(exerciseType) ?? emptyCounts()) });
    }
  }
  return {
    previousSessionId: previous.sessionId,
    latestSessionId: latest.sessionId,
    sections: Object.fromEntries(mockAnalyticsSections.map((section) => [section, change(previous.sections[section], latest.sections[section])])) as Record<MockAnalyticsSection, Change>,
    byExerciseType,
  };
}

export function buildMockAnalytics(sessions: MockAnalyticsSessionInput[]): MockAnalytics {
  const submitted = sessions
    .filter((session) => session.mode === 'MOCK' && (session.status === 'COMPLETED' || hasExpiredObjectiveResult(session)))
    .sort((left, right) => (left.completedAt ?? left.createdAt).getTime() - (right.completedAt ?? right.createdAt).getTime() || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const history = submitted.map(historyItem);
  const latest = history.at(-1) ?? null;
  const previous = history.at(-2) ?? null;
  return {
    calibration: { LISTENING: 'CALIBRATED', READING: 'CALIBRATED', WRITING: 'UNCALIBRATED', SPEAKING: 'UNCALIBRATED' },
    timing: { status: 'UNAVAILABLE', reason: 'SECTION_TIMING_NOT_PERSISTED' },
    history,
    previous,
    latest,
    comparison: previous && latest ? compare(previous, latest) : null,
  };
}

export async function getMockAnalytics(prisma: PrismaClient): Promise<MockAnalytics> {
  const sessions = await prisma.studySession.findMany({
    where: { learnerId: config.learnerId, mode: 'MOCK', status: { in: ['COMPLETED', 'ABANDONED'] } },
    orderBy: [{ completedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      mode: true,
      status: true,
      completedAt: true,
      createdAt: true,
      metadataJson: true,
      attempts: {
        where: { submittedAt: { not: null } },
        orderBy: [{ submittedAt: 'asc' }, { draftNumber: 'asc' }, { id: 'asc' }],
        select: {
          isCorrect: true,
          answerText: true,
          answerJson: true,
          submittedAt: true,
          exercise: { select: { skill: true, exerciseType: true, answerKeyJson: true } },
        },
      },
    },
  });
  return buildMockAnalytics(sessions);
}
