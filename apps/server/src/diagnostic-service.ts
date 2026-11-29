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
const listeningBandLimitation = 'Không cập nhật band Listening: Diagnostic chưa phát audio stimulus; câu hỏi chiến lược không đo khả năng nghe.';
const repeatedRetestFeedback = 'Câu hỏi đã dùng ở Diagnostic trước; không tính câu này vào band retest.';

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function selectDiagnosticExercises(skill: Skill, exercises: PracticeExerciseSnapshot[], usedExerciseIds = new Set<string>()): PracticeExerciseSnapshot[] {
  const target = diagnosticQuestionCounts[skill];
  // Diagnostic UI does not render exercise media, so Listening needs text-only prompts.
  const candidates = skill === 'WRITING'
    ? exercises.filter((exercise) => exercise.exerciseType === 'writing-prompt')
    : skill === 'SPEAKING'
      ? exercises.filter((exercise) => exercise.exerciseType === 'speaking-prompt')
      : skill === 'LISTENING'
        ? exercises.filter((exercise) => objectiveTypes.has(exercise.exerciseType) && !exercise.media)
        : exercises.filter((exercise) => objectiveTypes.has(exercise.exerciseType));
  const eligible = skill === 'LISTENING' ? candidates : candidates.length ? candidates : exercises;
  const unused = eligible.filter((exercise) => !usedExerciseIds.has(exercise.id)).slice(0, target);
  const repeated = eligible.filter((exercise) => usedExerciseIds.has(exercise.id)).slice(0, target - unused.length);
  return [...unused, ...repeated];
}

function diagnosticFeedback(skill: Skill, isCorrect: boolean | null, repeated = false): string {
  if (skill === 'LISTENING') return `${listeningBandLimitation}${repeated ? ` ${repeatedRetestFeedback}` : ''}`;
  if (repeated) return repeatedRetestFeedback;
  return isCorrect === true ? 'Đúng.' : isCorrect === false ? 'Chưa đúng.' : 'Đã lưu, chờ Tutor/Examiner đánh giá.';
}

export async function startDiagnostic(prisma: PrismaClient): Promise<DiagnosticStartSnapshot> {
  const [exerciseSets, priorSessions] = await Promise.all([
    Promise.all(diagnosticSkills.map((skill) => getPracticeExercises(prisma, skill))),
    prisma.studySession.findMany({ where: { learnerId: config.learnerId, mode: 'DIAGNOSTIC' } }),
  ]);
  const usedBySkill = new Map(diagnosticSkills.map((skill) => [skill, new Set(priorSessions.filter((session) => session.skill === skill).flatMap((session) => parseJson<{ exerciseIds?: string[] }>(session.metadataJson, {}).exerciseIds ?? []))]));
  const selected = diagnosticSkills.flatMap((skill, index) => (
    selectDiagnosticExercises(skill, exerciseSets[index]!, usedBySkill.get(skill)).map((exercise) => ({ skill, exercise }))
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
          metadataJson: JSON.stringify({ kind: 'diagnostic', diagnosticId: groupId, exerciseIds, repeatedExerciseIds: exerciseIds.filter((id) => usedBySkill.get(skill)?.has(id)), version: 'diagnostic-v1' }),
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
  const [exerciseBank, priorSessions] = await Promise.all([
    getPracticeExercises(prisma, skill),
    prisma.studySession.findMany({ where: { learnerId: config.learnerId, skill: skill as PrismaSkill, mode: 'DIAGNOSTIC' } }),
  ]);
  const usedExerciseIds = new Set(priorSessions.flatMap((session) => parseJson<{ exerciseIds?: string[] }>(session.metadataJson, {}).exerciseIds ?? []));
  const exercises = selectDiagnosticExercises(skill, exerciseBank, usedExerciseIds);
  const repeatedExerciseIds = exercises.filter((exercise) => usedExerciseIds.has(exercise.id)).map((exercise) => exercise.id);
  const groupId = randomUUID();
  const session = await prisma.studySession.create({
    data: {
      learnerId: config.learnerId,
      skill: skill as PrismaSkill,
      mode: 'DIAGNOSTIC',
      goal: `Retest ${skill}`,
      status: 'WAITING_FOR_USER',
      startedAt: new Date(),
      metadataJson: JSON.stringify({ kind: 'diagnostic-retest', diagnosticId: groupId, retestSkill: skill, exerciseIds: exercises.map((exercise) => exercise.id), repeatedExerciseIds, version: 'diagnostic-retest-v1' }),
    },
  });
  return { groupId, items: exercises.map((exercise) => ({ skill, sessionId: session.id, exercise })) };
}

export async function completeDiagnosticRetest(prisma: PrismaClient, diagnosticId: string, input: DiagnosticSubmitInput): Promise<DiagnosticResultSnapshot> {
  const candidate = await prisma.studySession.findFirst({ where: { learnerId: config.learnerId, mode: 'DIAGNOSTIC', metadataJson: { contains: `"diagnosticId":"${diagnosticId}"` } } });
  if (!candidate) throw new Error('Diagnostic retest session not found');
  return prisma.$transaction(async (tx) => {
    const claim = await tx.studySession.updateMany({
      where: { id: candidate.id, learnerId: config.learnerId, mode: 'DIAGNOSTIC', status: 'WAITING_FOR_USER' },
      data: { status: 'ASSESSING' },
    });
    const sessions = await tx.studySession.findMany({ where: { learnerId: config.learnerId, mode: 'DIAGNOSTIC' } });
    const groupSessions = sessions.filter((item) => parseJson<{ diagnosticId?: string }>(item.metadataJson, {}).diagnosticId === diagnosticId);
    if (groupSessions.length !== 1 || groupSessions[0]?.id !== candidate.id) throw new Error('Diagnostic retest session not found');
    const session = groupSessions[0]!;
    const metadata = parseJson<{ retestSkill?: Skill; exerciseIds?: string[]; repeatedExerciseIds?: string[] }>(session.metadataJson, {});
    if (metadata.retestSkill !== session.skill) throw new Error('Diagnostic retest session not found');
    const repeatedExerciseIds = new Set(metadata.repeatedExerciseIds ?? []);

    if (claim.count === 0 && session.status === 'COMPLETED') {
      const attempts = await tx.attempt.findMany({ where: { sessionId: { in: [session.id] } }, orderBy: { draftNumber: 'asc' } });
      const items = attempts.map((attempt) => ({
        skill: session.skill as Skill,
        isCorrect: session.skill === 'LISTENING' || repeatedExerciseIds.has(attempt.exerciseId) ? null : attempt.isCorrect,
        feedback: diagnosticFeedback(session.skill as Skill, attempt.isCorrect, repeatedExerciseIds.has(attempt.exerciseId)),
      }));
      return { groupId: diagnosticId, status: 'COMPLETED', items, scored: items.filter((item) => item.isCorrect !== null).length, total: items.length };
    }
    if (claim.count !== 1 || session.status !== 'ASSESSING') throw new Error('Diagnostic retest completion claim failed');

    const exerciseIds = metadata.exerciseIds ?? [];
    const expectedExerciseIds = new Set(exerciseIds);
    const submittedExerciseIds = input.answers.map((answer) => answer.exerciseId);
    if (new Set(submittedExerciseIds).size !== submittedExerciseIds.length) throw new Error('Diagnostic retest answer submitted more than once');
    if (!metadata.retestSkill || expectedExerciseIds.size !== exerciseIds.length || input.answers.length !== exerciseIds.length
      || input.answers.some((answer) => answer.skill !== metadata.retestSkill)
      || submittedExerciseIds.some((id) => !expectedExerciseIds.has(id))) {
      throw new Error('Diagnostic retest answers incomplete');
    }

    const next: DiagnosticResultSnapshot['items'] = [];
    for (const answer of input.answers) {
      const draftNumber = exerciseIds.indexOf(answer.exerciseId) + 1;
      if (draftNumber < 1) throw new Error('Diagnostic retest exercise is not part of this session');
      const exercise = await tx.exercise.findUnique({ where: { id: answer.exerciseId } });
      if (!exercise || exercise.skill !== session.skill) throw new Error('Diagnostic retest exercise does not match session');
      const answerKey = parseJson<{ answer?: unknown }>(exercise.answerKeyJson, {});
      const repeated = repeatedExerciseIds.has(answer.exerciseId);
      const isCorrect = session.skill === 'LISTENING' || session.skill === 'WRITING' || session.skill === 'SPEAKING' || repeated
        ? null
        : scoreObjectiveAnswer(answer.answer, answerKey.answer, answerKeyKind(exercise.payloadJson));
      await tx.attempt.create({ data: { sessionId: session.id, exerciseId: exercise.id, answerText: answer.answer, answerJson: JSON.stringify({ answer: answer.answer, diagnosticId, retest: true }), isCorrect, submittedAt: new Date(), startedAt: session.startedAt, draftNumber } });
      next.push({ skill: session.skill as Skill, isCorrect, feedback: diagnosticFeedback(session.skill as Skill, isCorrect, repeated) });
    }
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
    const terminal = await tx.studySession.updateMany({
      where: { id: session.id, learnerId: config.learnerId, mode: 'DIAGNOSTIC', status: 'ASSESSING' },
      data: { status: 'COMPLETED', completedAt: new Date(), summary: `Diagnostic retest ${session.skill} completed` },
    });
    if (terminal.count !== 1) throw new Error('Diagnostic retest completion claim failed');
    return { groupId: diagnosticId, status: 'COMPLETED', items: next, scored: scored.length, total: next.length };
  });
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

function submittedAnswer(answer: string, expected: unknown, kind?: string): unknown {
  if (Array.isArray(expected)) {
    const parsed = parseJson<unknown>(answer, null);
    return Array.isArray(parsed) ? parsed : kind === 'exact'
      ? answer.split(/[,|;\n]/).map((item) => item.trim())
      : answer.split(/[,|\n]/).map((item) => item.trim()).filter(Boolean);
  }
  if (expected && typeof expected === 'object') return parseJson<unknown>(answer, answer);
  return answer;
}

function answerKeyKind(payloadJson: string): string | undefined {
  return parseJson<{ metadata?: { answerKey?: { kind?: string } } }>(payloadJson, {}).metadata?.answerKey?.kind;
}

function scoreObjectiveAnswer(answer: string, expected: unknown, kind?: string): boolean | null {
  if (expected === null || expected === undefined) return null;
  const acceptedAnswers = kind === 'accepted' && Array.isArray(expected) ? expected : [expected];
  return acceptedAnswers.some((candidate) => {
    const candidateKind = kind === 'accepted' && Array.isArray(candidate) ? 'exact' : kind;
    return JSON.stringify(normalizedAnswer(submittedAnswer(answer, candidate, candidateKind))) === JSON.stringify(normalizedAnswer(candidate));
  });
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
  const result = await prisma.$transaction(async (tx) => {
    const claim = await tx.studySession.updateMany({
      where: { id: { in: groupSessions.map((session) => session.id) }, learnerId: config.learnerId, mode: 'DIAGNOSTIC', status: 'WAITING_FOR_USER' },
      data: { status: 'ASSESSING' },
    });
    const allSessions = await tx.studySession.findMany({ where: { learnerId: config.learnerId, mode: 'DIAGNOSTIC' } });
    const currentGroup = allSessions.filter((session) => parseJson<{ diagnosticId?: string }>(session.metadataJson, {}).diagnosticId === diagnosticId);
    const sessionBySkill = new Map(currentGroup.map((session) => [session.skill as Skill, session]));
    if (currentGroup.length !== diagnosticSkills.length || sessionBySkill.size !== diagnosticSkills.length || diagnosticSkills.some((skill) => !sessionBySkill.has(skill))) {
      throw new Error('Diagnostic session not found');
    }
    if (claim.count === 0 && currentGroup.every((session) => session.status === 'COMPLETED')) {
      const attempts = await tx.attempt.findMany({
        where: { sessionId: { in: currentGroup.map((session) => session.id) } },
        orderBy: [{ sessionId: 'asc' }, { draftNumber: 'asc' }],
      });
      const items = currentGroup
        .sort((left, right) => diagnosticSkills.indexOf(left.skill as Skill) - diagnosticSkills.indexOf(right.skill as Skill))
        .flatMap((session) => attempts.filter((attempt) => attempt.sessionId === session.id).map((attempt) => {
          const repeated = parseJson<{ repeatedExerciseIds?: string[] }>(session.metadataJson, {}).repeatedExerciseIds?.includes(attempt.exerciseId) ?? false;
          return {
            skill: session.skill as Skill,
            isCorrect: session.skill === 'LISTENING' || repeated ? null : attempt.isCorrect,
            feedback: diagnosticFeedback(session.skill as Skill, attempt.isCorrect, repeated),
          };
        }));
      return { groupId: diagnosticId, status: 'COMPLETED' as const, items, scored: items.filter((item) => item.isCorrect !== null).length, total: items.length };
    }
    if (claim.count !== diagnosticSkills.length || currentGroup.some((session) => session.status !== 'ASSESSING')) {
      throw new Error('Diagnostic completion claim failed');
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
    const expectedKeys = new Set(currentGroup.flatMap((session) => {
      const metadata = parseJson<{ exerciseIds?: string[] }>(session.metadataJson, {});
      return (metadata.exerciseIds ?? []).map((exerciseId) => `${session.id}:${exerciseId}`);
    }));
    const submittedKeys = new Set(validatedAnswers.map(({ session, answer }) => `${session.id}:${answer.exerciseId}`));
    if (submittedKeys.size !== expectedKeys.size || [...expectedKeys].some((key) => !submittedKeys.has(key))) {
      throw new Error('Diagnostic answers incomplete');
    }
    const next: DiagnosticResultSnapshot['items'] = [];
    for (const { answer, session, draftNumber } of validatedAnswers) {
      const exercise = await tx.exercise.findUnique({ where: { id: answer.exerciseId } });
      if (!exercise || exercise.skill !== session.skill) throw new Error('Diagnostic exercise does not match session');
      const answerKey = parseJson<{ answer?: unknown }>(exercise.answerKeyJson, {});
      const isOpen = session.skill === 'WRITING' || session.skill === 'SPEAKING';
      // Diagnostic UI does not expose audio media, so Listening answers cannot support a band estimate.
      const repeated = parseJson<{ repeatedExerciseIds?: string[] }>(session.metadataJson, {}).repeatedExerciseIds?.includes(answer.exerciseId) ?? false;
      const isCorrect = isOpen || session.skill === 'LISTENING' || repeated
        ? null
        : scoreObjectiveAnswer(answer.answer, answerKey.answer, answerKeyKind(exercise.payloadJson));
      const feedback = diagnosticFeedback(answer.skill, isCorrect, repeated);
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
    for (const session of currentGroup) {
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
    const terminal = await tx.studySession.updateMany({
      where: { id: { in: currentGroup.map((session) => session.id) }, learnerId: config.learnerId, mode: 'DIAGNOSTIC', status: 'ASSESSING' },
      data: { status: 'COMPLETED', completedAt: new Date(), summary: 'Diagnostic baseline completed' },
    });
    if (terminal.count !== diagnosticSkills.length) throw new Error('Diagnostic completion claim failed');
    return { groupId: diagnosticId, status: 'COMPLETED' as const, items: next, scored: next.filter((item) => item.isCorrect !== null).length, total: next.length };
  });
  queueDiagnosticStudyPlan(prisma, diagnosticId);
  return result;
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
    .flatMap((session) => {
      const metadata = parseJson<{ repeatedExerciseIds?: string[] }>(session.metadataJson, {});
      const repeatedExerciseIds = new Set(metadata.repeatedExerciseIds ?? []);
      return session.attempts.map((attempt) => ({
        skill: session.skill as Skill,
        isCorrect: session.skill === 'LISTENING' || repeatedExerciseIds.has(attempt.exerciseId) ? null : attempt.isCorrect,
        feedback: diagnosticFeedback(session.skill as Skill, attempt.isCorrect, repeatedExerciseIds.has(attempt.exerciseId)),
      }));
    });
  if (!items.length) return null;
  return { groupId: parseJson<{ diagnosticId: string }>(latest[0]!.metadataJson, { diagnosticId: '' }).diagnosticId, status: 'COMPLETED', items, scored: items.filter((item) => item.isCorrect !== null).length, total: items.length };
}
