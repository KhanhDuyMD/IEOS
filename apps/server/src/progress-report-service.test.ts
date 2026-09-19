import { describe, expect, it, vi } from 'vitest';
import { getProgressReport } from './progress-report-service';

describe('progress report', () => {
  it('returns Diagnostic before/after, weekly gaps, wrong types, and estimate', async () => {
    const prisma = {
      skillState: { findMany: vi.fn().mockResolvedValue([{ skill: 'READING', estimatedBand: 5, targetBand: 7, confidence: 0.5, evidenceCount: 2 }]) },
      skillAssessmentHistory: { findMany: vi.fn().mockResolvedValue([{ skill: 'READING', band: 5, createdAt: new Date('2026-09-18T00:00:00.000Z') }]) },
      studyPlan: { findMany: vi.fn().mockResolvedValue([{ allocationJson: JSON.stringify([{ skill: 'READING', minutes: 20 }]) }]) },
      studySession: { findMany: vi.fn().mockResolvedValue([
        { metadataJson: JSON.stringify({ diagnosticId: 'd1' }), completedAt: new Date('2026-09-10T00:00:00.000Z'), attempts: [{ isCorrect: true }] },
        { metadataJson: JSON.stringify({ diagnosticId: 'd2' }), completedAt: new Date('2026-09-18T00:00:00.000Z'), attempts: [{ isCorrect: false }] },
      ]) },
      attempt: { findMany: vi.fn().mockResolvedValue([{ exercise: { exerciseType: 'mcq', skill: 'READING' } }]) },
    };

    const result = await getProgressReport(prisma as never);
    expect(result.diagnostic.before?.diagnosticId).toBe('d1');
    expect(result.diagnostic.after?.diagnosticId).toBe('d2');
    expect(result.weeklySkillGaps[0]).toMatchObject({ skill: 'READING', gap: 2 });
    expect(result.wrongExerciseTypes[0]).toMatchObject({ key: 'READING:mcq', count: 1 });
    expect(result.estimatedStudyMinutes).toMatchObject({ daily: 20, weekly: 140 });
  });
});
