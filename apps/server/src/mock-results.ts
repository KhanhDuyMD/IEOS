import type { Prisma } from '@prisma/client';
import type { MockResponse, MockResult, MockSectionResult, MockSkill, SpeakingAssessment } from '@ielts/shared';
import { isPairInEitherOrderMode, parsePairInEitherOrderKey, scorePairInEitherOrderEntries, type PairInEitherOrderExercise } from '@ielts/core';
import { mockResultSchema, mockSkills } from '@ielts/shared';
import { answerKeyValues, normalizeAnswer } from './mock-catalog';
import { parseJson, type MockExercise } from './mock-types';

export function objectiveAnswerCorrectness(exercise: MockExercise, item: MockResponse['LISTENING'][number]): boolean | null {
  const answer = item.answer?.trim() ?? '';
  if (!answer) return null;
  const keys = answerKeyValues(exercise);
  return keys.length ? keys.includes(normalizeAnswer(answer)) : null;
}

export function scoreObjectiveSkill(
  exercises: readonly MockExercise[],
  items: readonly MockResponse['LISTENING'][number][],
): Map<string, boolean | null> {
  const scores = new Map<string, boolean | null>();
  const pairExercises: PairInEitherOrderExercise[] = [];
  const standardById = new Map<string, MockExercise>();

  for (const exercise of exercises) {
    const raw = parseJson<Record<string, unknown>>(exercise.answerKeyJson, {});
    const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
    if (isPairInEitherOrderMode(raw, payload)) {
      const parsed = parsePairInEitherOrderKey(raw, payload);
      if (parsed) pairExercises.push({ id: exercise.id, ...parsed });
      else scores.set(exercise.id, null);
    } else {
      standardById.set(exercise.id, exercise);
    }
  }

  if (pairExercises.length > 0) {
    for (const [exerciseId, isCorrect] of scorePairInEitherOrderEntries(pairExercises, items)) {
      scores.set(exerciseId, isCorrect);
    }
  }

  for (const item of items) {
    const exercise = standardById.get(item.exerciseId);
    if (exercise) scores.set(item.exerciseId, objectiveAnswerCorrectness(exercise, item));
  }

  return scores;
}

export function hasResponseContent(item: MockResponse['LISTENING'][number]): boolean {
  return [item.answer, item.transcript, item.recordingRef].some((value) => typeof value === 'string' && value.trim().length > 0);
}
export function buildMockResult(
  exercises: Record<MockSkill, MockExercise[]>,
  response: MockResponse,
  submittedAt = new Date(),
  speakingAssessment?: SpeakingAssessment,
  writingAssessment?: import('@ielts/shared').WritingAssessment,
  tutorFeedback?: string,
): MockResult {
  const sections = {} as Record<MockSkill, MockSectionResult>;
  for (const skill of mockSkills) {
    const byId = new Map(exercises[skill].map((exercise) => [exercise.id, exercise]));
    const objectiveScores = skill === 'LISTENING' || skill === 'READING' ? scoreObjectiveSkill(exercises[skill], response[skill]) : null;
    let answered = 0;
    let invalid = 0;
    let correct = 0;
    let incorrect = 0;
    const incorrectExerciseIds: string[] = [];
    for (const item of response[skill]) {
      const exercise = byId.get(item.exerciseId);
      if (!exercise) continue;
      if (skill === 'LISTENING' || skill === 'READING') {
        const answer = item.answer?.trim() ?? '';
        if (!answer) {
          if (hasResponseContent(item)) invalid += 1;
          continue;
        }
        const score = objectiveScores?.get(item.exerciseId) ?? null;
        if (score === null) {
          invalid += 1;
          incorrectExerciseIds.push(item.exerciseId);
          continue;
        }
        answered += 1;
        if (score) correct += 1;
        else {
          incorrect += 1;
          incorrectExerciseIds.push(item.exerciseId);
        }
      } else if (hasResponseContent(item)) {
        answered += 1;
      }
    }
    const total = exercises[skill].length;
    const sectionStatus = skill === 'LISTENING' || skill === 'READING'
      ? 'SCORED'
      : (skill === 'SPEAKING' && speakingAssessment) || (skill === 'WRITING' && writingAssessment)
        ? 'ASSESSED'
        : 'UNGRADED';
    sections[skill] = sectionStatus === 'SCORED'
      ? { status: 'SCORED', total, answered, unanswered: total - answered - invalid, invalid, correct, incorrect, incorrectExerciseIds }
      : sectionStatus === 'ASSESSED'
        ? skill === 'WRITING'
          ? { status: 'ASSESSED', total, answered, unanswered: total - answered - invalid, invalid, correct: null, incorrect: null, writingAssessment: writingAssessment! }
          : { status: 'ASSESSED', total, answered, unanswered: total - answered - invalid, invalid, correct: null, incorrect: null, assessment: { ...speakingAssessment!, overallBand: null, fluencyCoherence: null, pronunciation: null } }
        : { status: 'UNGRADED', total, answered, unanswered: total - answered - invalid, invalid, correct: null, incorrect: null };
  }
  return mockResultSchema.parse({
    status: 'SUBMITTED',
    submittedAt: submittedAt.toISOString(),
    sections,
    ...(tutorFeedback ? { tutorFeedback } : {}),
    totals: {
      total: mockSkills.reduce((sum, skill) => sum + sections[skill].total, 0),
      answered: mockSkills.reduce((sum, skill) => sum + sections[skill].answered, 0),
      unanswered: mockSkills.reduce((sum, skill) => sum + sections[skill].unanswered, 0),
      invalid: mockSkills.reduce((sum, skill) => sum + sections[skill].invalid, 0),
      scoredTotal: sections.LISTENING.total + sections.READING.total,
      correct: (sections.LISTENING.status === 'SCORED' ? sections.LISTENING.correct : 0)
        + (sections.READING.status === 'SCORED' ? sections.READING.correct : 0),
      incorrect: (sections.LISTENING.status === 'SCORED' ? sections.LISTENING.incorrect : 0)
        + (sections.READING.status === 'SCORED' ? sections.READING.incorrect : 0),
    },
  });
}

export async function persistAttempts(tx: Prisma.TransactionClient, sessionId: string, response: MockResponse, questionIds: Record<MockSkill, string[]>, submittedAt: Date | null, exercises: Record<MockSkill, MockExercise[]>): Promise<void> {
  const order = mockSkills.flatMap((skill) => questionIds[skill]);
  for (const skill of mockSkills) {
    const objectiveScores = skill === 'LISTENING' || skill === 'READING' ? scoreObjectiveSkill(exercises[skill], response[skill]) : null;
    for (const item of response[skill]) {
      const draftNumber = order.indexOf(item.exerciseId) + 1;
      const isCorrect = objectiveScores ? (objectiveScores.get(item.exerciseId) ?? null) : null;
      await tx.attempt.upsert({
        where: { sessionId_draftNumber: { sessionId, draftNumber } },
        update: { answerText: item.answer ?? item.transcript ?? null, answerJson: JSON.stringify(item), isCorrect, submittedAt, metadataJson: JSON.stringify({ mock: true, skill }) },
        create: { sessionId, exerciseId: item.exerciseId, draftNumber, answerText: item.answer ?? item.transcript ?? null, answerJson: JSON.stringify(item), isCorrect, startedAt: new Date(), submittedAt, metadataJson: JSON.stringify({ mock: true, skill }) },
      });
    }
  }
}
