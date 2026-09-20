-- Additive quality telemetry. Existing Assessment, FTS, Shadowing, and recording tables stay intact.
CREATE TABLE "MockSectionTiming" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "skill" TEXT NOT NULL,
    "enteredAt" DATETIME NOT NULL,
    "exitedAt" DATETIME,
    "durationMs" INTEGER,
    CONSTRAINT "MockSectionTiming_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MockSectionTiming_sessionId_skill_idx" ON "MockSectionTiming"("sessionId", "skill");
CREATE INDEX "MockSectionTiming_sessionId_enteredAt_idx" ON "MockSectionTiming"("sessionId", "enteredAt");

CREATE TABLE "MemoryRecallEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "queryHash" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "candidateCount" INTEGER NOT NULL,
    "miss" BOOLEAN NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MemoryRecallEvent_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MemoryRecallEvent_learnerId_createdAt_idx" ON "MemoryRecallEvent"("learnerId", "createdAt");
CREATE INDEX "MemoryRecallEvent_learnerId_queryHash_idx" ON "MemoryRecallEvent"("learnerId", "queryHash");
