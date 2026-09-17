import { describe, expect, it, vi } from 'vitest';
import { ensureLocalData, getLatestWritingSession } from './repositories';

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
