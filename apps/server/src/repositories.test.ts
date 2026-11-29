import { describe, expect, it, vi } from 'vitest';
import * as repository from './repositories';
import { ensureLocalData, getLatestWritingSession, getPracticeExercises, resetLearningProgressData, submitPracticeAttempt, updateProfile } from './repositories';

function writingDraftPrisma(status = 'WAITING_FOR_USER', assessedDraft?: number) {
  const submissions = new Map<string, Record<string, unknown>>();
  const key = (sessionId: string, draftNumber: number) => `${sessionId}:${draftNumber}`;
  const session = {
    id: 'writing-session',
    status,
    goal: 'Practice Task 2',
    startedAt: new Date('2026-09-15T00:00:00.000Z'),
    metadataJson: '{"exerciseId":"writing-task-2-environment"}',
  };
  const savedSession = () => ({
    ...session,
    writingSubmissions: [...submissions.values()].sort((a, b) => Number(a.draftNumber) - Number(b.draftNumber)),
    assessments: [],
  });
  const tx = {
    studySession: {
      findFirst: vi.fn(async () => savedSession()),
      findMany: vi.fn(async () => [savedSession()]),
    },
    exercise: { findUnique: vi.fn().mockResolvedValue({ id: 'writing-task-2-environment', title: 'Task 2', promptMarkdown: 'Write about a topic.', skill: 'WRITING', exerciseType: 'TASK_2' }) },
    writingSubmission: {
      findUnique: vi.fn(async ({ where }: { where: { sessionId_draftNumber: { sessionId: string; draftNumber: number } } }) => submissions.get(key(where.sessionId_draftNumber.sessionId, where.sessionId_draftNumber.draftNumber)) ?? null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { ...data, id: 'writing-draft', createdAt: new Date() };
        submissions.set(key(String(data.sessionId), Number(data.draftNumber)), row);
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { sessionId: string; draftNumber: number; revision: number }; data: Record<string, unknown> }) => {
        const row = submissions.get(key(where.sessionId, where.draftNumber));
        if (!row || row.revision !== where.revision) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
    },
    attempt: { create: vi.fn() },
    assessment: {
      create: vi.fn(),
      findFirst: vi.fn(async ({ where }: { where: { draftNumber: number } }) => (
        where.draftNumber === assessedDraft ? { id: 'writing-assessment' } : null
      )),
      findUnique: vi.fn(async ({ where }: { where: { sessionId_draftNumber: { draftNumber: number } } }) => (
        where.sessionId_draftNumber.draftNumber === assessedDraft ? { id: 'writing-assessment' } : null
      )),
    },
  };
  return Object.assign({ ...tx, $transaction: vi.fn((callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)) }, { session, submissions });
}

describe('practice exercise repository', () => {
  it('returns imported exercises beyond the previous 100-item cap', async () => {
    const exercises = Array.from({ length: 118 }, (_, index) => ({
      id: `vocabulary-${index + 1}`,
      title: `Vocabulary ${index + 1}`,
      skill: 'VOCABULARY',
      exerciseType: 'mcq',
      promptMarkdown: 'Choose an answer.',
      payloadJson: '{}',
      lesson: null,
    }));
    const findMany = vi.fn(async ({ take }: { take?: number }) => take ? exercises.slice(0, take) : exercises);

    const result = await getPracticeExercises({ exercise: { findMany } } as never, 'VOCABULARY');

    expect(result).toHaveLength(118);
  });

  it('keeps all Mock section types out of Practice while retaining Practice prompts', async () => {
    const rows = [
      { id: 'mock-reading', title: 'Mock placeholder', skill: 'READING', exerciseType: 'MOCK_READING', promptMarkdown: 'Locator only.', payloadJson: '{}', lesson: null },
      { id: 'mock-writing', title: 'Mock writing', skill: 'WRITING', exerciseType: 'TASK_1', promptMarkdown: 'Mock graph task.', payloadJson: '{"formId":"ieos-composite-mock-2"}', lesson: null },
      { id: 'mock3-writing-task2', title: 'Mock Task 2', skill: 'WRITING', exerciseType: 'TASK_2', promptMarkdown: 'Mock essay.', payloadJson: '{"formId":"cambridge-12-test-8","sourceFormId":"cambridge-12-test-8"}', tagsJson: '["mock","TASK_2"]', provenanceJson: '{"formId":"cambridge-12-test-8"}', lesson: null },
      { id: 'mock3-provenance', title: 'Mock provenance', skill: 'WRITING', exerciseType: 'TASK_1', promptMarkdown: 'Mock graph.', payloadJson: '{}', tagsJson: '["mock"]', provenanceJson: '{"formId":"cambridge-12-test-8"}', lesson: null },
      { id: 'mock3-source-form', title: 'Mock source form', skill: 'WRITING', exerciseType: 'TASK_1', promptMarkdown: 'Mock graph.', payloadJson: '{"sourceFormId":"cambridge-12-test-8"}', tagsJson: '["mock"]', provenanceJson: '{}', lesson: null },
      { id: 'mock-speaking', title: 'Mock speaking', skill: 'SPEAKING', exerciseType: 'PART_1', promptMarkdown: 'Mock speaking prompt.', payloadJson: '{"formId":"ieos-composite-mock-2"}', lesson: null },
      { id: 'reading-practice', title: 'Verified passage question', skill: 'READING', exerciseType: 'short-answer', promptMarkdown: 'Answer the question.', payloadJson: '{}', lesson: null },
      { id: 'reading-cambridge-practice', title: 'Cambridge Practice question', skill: 'READING', exerciseType: 'short-answer', promptMarkdown: 'Answer the question.', payloadJson: '{"formId":"cambridge-14-test-2"}', tagsJson: '[]', provenanceJson: '{"formId":"cambridge-14-test-2"}', lesson: null },
      { id: 'writing-task2', title: 'Practice Task 2', skill: 'WRITING', exerciseType: 'TASK_2', promptMarkdown: 'Write an essay.', payloadJson: '{"formId":"edmicro-writing-task2"}', tagsJson: '["practice"]', lesson: null },
      { id: 'writing-practice', title: 'Practice writing', skill: 'WRITING', exerciseType: 'writing-prompt', promptMarkdown: 'Write a paragraph.', payloadJson: '{"formId":"edmicro-writing-task2"}', lesson: null },
      { id: 'speaking-practice', title: 'Practice speaking', skill: 'SPEAKING', exerciseType: 'speaking-prompt', promptMarkdown: 'Speak about a familiar topic.', payloadJson: '{"formId":"edmicro-speaking-practice"}', lesson: null },
    ];
    const findMany = vi.fn(async ({ where }: { where: { skill: string; exerciseType?: { notIn?: string[] }; NOT?: { payloadJson?: { contains?: string } } } }) => rows.filter((row) => (
      row.skill === where.skill
      && !where.exerciseType?.notIn?.includes(row.exerciseType)
      && !(where.NOT?.payloadJson?.contains && row.payloadJson.includes(where.NOT.payloadJson.contains))
    )));

    const reading = await getPracticeExercises({ exercise: { findMany } } as never, 'READING');
    const writing = await getPracticeExercises({ exercise: { findMany } } as never, 'WRITING');
    const speaking = await getPracticeExercises({ exercise: { findMany } } as never, 'SPEAKING');

    expect(reading.map((exercise) => exercise.id)).toEqual(['reading-practice', 'reading-cambridge-practice']);
    expect(writing.map((exercise) => exercise.id)).toEqual(['writing-task2', 'writing-practice']);
    expect(speaking.map((exercise) => exercise.id)).toEqual(['speaking-practice']);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        skill: 'SPEAKING',
        source: 'USER_IMPORTED',
        exerciseType: { notIn: ['MOCK_LISTENING', 'MOCK_READING'] },
        NOT: { payloadJson: { contains: 'ieos-composite-' } },
      },
    }));
  });
});

describe('writing session repository', () => {
  it('recovers an untouched legacy Task 2 session instead of newer generic Writing practice', async () => {
    const genericSession = {
      id: 'generic-practice',
      status: 'WAITING_FOR_USER',
      goal: 'WRITING PRACTICE',
      startedAt: new Date('2026-09-16T00:00:00.000Z'),
      metadataJson: '{"exerciseId":"generic-writing"}',
      writingSubmissions: [],
      assessments: [],
    };
    const legacySession = {
      id: 'legacy-task2',
      status: 'WAITING_FOR_USER',
      goal: 'Practice Task 2',
      startedAt: new Date('2026-09-15T00:00:00.000Z'),
      metadataJson: '{}',
      writingSubmissions: [],
      assessments: [],
    };
    const findFirst = vi.fn().mockResolvedValue(genericSession);
    const findMany = vi.fn().mockResolvedValue([genericSession, legacySession]);

    const result = await getLatestWritingSession({ studySession: { findFirst, findMany }, exercise: { findUnique: vi.fn() } } as never);

    expect(result).toMatchObject({ id: 'legacy-task2', response: '', revision: 0, assessment: null });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        learnerId: 'local-learner',
        skill: 'WRITING',
        mode: 'PRACTICE',
        studyPlanId: null,
        OR: expect.arrayContaining([
          { metadataJson: { contains: 'writing-task-2-environment' } },
          { goal: 'Practice Task 2' },
        ]),
      }),
    }));
  });

  it('restores dedicated Task 2 draft revision and assessment ahead of newer generic and plan practice', async () => {
    const genericSession = {
      id: 'generic-task2',
      status: 'WAITING_FOR_USER',
      goal: 'Practice Task 2',
      startedAt: new Date('2026-09-17T00:00:00.000Z'),
      metadataJson: '{"exerciseId":"imported-task2"}',
      studyPlanId: null,
      writingSubmissions: [],
      assessments: [],
    };
    const task2Session = {
      id: 'dedicated-task2',
      status: 'COMPLETED',
      goal: 'Develop one clear Task 2 response with supported ideas',
      startedAt: new Date('2026-09-15T00:00:00.000Z'),
      metadataJson: '{"exerciseId":"writing-task-2-environment"}',
      studyPlanId: null,
      writingSubmissions: [{ draftNumber: 2, response: 'Saved draft.', wordCount: 2, revision: 9 }],
      assessments: [{
        id: 'task2-assessment',
        draftNumber: 2,
        overallBand: 7,
        confidence: 0.9,
        subscoresJson: '{"taskResponse":7}',
        findingsJson: '[]',
        feedbackMarkdown: 'Saved assessment.',
        tutorFeedbackMarkdown: '',
        calibrationStatus: 'REVIEWED',
        evidenceJson: '[]',
        modelProvider: 'MOCK',
        modelName: 'writing-test',
        promptVersion: 'writing-v1',
      }],
    };
    const planSession = {
      ...task2Session,
      id: 'plan-task2',
      studyPlanId: 'plan-1',
      startedAt: new Date('2026-09-18T00:00:00.000Z'),
    };
    const candidates = [planSession, genericSession, task2Session];
    const findFirst = vi.fn().mockResolvedValue(planSession);
    const findMany = vi.fn(async ({ where }: { where: { studyPlanId?: null } }) => candidates.filter((session) => (
      where.studyPlanId !== null || session.studyPlanId == null
    )));
    const findUnique = vi.fn().mockResolvedValue({
      id: 'writing-task-2-environment',
      title: 'Task 2',
      promptMarkdown: 'Write about a topic.',
      skill: 'WRITING',
      exerciseType: 'TASK_2',
    });

    const result = await getLatestWritingSession({ studySession: { findFirst, findMany }, exercise: { findUnique } } as never);

    expect(result).toMatchObject({
      id: 'dedicated-task2',
      draftNumber: 2,
      response: 'Saved draft.',
      revision: 9,
      assessment: { overallBand: 7 },
      assessmentReview: { id: 'task2-assessment', calibrationStatus: 'REVIEWED' },
    });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ studyPlanId: null }),
    }));
    expect(findFirst).not.toHaveBeenCalled();
  });

  it.each(['COMPLETED', 'FAILED', 'ASSESSING'] as const)(
    'returns empty assessment for unassessed Draft 2 (%s), ignoring Draft 1 assessment',
    async (status) => {
      const session = {
        id: `unassessed-draft2-${status}`,
        status,
        goal: 'Practice Task 2',
        startedAt: new Date('2026-09-15T00:00:00.000Z'),
        metadataJson: '{"exerciseId":"writing-task-2-environment"}',
        writingSubmissions: [
          { draftNumber: 1, response: 'Draft 1.', wordCount: 2, revision: 1 },
          { draftNumber: 2, response: 'Draft 2.', wordCount: 2, revision: 3 },
        ],
        assessments: [{
          id: 'assessment-1',
          draftNumber: 1,
          overallBand: 6,
          confidence: 0.8,
          subscoresJson: '{"taskResponse": 6}',
          findingsJson: '[{"fingerprint":"err-1"}]',
          feedbackMarkdown: 'Draft 1 feedback',
          tutorFeedbackMarkdown: 'Draft 1 tutor feedback',
          calibrationStatus: 'REVIEWED',
          evidenceJson: '[{"kind":"LOCAL_REVIEW"}]',
          modelProvider: 'MOCK',
          modelName: 'mock',
          promptVersion: 'v1',
        }],
      };
      const findMany = vi.fn().mockResolvedValue([session]);
      const result = await getLatestWritingSession({ studySession: { findMany }, exercise: { findUnique: vi.fn() } } as never);
      expect(result).toMatchObject({
        status,
        draftNumber: 2,
        response: 'Draft 2.',
        revision: 3,
        assessment: null,
        findings: [],
        feedback: '',
        tutorFeedback: '',
        assessmentReview: null,
        examinerEstimate: null,
        comparison: null,
      });
    },
  );

  it('pairs Draft 2 with its own assessment and computes comparison when both drafts are assessed', async () => {
    const session = {
      id: 'both-assessed',
      status: 'COMPLETED',
      goal: 'Practice Task 2',
      startedAt: new Date('2026-09-15T00:00:00.000Z'),
      metadataJson: '{"exerciseId":"writing-task-2-environment"}',
      writingSubmissions: [
        { draftNumber: 1, response: 'Draft 1.', wordCount: 2, revision: 1 },
        { draftNumber: 2, response: 'Draft 2.', wordCount: 2, revision: 2 },
      ],
      assessments: [
        {
          id: 'assessment-1',
          draftNumber: 1,
          overallBand: 6,
          confidence: 0.8,
          subscoresJson: '{"taskResponse":6,"coherenceCohesion":6,"lexicalResource":6,"grammaticalRangeAccuracy":6}',
          findingsJson: '[{"fingerprint":"err-1"}]',
          feedbackMarkdown: 'Draft 1 feedback',
          tutorFeedbackMarkdown: 'Draft 1 tutor',
          calibrationStatus: 'REVIEWED',
          evidenceJson: '[]',
          modelProvider: 'MOCK',
          modelName: 'mock',
          promptVersion: 'v1',
        },
        {
          id: 'assessment-2',
          draftNumber: 2,
          overallBand: 7,
          confidence: 0.9,
          subscoresJson: '{"taskResponse":7,"coherenceCohesion":7,"lexicalResource":7,"grammaticalRangeAccuracy":7}',
          findingsJson: '[]',
          feedbackMarkdown: 'Draft 2 feedback',
          tutorFeedbackMarkdown: 'Draft 2 tutor',
          calibrationStatus: 'UNGRADED',
          evidenceJson: '[]',
          modelProvider: 'MOCK',
          modelName: 'mock',
          promptVersion: 'v1',
        },
      ],
    };
    const findMany = vi.fn().mockResolvedValue([session]);
    const result = await getLatestWritingSession({ studySession: { findMany }, exercise: { findUnique: vi.fn() } } as never);
    expect(result).toMatchObject({
      draftNumber: 2,
      response: 'Draft 2.',
      revision: 2,
      assessment: { overallBand: 7 },
      feedback: 'Draft 2 feedback',
      tutorFeedback: 'Draft 2 tutor',
      assessmentReview: { id: 'assessment-2', calibrationStatus: 'UNGRADED' },
      comparison: {
        afterOverallBand: 7,
        beforeOverallBand: 6,
        criteria: expect.any(Array),
      },
    });
  });


  it('exposes latest assessment review metadata from the Assessment row', async () => {
    const evidence = [{ kind: 'LOCAL_REVIEW', provenance: { origin: 'LOCAL', reference: 'rubric-v1', locator: 'task-2' } }];
    const findMany = vi.fn().mockResolvedValue([{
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
    }]);

    const result = await getLatestWritingSession({ studySession: { findMany }, exercise: { findUnique: vi.fn() } } as never);

    expect(result?.assessmentReview).toEqual({ id: 'assessment-1', calibrationStatus: 'REVIEWED', evidence });
  });

  it('autosaves drafts with revision CAS, restores latest text, and creates no Attempt or Assessment', async () => {
    const prisma = writingDraftPrisma();
    const saveWritingDraft = (repository as unknown as { saveWritingDraft: (prisma: never, input: { sessionId: string; draftNumber: number; response: string; expectedRevision: number }) => Promise<unknown> }).saveWritingDraft;

    const saved = await saveWritingDraft(prisma as never, { sessionId: 'writing-session', draftNumber: 1, response: 'A saved response.', expectedRevision: 0 });
    expect(saved).toEqual({ sessionId: 'writing-session', draftNumber: 1, revision: 1, wordCount: 3 });
    const updated = await saveWritingDraft(prisma as never, { sessionId: 'writing-session', draftNumber: 1, response: 'A newer saved response.', expectedRevision: 1 });
    expect(updated).toEqual({ sessionId: 'writing-session', draftNumber: 1, revision: 2, wordCount: 4 });
    await expect(saveWritingDraft(prisma as never, { sessionId: 'writing-session', draftNumber: 1, response: 'stale tab text', expectedRevision: 0 }))
      .rejects.toMatchObject({ status: 409, code: 'WRITING_DRAFT_STALE_REVISION' });

    const restored = await getLatestWritingSession(prisma as never);
    expect(restored).toMatchObject({ response: 'A newer saved response.', revision: 2, wordCount: 4 });
    expect(prisma.attempt.create).not.toHaveBeenCalled();
    expect(prisma.assessment.create).not.toHaveBeenCalled();
  });

  it('rejects autosave after completion, after assessment, and changed FAILED retries', async () => {
    const completed = writingDraftPrisma('COMPLETED');
    await expect(repository.saveWritingDraft(completed as never, {
      sessionId: 'writing-session', draftNumber: 1, response: 'draft', expectedRevision: 0,
    })).rejects.toMatchObject({ status: 409, code: 'WRITING_DRAFT_SESSION_CLOSED' });
    expect(completed.writingSubmission.create).not.toHaveBeenCalled();

    const assessed = writingDraftPrisma('WAITING_FOR_USER', 1);
    await expect(repository.saveWritingDraft(assessed as never, {
      sessionId: 'writing-session', draftNumber: 1, response: 'draft', expectedRevision: 0,
    })).rejects.toMatchObject({ status: 409, code: 'WRITING_DRAFT_ALREADY_ASSESSED' });
    expect(assessed.writingSubmission.create).not.toHaveBeenCalled();

    const failed = writingDraftPrisma();
    const save = (response: string, expectedRevision: number) => repository.saveWritingDraft(failed as never, {
      sessionId: 'writing-session', draftNumber: 1, response, expectedRevision,
    });
    await save('original submission', 0);
    failed.session.status = 'FAILED';
    const retry = await save('original submission', 1);
    expect(retry.revision).toBe(1);
    await expect(save('changed submission', 1)).rejects.toMatchObject({
      status: 409, code: 'WRITING_DRAFT_FAILED_RETRY_MISMATCH',
    });
    expect(failed.writingSubmission.updateMany).not.toHaveBeenCalled();
  });

  it('autosaves draft 2 after draft 1 assessment without changing draft 1 or session status', async () => {
    const completed = writingDraftPrisma('COMPLETED', 1);
    completed.submissions.set('writing-session:1', { sessionId: 'writing-session', draftNumber: 1, response: 'Assessed draft.', revision: 4 });

    const unassessed = writingDraftPrisma('COMPLETED');
    await expect(repository.saveWritingDraft(unassessed as never, {
      sessionId: 'writing-session', draftNumber: 2, response: 'Draft two.', expectedRevision: 0,
    })).rejects.toMatchObject({ status: 409, code: 'WRITING_DRAFT_PREREQUISITE_REQUIRED' });

    await expect(repository.saveWritingDraft(completed as never, {
      sessionId: 'writing-session', draftNumber: 2, response: 'Rewritten response.', expectedRevision: 0,
    })).resolves.toMatchObject({ draftNumber: 2, revision: 1 });

    expect(completed.session.status).toBe('COMPLETED');
    expect(completed.submissions.get('writing-session:1')).toMatchObject({ response: 'Assessed draft.', revision: 4 });
    expect(completed.writingSubmission.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ draftNumber: 2, response: 'Rewritten response.' }),
    }));
    await expect(repository.saveWritingDraft(completed as never, {
      sessionId: 'writing-session', draftNumber: 1, response: 'Changed assessed draft.', expectedRevision: 0,
    })).rejects.toMatchObject({ status: 409, code: 'WRITING_DRAFT_ALREADY_ASSESSED' });
  });
});

describe('Practice submission eligibility and scoring', () => {
  const exercise = (overrides: Record<string, unknown> = {}) => ({
    id: 'practice-exercise',
    title: 'Practice question',
    skill: 'READING',
    exerciseType: 'short-answer',
    promptMarkdown: 'Answer the question.',
    payloadJson: '{}',
    answerKeyJson: '{}',
    tagsJson: '[]',
    provenanceJson: '{}',
    ...overrides,
  });

  async function submitFixture(row: Record<string, unknown>, answer: string) {
    const tx = {
      studySession: { create: vi.fn().mockResolvedValue({ id: 'practice-session' }) },
      attempt: { create: vi.fn().mockResolvedValue({ id: 'practice-attempt' }) },
    };
    const prisma = {
      exercise: { findFirst: vi.fn().mockResolvedValue(row) },
      $transaction: vi.fn(async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const result = await submitPracticeAttempt(prisma as never, row.skill as never, String(row.id), answer);
    return { result, prisma, tx };
  }

  it('rejects direct Practice submit of Mock3 ID before creating learner rows', async () => {
    const row = exercise({
      id: 'mock:cambridge-12-test-8:WRITING:TASK_2',
      skill: 'WRITING',
      exerciseType: 'TASK_2',
      payloadJson: '{"formId":"cambridge-12-test-8","sourceFormId":"cambridge-12-test-8"}',
      tagsJson: '["mock","TASK_2"]',
      provenanceJson: '{"formId":"cambridge-12-test-8"}',
    });
    const tx = { studySession: { create: vi.fn() }, attempt: { create: vi.fn() } };
    const prisma = {
      exercise: { findFirst: vi.fn().mockResolvedValue(row) },
      $transaction: vi.fn(async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)),
    };

    await expect(submitPracticeAttempt(prisma as never, 'WRITING', String(row.id), 'essay')).rejects.toMatchObject({
      status: 404, code: 'PRACTICE_EXERCISE_NOT_FOUND',
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.studySession.create).not.toHaveBeenCalled();
    expect(tx.attempt.create).not.toHaveBeenCalled();
  });

  it('allows ordinary Practice Task 2 content and leaves it ungraded', async () => {
    const { result, tx } = await submitFixture(exercise({
      id: 'practice-task2', skill: 'WRITING', exerciseType: 'TASK_2',
      payloadJson: '{"formId":"edmicro-writing-task2"}', tagsJson: '["practice"]',
      answerKeyJson: '{"answer":"essay"}',
    }), 'My essay');
    expect(result.isCorrect).toBeNull();
    expect(tx.studySession.create).toHaveBeenCalledOnce();
    expect(tx.attempt.create).toHaveBeenCalledOnce();
  });

  it('maps MCQ answer key B only when one displayed option has label B', async () => {
    const { result } = await submitFixture(exercise({
      exerciseType: 'mcq', payloadJson: '{"options":["A. Alpha","B. Beta"]}', answerKeyJson: '{"answer":"B"}',
    }), 'B. Beta');
    const ambiguous = await submitFixture(exercise({
      exerciseType: 'mcq', payloadJson: '{"options":["B. Beta","B) Bonus"]}', answerKeyJson: '{"answer":"B"}',
    }), 'B. Beta');
    expect(result.isCorrect).toBe(true);
    expect(ambiguous.result.isCorrect).toBeNull();
  });

  it('scores short-answer accepted variants and leaves matching ungraded', async () => {
    const accepted = await submitFixture(exercise({ answerKeyJson: '{"answer":"color","acceptedAnswers":["colour"]}' }), 'colour');
    const acceptedArray = await submitFixture(exercise({ payloadJson: '{"metadata":{"answerKey":{"kind":"accepted"}}}', answerKeyJson: '{"answer":["colour","color"]}' }), 'colour');
    const matching = await submitFixture(exercise({ exerciseType: 'matching', answerKeyJson: '{"answer":"left"}' }), 'left');
    const rubric = await submitFixture(exercise({ exerciseType: 'rubric', answerKeyJson: '{"answer":"strong response"}' }), 'strong response');
    expect(accepted.result.isCorrect).toBe(true);
    expect(acceptedArray.result.isCorrect).toBe(true);
    expect(matching.result.isCorrect).toBeNull();
    expect(rubric.result.isCorrect).toBeNull();
  });

  it('uses answer metadata to distinguish alternatives from ordered multi-blank keys', async () => {
    const accepted = await submitFixture(exercise({
      payloadJson: '{"metadata":{"answerKey":{"kind":"accepted"}}}',
      answerKeyJson: '{"answer":["color","colour"]}',
    }), 'colour');
    const acceptedPrimary = await submitFixture(exercise({
      payloadJson: '{"metadata":{"answerKey":{"kind":"accepted"}}}',
      answerKeyJson: '{"answer":["color","colour"]}',
    }), 'color');
    const exact = (answer: string) => submitFixture(exercise({
      payloadJson: '{"metadata":{"answerKey":{"kind":"exact"}}}',
      answerKeyJson: '{"answer":["photographer","factory","shifts"]}',
    }), answer);
    const ordered = await exact('photographer;factory;shifts');
    const missing = await exact('photographer;factory');
    const extra = await exact('photographer;factory;shifts;work');
    const reordered = await exact('factory;photographer;shifts');
    const flattened = await exact('photographer');
    const ambiguous = await submitFixture(exercise({
      answerKeyJson: '{"answer":["photographer","factory","shifts"]}',
    }), 'photographer');

    expect(accepted.result.isCorrect).toBe(true);
    expect(acceptedPrimary.result.isCorrect).toBe(true);
    expect(ordered.result.isCorrect).toBe(true);
    expect(missing.result.isCorrect).toBe(false);
    expect(extra.result.isCorrect).toBe(false);
    expect(reordered.result.isCorrect).toBe(false);
    expect(flattened.result.isCorrect).toBe(false);
    expect(ambiguous.result.isCorrect).toBeNull();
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

describe('profile target updates', () => {
  it('syncs Writing target to Grammar and Vocabulary without changing other skill targets', async () => {
    const learnerProfileUpdate = vi.fn().mockResolvedValue({});
    const skillStateUpdate = vi.fn().mockResolvedValue({});
    const tx = {
      learnerProfile: { update: learnerProfileUpdate },
      skillState: { update: skillStateUpdate },
    };
    const prisma = { $transaction: (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx) };

    await updateProfile(prisma as never, { targetWritingBand: 8 });

    expect(learnerProfileUpdate).toHaveBeenCalledWith({ where: { id: 'local-learner' }, data: { targetWritingBand: 8 } });
    expect(skillStateUpdate.mock.calls.map(([args]) => [args.where.learnerId_skill.skill, args.data.targetBand])).toEqual([
      ['WRITING', 8],
      ['GRAMMAR', 8],
      ['VOCABULARY', 8],
    ]);
  });

  it('does not sync Grammar or Vocabulary when Writing target is omitted', async () => {
    const skillStateUpdate = vi.fn().mockResolvedValue({});
    const tx = {
      learnerProfile: { update: vi.fn().mockResolvedValue({}) },
      skillState: { update: skillStateUpdate },
    };
    const prisma = { $transaction: (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx) };

    await updateProfile(prisma as never, { targetReadingBand: 6 });

    expect(skillStateUpdate.mock.calls.map(([args]) => [args.where.learnerId_skill.skill, args.data.targetBand])).toEqual([['READING', 6]]);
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

describe('vocabulary review repository', () => {
  it('returns conflict after bounded compare-and-update retries', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: 'vocabulary-1',
      learnerId: 'local-learner',
      lemma: 'sustainable',
      definition: 'able to continue',
      partOfSpeech: null,
      status: 'RECOGNISED',
      masteryScore: 0.1,
      timesSeen: 1,
      timesRecalled: 0,
      timesUsedWriting: 0,
      nextReviewAt: null,
      updatedAt: new Date('2026-09-15T00:00:00.000Z'),
    });
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });

    await expect(repository.reviewVocabulary(
      { vocabularyItem: { findFirst, updateMany } } as never,
      'vocabulary-1',
      true,
      false,
    )).rejects.toMatchObject({ status: 409, code: 'VOCABULARY_REVIEW_CONFLICT' });

    expect(findFirst).toHaveBeenCalledTimes(3);
    expect(updateMany).toHaveBeenCalledTimes(3);
  });

  it('returns conflict after bounded compare-and-update retries for error pattern', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: 'error-1',
      learnerId: 'local-learner',
      masteryScore: 0.1,
      status: 'ACTIVE',
      nextReviewAt: null,
      updatedAt: new Date('2026-09-15T00:00:00.000Z'),
    });
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });

    await expect(repository.reviewErrorPattern(
      { errorPattern: { findFirst, updateMany } } as never,
      'error-1',
      true,
    )).rejects.toMatchObject({ status: 409, code: 'ERROR_PATTERN_REVIEW_CONFLICT' });

    expect(findFirst).toHaveBeenCalledTimes(3);
    expect(updateMany).toHaveBeenCalledTimes(3);
  });

  it('rejects review of error pattern for wrong learner', async () => {
    const prisma = { errorPattern: { findFirst: vi.fn().mockResolvedValue(null) } };
    await expect(repository.reviewErrorPattern(prisma as never, 'error-1', true))
      .rejects.toThrow('Error pattern not found');
    expect(prisma.errorPattern.findFirst).toHaveBeenCalledWith({ where: { id: 'error-1', learnerId: 'local-learner' } });
  });

  it('saturates mastery score at 1.0', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: 'error-1',
      learnerId: 'local-learner',
      masteryScore: 0.9,
      status: 'ACTIVE',
      nextReviewAt: new Date(),
      updatedAt: new Date(),
    });
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });

    const result = await repository.reviewErrorPattern(
      { errorPattern: { findFirst, updateMany } } as never,
      'error-1',
      true,
    );
    expect(result.masteryScore).toBeLessThanOrEqual(1.0);
  });
});
