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
import { getPracticeExercises, getWritingExercise } from './repositories';

const diagnosticSkills: PrismaSkill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'];
const objectiveTypes = new Set(['mcq', 'short-answer', 'error-correction']);

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function writingSnapshot(exercise: Awaited<ReturnType<typeof getWritingExercise>>): PracticeExerciseSnapshot {
  return {
    id: exercise.id,
    title: exercise.title,
    skill: 'WRITING',
    exerciseType: exercise.exerciseType,
    promptMarkdown: exercise.promptMarkdown,
    options: [],
    explanation: 'Bài Writing sẽ được chấm sau khi nộp.',
    placeholder: 'Viết câu trả lời bằng English…',
    lesson: null,
  };
}

export async function startDiagnostic(prisma: PrismaClient): Promise<DiagnosticStartSnapshot> {
  const selected: Array<{ skill: Skill; exercise: PracticeExerciseSnapshot }> = [];
  for (const skill of diagnosticSkills) {
    if (skill === 'WRITING') {
      selected.push({ skill, exercise: writingSnapshot(await getWritingExercise(prisma)) });
      continue;
    }
    const exercises = await getPracticeExercises(prisma, skill);
    const candidates = skill === 'SPEAKING'
      ? exercises.filter((exercise) => exercise.exerciseType === 'speaking-prompt')
      : exercises.filter((exercise) => objectiveTypes.has(exercise.exerciseType));
    const exercise = candidates[0] ?? exercises[0];
    if (!exercise) throw new Error(`Diagnostic content missing for ${skill}`);
    selected.push({ skill, exercise });
  }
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

export async function completeDiagnostic(
  prisma: PrismaClient,
  diagnosticId: string,
  input: DiagnosticSubmitInput,
): Promise<DiagnosticResultSnapshot> {
  const sessions = await prisma.studySession.findMany({ where: { learnerId: config.learnerId, mode: 'DIAGNOSTIC' } });
  const groupSessions = sessions.filter((session) => parseJson<{ diagnosticId?: string }>(session.metadataJson, {}).diagnosticId === diagnosticId);
  if (groupSessions.length !== diagnosticSkills.length) throw new Error('Diagnostic session not found');
  const sessionBySkill = new Map(groupSessions.map((session) => [session.skill as Skill, session]));
  const results = await prisma.$transaction(async (tx) => {
    const next: DiagnosticResultSnapshot['items'] = [];
    for (const answer of input.answers) {
      const session = sessionBySkill.get(answer.skill);
      if (!session) throw new Error(`Diagnostic skill session not found: ${answer.skill}`);
      const metadata = parseJson<{ exerciseIds?: string[] }>(session.metadataJson, {});
      const questionNumber = (metadata.exerciseIds ?? []).indexOf(answer.exerciseId) + 1;
      if (questionNumber < 1) throw new Error('Diagnostic exercise is not part of this session');
      const exercise = await tx.exercise.findUnique({ where: { id: answer.exerciseId } });
      if (!exercise) throw new Error('Diagnostic exercise not found');
      const answerKey = parseJson<{ answer?: unknown }>(exercise.answerKeyJson, {});
      const expected = typeof answerKey.answer === 'string' ? answerKey.answer.trim().toLowerCase() : null;
      const isOpen = ['speaking-prompt', 'writing-prompt'].includes(exercise.exerciseType);
      const isCorrect = isOpen || expected === null ? null : answer.answer.trim().toLowerCase() === expected;
      const feedback = isCorrect === true ? 'Đúng.' : isCorrect === false ? 'Chưa đúng.' : 'Đã lưu, chờ tutor/examiner đánh giá.';
      const existing = await tx.attempt.findUnique({ where: { sessionId_draftNumber: { sessionId: session.id, draftNumber: questionNumber } } });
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
            draftNumber: questionNumber,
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
  return { groupId: diagnosticId, status: 'COMPLETED', items: results, scored, total: results.length };
}
