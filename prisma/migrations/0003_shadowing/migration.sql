-- Additive Shadowing persistence. Keep existing ContentChunkFts virtual tables intact.
CREATE TABLE "ShadowingClip" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "youtubeVideoId" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "title" TEXT,
    "captionsJson" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ShadowingClip_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ShadowingAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "clipId" TEXT NOT NULL,
    "captionId" TEXT NOT NULL,
    "targetText" TEXT NOT NULL,
    "audioPath" TEXT,
    "transcript" TEXT,
    "durationMs" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "sttProvider" TEXT,
    "sttModel" TEXT,
    "metadataJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    CONSTRAINT "ShadowingAttempt_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ShadowingAttempt_clipId_fkey" FOREIGN KEY ("clipId") REFERENCES "ShadowingClip" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ShadowingClip_learnerId_updatedAt_idx" ON "ShadowingClip"("learnerId", "updatedAt");
CREATE UNIQUE INDEX "ShadowingClip_learnerId_youtubeVideoId_key" ON "ShadowingClip"("learnerId", "youtubeVideoId");
CREATE INDEX "ShadowingAttempt_learnerId_clipId_createdAt_idx" ON "ShadowingAttempt"("learnerId", "clipId", "createdAt");
CREATE INDEX "ShadowingAttempt_clipId_captionId_createdAt_idx" ON "ShadowingAttempt"("clipId", "captionId", "createdAt");
