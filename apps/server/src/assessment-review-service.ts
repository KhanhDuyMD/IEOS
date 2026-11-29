import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);

const localProvenanceSchema = z.object({
  origin: z.literal('LOCAL'),
  reference: text(200),
  locator: text(500).optional(),
  rubricVersion: text(100).optional(),
}).strict();

const localInputFields = {
  reviewer: text(120),
  note: text(4000),
  provenance: localProvenanceSchema,
  feedbackMarkdown: text(20000).optional(),
};

export const localReviewInputSchema = z.object({ kind: z.literal('LOCAL_REVIEW'), ...localInputFields }).strict();
export const localCalibrationInputSchema = z.object({ kind: z.literal('LOCAL_CALIBRATION'), ...localInputFields }).strict();
export const assessmentCalibrationStatusSchema = z.enum(['UNGRADED', 'REVIEWED', 'CALIBRATED']);

export type LocalReviewInput = z.infer<typeof localReviewInputSchema>;
export type LocalCalibrationInput = z.infer<typeof localCalibrationInputSchema>;
export type AssessmentCalibrationStatus = z.infer<typeof assessmentCalibrationStatusSchema>;

export type AssessmentTransitionResult = {
  id: string;
  calibrationStatus: AssessmentCalibrationStatus;
  evidenceJson: string;
  feedbackMarkdown: string;
};

export class AssessmentCalibrationUnavailableError extends Error {
  readonly status = 409;
  readonly code = 'ASSESSMENT_CALIBRATION_UNAVAILABLE';

  constructor() {
    super('Assessment calibration requires a validated independent rubric.');
    this.name = 'AssessmentCalibrationUnavailableError';
  }
}

const assessmentIdSchema = text(120);
const learnerIdSchema = text(120);

type AssessmentRow = {
  id: string;
  calibrationStatus: string | null;
  evidenceJson: string;
  feedbackMarkdown: string;
};

function parseEvidence(value: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(value || '[]');
    if (!Array.isArray(parsed)) throw new Error('not an array');
    return parsed;
  } catch {
    throw new Error('Assessment evidenceJson must contain a JSON array');
  }
}

async function transitionAssessment(
  prisma: PrismaClient,
  learnerId: string,
  id: string,
  input: unknown,
  schema: typeof localReviewInputSchema | typeof localCalibrationInputSchema,
  expected: AssessmentCalibrationStatus,
  target: AssessmentCalibrationStatus,
): Promise<AssessmentTransitionResult> {
  const scopedLearnerId = learnerIdSchema.parse(learnerId);
  const assessmentId = assessmentIdSchema.parse(id);
  const parsed = schema.parse(input);
  const assessment = await prisma.assessment.findFirst({
    where: { id: assessmentId, session: { learnerId: scopedLearnerId } },
    select: { id: true, calibrationStatus: true, evidenceJson: true, feedbackMarkdown: true },
  }) as AssessmentRow | null;
  if (!assessment) throw new Error('Assessment not found');

  const current = assessment.calibrationStatus ?? 'UNGRADED';
  if (current !== expected) throw new Error(`Assessment cannot transition from ${current} to ${target}`);

  const evidenceJson = JSON.stringify([
    ...parseEvidence(assessment.evidenceJson),
    {
      kind: parsed.kind,
      reviewer: parsed.reviewer,
      note: parsed.note,
      provenance: parsed.provenance,
      recordedAt: new Date().toISOString(),
    },
  ]);
  const feedbackMarkdown = parsed.feedbackMarkdown ?? assessment.feedbackMarkdown;
  const updated = await prisma.assessment.updateMany({
    where: assessment.calibrationStatus === null
      ? { id: assessmentId, session: { learnerId: scopedLearnerId } }
      : { id: assessmentId, session: { learnerId: scopedLearnerId }, calibrationStatus: expected },
    data: { calibrationStatus: target, evidenceJson, feedbackMarkdown },
  });
  if (updated.count !== 1) throw new Error('Assessment changed before transition');

  return { id: assessmentId, calibrationStatus: target, evidenceJson, feedbackMarkdown };
}

export function reviewAssessment(prisma: PrismaClient, learnerId: string, id: string, input: unknown): Promise<AssessmentTransitionResult> {
  return transitionAssessment(prisma, learnerId, id, input, localReviewInputSchema, 'UNGRADED', 'REVIEWED');
}

export async function calibrateAssessment(prisma: PrismaClient, learnerId: string, id: string, input: unknown): Promise<AssessmentTransitionResult> {
  void prisma;
  learnerIdSchema.parse(learnerId);
  assessmentIdSchema.parse(id);
  localCalibrationInputSchema.parse(input);
  throw new AssessmentCalibrationUnavailableError();
}
