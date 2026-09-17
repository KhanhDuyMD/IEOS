import { describe, expect, it } from 'vitest';
import { mockResponseSchema, mockResultSchema, mockSessionSnapshotSchema, speakingAssessmentSchema, type MockSkill } from '@ielts/shared';
import { buildForm, buildMockResult, getMockReadiness, getMockSession, mergeMockResponses, mockSessionExpired, orderMockCandidates, prepareMockSession, startMockSession, startPreparedMockSession, stimulusRefs, submitMockSession, type MockExercise } from './mock-service';

function makeExercise(id: string, skill: MockSkill, answer: unknown, exerciseType = `MOCK_${skill}`, payloadJson = '{}', provenanceJson = '{}', difficulty = 5): MockExercise {
  return { id, skill, exerciseType, title: id, promptMarkdown: id, payloadJson, answerKeyJson: JSON.stringify(answer === undefined ? {} : { answer }), provenanceJson, difficulty };
}

function completeCandidates(writing: MockExercise[] = [makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('w2', 'WRITING', undefined, 'TASK_2')], speaking: MockExercise[] = [makeExercise('s1', 'SPEAKING', undefined, 'PART_1'), makeExercise('s2', 'SPEAKING', undefined, 'PART_2'), makeExercise('s3', 'SPEAKING', undefined, 'PART_3')]): Record<MockSkill, MockExercise[]> {
  const audio = '{"audioRef":"CAMBRIDGE IELTS/CAMBRIDGE 11/IELTS11_Test1_Section1.mp3"}';
  const readingPayload = '{"passageRef":"cambridge-11-test-1-reading-passage-1"}';
  const readingProvenance = '{"sourceId":"src-9c0de2efd4c7d4dc","sourcePath":"CAMBRIDGE IELTS/CAMBRIDGE 11/Cambridge-IELTS-11-Academic.pdf"}';
  return {
    LISTENING: Array.from({ length: 40 }, (_, index) => makeExercise(`l${index}`, 'LISTENING', 'yes', 'MOCK_LISTENING', audio)),
    READING: Array.from({ length: 40 }, (_, index) => makeExercise(`r${index}`, 'READING', 'true', 'MOCK_READING', readingPayload, readingProvenance)),
    WRITING: writing,
    SPEAKING: speaking,
  };
}

describe('mock response lifecycle helpers', () => {
  it('orders stimulus-backed Listening candidates before legacy rows', () => {
    const make = (id: string, payloadJson: string) => ({
      id,
      skill: 'LISTENING' as const,
      exerciseType: 'MOCK_LISTENING',
      title: id,
      promptMarkdown: id,
      payloadJson,
      answerKeyJson: '{"answer":"x"}',
      provenanceJson: '{}',
    });

    expect(orderMockCandidates([make('legacy', '{}'), make('cambridge', '{"audioRef":"section-1.mp3"}')], 'LISTENING').map((item) => item.id)).toEqual(['cambridge', 'legacy']);
  });

  it('merges autosaves by exercise and never treats a future expiry as expired', () => {
    const current = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'old' }] });
    const incoming = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'new' }], SPEAKING: [{ exerciseId: 's1', transcript: 'hello' }] });
    const merged = mergeMockResponses(current, incoming);

    expect(merged.LISTENING).toEqual([{ exerciseId: 'l1', answer: 'new' }]);
    expect(merged.SPEAKING).toEqual([{ exerciseId: 's1', transcript: 'hello' }]);
    expect(mockSessionExpired('2099-01-01T00:00:00.000Z', new Date('2026-09-14T00:00:00.000Z'))).toBe(false);
  });

  it('expires at the exact server deadline', () => {
    const deadline = new Date('2026-09-14T00:00:00.000Z');
    expect(mockSessionExpired(deadline.toISOString(), deadline)).toBe(true);
  });

  it('requires exact Writing and Speaking composition before readiness and start', async () => {
    const candidates = completeCandidates(
      [makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('w2', 'WRITING', undefined, 'TASK_1')],
      [makeExercise('s1', 'SPEAKING', undefined, 'PART_1'), makeExercise('s2', 'SPEAKING', undefined, 'PART_1'), makeExercise('s3', 'SPEAKING', undefined, 'PART_1')],
    );
    const prisma = { exercise: { findMany: async () => candidates.LISTENING.concat(candidates.READING, candidates.WRITING, candidates.SPEAKING) }, studySession: { create: async () => { throw new Error('must not start'); } } } as never;

    const readiness = await getMockReadiness(prisma);
    expect(readiness.status).toBe('DRAFT');
    expect(readiness.blockers).toEqual(expect.arrayContaining(['WRITING: thiếu TASK_2.', 'SPEAKING: thiếu PART_2.', 'SPEAKING: thiếu PART_3.']));
    expect(() => buildForm(candidates)).toThrow('exact required section composition');
    await expect(startMockSession(prisma)).rejects.toMatchObject({ code: 'MOCK_NOT_READY' });
  });

  it('builds one exercise for every required Writing and Speaking part', () => {
    const form = buildForm(completeCandidates(
      [makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('w-extra', 'WRITING', undefined, 'TASK_1'), makeExercise('w2', 'WRITING', undefined, 'TASK_2')],
      [makeExercise('s1', 'SPEAKING', undefined, 'PART_1'), makeExercise('s-extra', 'SPEAKING', undefined, 'PART_1'), makeExercise('s2', 'SPEAKING', undefined, 'PART_2'), makeExercise('s3', 'SPEAKING', undefined, 'PART_3')],
    ));

    expect(form.questions.WRITING.map((question) => question.part)).toEqual(['TASK_1', 'TASK_2']);
    expect(form.questions.SPEAKING.map((question) => question.part)).toEqual(['PART_1', 'PART_2', 'PART_3']);
  });

  it('selects random questions within requested form and difficulty and locks metadata', async () => {
    const formId = 'form-b';
    const candidates: Record<MockSkill, MockExercise[]> = {
      LISTENING: Array.from({ length: 41 }, (_, index) => makeExercise(`l${index}`, 'LISTENING', 'yes', 'MOCK_LISTENING', JSON.stringify({ formId, audioRef: `audio-${index}.mp3`, options: [`choice-${index}`] }), '{}', index === 40 ? 7 : 5)),
      READING: Array.from({ length: 40 }, (_, index) => makeExercise(`r${index}`, 'READING', 'yes', 'MOCK_READING', JSON.stringify({ formId, passageRef: `passage-${index}.pdf`, options: [`choice-${index}`] }), '{}', 7)),
      WRITING: [makeExercise('w1', 'WRITING', undefined, 'TASK_1', JSON.stringify({ formId })), makeExercise('w2', 'WRITING', undefined, 'TASK_2', JSON.stringify({ formId }))],
      SPEAKING: [makeExercise('s1', 'SPEAKING', undefined, 'PART_1', JSON.stringify({ formId })), makeExercise('s2', 'SPEAKING', undefined, 'PART_2', JSON.stringify({ formId })), makeExercise('s3', 'SPEAKING', undefined, 'PART_3', JSON.stringify({ formId }))],
    };
    const options = { formId, difficulty: 7 };
    const first = buildForm(candidates, options, () => 0);
    const second = buildForm(candidates, options, () => 0.999999);
    expect(first.exercises.LISTENING).toHaveLength(40);
    expect(first.exercises.LISTENING.some((exercise) => exercise.id === 'l40')).toBe(true);
    expect(first.exercises.LISTENING.map((exercise) => exercise.id)).not.toEqual(second.exercises.LISTENING.map((exercise) => exercise.id));

    let metadataJson = '';
    const prisma = {
      exercise: { findMany: async () => Object.values(candidates).flat() },
      studySession: { create: async ({ data }: { data: { metadataJson: string } }) => {
        metadataJson = data.metadataJson;
        return { id: 'mock-session', status: 'ACTIVE', startedAt: new Date('2026-09-15T00:00:00.000Z'), metadataJson };
      } },
    } as never;
    const started = await startMockSession(prisma, options);
    const metadata = JSON.parse(metadataJson) as { options: unknown; questionIds: Record<MockSkill, string[]>; questionOptions: Record<MockSkill, Record<string, string[]>> };
    expect(started.options).toEqual(options);
    expect(metadata.options).toEqual(options);
    expect(metadata.questionIds.LISTENING).toHaveLength(40);
    expect(metadata.questionOptions.LISTENING[metadata.questionIds.LISTENING[0]!]).toEqual([`choice-${Number(metadata.questionIds.LISTENING[0]!.slice(1))}`]);
  });

  it('prepares Mock form without timer, then starts timer only after explicit start', async () => {
    const candidates = completeCandidates();
    const session = { id: 'mock-session', status: 'CREATED', startedAt: null as Date | null, metadataJson: '' };
    const prisma = {
      exercise: { findMany: async () => Object.values(candidates).flat() },
      studySession: {
        create: async ({ data }: { data: { metadataJson: string; status: string; startedAt: Date | null } }) => {
          session.metadataJson = data.metadataJson;
          session.status = data.status;
          session.startedAt = data.startedAt;
          return session;
        },
        findFirst: async () => session,
        updateMany: async ({ data }: { data: { status: string; startedAt: Date; metadataJson: string } }) => {
          session.status = data.status;
          session.startedAt = data.startedAt;
          session.metadataJson = data.metadataJson;
          return { count: 1 };
        },
      },
    } as never;

    const prepared = await prepareMockSession(prisma);
    expect(prepared.status).toBe('CREATED');
    expect(prepared.startedAt).toBeNull();
    expect(prepared.expiresAt).toBeNull();
    expect(prepared.remainingSeconds).toBe(0);

    const started = await startPreparedMockSession(prisma, session.id);
    expect(started.status).toBe('ACTIVE');
    expect(started.startedAt).not.toBeNull();
    expect(started.expiresAt).not.toBeNull();
    expect(started.remainingSeconds).toBeGreaterThan(0);
  });

  it('uses metadata options when reloading after exercise payload changes', async () => {
    const candidates = completeCandidates();
    const original = Object.values(candidates).flat().map((exercise) => ({
      ...exercise,
      payloadJson: JSON.stringify({ ...JSON.parse(exercise.payloadJson) as Record<string, unknown>, options: [`original-${exercise.id}`] }),
    }));
    const changed = original.map((exercise) => ({
      ...exercise,
      payloadJson: JSON.stringify({ ...JSON.parse(exercise.payloadJson) as Record<string, unknown>, options: [`changed-${exercise.id}`] }),
    }));
    let reads = 0;
    const session = { id: 'mock-session', status: 'ACTIVE', startedAt: new Date('2026-09-15T00:00:00.000Z'), metadataJson: '' };
    const prisma = {
      exercise: { findMany: async () => reads++ === 0 ? original : changed },
      studySession: {
        create: async ({ data }: { data: { metadataJson: string } }) => { session.metadataJson = data.metadataJson; return session; },
        findFirst: async () => session,
      },
    } as never;

    const started = await startMockSession(prisma);
    const questionId = started.questions.LISTENING[0]!.id;
    expect(started.questions.LISTENING[0]!.options).toEqual([`original-${questionId}`]);
    const reloaded = await getMockSession(prisma, session.id);
    expect(reloaded.questions.LISTENING[0]!.options).toEqual([`original-${questionId}`]);
  });

  it('emits catalog path for Cambridge passage instead of synthetic passage ID', () => {
    const exercise = makeExercise(
      'reading-cambridge',
      'READING',
      'true',
      'MOCK_READING',
      '{"passageRef":"cambridge-11-test-1-reading-passage-1"}',
      '{"sourceId":"src-9c0de2efd4c7d4dc","sourcePath":"CAMBRIDGE IELTS/CAMBRIDGE 11/Cambridge-IELTS-11-Academic.pdf"}',
    );

    expect(stimulusRefs(exercise)).toEqual([{ kind: 'PASSAGE', ref: 'CAMBRIDGE IELTS/CAMBRIDGE 11/Cambridge-IELTS-11-Academic.pdf' }]);
  });

  it('builds deterministic section counts without band scores', () => {
    const exercises = {
      LISTENING: [makeExercise('l1', 'LISTENING', 'Charlton'), makeExercise('l2', 'LISTENING', 'yes'), makeExercise('l3', 'LISTENING', 'unused')],
      READING: [makeExercise('r1', 'READING', 'TRUE'), makeExercise('r2', 'READING', 'FALSE'), makeExercise('r3', 'READING', 'urban centres/centers')],
      WRITING: [makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('w2', 'WRITING', undefined, 'TASK_2')],
      SPEAKING: [makeExercise('s1', 'SPEAKING', undefined, 'PART_1'), makeExercise('s2', 'SPEAKING', undefined, 'PART_2'), makeExercise('s3', 'SPEAKING', undefined, 'PART_3')],
    };
    const response = mockResponseSchema.parse({
      LISTENING: [{ exerciseId: 'l1', answer: 'charlton' }, { exerciseId: 'l2', answer: 'no' }],
      READING: [{ exerciseId: 'r1', transcript: 'TRUE' }, { exerciseId: 'r2', answer: 'false' }, { exerciseId: 'r3', answer: 'urban centers' }],
      WRITING: [{ exerciseId: 'w1', answer: 'essay' }],
      SPEAKING: [{ exerciseId: 's1', transcript: 'answer' }, { exerciseId: 's3', recordingRef: 'recording.webm' }],
    });

    const result = buildMockResult(exercises, response, new Date('2026-09-14T00:00:00.000Z'));

    expect(result.sections.LISTENING).toEqual({ status: 'SCORED', total: 3, answered: 2, unanswered: 1, invalid: 0, correct: 1, incorrect: 1 });
    expect(result.sections.READING).toEqual({ status: 'SCORED', total: 3, answered: 2, unanswered: 0, invalid: 1, correct: 2, incorrect: 0 });
    expect(result.sections.WRITING).toEqual({ status: 'UNGRADED', total: 2, answered: 1, unanswered: 1, invalid: 0, correct: null, incorrect: null });
    expect(result.sections.SPEAKING).toEqual({ status: 'UNGRADED', total: 3, answered: 2, unanswered: 1, invalid: 0, correct: null, incorrect: null });
    expect(result.totals).toEqual({ total: 11, answered: 7, unanswered: 3, invalid: 1, scoredTotal: 6, correct: 3, incorrect: 1 });
    expect(mockResultSchema.parse(result)).toEqual(result);
  });

  it('marks Speaking assessed only when validated agent output exists', () => {
    const exercises = {
      LISTENING: [],
      READING: [],
      WRITING: [],
      SPEAKING: [makeExercise('s1', 'SPEAKING', undefined, 'PART_1')],
    };
    const response = mockResponseSchema.parse({ SPEAKING: [{ exerciseId: 's1', transcript: 'I enjoy studying.' }] });
    const assessment = speakingAssessmentSchema.parse({
      overallBand: 6,
      fluencyCoherence: 6,
      lexicalResource: 6,
      grammaticalRangeAccuracy: 5.5,
      pronunciation: 6,
      confidence: 0.8,
      strengths: ['Clear idea'],
      priorityProblems: ['Add detail'],
      evidence: [{ criterion: 'Fluency and Coherence', excerpt: 'I enjoy studying.', explanation: 'Connected response.' }],
      recommendedFocus: ['Extend answers'],
    });

    const result = buildMockResult(exercises, response, new Date('2026-09-14T00:00:00.000Z'), assessment);

    expect(result.sections.SPEAKING).toMatchObject({ status: 'ASSESSED', answered: 1, assessment });
  });

  it('persists submitted result in existing session metadata', async () => {
    const exercises = [
      makeExercise('l1', 'LISTENING', 'yes'),
      makeExercise('r1', 'READING', 'true'),
      makeExercise('w1', 'WRITING', undefined, 'TASK_1'),
      makeExercise('s1', 'SPEAKING', undefined, 'PART_1'),
    ];
    const response = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'YES' }], WRITING: [{ exerciseId: 'w1', answer: 'draft' }] });
    const session = {
      id: 'mock-session',
      status: 'ACTIVE',
      startedAt: new Date('2026-09-14T00:00:00.000Z'),
      metadataJson: JSON.stringify({
        kind: 'mock', version: 'mock-v1', durationSeconds: 100, expiresAt: '2099-01-01T00:00:00.000Z',
        questionIds: { LISTENING: ['l1'], READING: ['r1'], WRITING: ['w1'], SPEAKING: ['s1'] },
        response: mockResponseSchema.parse({}), lastSavedAt: null,
      }),
    };
    let updateCount = 0;
    const prisma = {
      studySession: { findFirst: async () => session },
      exercise: { findMany: async () => exercises },
      $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback({
        studySession: { updateMany: async ({ data }: { data: Record<string, unknown> }) => { updateCount += 1; Object.assign(session, data); return { count: 1 }; } },
        attempt: { upsert: async () => undefined },
      }),
    } as never;

    const snapshot = await submitMockSession(prisma, 'mock-session', response);
    const persisted = JSON.parse(session.metadataJson) as { result: unknown };

    expect(snapshot.status).toBe('SUBMITTED');
    expect(snapshot.result?.sections.LISTENING.correct).toBe(1);
    expect(snapshot.result?.sections.READING.unanswered).toBe(1);
    expect(mockResultSchema.parse(persisted.result)).toEqual(snapshot.result);
    expect(mockSessionSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    const duplicate = await submitMockSession(prisma, 'mock-session', response);
    expect(duplicate).toEqual(snapshot);
    expect(updateCount).toBe(1);
  });
});
