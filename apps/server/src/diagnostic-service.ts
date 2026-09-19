import { randomUUID } from 'node:crypto';
import type { PrismaClient, Skill as PrismaSkill } from '@prisma/client';
import { updateEstimatedBand } from '@ielts/core';
import type {
  DiagnosticResultSnapshot,
  DiagnosticStartSnapshot,
  DiagnosticSubmitInput,
  PracticeExerciseSnapshot,
  Skill,
} from '@ielts/shared';
import { config } from './config';
import { logger } from './logger';
import { getPracticeExercises } from './repositories';
import { enqueueDiagnosticStudyPlan } from './tutor-service';

const diagnosticSkills: PrismaSkill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'];
const objectiveTypes = new Set(['mcq', 'short-answer', 'error-correction']);
const diagnosticQuestionCounts: Record<Skill, number> = {
  LISTENING: 3,
  READING: 3,
  WRITING: 1,
  SPEAKING: 3,
  GRAMMAR: 3,
  VOCABULARY: 3,
};

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function selectDiagnosticExercises(skill: Skill, exercises: PracticeExerciseSnapshot[]): PracticeExerciseSnapshot[] {
  const target = diagnosticQuestionCounts[skill];
  const candidates = skill === 'WRITING'
    ? exercises.filter((exercise) => exercise.exerciseType === 'writing-prompt')
    : skill === 'SPEAKING'
      ? exercises.filter((exercise) => exercise.exerciseType === 'speaking-prompt')
      : exercises.filter((exercise) => objectiveTypes.has(exercise.exerciseType));
  return (candidates.length ? candidates : exercises).slice(0, target);
}

export async function startDiagnostic(prisma: PrismaClient): Promise<DiagnosticStartSnapshot> {
  const exerciseSets = await Promise.all(diagnosticSkills.map((skill) => getPracticeExercises(prisma, skill)));
  const selected = diagnosticSkills.flatMap((skill, index) => (
    selectDiagnosticExercises(skill, exerciseSets[index]!).map((exercise) => ({ skill, exercise }))
  ));
  const groupId = randomUUID();
  const sessionBySkill = new Map<Skill, string>();
  await prisma.$transaction(async (tx) => {
    for (const skill of diagnosticSkills) {
      const exerciseIds = selected.filter((item) => item.skill === skill).map((item) => item.exercise.id);
      const session = await tx.studySession.create({
        data: {
          learnerId: config.learnerId,
          skill,
          mode: 'DIAGNOSTIC',
          goal: 'Establish an evidence-based baseline',
          status: 'WAITING_FOR_USER',
          startedAt: new Date(),
          metadataJson: JSON.stringify({ kind: 'diagnostic', diagnosticId: groupId, exerciseIds, version: 'diagnostic-v1' }),
        },
      });
      sessionBySkill.set(skill, session.id);
    }
  });
  return {
    groupId,
    items: selected.map((item) => ({ skill: item.skill, sessionId: sessionBySkill.get(item.skill)!, exercise: item.exercise })),
  };
}

export async function startDiagnosticRetest(prisma: PrismaClient, skill: Skill): Promise<DiagnosticStartSnapshot> {
  const exercises = selectDiagnosticExercises(skill, await getPracticeExercises(prisma, skill));
  const groupId = randomUUID();
  const session = await prisma.studySession.create({
    data: {
      learnerId: config.learnerId,
      skill: skill as PrismaSkill,
      mode: 'DIAGNOSTIC',
      goal: `Retest ${skill}`,
      status: 'WAITING_FOR_USER',
      startedAt: new Date(),
      metadataJson: JSON.stringify({ kind: 'diagnostic-retest', diagnosticId: groupId, retestSkill: skill, exerciseIds: exercises.map((exercise) => exercise.id), version: 'diagnostic-retest-v1' }),
    },
  });
  return { groupId, items: exercises.map((exercise) => ({ skill, sessionId: session.id, exercise })) };
}

export async function completeDiagnosticRetest(prisma: PrismaClient, diagnosticId: string, input: DiagnosticSubmitInput): Promise<DiagnosticResultSnapshot> {
  const session = await prisma.studySession.findFirst({ where: { learnerId: config.learnerId, mode: 'DIAGNOSTIC', status: 'WAITING_FOR_USER', metadataJson: { contains: `"diagnosticId":"${diagnosticId}"` } } });
  if (!session) throw new Error('Diagnostic retest session not found');
  const metadata = parseJson<{ retestSkill?: Skill; exerciseIds?: string[] }>(session.metadataJson, {});
  const answers = input.answers.filter((answer) => answer.skill === metadata.retestSkill);
  if (!metadata.retestSkill || answers.length !== (metadata.exerciseIds?.length ?? 0)) throw new Error('Diagnostic retest answers incomplete');
  const results = await prisma.$transaction(async (tx) => {
    const next: DiagnosticResultSnapshot['items'] = [];
    for (const answer of answers) {
      const draftNumber = (metadata.exerciseIds ?? []).indexOf(answer.exerciseId) + 1;
      if (draftNumber < 1) throw new Error('Diagnostic retest exercise is not part of this session');
      const exercise = await tx.exercise.findUnique({ where: { id: answer.exerciseId } });
      if (!exercise || exercise.skill !== session.skill) throw new Error('Diagnostic retest exercise does not match session');
      const expected = parseJson<{ answer?: unknown }>(exercise.answerKeyJson, {}).answer;
      const isCorrect = session.skill === 'WRITING' || session.skill === 'SPEAKING' ? null : scoreObjectiveAnswer(answer.answer, expected);
      await tx.attempt.create({ data: { sessionId: session.id, exerciseId: exercise.id, answerText: answer.answer, answerJson: JSON.stringify({ answer: answer.answer, diagnosticId, retest: true }), isCorrect, submittedAt: new Date(), startedAt: session.startedAt, draftNumber } });
      next.push({ skill: session.skill as Skill, isCorrect, feedback: isCorrect === true ? 'Đúng.' : isCorrect === false ? 'Chưa đúng.' : 'Đã lưu, chờ đánh giá.' });
    }
    await tx.studySession.update({ where: { id: session.id }, data: { status: 'COMPLETED', completedAt: new Date(), summary: `Diagnostic retest ${session.skill} completed` } });
    const scored = next.filter((item) => item.isCorrect !== null);
    if (scored.length) {
      const rate = scored.filter((item) => item.isCorrect).length / scored.length;
      const state = await tx.skillState.findUniqueOrThrow({ where: { learnerId_skill: { learnerId: config.learnerId, skill: session.skill } } });
      const band = Math.round((4 + rate * 4) * 2) / 2;
      const estimatedBand = updateEstimatedBand(state.estimatedBand, band, 0.6);
      const confidence = Math.min(1, Math.max(state.confidence, 0.35));
      await tx.skillState.update({ where: { id: state.id }, data: { estimatedBand, confidence, evidenceCount: { increment: 1 }, lastPracticedAt: new Date(), lastAssessedAt: new Date() } });
      await tx.skillAssessmentHistory.create({ data: { learnerId: config.learnerId, skillStateId: state.id, skill: session.skill, band: estimatedBand, confidence, evidenceCount: state.evidenceCount + 1, source: 'diagnostic-retest-v1' } });
    }
    return next;
  });
  return { groupId: diagnosticId, status: 'COMPLETED', items: results, scored: results.filter((item) => item.isCorrect !== null).length, total: results.length };
}

function normalizedAnswer(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizedAnswer);
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [normalizedAnswer(key), normalizedAnswer(item)]);
  }
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : value;
}

function submittedAnswer(answer: string, expected: unknown): unknown {
  if (Array.isArray(expected)) {
    const parsed = parseJson<unknown>(answer, null);
    return Array.isArray(parsed) ? parsed : answer.split(/[,|\n]/).map((item) => item.trim()).filter(Boolean);
  }
  if (expected && typeof expected === 'object') return parseJson<unknown>(answer, answer);
  return answer;
}

function scoreObjectiveAnswer(answer: string, expected: unknown): boolean | null {
  if (expected === null || expected === undefined) return null;
  return JSON.stringify(normalizedAnswer(submittedAnswer(answer, expected))) === JSON.stringify(normalizedAnswer(expected));
}

function queueDiagnosticStudyPlan(prisma: PrismaClient, diagnosticId: string): void {
  void enqueueDiagnosticStudyPlan(prisma, diagnosticId).catch((error) => {
    logger.warn({ err: error, diagnosticId }, 'Could not queue Diagnostic study plan');
  });
}

export async function completeDiagnostic(
  prisma: PrismaClient,
  diagnosticId: string,
  input: DiagnosticSubmitInput,
): Promise<DiagnosticResultSnapshot> {
  const sessions = await prisma.studySession.findMany({ where: { learnerId: config.learnerId, mode: 'DIAGNOSTIC' } });
  const groupSessions = sessions.filter((session) => parseJson<{ diagnosticId?: string }>(session.metadataJson, {}).diagnosticId === diagnosticId);
  const sessionBySkill = new Map(groupSessions.map((session) => [session.skill as Skill, session]));
  if (groupSessions.length !== diagnosticSkills.length || sessionBySkill.size !== diagnosticSkills.length || diagnosticSkills.some((skill) => !sessionBySkill.has(skill))) {
    throw new Error('Diagnostic session not found');
  }
  if (groupSessions.every((session) => session.status === 'COMPLETED')) {
    const attempts = await prisma.attempt.findMany({
      where: { sessionId: { in: groupSessions.map((session) => session.id) } },
      orderBy: [{ sessionId: 'asc' }, { draftNumber: 'asc' }],
    });
    const items = groupSessions
      .sort((left, right) => diagnosticSkills.indexOf(left.skill as Skill) - diagnosticSkills.indexOf(right.skill as Skill))
      .flatMap((session) => attempts.filter((attempt) => attempt.sessionId === session.id).map((attempt) => ({
        skill: session.skill as Skill,
        isCorrect: attempt.isCorrect,
        feedback: attempt.isCorrect === true ? 'Đúng.' : attempt.isCorrect === false ? 'Chưa đúng.' : 'Đã lưu, chờ Tutor/Examiner đánh giá.',
      })));
    if (items.length) {
      queueDiagnosticStudyPlan(prisma, diagnosticId);
      return { groupId: diagnosticId, status: 'COMPLETED', items, scored: items.filter((item) => item.isCorrect !== null).length, total: items.length };
    }
  }
  const validatedAnswers = input.answers.map((answer) => {
    const session = sessionBySkill.get(answer.skill);
    if (!session) throw new Error(`Diagnostic skill session not found: ${answer.skill}`);
    const metadata = parseJson<{ exerciseIds?: string[] }>(session.metadataJson, {});
    const draftNumber = (metadata.exerciseIds ?? []).indexOf(answer.exerciseId) + 1;
    if (draftNumber < 1) throw new Error('Diagnostic exercise is not part of this session');
    return { answer, session, draftNumber };
  });
  const answerKeys = new Set(validatedAnswers.map(({ session, draftNumber }) => `${session.id}:${draftNumber}`));
  if (answerKeys.size !== validatedAnswers.length) throw new Error('Diagnostic answer submitted more than once');
  const expectedKeys = new Set(groupSessions.flatMap((session) => {
    const metadata = parseJson<{ exerciseIds?: string[] }>(session.metadataJson, {});
    return (metadata.exerciseIds ?? []).map((exerciseId) => `${session.id}:${exerciseId}`);
  }));
  const submittedKeys = new Set(validatedAnswers.map(({ session, answer }) => `${session.id}:${answer.exerciseId}`));
  if (submittedKeys.size !== expectedKeys.size || [...expectedKeys].some((key) => !submittedKeys.has(key))) {
    throw new Error('Diagnostic answers incomplete');
  }
  const results = await prisma.$transaction(async (tx) => {
    const next: DiagnosticResultSnapshot['items'] = [];
    for (const { answer, session, draftNumber } of validatedAnswers) {
      const exercise = await tx.exercise.findUnique({ where: { id: answer.exerciseId } });
      if (!exercise || exercise.skill !== session.skill) throw new Error('Diagnostic exercise does not match session');
      const answerKey = parseJson<{ answer?: unknown }>(exercise.answerKeyJson, {});
      const isOpen = session.skill === 'WRITING' || session.skill === 'SPEAKING';
      const isCorrect = isOpen ? null : scoreObjectiveAnswer(answer.answer, answerKey.answer);
      const feedback = isCorrect === true ? 'Đúng.' : isCorrect === false ? 'Chưa đúng.' : 'Đã lưu, chờ Tutor/Examiner đánh giá.';
      const existing = await tx.attempt.findUnique({ where: { sessionId_draftNumber: { sessionId: session.id, draftNumber } } });
      if (!existing) {
        await tx.attempt.create({
          data: {
            sessionId: session.id,
            exerciseId: exercise.id,
            answerText: answer.answer,
            answerJson: JSON.stringify({ answer: answer.answer, diagnosticId }),
            isCorrect,
            submittedAt: new Date(),
            startedAt: session.startedAt,
            draftNumber,
          },
        });
      }
      next.push({ skill: answer.skill, isCorrect, feedback });
    }
    for (const session of groupSessions) {
      await tx.studySession.update({ where: { id: session.id }, data: { status: 'COMPLETED', completedAt: new Date(), summary: 'Diagnostic baseline completed' } });
      const skill = session.skill as Skill;
      const skillResults = next.filter((item) => item.skill === skill && item.isCorrect !== null);
      if (!skillResults.length) continue;
      const scoreRate = skillResults.filter((item) => item.isCorrect).length / skillResults.length;
      const observedBand = Math.round((4 + scoreRate * 4) * 2) / 2;
      const state = await tx.skillState.findUniqueOrThrow({ where: { learnerId_skill: { learnerId: config.learnerId, skill: session.skill } } });
      const now = new Date();
      const estimatedBand = updateEstimatedBand(state.estimatedBand, observedBand, 0.6);
      const confidence = Math.min(1, Math.max(state.confidence, 0.35));
      await tx.skillState.update({ where: { id: state.id }, data: { estimatedBand, confidence, evidenceCount: { increment: 1 }, lastPracticedAt: now, lastAssessedAt: now } });
      await tx.skillAssessmentHistory.create({ data: { learnerId: config.learnerId, skillStateId: state.id, skill: session.skill, band: estimatedBand, confidence, evidenceCount: state.evidenceCount + 1, source: 'diagnostic-v1' } });
    }
    return next;
  });
  const scored = results.filter((item) => item.isCorrect !== null).length;
  queueDiagnosticStudyPlan(prisma, diagnosticId);
  return { groupId: diagnosticId, status: 'COMPLETED', items: results, scored, total: results.length };
}

export async function getLatestDiagnosticResult(prisma: PrismaClient): Promise<DiagnosticResultSnapshot | null> {
  const sessions = await prisma.studySession.findMany({
    where: { learnerId: config.learnerId, mode: 'DIAGNOSTIC', status: 'COMPLETED' },
    orderBy: { completedAt: 'desc' },
    take: 100,
    include: { attempts: { orderBy: { draftNumber: 'asc' } } },
  });
  const groups = new Map<string, typeof sessions>();
  for (const session of sessions) {
    const diagnosticId = parseJson<{ diagnosticId?: string }>(session.metadataJson, {}).diagnosticId;
    if (!diagnosticId) continue;
    const group = groups.get(diagnosticId) ?? [];
    group.push(session);
    groups.set(diagnosticId, group);
  }
  const latest = [...groups.values()].sort((left, right) => (
    (right[0]?.completedAt?.getTime() ?? 0) - (left[0]?.completedAt?.getTime() ?? 0)
  ))[0];
  if (!latest?.length) return null;
  const items = latest
    .sort((left, right) => diagnosticSkills.indexOf(left.skill) - diagnosticSkills.indexOf(right.skill))
    .flatMap((session) => session.attempts.map((attempt) => ({
      skill: session.skill as Skill,
      isCorrect: attempt.isCorrect,
      feedback: attempt.isCorrect === true ? 'Đúng.' : attempt.isCorrect === false ? 'Chưa đúng.' : 'Đã lưu, chờ Tutor/Examiner đánh giá.',
    })));
  if (!items.length) return null;
  return { groupId: parseJson<{ diagnosticId: string }>(latest[0]!.metadataJson, { diagnosticId: '' }).diagnosticId, status: 'COMPLETED', items, scored: items.filter((item) => item.isCorrect !== null).length, total: items.length };
}
