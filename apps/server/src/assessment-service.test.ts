import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createProvider: vi.fn(),
  getProviderConfig: vi.fn(),
  getWritingExercise: vi.fn(),
  recoverExpiredWritingAssessments: vi.fn(),
  refreshStudyPlan: vi.fn(),
  recordAgentRun: vi.fn(),
  structured: vi.fn(),
}));

vi.mock('@ielts/ai-core', () => ({ createProvider: mocks.createProvider }));
vi.mock('./agent-log', () => ({ recordAgentRun: mocks.recordAgentRun }));
vi.mock('./repositories', async (importOriginal) => ({
  ...(await importOriginal()),
  getProviderConfig: mocks.getProviderConfig,
  getWritingExercise: mocks.getWritingExercise,
  recoverExpiredWritingAssessments: mocks.recoverExpiredWritingAssessments,
}));
vi.mock('./planner-service', () => ({ refreshStudyPlan: mocks.refreshStudyPlan }));

import { assessSpeakingTranscript, completeWritingSubmission } from './assessment-service';

describe('completeWritingSubmission', () => {
  it('rejects non-practice or inactive sessions before any mutation', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const transactionDb = { studySession: { findFirst } };
    const prisma = {
      $transaction: vi.fn((callback: (tx: typeof transactionDb) => Promise<unknown>) => callback(transactionDb)),
    };

    await expect(completeWritingSubmission(prisma as never, 'diagnostic-session', 'response', 1, 0)).rejects.toThrow('Writing session not found');

    expect(findFirst).toHaveBeenCalledWith({ where: { id: 'diagnostic-session', learnerId: 'local-learner', skill: 'WRITING', mode: 'PRACTICE' } });
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });

  it('allows a completed session for draft 2, but not for draft 1', async () => {
    const transactionDb = {
      studySession: { findFirst: vi.fn().mockResolvedValue({ id: 'writing-session', status: 'COMPLETED', metadataJson: '{}', startedAt: new Date() }) },
      assessment: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const prisma = {
      $transaction: vi.fn((callback: (tx: typeof transactionDb) => Promise<unknown>) => callback(transactionDb)),
    };

    await expect(completeWritingSubmission(prisma as never, 'writing-session', 'draft one', 1, 0)).rejects.toThrow('Writing session not found');
    await expect(completeWritingSubmission(prisma as never, 'writing-session', 'draft two', 2, 0)).rejects.toThrow('Draft 1 must be assessed');
    expect(transactionDb.studySession.findFirst).toHaveBeenCalledTimes(2);
  });

  it('rejects a stale saved revision before changing session or assessment state', async () => {
    vi.resetAllMocks();
    const attemptFind = vi.fn();
    const transactionDb = {
      studySession: { findFirst: vi.fn().mockResolvedValue({ id: 'writing-session', status: 'ACTIVE', metadataJson: '{"exerciseId":"writing-exercise"}' }), updateMany: vi.fn() },
      assessment: { findFirst: vi.fn().mockResolvedValue(null) },
      exercise: { findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'writing-exercise', promptMarkdown: 'Discuss the topic.' }) },
      writingSubmission: { findUnique: vi.fn().mockResolvedValue({ response: 'saved response', revision: 3 }) },
      attempt: { findUnique: attemptFind },
    };
    const prisma = {
      $transaction: vi.fn((callback: (tx: typeof transactionDb) => Promise<unknown>) => callback(transactionDb)),
    };

    await expect(completeWritingSubmission(prisma as never, 'writing-session', 'saved response', 1, 2))
      .rejects.toMatchObject({ status: 409, code: 'WRITING_DRAFT_STALE_REVISION' });

    expect(attemptFind).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(transactionDb.studySession.updateMany).not.toHaveBeenCalled();
  });

  it('retries failed assessment only at saved response revision and recomputes overall band', async () => {
    vi.resetAllMocks();
    const response = 'People is affected by pollution.';
    const session = {
      id: 'writing-session',
      skill: 'WRITING',
      mode: 'PRACTICE',
      status: 'ACTIVE',
      metadataJson: '{"exerciseId":"writing-exercise"}',
      startedAt: new Date('2026-10-01T00:00:00.000Z'),
    };
    const submission = { id: 'submission-1', sessionId: session.id, draftNumber: 1, response, revision: 7 };
    const state = { id: 'writing-state', estimatedBand: 5, confidence: 0.2, evidenceCount: 0 };
    let attempt: { id: string; answerText: string; metadataJson: string } | null = null;
    const assessments: Array<Record<string, unknown>> = [];
    const attemptCreate = vi.fn(async ({ data }: { data: { answerText: string; metadataJson?: string } }) => {
      attempt = { id: 'attempt-1', answerText: data.answerText, metadataJson: data.metadataJson ?? '{}' };
      return attempt;
    });
    const writingSubmissionCreate = vi.fn(async ({ data }: { data: typeof submission }) => Object.assign(submission, data));
    const assessmentCreate = vi.fn(async ({ data }: { data: Record<string, unknown> }) => { assessments.push(data); return data; });
    const errorEventCreate = vi.fn();
    const errorPatternUpsert = vi.fn();
    const historyCreate = vi.fn();
    const skillStateUpdate = vi.fn();
    const updateSession = vi.fn(async ({ where, data }: { where: { status: string; metadataJson: string }; data: Record<string, unknown> }) => {
      if (session.status !== where.status || session.metadataJson !== where.metadataJson) return { count: 0 };
      Object.assign(session, data);
      return { count: 1 };
    });
    const transactionDb = {
      studySession: {
        findFirst: vi.fn().mockImplementation(async () => session),
        updateMany: updateSession,
      },
      writingSubmission: {
        findUnique: vi.fn().mockImplementation(async () => submission),
        create: writingSubmissionCreate,
      },
      assessment: {
        findFirst: vi.fn().mockImplementation(async ({ where }: { where: { draftNumber: number } }) => assessments.find((item) => item.draftNumber === where.draftNumber) ?? null),
        create: assessmentCreate,
      },
      exercise: { findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'writing-exercise', promptMarkdown: 'Discuss pollution.' }) },
      attempt: { create: attemptCreate, findUnique: vi.fn().mockImplementation(async () => attempt) },
      errorEvent: { create: errorEventCreate },
      errorPattern: { findUnique: vi.fn().mockResolvedValue(null), upsert: errorPatternUpsert },
      skillState: { findUniqueOrThrow: vi.fn().mockResolvedValue(state), update: skillStateUpdate },
      skillAssessmentHistory: { create: historyCreate },
      agentRun: { create: vi.fn() },
    };
    const prisma = {
      studySession: {
        findFirst: vi.fn().mockImplementation(async ({ where }: { where: { id: string; status: string; metadataJson: string } }) => (
          session.id === where.id && session.status === where.status && session.metadataJson === where.metadataJson ? { id: session.id } : null
        )),
        updateMany: updateSession,
      },
      assessment: {
        findUnique: vi.fn().mockImplementation(async () => assessments.find((item) => item.draftNumber === 1) ?? null),
      },
      $transaction: vi.fn(async (callback: (tx: typeof transactionDb) => Promise<unknown>) => callback(transactionDb)),
    };
    mocks.getProviderConfig.mockRejectedValueOnce(new Error('provider configuration unavailable')).mockResolvedValue(null);
    mocks.createProvider.mockReturnValue({ type: 'MOCK', model: 'writing-test', structured: mocks.structured });
    mocks.createProvider.mockImplementationOnce(() => { throw new Error('provider creation unavailable'); });
    mocks.recordAgentRun.mockResolvedValue(undefined);
    mocks.refreshStudyPlan.mockResolvedValue({ id: 'plan-1' });
    mocks.structured
      .mockRejectedValueOnce(new Error('fetch failed'))
      .mockResolvedValueOnce({
        overallBand: 3,
        taskResponse: 6,
        coherenceCohesion: 6,
        lexicalResource: 6.5,
        grammaticalRangeAccuracy: 6.5,
        confidence: 0.8,
        strengths: ['Clear position'],
        priorityProblems: ['Support claims'],
        evidence: [],
        recommendedFocus: ['Add examples'],
      });

    await expect(completeWritingSubmission(prisma as never, session.id, response, 1, 7)).rejects.toThrow('provider configuration unavailable');
    expect(session.status).toBe('FAILED');
    expect(attemptCreate).toHaveBeenCalledTimes(1);
    expect(JSON.parse(attempt!.metadataJson)).toEqual({ writingRevision: 7 });

    await expect(completeWritingSubmission(prisma as never, session.id, `${response} changed`, 1, 7)).rejects.toThrow('different response');
    submission.revision = 8;
    const updatesBeforeStaleSubmit = updateSession.mock.calls.length;
    await expect(completeWritingSubmission(prisma as never, session.id, response, 1, 7))
      .rejects.toMatchObject({ status: 409, code: 'WRITING_DRAFT_STALE_REVISION' });
    expect(attemptCreate).toHaveBeenCalledTimes(1);
    expect(updateSession).toHaveBeenCalledTimes(updatesBeforeStaleSubmit);
    await expect(completeWritingSubmission(prisma as never, session.id, response, 1, 8)).rejects.toThrow('changed after assessment failed');
    submission.revision = 7;

    await expect(completeWritingSubmission(prisma as never, session.id, response, 1, 7)).rejects.toThrow('provider creation unavailable');
    expect(session.status).toBe('FAILED');
    expect(attemptCreate).toHaveBeenCalledTimes(1);

    const result = await completeWritingSubmission(prisma as never, session.id, response, 1, 7);

    expect(result.assessment.overallBand).toBe(6.5);
    expect(result.feedback).toContain('6.5');
    expect(assessments).toHaveLength(1);
    expect(assessments[0]?.overallBand).toBe(6.5);
    expect(assessments[0]?.attemptId).toBe('attempt-1');
    expect(attemptCreate).toHaveBeenCalledTimes(1);
    expect(writingSubmissionCreate).not.toHaveBeenCalled();
    expect(result.findings).toHaveLength(3);
    expect(errorEventCreate).toHaveBeenCalledTimes(result.findings.length);
    expect(errorPatternUpsert).toHaveBeenCalledTimes(result.findings.length);
    expect(historyCreate).toHaveBeenCalledTimes(1);
    expect(skillStateUpdate.mock.calls[0]?.[0].data.estimatedBand).toBe(5.5);
    const examinerPrompt = mocks.structured.mock.calls[1]![0].messages[0].content as string;
    expect(examinerPrompt).toContain('"taskResponse":number');
    expect(examinerPrompt).toContain('"grammaticalRangeAccuracy":number');
    expect(examinerPrompt).toContain('"evidence":[{"criterion":string,"excerpt":string,"explanation":string}]');

    await expect(completeWritingSubmission(prisma as never, session.id, response, 1, 7)).rejects.toThrow('Writing session not found');
    expect(assessments).toHaveLength(1);
    expect(errorEventCreate).toHaveBeenCalledTimes(result.findings.length);
    expect(errorPatternUpsert).toHaveBeenCalledTimes(result.findings.length);
    expect(historyCreate).toHaveBeenCalledTimes(1);
  });

  it('accepts direct submit only at revision zero and persists draft before provider lookup', async () => {
    vi.resetAllMocks();
    const response = 'A direct submission without an autosaved draft.';
    const session = { id: 'writing-session', status: 'ACTIVE', metadataJson: '{"exerciseId":"writing-exercise"}', startedAt: new Date() };
    const savedSubmission: { current: Record<string, unknown> | null } = { current: null };
    const savedAttempt: { current: { id: string; answerText: string; metadataJson: string } | null } = { current: null };
    const attemptCreate = vi.fn(async ({ data }: { data: { answerText: string; metadataJson: string } }) => {
      const attempt = { id: 'attempt-1', ...data };
      savedAttempt.current = attempt;
      return attempt;
    });
    const submissionCreate = vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      savedSubmission.current = { id: 'submission-1', ...data };
      return savedSubmission.current;
    });
    const update = vi.fn(async ({ where, data }: { where: { status: string; metadataJson: string }; data: Record<string, unknown> }) => {
      if (session.status !== where.status || session.metadataJson !== where.metadataJson) return { count: 0 };
      Object.assign(session, data);
      return { count: 1 };
    });
    const transactionDb = {
      studySession: { findFirst: vi.fn().mockResolvedValue(session), updateMany: update },
      assessment: { findFirst: vi.fn().mockResolvedValue(null) },
      writingSubmission: {
        findUnique: vi.fn().mockImplementation(async () => savedSubmission.current),
        create: submissionCreate,
      },
      attempt: {
        findUnique: vi.fn().mockImplementation(async () => savedAttempt.current),
        create: attemptCreate,
      },
      exercise: { findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'writing-exercise', promptMarkdown: 'Discuss the topic.' }) },
    };
    const prisma = {
      studySession: {
        findFirst: vi.fn().mockImplementation(async ({ where }: { where: { id: string; status: string; metadataJson: string } }) => (
          session.id === where.id && session.status === where.status && session.metadataJson === where.metadataJson ? { id: session.id } : null
        )),
        updateMany: update,
      },
      $transaction: vi.fn(async (callback: (tx: typeof transactionDb) => Promise<unknown>) => callback(transactionDb)),
    };
    const providerError = new Error('provider configuration unavailable');
    mocks.getProviderConfig.mockRejectedValue(providerError);

    await expect(completeWritingSubmission(prisma as never, session.id, response, 1, 1))
      .rejects.toMatchObject({ status: 409, code: 'WRITING_DRAFT_STALE_REVISION' });
    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(update).not.toHaveBeenCalled();

    await expect(completeWritingSubmission(prisma as never, session.id, response, 1, 0)).rejects.toBe(providerError);

    expect(savedSubmission.current).toMatchObject({ response, revision: 0 });
    expect(savedAttempt.current?.answerText).toBe(response);
    expect(JSON.parse(savedAttempt.current!.metadataJson)).toEqual({ writingRevision: 0 });
    expect(update.mock.calls.map((call) => call[0].data.status)).toEqual(['ASSESSING', 'FAILED']);

    await expect(completeWritingSubmission(prisma as never, session.id, response, 1, 0)).rejects.toBe(providerError);
    expect(attemptCreate).toHaveBeenCalledTimes(1);
    expect(submissionCreate).toHaveBeenCalledTimes(1);
    expect(update.mock.calls.map((call) => call[0].data.status)).toEqual(['ASSESSING', 'FAILED', 'ASSESSING', 'FAILED']);
  });
});

describe('assessSpeakingTranscript', () => {
  const transcript = 'I enjoy studying because it helps me reach my goals.';

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getProviderConfig.mockResolvedValue(null);
    mocks.recordAgentRun.mockResolvedValue(undefined);
    mocks.createProvider.mockReturnValue({ type: 'MOCK', model: 'mock-speaking', structured: mocks.structured });
  });

  it('retries provider failure once, returns validated result and safe metadata', async () => {
    const assessment = {
      overallBand: 6,
      fluencyCoherence: 6,
      lexicalResource: 6,
      grammaticalRangeAccuracy: 5.5,
      pronunciation: 6,
      confidence: 0.8,
      strengths: ['Clear idea'],
      priorityProblems: ['Add detail'],
      evidence: [{ criterion: 'Fluency and Coherence', excerpt: 'I enjoy studying', explanation: 'Connected response.' }],
      recommendedFocus: ['Extend answers'],
    };
    mocks.structured.mockRejectedValueOnce(new Error('temporary provider failure')).mockResolvedValueOnce(assessment);

    await expect(assessSpeakingTranscript({} as never, { transcript, prompt: 'Describe your studies.', sessionId: 'speaking-1' })).resolves.toEqual({
      assessment: { ...assessment, overallBand: null, fluencyCoherence: null, pronunciation: null },
      provider: { type: 'MOCK', model: 'mock-speaking', promptVersion: 'speaking-examiner-v1' },
      examinerEstimate: { status: 'UNGRADED', band: null, confidence: 0.8, evidence: assessment.evidence, provider: 'MOCK', model: 'mock-speaking', promptVersion: 'speaking-examiner-v1' },
      tutorFeedback: { nextSteps: ['Extend answers'], strengths: ['Clear idea'] },
    });
    expect(mocks.structured).toHaveBeenCalledTimes(2);
    expect(mocks.recordAgentRun.mock.calls.map((call) => call[1].status)).toEqual(['RETRIED', 'RETRIED']);
    const logged = JSON.stringify(mocks.recordAgentRun.mock.calls);
    expect(logged).not.toContain(transcript);
    expect(logged).not.toContain('api-key');
  });

  it('records final failure after one retry without logging transcript', async () => {
    mocks.structured.mockRejectedValue(new Error('provider unavailable: api-key'));

    await expect(assessSpeakingTranscript({} as never, { transcript, sessionId: 'speaking-2' })).rejects.toThrow('provider unavailable: api-key');
    expect(mocks.structured).toHaveBeenCalledTimes(2);
    expect(mocks.recordAgentRun.mock.calls.map((call) => call[1].status)).toEqual(['RETRIED', 'FAILED']);
    expect(mocks.recordAgentRun.mock.calls[1]?.[1].errorMessage).toBe('Speaking assessment provider failed');
    expect(JSON.stringify(mocks.recordAgentRun.mock.calls)).not.toContain(transcript);
  });

  it('appends deterministic fluencyMetrics evidence to examiner prompt and tutorFeedback while keeping UNGRADED guardrails', async () => {
    const assessment = {
      overallBand: 6.5,
      fluencyCoherence: 6.5,
      lexicalResource: 6,
      grammaticalRangeAccuracy: 6,
      pronunciation: 6.5,
      confidence: 0.75,
      strengths: ['Relevant vocabulary'],
      priorityProblems: ['Hesitations'],
      evidence: [{ criterion: 'Lexical Resource', excerpt: 'I enjoy studying', explanation: 'Natural phrasing.' }],
      recommendedFocus: ['Use discourse markers'],
    };
    mocks.structured.mockResolvedValueOnce(assessment);

    const fluencyMetrics = {
      wordCount: 14,
      durationSeconds: 15,
      wordsPerMinute: 56,
      pauseCount: 3,
      longestPauseSeconds: 2,
      pauseRatio: 0.327,
      fillerCount: 5,
      fluencySignals: ['Tốc độ nói chậm (< 100 WPM) — nên luyện nối ý mượt hơn để tăng độ trôi chảy (slow pace).'],
    };

    const result = await assessSpeakingTranscript({} as never, {
      transcript,
      prompt: 'Describe your studies.',
      sessionId: 'speaking-3',
      context: { fluencyMetrics },
    });

    expect(result.examinerEstimate.status).toBe('UNGRADED');
    expect(result.examinerEstimate.band).toBeNull();
    expect(result.assessment.overallBand).toBeNull();
    expect(result.assessment.fluencyCoherence).toBeNull();
    expect(result.assessment.pronunciation).toBeNull();
    expect(result.assessment.fluencyMetrics).toEqual(fluencyMetrics);
    expect(result.tutorFeedback.strengths).toEqual(['Relevant vocabulary']);
    expect(result.tutorFeedback.nextSteps.some((item) => item.includes('56 WPM'))).toBe(true);
    expect(result.tutorFeedback.nextSteps.some((item) => item.includes('3 pauses >= 1.2s'))).toBe(true);
    expect(result.tutorFeedback.nextSteps.some((item) => item.includes('5 detected'))).toBe(true);

    const userPrompt = mocks.structured.mock.calls[0]?.[0]?.messages?.[1]?.content as string;
    expect(userPrompt).toContain('Measured acoustic fluency metrics (deterministic):');
    expect(userPrompt).toContain('56 WPM');
    expect(userPrompt).toContain('Long pauses (>=1.2s): 3');
  });
});
