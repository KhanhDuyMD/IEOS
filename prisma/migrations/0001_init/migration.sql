-- CreateTable
CREATE TABLE "LearnerProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "displayName" TEXT NOT NULL,
    "examType" TEXT NOT NULL DEFAULT 'ACADEMIC',
    "nativeLanguage" TEXT NOT NULL DEFAULT 'Vietnamese',
    "targetOverallBand" REAL NOT NULL DEFAULT 7.0,
    "targetListeningBand" REAL NOT NULL DEFAULT 7.0,
    "targetReadingBand" REAL NOT NULL DEFAULT 7.0,
    "targetWritingBand" REAL NOT NULL DEFAULT 6.5,
    "targetSpeakingBand" REAL NOT NULL DEFAULT 6.5,
    "targetDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "SkillState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "skill" TEXT NOT NULL,
    "estimatedBand" REAL NOT NULL DEFAULT 5.0,
    "targetBand" REAL NOT NULL DEFAULT 7.0,
    "confidence" REAL NOT NULL DEFAULT 0.2,
    "evidenceCount" INTEGER NOT NULL DEFAULT 0,
    "lastPracticedAt" DATETIME,
    "lastAssessedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SkillState_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SkillAssessmentHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "skillStateId" TEXT NOT NULL,
    "skill" TEXT NOT NULL,
    "band" REAL NOT NULL,
    "confidence" REAL NOT NULL,
    "evidenceCount" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SkillAssessmentHistory_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SkillAssessmentHistory_skillStateId_fkey" FOREIGN KEY ("skillStateId") REFERENCES "SkillState" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StudyPlan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME NOT NULL,
    "rationaleJson" TEXT NOT NULL,
    "allocationJson" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StudyPlan_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StudySession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "studyPlanId" TEXT,
    "skill" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "goal" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "durationSeconds" INTEGER,
    "summary" TEXT,
    "metadataJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StudySession_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StudySession_studyPlanId_fkey" FOREIGN KEY ("studyPlanId") REFERENCES "StudyPlan" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Exercise" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "skill" TEXT NOT NULL,
    "exerciseType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "promptMarkdown" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL DEFAULT '{}',
    "answerKeyJson" TEXT NOT NULL DEFAULT '{}',
    "difficulty" REAL NOT NULL DEFAULT 5.0,
    "source" TEXT NOT NULL DEFAULT 'SYSTEM',
    "tagsJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Attempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "answerText" TEXT,
    "answerJson" TEXT NOT NULL DEFAULT '{}',
    "isCorrect" BOOLEAN,
    "rawScore" REAL,
    "normalizedScore" REAL,
    "draftNumber" INTEGER NOT NULL DEFAULT 1,
    "startedAt" DATETIME,
    "submittedAt" DATETIME,
    "metadataJson" TEXT NOT NULL DEFAULT '{}',
    CONSTRAINT "Attempt_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Attempt_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Assessment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "attemptId" TEXT,
    "draftNumber" INTEGER NOT NULL DEFAULT 1,
    "assessmentType" TEXT NOT NULL,
    "overallBand" REAL,
    "confidence" REAL NOT NULL DEFAULT 0,
    "subscoresJson" TEXT NOT NULL DEFAULT '{}',
    "findingsJson" TEXT NOT NULL DEFAULT '[]',
    "feedbackMarkdown" TEXT NOT NULL DEFAULT '',
    "modelProvider" TEXT NOT NULL,
    "modelName" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Assessment_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assessment_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WritingSubmission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "taskType" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "wordCount" INTEGER NOT NULL,
    "draftNumber" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WritingSubmission_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SpeakingRecording" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "part" TEXT NOT NULL,
    "audioPath" TEXT NOT NULL,
    "transcript" TEXT,
    "durationMs" INTEGER,
    "sttProvider" TEXT,
    "sttModel" TEXT,
    "metadataJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SpeakingRecording_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ErrorEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "attemptId" TEXT,
    "skill" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subtype" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "sourceExcerpt" TEXT NOT NULL,
    "correction" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "metadataJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ErrorEvent_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ErrorEvent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ErrorEvent_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ErrorPattern" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "skill" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subtype" TEXT NOT NULL,
    "occurrenceCount" INTEGER NOT NULL DEFAULT 0,
    "masteryScore" REAL NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "firstSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextReviewAt" DATETIME,
    "evidenceJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ErrorPattern_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VocabularyItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "lemma" TEXT NOT NULL,
    "partOfSpeech" TEXT,
    "definition" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECOGNISED',
    "masteryScore" REAL NOT NULL DEFAULT 0,
    "timesSeen" INTEGER NOT NULL DEFAULT 0,
    "timesRecalled" INTEGER NOT NULL DEFAULT 0,
    "timesUsedWriting" INTEGER NOT NULL DEFAULT 0,
    "timesUsedSpeaking" INTEGER NOT NULL DEFAULT 0,
    "lastSeenAt" DATETIME,
    "nextReviewAt" DATETIME,
    "examplesJson" TEXT NOT NULL DEFAULT '[]',
    "metadataJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VocabularyItem_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MemoryItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "metadataJson" TEXT NOT NULL DEFAULT '{}',
    "embeddingRef" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MemoryItem_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "sessionId" TEXT,
    "agentRole" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "inputSummary" TEXT NOT NULL,
    "outputSummary" TEXT NOT NULL,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "latencyMs" INTEGER NOT NULL,
    "errorMessage" TEXT,
    "traceJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AgentRun_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AgentRun_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ModelProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "learnerId" TEXT,
    "name" TEXT NOT NULL,
    "providerType" TEXT NOT NULL,
    "baseUrl" TEXT,
    "apiKey" TEXT,
    "strongModel" TEXT NOT NULL,
    "fastModel" TEXT NOT NULL,
    "embeddingModel" TEXT,
    "sttModel" TEXT,
    "temperatureStrong" REAL NOT NULL DEFAULT 0.2,
    "temperatureFast" REAL NOT NULL DEFAULT 0.2,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ModelProfile_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "LearnerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "SkillState_learnerId_idx" ON "SkillState"("learnerId");

-- CreateIndex
CREATE UNIQUE INDEX "SkillState_learnerId_skill_key" ON "SkillState"("learnerId", "skill");

-- CreateIndex
CREATE INDEX "SkillAssessmentHistory_learnerId_skill_createdAt_idx" ON "SkillAssessmentHistory"("learnerId", "skill", "createdAt");

-- CreateIndex
CREATE INDEX "StudyPlan_learnerId_status_idx" ON "StudyPlan"("learnerId", "status");

-- CreateIndex
CREATE INDEX "StudySession_learnerId_createdAt_idx" ON "StudySession"("learnerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_sessionId_draftNumber_key" ON "Attempt"("sessionId", "draftNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Assessment_attemptId_key" ON "Assessment"("attemptId");

-- CreateIndex
CREATE INDEX "Assessment_sessionId_createdAt_idx" ON "Assessment"("sessionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Assessment_sessionId_draftNumber_key" ON "Assessment"("sessionId", "draftNumber");

-- CreateIndex
CREATE INDEX "WritingSubmission_sessionId_draftNumber_idx" ON "WritingSubmission"("sessionId", "draftNumber");

-- CreateIndex
CREATE UNIQUE INDEX "WritingSubmission_sessionId_draftNumber_key" ON "WritingSubmission"("sessionId", "draftNumber");

-- CreateIndex
CREATE INDEX "ErrorEvent_learnerId_fingerprint_createdAt_idx" ON "ErrorEvent"("learnerId", "fingerprint", "createdAt");

-- CreateIndex
CREATE INDEX "ErrorPattern_learnerId_status_nextReviewAt_idx" ON "ErrorPattern"("learnerId", "status", "nextReviewAt");

-- CreateIndex
CREATE UNIQUE INDEX "ErrorPattern_learnerId_fingerprint_key" ON "ErrorPattern"("learnerId", "fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "VocabularyItem_learnerId_lemma_key" ON "VocabularyItem"("learnerId", "lemma");

-- CreateIndex
CREATE INDEX "MemoryItem_learnerId_kind_active_idx" ON "MemoryItem"("learnerId", "kind", "active");

-- CreateIndex
CREATE INDEX "AgentRun_learnerId_createdAt_idx" ON "AgentRun"("learnerId", "createdAt");

-- CreateIndex
CREATE INDEX "ModelProfile_isActive_idx" ON "ModelProfile"("isActive");

