import { describe, expect, it, vi } from 'vitest';
import { calibrateAssessment, reviewAssessment } from './assessment-review-service';

type Row = {
  id: string;
  calibrationStatus: string;
  evidenceJson: string;
  feedbackMarkdown: string;
};

const learnerId = 'learner-1';

function prismaFixture(row: Row) {
  const findFirst = vi.fn().mockImplementation(({ where }: { where: { id: string; session: { learnerId: string } } }) => (
    where.id === row.id && where.session.learnerId === learnerId ? row : null
  ));
  const updateMany = vi.fn().mockImplementation(({ where, data }: { where: { calibrationStatus?: string }; data: Partial<Row> }) => {
    if ('calibrationStatus' in where && row.calibrationStatus !== where.calibrationStatus) return { count: 0 };
    Object.assign(row, data);
    return { count: 1 };
  });
  return { assessment: { findFirst, updateMany } };
}

const reviewInput = {
  kind: 'LOCAL_REVIEW' as const,
  reviewer: 'reviewer-1',
  note: 'Checked against local rubric.',
  provenance: { origin: 'LOCAL' as const, reference: 'rubric-v1', locator: 'task-2/criterion-1' },
  feedbackMarkdown: 'Local review feedback.',
};

describe('assessment review transitions', () => {
  it('moves UNGRADED to REVIEWED and appends local evidence without losing AI evidence', async () => {
    const row = { id: 'assessment-1', calibrationStatus: 'UNGRADED', evidenceJson: '[{"criterion":"coherence"}]', feedbackMarkdown: 'AI estimate' };
    const prisma = prismaFixture(row);

    const result = await reviewAssessment(prisma as never, learnerId, row.id, reviewInput);

    expect(result.calibrationStatus).toBe('REVIEWED');
    expect(result.feedbackMarkdown).toBe('Local review feedback.');
    expect(JSON.parse(result.evidenceJson)).toEqual([
      { criterion: 'coherence' },
      expect.objectContaining({ kind: 'LOCAL_REVIEW', reviewer: 'reviewer-1', note: reviewInput.note, provenance: reviewInput.provenance }),
    ]);
  });

  it('keeps calibration blocked without an independent validated rubric', async () => {
    const row = { id: 'assessment-2', calibrationStatus: 'UNGRADED', evidenceJson: '[]', feedbackMarkdown: 'AI estimate' };
    const prisma = prismaFixture(row);
    const calibrationInput = { ...reviewInput, kind: 'LOCAL_CALIBRATION' as const };

    await expect(calibrateAssessment(prisma as never, learnerId, row.id, calibrationInput)).rejects.toMatchObject({
      code: 'ASSESSMENT_CALIBRATION_UNAVAILABLE',
      status: 409,
    });
    await reviewAssessment(prisma as never, learnerId, row.id, reviewInput);
    await expect(calibrateAssessment(prisma as never, learnerId, row.id, calibrationInput)).rejects.toMatchObject({
      code: 'ASSESSMENT_CALIBRATION_UNAVAILABLE',
      status: 409,
    });
    expect(prisma.assessment.updateMany).toHaveBeenCalledTimes(1);
  });

  it('rejects AI or malformed input before reading or mutating Assessment', async () => {
    const findFirst = vi.fn();
    const updateMany = vi.fn();
    const prisma = { assessment: { findFirst, updateMany } } as never;

    await expect(reviewAssessment(prisma, learnerId, 'assessment-3', { ...reviewInput, kind: 'AI_REVIEW' })).rejects.toThrow();
    await expect(reviewAssessment(prisma, learnerId, 'assessment-3', { ...reviewInput, provenance: { origin: 'AI', reference: 'model-output' } })).rejects.toThrow();
    expect(findFirst).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('does not review an assessment owned by another learner', async () => {
    const row = { id: 'assessment-5', calibrationStatus: 'UNGRADED', evidenceJson: '[]', feedbackMarkdown: 'AI estimate' };
    const prisma = prismaFixture(row);

    await expect(reviewAssessment(prisma as never, 'learner-2', row.id, reviewInput)).rejects.toThrow('Assessment not found');

    expect(prisma.assessment.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: row.id, session: { learnerId: 'learner-2' } },
    }));
    expect(prisma.assessment.updateMany).not.toHaveBeenCalled();
  });

  it('uses UNGRADED as default for W/S rows missing legacy status', async () => {
    const row = { id: 'assessment-4', calibrationStatus: null as unknown as string, evidenceJson: '[]', feedbackMarkdown: '' };
    const prisma = prismaFixture(row);

    await expect(reviewAssessment(prisma as never, learnerId, row.id, reviewInput)).resolves.toMatchObject({ calibrationStatus: 'REVIEWED' });
  });
});
