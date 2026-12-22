import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { ZodError } from 'zod';
import { createProvider, type ModelProvider } from '@ielts/ai-core';
import { speakingAssessmentSchema, speakingFluencyMetricsSchema, writingAssessmentSchema, type SpeakingAssessment, type WritingAssessment, type WritingComparison } from '@ielts/shared';
import { calculateOverallBand, compareWritingAssessments, detectWritingErrors, updateErrorMastery, updateEstimatedBand, type SpeakingFluencyMetrics } from '@ielts/core';
import { config } from './config';
import { recordAgentRun } from './agent-log';
import { logger } from './logger';
import { getProviderConfig, getWritingExercise, recoverExpiredWritingAssessments, WritingDraftError } from './repositories';
import { refreshStudyPlan } from './planner-service';

const promptVersion = 'writing-examiner-v2';
const speakingPromptVersion = 'speaking-examiner-v1';

export type SpeakingAssessmentInput = {
  transcript: string;
  prompt?: string;
  sessionId?: string;
  context?: Record<string, unknown>;
  fluencyMetrics?: SpeakingFluencyMetrics;
};

export type SpeakingAssessmentResult = {
  assessment: SpeakingAssessment;
  provider: {
    type: ModelProvider['type'];
    model: string;
    promptVersion: string;
  };
  examinerEstimate: { status: 'UNGRADED'; band: number | null; confidence: number; evidence: SpeakingAssessment['evidence']; provider: string; model: string; promptVersion: string };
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

const writingAssessmentLeaseMs = 90_000;

type WritingAssessmentClaim = {
  sessionId: string;
  attemptId: string;
  startedAt: Date | null;
  exercise: { id: string; promptMarkdown: string };
  leaseExpiresAt: number;
  metadataJson: string;
  releasedMetadataJson: string;
};

class WritingAssessmentClaimLostError extends Error {
  constructor() {
    super('Writing assessment claim expired or was replaced.');
  }
}

function removeWritingAssessmentLease(metadataJson: string): string {
  const metadata = JSON.parse(metadataJson) as Record<string, unknown>;
  delete metadata.writingAssessmentLease;
  return JSON.stringify(metadata);
}

async function assertWritingAssessmentClaim(prisma: PrismaClient, claim: WritingAssessmentClaim): Promise<void> {
  if (claim.leaseExpiresAt <= Date.now()) throw new WritingAssessmentClaimLostError();
  const session = await prisma.studySession.findFirst({
    where: { id: claim.sessionId, status: 'ASSESSING', metadataJson: claim.metadataJson },
    select: { id: true },
  });
  if (!session) throw new WritingAssessmentClaimLostError();
}

async function assessWithRetry(prisma: PrismaClient, provider: ModelProvider, claim: WritingAssessmentClaim, prompt: string, response: string) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await assertWritingAssessmentClaim(prisma, claim);
    const runId = randomUUID();
    const started = Date.now();
    try {
      const validated = writingAssessmentSchema.parse(await provider.structured({
        schemaName: 'WritingAssessment',
        schema: writingAssessmentSchema,
        messages: [
          { role: 'system', content: `Act as an IELTS Writing Task 2 examiner. Return one JSON object with exactly this shape: {"overallBand":number,"taskResponse":number,"coherenceCohesion":number,"lexicalResource":number,"grammaticalRangeAccuracy":number,"confidence":number,"strengths":string[],"priorityProblems":string[],"evidence":[{"criterion":string,"excerpt":string,"explanation":string}],"recommendedFocus":string[]}. All band values must be numbers from 0 to 9 in 0.5 steps; confidence must be a number from 0 to 1; strengths and priorityProblems allow at most 5 strings each; recommendedFocus allows at most 3 strings. ${attempt ? 'Previous output failed validation; return only corrected JSON.' : ''}` },
          { role: 'user', content: `Prompt:\n${prompt}\n\nLearner response:\n${response}` },
        ],
        context: { prompt, response },
      }));
      await assertWritingAssessmentClaim(prisma, claim);
      const result = {
        ...validated,
        overallBand: calculateOverallBand([validated.taskResponse, validated.coherenceCohesion, validated.lexicalResource, validated.grammaticalRangeAccuracy]),
      };
      await recordAgentRun(prisma, {
        runId,
        learnerId: config.learnerId,
        sessionId: claim.sessionId,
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
      if (error instanceof WritingAssessmentClaimLostError) throw error;
      lastError = error;
      const shouldRetry = attempt === 0 && retryableProviderError(error);
      await assertWritingAssessmentClaim(prisma, claim);
      await recordAgentRun(prisma, {
        runId,
        learnerId: config.learnerId,
        sessionId: claim.sessionId,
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

function resolveSpeakingFluencyMetrics(input: SpeakingAssessmentInput): SpeakingFluencyMetrics | undefined {
  const candidate = input.fluencyMetrics ?? input.context?.fluencyMetrics;
  if (candidate === undefined) return undefined;
  const parsed = speakingFluencyMetricsSchema.safeParse(candidate);
  return parsed.success ? parsed.data : undefined;
}

function formatFluencyPromptEvidence(metrics: SpeakingFluencyMetrics): string {
  const signals = metrics.fluencySignals.length > 0 ? `\n- Signals: ${metrics.fluencySignals.join(' | ')}` : '';
  return `\n\nMeasured acoustic fluency metrics (deterministic):\n- Words: ${metrics.wordCount}\n- Duration: ${metrics.durationSeconds}s\n- Pace: ${metrics.wordsPerMinute} WPM\n- Long pauses (>=1.2s): ${metrics.pauseCount} (longest ${metrics.longestPauseSeconds}s, pause ratio ${metrics.pauseRatio})\n- Fillers: ${metrics.fillerCount}${signals}`;
}

function appendUnique(base: readonly string[], additions: readonly string[]): string[] {
  const result = [...base];
  for (const item of additions) {
    if (item && !result.includes(item)) {
      result.push(item);
    }
  }
  return result;
}

function buildFluencyTutorAdditions(metrics: SpeakingFluencyMetrics): { strengths: string[]; nextSteps: string[] } {
  const strengths: string[] = [];
  const nextSteps: string[] = [];

  if (metrics.wordsPerMinute >= 100 && metrics.wordsPerMinute <= 175 && metrics.pauseCount < 3) {
    strengths.push(`Measured pace is steady at ${metrics.wordsPerMinute} WPM (${metrics.pauseCount} long pauses >= 1.2s).`);
  }
  if (metrics.fillerCount === 0 && metrics.wordCount > 0) {
    strengths.push('No filler words (um/uh/like/you know) detected in transcript.');
  }

  if (metrics.wordsPerMinute > 0 && metrics.wordsPerMinute < 100) {
    nextSteps.push(`Increase speaking pace from ${metrics.wordsPerMinute} WPM toward 110-150 WPM by linking clauses smoothly.`);
  } else if (metrics.wordsPerMinute > 175) {
    nextSteps.push(`Moderate speaking pace from ${metrics.wordsPerMinute} WPM to keep articulation clear.`);
  }

  if (metrics.pauseCount >= 3 || metrics.pauseRatio >= 0.25) {
    nextSteps.push(`Reduce long pauses (${metrics.pauseCount} pauses >= 1.2s, longest ${metrics.longestPauseSeconds}s) using short linking phrases.`);
  }

  if (metrics.fillerCount >= 4 || (metrics.wordCount > 0 && metrics.fillerCount / metrics.wordCount >= 0.08)) {
    nextSteps.push(`Replace repeated fillers (${metrics.fillerCount} detected) with deliberate phrasing.`);
  }

  return { strengths, nextSteps };
}

export async function assessSpeakingTranscript(prisma: PrismaClient, input: SpeakingAssessmentInput): Promise<SpeakingAssessmentResult> {
  const provider = await providerFor(prisma);
  const fluencyMetrics = resolveSpeakingFluencyMetrics(input);
  const context = {
    ...input.context,
    transcript: input.transcript,
    ...(input.prompt === undefined ? {} : { prompt: input.prompt }),
    ...(fluencyMetrics === undefined ? {} : { fluencyMetrics }),
  };
  const fluencyPromptEvidence = fluencyMetrics ? formatFluencyPromptEvidence(fluencyMetrics) : '';
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const started = Date.now();
    let assessment: SpeakingAssessment;
    try {
      assessment = speakingAssessmentSchema.parse(await provider.structured({
        schemaName: 'SpeakingAssessment',
        schema: speakingAssessmentSchema,
        messages: [
          { role: 'system', content: 'Give feedback on the learner transcript. Audio is unavailable: set overallBand, fluencyCoherence and pronunciation to null; do not infer pronunciation, pauses or acoustic fluency. Return only JSON with keys overallBand, fluencyCoherence, lexicalResource, grammaticalRangeAccuracy, pronunciation, confidence, strengths, priorityProblems, evidence, recommendedFocus. lexicalResource and grammaticalRangeAccuracy are provisional numbers from 0 to 9 in 0.5 steps; confidence is a number from 0 to 1; strengths, priorityProblems and recommendedFocus are arrays of short strings; evidence is an array of objects with criterion, excerpt and explanation strings. Limit each array to at most 3 items. Use only exact transcript excerpts.' },
          { role: 'user', content: `${input.prompt ? `Prompt:\n${input.prompt}\n\n` : ''}Learner transcript:\n${input.transcript}${fluencyPromptEvidence}` },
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
    assessment = {
      ...assessment,
      overallBand: null,
      fluencyCoherence: null,
      pronunciation: null,
      ...(fluencyMetrics === undefined ? {} : { fluencyMetrics }),
    };
    const fluencyTutorAdditions = fluencyMetrics ? buildFluencyTutorAdditions(fluencyMetrics) : { strengths: [], nextSteps: [] };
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
      outputSummary: 'Speaking transcript feedback; audio criteria ungraded',
      latencyMs: Date.now() - started,
      trace: { attempt: attempt + 1, schemaValidated: true },
    });
    return {
      assessment,
      provider: { type: provider.type, model: provider.model, promptVersion: speakingPromptVersion },
      examinerEstimate: { status: 'UNGRADED', band: assessment.overallBand, confidence: assessment.confidence, evidence: assessment.evidence, provider: provider.type, model: provider.model, promptVersion: speakingPromptVersion },
      tutorFeedback: {
        nextSteps: appendUnique(assessment.recommendedFocus, fluencyTutorAdditions.nextSteps),
        strengths: appendUnique(assessment.strengths, fluencyTutorAdditions.strengths),
      },
    };
  }

  throw lastError instanceof Error ? lastError : new Error('Speaking assessment failed');
}

export async function assessMockWriting(
  prisma: PrismaClient,
  input: { sessionId: string; prompt: string; response: string },
): Promise<{
  assessment: WritingAssessment;
  wordCount: number;
  provider: { type: ModelProvider['type']; model: string; promptVersion: string };
}> {
  const provider = await providerFor(prisma);
  const wordCount = countWords(input.response);
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const started = Date.now();
    try {
      const parsed = writingAssessmentSchema.parse(await provider.structured({
        schemaName: 'WritingAssessment',
        schema: writingAssessmentSchema,
        messages: [
          {
            role: 'system',
            content: 'Evaluate IELTS Academic Writing responses from the Mock test. Return only JSON with keys overallBand, taskResponse, coherenceCohesion, lexicalResource, grammaticalRangeAccuracy, confidence, strengths, priorityProblems, evidence, recommendedFocus. Bands must be numbers 0..9 in 0.5 steps; confidence 0..1; evidence items have criterion, excerpt, explanation strings using exact excerpts.',
          },
          { role: 'user', content: `Prompt:\n${input.prompt}\n\nLearner response (${wordCount} words):\n${input.response}` },
        ],
        context: { prompt: input.prompt, response: input.response, wordCount },
      }));
      const assessment: WritingAssessment = {
        ...parsed,
        overallBand: calculateOverallBand([
          parsed.taskResponse,
          parsed.coherenceCohesion,
          parsed.lexicalResource,
          parsed.grammaticalRangeAccuracy,
        ]),
      };
      await recordAgentRun(prisma, {
        runId: randomUUID(),
        learnerId: config.learnerId,
        sessionId: input.sessionId,
        agentRole: 'Writing Examiner',
        provider: provider.type,
        model: provider.model,
        promptVersion,
        status: attempt === 0 ? 'SUCCESS' : 'RETRIED',
        inputSummary: `Mock Writing, ${wordCount} words`,
        outputSummary: `Band ${assessment.overallBand.toFixed(1)}`,
        latencyMs: Date.now() - started,
        trace: { attempt: attempt + 1, schemaValidated: true },
      });
      return { assessment, wordCount, provider: { type: provider.type, model: provider.model, promptVersion } };
    } catch (error) {
      lastError = error;
      await recordAgentRun(prisma, {
        runId: randomUUID(),
        learnerId: config.learnerId,
        sessionId: input.sessionId,
        agentRole: 'Writing Examiner',
        provider: provider.type,
        model: provider.model,
        promptVersion,
        status: attempt === 0 ? 'RETRIED' : 'FAILED',
        inputSummary: `Mock Writing, ${wordCount} words`,
        outputSummary: '',
        latencyMs: Date.now() - started,
        errorMessage: error instanceof ZodError ? 'Writing assessment schema validation failed' : 'Writing assessment provider failed',
        trace: { attempt: attempt + 1, schemaValidated: false },
      });
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Mock Writing assessment failed');
}

export async function completeWritingSubmission(prisma: PrismaClient, sessionId: string, response: string, draftNumber: number, expectedRevision: number) {
  await recoverExpiredWritingAssessments(prisma);
  let claim: WritingAssessmentClaim;
  try {
    claim = await prisma.$transaction(async (tx) => {
      const session = await tx.studySession.findFirst({
        where: { id: sessionId, learnerId: config.learnerId, skill: 'WRITING', mode: 'PRACTICE' },
      });
      if (!session) throw new Error('Writing session not found');
      if (session.status === 'ASSESSING') throw new WritingDraftError(409, 'WRITING_ASSESSMENT_IN_PROGRESS', 'Writing assessment is already in progress.');
      const allowedStatuses = draftNumber === 2
        ? ['CREATED', 'ACTIVE', 'WAITING_FOR_USER', 'COMPLETED', 'FAILED']
        : ['CREATED', 'ACTIVE', 'WAITING_FOR_USER', 'FAILED'];
      if (!allowedStatuses.includes(session.status)) throw new Error('Writing session not found');
      if (draftNumber === 2 && !(await tx.assessment.findFirst({ where: { sessionId, assessmentType: 'WRITING', draftNumber: 1 } }))) {
        throw new Error('Draft 1 must be assessed before Draft 2');
      }
      if (await tx.assessment.findFirst({ where: { sessionId, assessmentType: 'WRITING', draftNumber } })) {
        throw new Error(`Draft ${draftNumber} is already assessed`);
      }

      const metadata = JSON.parse(session.metadataJson) as Record<string, unknown> & { exerciseId?: string };
      const exercise = metadata.exerciseId
        ? await tx.exercise.findUniqueOrThrow({ where: { id: metadata.exerciseId } })
        : await getWritingExercise(tx as PrismaClient);
      const current = await tx.writingSubmission.findUnique({ where: { sessionId_draftNumber: { sessionId, draftNumber } } });
      if (current ? current.revision !== expectedRevision : expectedRevision !== 0) {
        throw new WritingDraftError(409, 'WRITING_DRAFT_STALE_REVISION', 'Writing draft changed in another tab. Copy your unsaved text, then reload the saved draft before continuing.');
      }
      if (current && current.response !== response) throw new Error(`Draft ${draftNumber} already has a different response`);
      const failedRetry = session.status === 'FAILED';
      if (failedRetry && !current) throw new Error(`Draft ${draftNumber} has no saved response to retry`);
      const existingAttempt = await tx.attempt.findUnique({ where: { sessionId_draftNumber: { sessionId, draftNumber } } });
      if (existingAttempt) {
        const attemptMetadata = JSON.parse(existingAttempt.metadataJson) as { writingRevision?: unknown };
        if (existingAttempt.answerText !== response || (failedRetry && attemptMetadata.writingRevision !== current?.revision)) {
          throw new Error(`Draft ${draftNumber} changed after assessment failed`);
        }
      } else if (failedRetry) {
        throw new Error(`Draft ${draftNumber} has no saved attempt to retry`);
      }

      const wordCount = countWords(response);
      const revision = current?.revision ?? 0;
      if (!current) {
        await tx.writingSubmission.create({
          data: { sessionId: session.id, taskType: 'TASK_2', prompt: exercise.promptMarkdown, response, wordCount, draftNumber, revision },
        });
      }
      const attemptId = existingAttempt?.id ?? (await tx.attempt.create({
        data: { sessionId: session.id, exerciseId: exercise.id, answerText: response, submittedAt: new Date(), startedAt: session.startedAt, draftNumber, metadataJson: JSON.stringify({ writingRevision: revision }) },
      })).id;
      const leaseToken = randomUUID();
      const leaseExpiresAt = Date.now() + writingAssessmentLeaseMs;
      const metadataJson = JSON.stringify({ ...metadata, writingAssessmentLease: { token: leaseToken, expiresAt: new Date(leaseExpiresAt).toISOString() } });
      const claimed = await tx.studySession.updateMany({
        where: { id: session.id, status: session.status, metadataJson: session.metadataJson },
        data: { status: 'ASSESSING', metadataJson },
      });
      if (claimed.count !== 1) throw new WritingDraftError(409, 'WRITING_ASSESSMENT_IN_PROGRESS', 'Writing assessment is already in progress.');
      return {
        sessionId: session.id,
        attemptId,
        startedAt: session.startedAt,
        exercise,
        leaseExpiresAt,
        metadataJson,
        releasedMetadataJson: removeWritingAssessmentLease(metadataJson),
      };
    });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && ['P2002', 'P2034', 'P1008'].includes(String(error.code))) {
      throw new WritingDraftError(409, 'WRITING_ASSESSMENT_IN_PROGRESS', 'Writing assessment is already in progress.');
    }
    throw error;
  }

  let provider: ModelProvider;
  let assessment: WritingAssessment;
  let findings: ReturnType<typeof detectWritingErrors>;
  let feedback: string;
  try {
    await assertWritingAssessmentClaim(prisma, claim);
    provider = await providerFor(prisma);
    assessment = await assessWithRetry(prisma, provider, claim, claim.exercise.promptMarkdown, response);
    findings = detectWritingErrors(response);
    feedback = feedbackFor(assessment, findings);
    const tutorFeedback = tutorFeedbackFor(assessment, findings);
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      if (claim.leaseExpiresAt <= Date.now()) throw new WritingAssessmentClaimLostError();
      const completed = await tx.studySession.updateMany({
        where: { id: claim.sessionId, status: 'ASSESSING', metadataJson: claim.metadataJson },
        data: {
          status: 'COMPLETED',
          completedAt: now,
          durationSeconds: claim.startedAt ? Math.max(0, Math.round((now.getTime() - claim.startedAt.getTime()) / 1000)) : null,
          summary: `Writing Task 2 assessed at estimated band ${assessment.overallBand.toFixed(1)}.`,
          metadataJson: claim.releasedMetadataJson,
        },
      });
      if (completed.count !== 1) throw new WritingAssessmentClaimLostError();
      await tx.assessment.create({
        data: {
          sessionId: claim.sessionId,
          attemptId: claim.attemptId,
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
        await tx.errorEvent.create({ data: { learnerId: config.learnerId, sessionId: claim.sessionId, attemptId: claim.attemptId, skill: finding.skill, category: finding.category, subtype: finding.subtype, severity: finding.severity, fingerprint: finding.fingerprint, sourceExcerpt: finding.sourceExcerpt, correction: finding.correction, explanation: finding.explanation } });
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
      await tx.agentRun.create({ data: { runId: randomUUID(), learnerId: config.learnerId, sessionId: claim.sessionId, agentRole: 'Critic', provider: provider.type, model: provider.model, promptVersion: 'critic-v1', status: 'SUCCESS', inputSummary: 'Validated examiner result and error findings', outputSummary: `${findings.length} findings retained`, latencyMs: 0, traceJson: JSON.stringify({ deterministic: true, schemaValidated: true, noTutorFeedbackInExaminerInput: true }) } });
      await tx.agentRun.create({ data: { runId: randomUUID(), learnerId: config.learnerId, sessionId: claim.sessionId, agentRole: 'Tutor', provider: provider.type, model: provider.model, promptVersion: 'tutor-v1', status: 'SUCCESS', inputSummary: 'Assessment and canonical errors', outputSummary: 'Generated targeted rewrite feedback', latencyMs: 0, traceJson: JSON.stringify({ deterministic: true, sourceOfTruth: 'validated-assessment' }) } });
    });
  } catch (error) {
    if (!(error instanceof WritingAssessmentClaimLostError) && claim.leaseExpiresAt > Date.now()) {
      await prisma.studySession.updateMany({
        where: { id: claim.sessionId, status: 'ASSESSING', metadataJson: claim.metadataJson },
        data: {
          status: 'FAILED',
          summary: error instanceof Error ? error.message : 'Assessment failed',
          metadataJson: claim.releasedMetadataJson,
        },
      });
    }
    throw error;
  }
  let planId: string | null = null;
  try {
    planId = (await refreshStudyPlan(prisma)).id;
  } catch (error) {
    logger.warn({ error, sessionId: claim.sessionId }, 'Study plan refresh failed after completed assessment');
  }
  let comparison: WritingComparison | null = null;
  if (draftNumber === 2) {
    const previous = await prisma.assessment.findUnique({ where: { sessionId_draftNumber: { sessionId: claim.sessionId, draftNumber: 1 } } });
    if (previous) {
      const beforeScores = JSON.parse(previous.subscoresJson) as Record<string, unknown>;
      const before = writingAssessmentSchema.parse({ ...beforeScores, overallBand: previous.overallBand ?? 0, confidence: previous.confidence, strengths: [], priorityProblems: [], evidence: [], recommendedFocus: [] });
      const beforeFindings = (JSON.parse(previous.findingsJson) as Array<{ fingerprint?: string }>).map((item) => item.fingerprint ?? '').filter(Boolean);
      comparison = compareWritingAssessments(before, assessment, beforeFindings, findings.map((item) => item.fingerprint));
    }
  }
  return {
    sessionId: claim.sessionId,
    wordCount: countWords(response),
    assessment,
    examinerEstimate: { status: 'UNGRADED', band: assessment.overallBand, confidence: assessment.confidence, evidence: assessment.evidence, provider: provider.type, model: provider.model, promptVersion },
    tutorFeedback: tutorFeedbackFor(assessment, findings),
    findings,
    feedback,
    comparison,
    planId,
  };
}
