import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { ZodError } from 'zod';
import { createProvider, type ModelProvider } from '@ielts/ai-core';
import { speakingAssessmentSchema, writingAssessmentSchema, type SpeakingAssessment, type WritingAssessment, type WritingComparison } from '@ielts/shared';
import { compareWritingAssessments, detectWritingErrors, updateErrorMastery, updateEstimatedBand } from '@ielts/core';
import { config } from './config';
import { recordAgentRun } from './agent-log';
import { logger } from './logger';
import { getProviderConfig, getWritingExercise } from './repositories';
import { refreshStudyPlan } from './planner-service';

const promptVersion = 'writing-examiner-v1';
const speakingPromptVersion = 'speaking-examiner-v1';

export type SpeakingAssessmentInput = {
  transcript: string;
  prompt?: string;
  sessionId?: string;
  context?: Record<string, unknown>;
};

export type SpeakingAssessmentResult = {
  assessment: SpeakingAssessment;
  provider: {
    type: ModelProvider['type'];
    model: string;
    promptVersion: string;
  };
  examinerEstimate: { status: 'UNGRADED'; band: number; confidence: number; evidence: SpeakingAssessment['evidence']; provider: string; model: string; promptVersion: string };
  tutorFeedback: { nextSteps: string[]; strengths: string[] };
};

function retryableProviderError(error: unknown): boolean {
  if (error instanceof ZodError) return true;
  const message = error instanceof Error ? error.message : '';
  return /invalid JSON|structured output|fetch failed|timeout|aborted|(?:request failed): (408|429|5\d\d)/i.test(message);
}

function countWords(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

function feedbackFor(assessment: ReturnType<typeof writingAssessmentSchema.parse>, findings: ReturnType<typeof detectWritingErrors>): string {
  const strengths = assessment.strengths.map((item) => `- ${item}`).join('\n');
  const priorities = assessment.priorityProblems.map((item) => `- ${item}`).join('\n');
  const errors = findings.length
    ? findings.map((item) => `- **${item.subtype}**: ${item.correction}`).join('\n')
    : '- No recurring error detected in this sample.';
  return `## Examiner estimate (UNGRADED)

Estimated overall band: **${assessment.overallBand.toFixed(1)}**  
Confidence: **${Math.round(assessment.confidence * 100)}%**

### What works
${strengths}

### Priority next steps
${priorities}

### Error notebook
${errors}

### Rewrite target
${assessment.recommendedFocus.map((item) => `- ${item}`).join('\n')}

_This is an AI-assisted estimate, not an official IELTS score._`;
}

function tutorFeedbackFor(assessment: WritingAssessment, findings: ReturnType<typeof detectWritingErrors>): string {
  return [
    '## Tutor feedback',
    ...assessment.recommendedFocus.map((item) => `- ${item}`),
    ...findings.slice(0, 3).map((item) => `- Ôn ${item.subtype}: ${item.correction}`),
  ].join('\n');
}

async function providerFor(prisma: PrismaClient): Promise<ModelProvider> {
  const profile = await getProviderConfig(prisma);
  return createProvider(
    profile
      ? {
          providerType: profile.providerType,
          strongModel: profile.strongModel,
          baseUrl: profile.baseUrl,
          apiKey: profile.apiKey,
        }
      : undefined,
  );
}

async function assessWithRetry(prisma: PrismaClient, provider: ModelProvider, sessionId: string, prompt: string, response: string) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const runId = randomUUID();
    const started = Date.now();
    try {
      const result = await provider.structured({
        schemaName: 'WritingAssessment',
        schema: writingAssessmentSchema,
        messages: [
          { role: 'system', content: `Act as an IELTS Writing Task 2 examiner. Return JSON matching the requested schema.${attempt ? ' Previous output failed validation; return only corrected JSON.' : ''}` },
          { role: 'user', content: `Prompt:\n${prompt}\n\nLearner response:\n${response}` },
        ],
        context: { prompt, response },
      });
      await recordAgentRun(prisma, {
        runId,
        learnerId: config.learnerId,
        sessionId,
        agentRole: 'Writing Examiner',
        provider: provider.type,
        model: provider.model,
        promptVersion,
        status: attempt === 0 ? 'SUCCESS' : 'RETRIED',
        inputSummary: `Task 2 response, ${countWords(response)} words`,
        outputSummary: `Band ${result.overallBand}; confidence ${result.confidence}`,
        latencyMs: Date.now() - started,
        trace: { attempt: attempt + 1, isolatedFromTutor: true },
      });
      return result;
    } catch (error) {
      lastError = error;
      const shouldRetry = attempt === 0 && retryableProviderError(error);
      await recordAgentRun(prisma, {
        runId,
        learnerId: config.learnerId,
        sessionId,
        agentRole: 'Writing Examiner',
        provider: provider.type,
        model: provider.model,
        promptVersion,
        status: shouldRetry ? 'RETRIED' : 'FAILED',
        inputSummary: `Task 2 response, ${countWords(response)} words`,
        outputSummary: '',
        latencyMs: Date.now() - started,
        errorMessage: error instanceof Error ? error.message : 'Unknown provider error',
        trace: { attempt: attempt + 1, isolatedFromTutor: true },
      });
      if (!shouldRetry) break;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Writing assessment failed');
}

function speakingLogError(error: unknown): string {
  return error instanceof ZodError ? 'Speaking assessment schema validation failed' : 'Speaking assessment provider failed';
}

export async function assessSpeakingTranscript(prisma: PrismaClient, input: SpeakingAssessmentInput): Promise<SpeakingAssessmentResult> {
  const provider = await providerFor(prisma);
  const context = {
    ...input.context,
    transcript: input.transcript,
    ...(input.prompt === undefined ? {} : { prompt: input.prompt }),
  };
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const started = Date.now();
    let assessment: SpeakingAssessment;
    try {
      assessment = speakingAssessmentSchema.parse(await provider.structured({
        schemaName: 'SpeakingAssessment',
        schema: speakingAssessmentSchema,
        messages: [
          { role: 'system', content: 'Act as an IELTS Speaking examiner. Return JSON matching the requested schema.' },
          { role: 'user', content: `${input.prompt ? `Prompt:\n${input.prompt}\n\n` : ''}Learner transcript:\n${input.transcript}` },
        ],
        context,
      }));
    } catch (error) {
      lastError = error;
      await recordAgentRun(prisma, {
        runId: randomUUID(),
        learnerId: config.learnerId,
        sessionId: input.sessionId,
        agentRole: 'Speaking Examiner',
        provider: provider.type,
        model: provider.model,
        promptVersion: speakingPromptVersion,
        status: attempt === 0 ? 'RETRIED' : 'FAILED',
        inputSummary: `Speaking transcript, ${countWords(input.transcript)} words`,
        outputSummary: '',
        latencyMs: Date.now() - started,
        errorMessage: speakingLogError(error),
        trace: { attempt: attempt + 1, schemaValidated: false },
      });
      continue;
    }
    await recordAgentRun(prisma, {
      runId: randomUUID(),
      learnerId: config.learnerId,
      sessionId: input.sessionId,
      agentRole: 'Speaking Examiner',
      provider: provider.type,
      model: provider.model,
      promptVersion: speakingPromptVersion,
      status: attempt === 0 ? 'SUCCESS' : 'RETRIED',
      inputSummary: `Speaking transcript, ${countWords(input.transcript)} words`,
      outputSummary: `Band ${assessment.overallBand}; confidence ${assessment.confidence}`,
      latencyMs: Date.now() - started,
      trace: { attempt: attempt + 1, schemaValidated: true },
    });
    return {
      assessment,
      provider: { type: provider.type, model: provider.model, promptVersion: speakingPromptVersion },
      examinerEstimate: { status: 'UNGRADED', band: assessment.overallBand, confidence: assessment.confidence, evidence: assessment.evidence, provider: provider.type, model: provider.model, promptVersion: speakingPromptVersion },
      tutorFeedback: { nextSteps: assessment.recommendedFocus, strengths: assessment.strengths },
    };
  }

  throw lastError instanceof Error ? lastError : new Error('Speaking assessment failed');
}

export async function completeWritingSubmission(prisma: PrismaClient, sessionId: string, response: string, draftNumber: number) {
  const session = await prisma.studySession.findFirst({
    where: {
      id: sessionId,
      learnerId: config.learnerId,
      skill: 'WRITING',
      mode: 'PRACTICE',
      status: { in: ['CREATED', 'ACTIVE', 'WAITING_FOR_USER'] },
    },
  });
  if (!session) throw new Error('Writing session not found');
  if (draftNumber === 2 && !(await prisma.assessment.findFirst({ where: { sessionId, assessmentType: 'WRITING', draftNumber: 1 } }))) {
    throw new Error('Draft 1 must be assessed before Draft 2');
  }
  const existingAssessment = await prisma.assessment.findUnique({ where: { sessionId_draftNumber: { sessionId, draftNumber } } });
  if (existingAssessment) throw new Error(`Draft ${draftNumber} is already assessed`);
  const metadata = JSON.parse(session.metadataJson) as { exerciseId?: string };
  const exercise = metadata.exerciseId ? await prisma.exercise.findUniqueOrThrow({ where: { id: metadata.exerciseId } }) : await getWritingExercise(prisma);
  const wordCount = countWords(response);
  const existingSubmission = await prisma.writingSubmission.findUnique({ where: { sessionId_draftNumber: { sessionId, draftNumber } } });
  let attemptId: string;
  if (existingSubmission) {
    if (existingSubmission.response !== response) throw new Error(`Draft ${draftNumber} already has a different response`);
    const existingAttempt = await prisma.attempt.findUnique({ where: { sessionId_draftNumber: { sessionId, draftNumber } } });
    if (!existingAttempt) throw new Error(`Draft ${draftNumber} is missing its attempt record`);
    attemptId = existingAttempt.id;
  } else {
    const draft = await prisma.$transaction(async (tx) => {
      const attempt = await tx.attempt.create({ data: { sessionId: session.id, exerciseId: exercise.id, answerText: response, submittedAt: new Date(), startedAt: session.startedAt, draftNumber } });
      await tx.writingSubmission.create({ data: { sessionId: session.id, taskType: 'TASK_2', prompt: exercise.promptMarkdown, response, wordCount, draftNumber } });
      return attempt;
    });
    attemptId = draft.id;
  }
  await prisma.studySession.update({ where: { id: session.id }, data: { status: 'ASSESSING' } });
  const provider = await providerFor(prisma);
  let assessment: WritingAssessment;
  let findings: ReturnType<typeof detectWritingErrors>;
  let feedback: string;
  try {
    assessment = await assessWithRetry(prisma, provider, session.id, exercise.promptMarkdown, response);
    findings = detectWritingErrors(response);
    feedback = feedbackFor(assessment, findings);
    const tutorFeedback = tutorFeedbackFor(assessment, findings);
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.assessment.create({
        data: {
          sessionId: session.id,
          attemptId,
          draftNumber,
          assessmentType: 'WRITING',
          overallBand: assessment.overallBand,
          confidence: assessment.confidence,
          subscoresJson: JSON.stringify({ taskResponse: assessment.taskResponse, coherenceCohesion: assessment.coherenceCohesion, lexicalResource: assessment.lexicalResource, grammaticalRangeAccuracy: assessment.grammaticalRangeAccuracy }),
          findingsJson: JSON.stringify(findings),
          feedbackMarkdown: feedback,
          tutorFeedbackMarkdown: tutorFeedback,
          calibrationStatus: 'UNGRADED',
          evidenceJson: JSON.stringify(assessment.evidence),
          modelProvider: provider.type,
          modelName: provider.model,
          promptVersion,
        },
      });
      for (const finding of findings) {
        await tx.errorEvent.create({ data: { learnerId: config.learnerId, sessionId: session.id, attemptId, skill: finding.skill, category: finding.category, subtype: finding.subtype, severity: finding.severity, fingerprint: finding.fingerprint, sourceExcerpt: finding.sourceExcerpt, correction: finding.correction, explanation: finding.explanation } });
        const existing = await tx.errorPattern.findUnique({ where: { learnerId_fingerprint: { learnerId: config.learnerId, fingerprint: finding.fingerprint } } });
        const mastery = updateErrorMastery(existing?.masteryScore ?? 0, existing?.status ?? 'ACTIVE', false);
        const occurrenceCount = (existing?.occurrenceCount ?? 0) + 1;
        const evidence = existing ? (JSON.parse(existing.evidenceJson) as unknown[]) : [];
        const nextEvidence = [{ sourceExcerpt: finding.sourceExcerpt, correction: finding.correction }, ...evidence].slice(0, 5);
        await tx.errorPattern.upsert({
          where: { learnerId_fingerprint: { learnerId: config.learnerId, fingerprint: finding.fingerprint } },
          update: { occurrenceCount, masteryScore: mastery.masteryScore, status: mastery.status, lastSeenAt: now, nextReviewAt: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000), evidenceJson: JSON.stringify(nextEvidence) },
          create: { learnerId: config.learnerId, fingerprint: finding.fingerprint, skill: finding.skill, category: finding.category, subtype: finding.subtype, occurrenceCount, masteryScore: mastery.masteryScore, status: mastery.status, nextReviewAt: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000), evidenceJson: JSON.stringify(nextEvidence) },
        });
      }
      const writingState = await tx.skillState.findUniqueOrThrow({ where: { learnerId_skill: { learnerId: config.learnerId, skill: 'WRITING' } } });
      const writingBand = updateEstimatedBand(writingState.estimatedBand, assessment.overallBand, 0.35);
      const confidence = Math.min(1, writingState.confidence + 0.12);
      await tx.skillState.update({ where: { id: writingState.id }, data: { estimatedBand: writingBand, confidence, evidenceCount: { increment: 1 }, lastPracticedAt: now, lastAssessedAt: now } });
      await tx.skillAssessmentHistory.create({ data: { learnerId: config.learnerId, skillStateId: writingState.id, skill: 'WRITING', band: writingBand, confidence, evidenceCount: writingState.evidenceCount + 1, source: 'writing-task-2' } });
      await tx.studySession.update({ where: { id: session.id }, data: { status: 'COMPLETED', completedAt: now, durationSeconds: session.startedAt ? Math.max(0, Math.round((now.getTime() - session.startedAt.getTime()) / 1000)) : null, summary: `Writing Task 2 assessed at estimated band ${assessment.overallBand.toFixed(1)}.` } });
      await tx.agentRun.create({ data: { runId: randomUUID(), learnerId: config.learnerId, sessionId: session.id, agentRole: 'Critic', provider: provider.type, model: provider.model, promptVersion: 'critic-v1', status: 'SUCCESS', inputSummary: 'Validated examiner result and error findings', outputSummary: `${findings.length} findings retained`, latencyMs: 0, traceJson: JSON.stringify({ deterministic: true, schemaValidated: true, noTutorFeedbackInExaminerInput: true }) } });
      await tx.agentRun.create({ data: { runId: randomUUID(), learnerId: config.learnerId, sessionId: session.id, agentRole: 'Tutor', provider: provider.type, model: provider.model, promptVersion: 'tutor-v1', status: 'SUCCESS', inputSummary: 'Assessment and canonical errors', outputSummary: 'Generated targeted rewrite feedback', latencyMs: 0, traceJson: JSON.stringify({ deterministic: true, sourceOfTruth: 'validated-assessment' }) } });
    });
  } catch (error) {
    await prisma.studySession.update({ where: { id: session.id }, data: { status: 'FAILED', summary: error instanceof Error ? error.message : 'Assessment failed' } });
    throw error;
  }
  let planId: string | null = null;
  try {
    planId = (await refreshStudyPlan(prisma)).id;
  } catch (error) {
    logger.warn({ error, sessionId: session.id }, 'Study plan refresh failed after completed assessment');
  }
  let comparison: WritingComparison | null = null;
  if (draftNumber === 2) {
    const previous = await prisma.assessment.findUnique({ where: { sessionId_draftNumber: { sessionId: session.id, draftNumber: 1 } } });
    if (previous) {
      const beforeScores = JSON.parse(previous.subscoresJson) as Record<string, unknown>;
      const before = writingAssessmentSchema.parse({ ...beforeScores, overallBand: previous.overallBand ?? 0, confidence: previous.confidence, strengths: [], priorityProblems: [], evidence: [], recommendedFocus: [] });
      const beforeFindings = (JSON.parse(previous.findingsJson) as Array<{ fingerprint?: string }>).map((item) => item.fingerprint ?? '').filter(Boolean);
      comparison = compareWritingAssessments(before, assessment, beforeFindings, findings.map((item) => item.fingerprint));
    }
  }
  return {
    sessionId: session.id,
    wordCount,
    assessment,
    examinerEstimate: { status: 'UNGRADED', band: assessment.overallBand, confidence: assessment.confidence, evidence: assessment.evidence, provider: provider.type, model: provider.model, promptVersion },
    tutorFeedback: tutorFeedbackFor(assessment, findings),
    findings,
    feedback,
    comparison,
    planId,
  };
}
