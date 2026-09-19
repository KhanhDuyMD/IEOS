ALTER TABLE "StudyPlan" ADD COLUMN "jobStatus" TEXT;
ALTER TABLE "StudyPlan" ADD COLUMN "jobAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "StudyPlan" ADD COLUMN "fallbackReason" TEXT;
ALTER TABLE "StudyPlan" ADD COLUMN "diagnosticId" TEXT;
ALTER TABLE "StudyPlan" ADD COLUMN "jobUpdatedAt" DATETIME;
CREATE INDEX "StudyPlan_learnerId_diagnosticId_idx" ON "StudyPlan"("learnerId", "diagnosticId");
ALTER TABLE "Assessment" ADD COLUMN "tutorFeedbackMarkdown" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Assessment" ADD COLUMN "calibrationStatus" TEXT NOT NULL DEFAULT 'UNGRADED';
ALTER TABLE "Assessment" ADD COLUMN "evidenceJson" TEXT NOT NULL DEFAULT '[]';
