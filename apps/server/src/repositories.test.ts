import { describe, expect, it, vi } from 'vitest';
import { ensureLocalData, getLatestWritingSession, resetLearningProgressData } from './repositories';

describe('writing session repository', () => {
  it('only resumes Practice Writing sessions', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: 'practice-session',
      status: 'WAITING_FOR_USER',
      goal: 'Practice Task 2',
      startedAt: new Date('2026-09-15T00:00:00.000Z'),
      metadataJson: '{}',
      writingSubmissions: [],
      assessments: [],
    });

    const result = await getLatestWritingSession({ studySession: { findFirst }, exercise: { findUnique: vi.fn() } } as never);

    expect(result?.id).toBe('practice-session');
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { learnerId: 'local-learner', skill: 'WRITING', mode: 'PRACTICE' },
    }));
  });

  it('exposes latest assessment review metadata from the Assessment row', async () => {
    const evidence = [{ kind: 'LOCAL_REVIEW', provenance: { origin: 'LOCAL', reference: 'rubric-v1', locator: 'task-2' } }];
    const findFirst = vi.fn().mockResolvedValue({
      id: 'practice-session',
      status: 'COMPLETED',
      goal: 'Practice Task 2',
      startedAt: new Date('2026-09-15T00:00:00.000Z'),
      metadataJson: '{}',
      writingSubmissions: [],
      assessments: [{
        id: 'assessment-1',
        overallBand: 6,
        confidence: 0.8,
        subscoresJson: JSON.stringify({ taskResponse: 6, coherenceCohesion: 6, lexicalResource: 6, grammaticalRangeAccuracy: 5.5 }),
        findingsJson: '[]',
        feedbackMarkdown: 'Feedback',
        tutorFeedbackMarkdown: 'Tutor feedback',
        calibrationStatus: 'REVIEWED',
        evidenceJson: JSON.stringify(evidence),
        modelProvider: 'MOCK',
        modelName: 'mock-writing',
        promptVersion: 'writing-examiner-v1',
      }],
    });

    const result = await getLatestWritingSession({ studySession: { findFirst }, exercise: { findUnique: vi.fn() } } as never);

    expect(result?.assessmentReview).toEqual({ id: 'assessment-1', calibrationStatus: 'REVIEWED', evidence });
  });
});

describe('local data initialization', () => {
  it('runs once per Prisma client', async () => {
    const prisma = {
      learnerProfile: { upsert: vi.fn().mockResolvedValue({ id: 'local-learner', targetListeningBand: 6.5, targetReadingBand: 6.5, targetWritingBand: 6.5, targetSpeakingBand: 6.5 }) },
      skillState: { upsert: vi.fn().mockResolvedValue({}) },
      modelProfile: { upsert: vi.fn().mockResolvedValue({}) },
    };

    await Promise.all([ensureLocalData(prisma as never), ensureLocalData(prisma as never)]);

    expect(prisma.learnerProfile.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.skillState.upsert).toHaveBeenCalledTimes(6);
    expect(prisma.modelProfile.upsert).toHaveBeenCalledTimes(1);
  });
});

describe('learning progress reset', () => {
  it('deletes all learner sessions while preserving profile state', async () => {
    const tx = {
      studyPlan: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
      skillAssessmentHistory: { deleteMany: vi.fn().mockResolvedValue({ count: 2 }) },
      studySession: { deleteMany: vi.fn().mockResolvedValue({ count: 6 }) },
      errorPattern: { deleteMany: vi.fn().mockResolvedValue({ count: 3 }) },
      vocabularyItem: { deleteMany: vi.fn().mockResolvedValue({ count: 4 }) },
      memoryItem: { deleteMany: vi.fn().mockResolvedValue({ count: 5 }) },
      skillState: { updateMany: vi.fn().mockResolvedValue({ count: 6 }) },
    };

    const result = await resetLearningProgressData(tx as never);

    expect(result.sessions).toBe(6);
    expect(tx.studySession.deleteMany).toHaveBeenCalledWith({ where: { learnerId: 'local-learner' } });
    expect(tx.skillState.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ estimatedBand: 5, confidence: 0.2, evidenceCount: 0 }),
    }));
  });
});
