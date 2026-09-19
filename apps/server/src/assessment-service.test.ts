import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createProvider: vi.fn(),
  getProviderConfig: vi.fn(),
  getWritingExercise: vi.fn(),
  recordAgentRun: vi.fn(),
  structured: vi.fn(),
}));

vi.mock('@ielts/ai-core', () => ({ createProvider: mocks.createProvider }));
vi.mock('./agent-log', () => ({ recordAgentRun: mocks.recordAgentRun }));
vi.mock('./repositories', () => ({ getProviderConfig: mocks.getProviderConfig, getWritingExercise: mocks.getWritingExercise }));

import { assessSpeakingTranscript, completeWritingSubmission } from './assessment-service';

describe('completeWritingSubmission', () => {
  it('rejects non-practice or inactive sessions before any mutation', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const prisma = {
      studySession: { findFirst, update: vi.fn() },
      assessment: { findFirst: vi.fn(), findUnique: vi.fn() },
      attempt: { create: vi.fn() },
      writingSubmission: { create: vi.fn(), findUnique: vi.fn() },
      $transaction: vi.fn(),
    };

    await expect(completeWritingSubmission(prisma as never, 'diagnostic-session', 'response', 1)).rejects.toThrow('Writing session not found');

    expect(findFirst).toHaveBeenCalledWith({
      where: {
        id: 'diagnostic-session',
        learnerId: 'local-learner',
        skill: 'WRITING',
        mode: 'PRACTICE',
        status: { in: ['CREATED', 'ACTIVE', 'WAITING_FOR_USER'] },
      },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.studySession.update).not.toHaveBeenCalled();
    expect(prisma.attempt.create).not.toHaveBeenCalled();
    expect(prisma.writingSubmission.create).not.toHaveBeenCalled();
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
      assessment,
      provider: { type: 'MOCK', model: 'mock-speaking', promptVersion: 'speaking-examiner-v1' },
      examinerEstimate: { status: 'UNGRADED', band: 6, confidence: 0.8, evidence: assessment.evidence, provider: 'MOCK', model: 'mock-speaking', promptVersion: 'speaking-examiner-v1' },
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
});
