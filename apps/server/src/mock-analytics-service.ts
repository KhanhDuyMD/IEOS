import type { PrismaClient } from '@prisma/client';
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
  attempts: MockAnalyticsAttemptInput[];
};

type Counts = {
  correct: number;
  incorrect: number;
  total: number;
  accuracy: number | null;
};

type ExerciseTypeCounts = Counts & { exerciseType: string };

export type MockAnalyticsSectionSummary = Counts & {
  byExerciseType: ExerciseTypeCounts[];
};

export type MockAnalyticsHistoryItem = {
  sessionId: string;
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

function parseJson(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function normalizeAnswer(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function slashAlternatives(value: string): string[] {
  const parts = value.split('/').map((part) => part.trim());
  if (parts.length > 2 && !/\s/.test(value)) return parts;
  if (parts.length !== 2) return [value];
  const left = parts[0];
  const right = parts[1];
  if (!left || !right) return [value];
  const leftWords = left.split(/\s+/);
  const rightWords = right.split(/\s+/);
  if (leftWords.length === 1 && rightWords.length > 1) return [`${left} ${rightWords.slice(1).join(' ')}`, right];
  if (leftWords.length > 1 && rightWords.length === 1) return [left, `${leftWords.slice(0, -1).join(' ')} ${right}`];
  return [left, right];
}

function answerAlternatives(value: string): string[] {
  return value.split(/\s+\/\s+|\s+or\s+/i).flatMap((part) => {
    const trimmed = part.trim();
    return trimmed.includes('/') ? slashAlternatives(trimmed) : [trimmed];
  }).map(normalizeAnswer).filter(Boolean);
}

function answerKeyValues(value: string): string[] {
  const raw = parseJson(value);
  const answer = raw.answer ?? raw.answers ?? raw.acceptedAnswers;
  const values = Array.isArray(answer) ? answer : [answer];
  return values.flatMap((item) => {
    if (typeof item === 'string') return answerAlternatives(item);
    if (typeof item === 'number') return [normalizeAnswer(String(item))];
    return [];
  });
}

function answerFromAttempt(attempt: MockAnalyticsAttemptInput): string | null {
  if (attempt.answerText?.trim()) return attempt.answerText;
  const answer = parseJson(attempt.answerJson).answer;
  return typeof answer === 'string' || typeof answer === 'number' ? String(answer) : null;
}

function scoreAttempt(attempt: MockAnalyticsAttemptInput): boolean | null {
  if (typeof attempt.isCorrect === 'boolean') return attempt.isCorrect;
  const answer = answerFromAttempt(attempt);
  const keys = answerKeyValues(attempt.exercise.answerKeyJson);
  return answer && keys.length > 0 ? keys.includes(normalizeAnswer(answer)) : null;
}

function emptyCounts(): Counts {
  return { correct: 0, incorrect: 0, total: 0, accuracy: null };
}

function addScore(counts: Counts, isCorrect: boolean): void {
  counts.total += 1;
  if (isCorrect) counts.correct += 1;
  else counts.incorrect += 1;
  counts.accuracy = counts.correct / counts.total;
}

function summarize(attempts: MockAnalyticsAttemptInput[]): Record<MockAnalyticsSection, MockAnalyticsSectionSummary> {
  const sections = {} as Record<MockAnalyticsSection, MockAnalyticsSectionSummary>;
  for (const section of mockAnalyticsSections) sections[section] = { ...emptyCounts(), byExerciseType: [] };
  const groups = new Map<MockAnalyticsSection, Map<string, Counts>>();
  for (const section of mockAnalyticsSections) groups.set(section, new Map());

  for (const attempt of attempts) {
    if (!attempt.submittedAt || !mockAnalyticsSections.includes(attempt.exercise.skill as MockAnalyticsSection)) continue;
    const section = attempt.exercise.skill as MockAnalyticsSection;
    const score = scoreAttempt(attempt);
    if (score === null) continue;
    const group = groups.get(section)!;
    const counts = group.get(attempt.exercise.exerciseType) ?? emptyCounts();
    addScore(counts, score);
    group.set(attempt.exercise.exerciseType, counts);
    addScore(sections[section], score);
  }

  for (const section of mockAnalyticsSections) {
    sections[section].byExerciseType = [...groups.get(section)!.entries()]
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
      .map(([exerciseType, counts]) => ({ exerciseType, ...counts }));
  }
  return sections;
}

function historyItem(session: MockAnalyticsSessionInput): MockAnalyticsHistoryItem {
  return {
    sessionId: session.id,
    submittedAt: session.completedAt?.toISOString() ?? null,
    sections: summarize(session.attempts),
  };
}

function change(before: Counts, after: Counts): Change {
  return {
    correctDelta: after.correct - before.correct,
    incorrectDelta: after.incorrect - before.incorrect,
    totalDelta: after.total - before.total,
    accuracyDelta: before.accuracy === null || after.accuracy === null ? null : after.accuracy - before.accuracy,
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
    .filter((session) => session.mode === 'MOCK' && session.status === 'COMPLETED')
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
    where: { learnerId: config.learnerId, mode: 'MOCK', status: 'COMPLETED' },
    orderBy: [{ completedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      mode: true,
      status: true,
      completedAt: true,
      createdAt: true,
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
