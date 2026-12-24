import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mockResponseSchema, mockResultSchema, mockSessionSnapshotSchema, speakingAssessmentSchema, writingAssessmentSchema, type MockSkill } from '@ielts/shared';
import * as assessmentService from './assessment-service';
import { assessMockSession, buildForm, buildMockResult, getMockReadiness, getMockSession, mergeMockResponses, mockSessionExpired, orderMockCandidates, prepareMockSession, saveMockResponses, startMockSession, startPreparedMockSession, stimulusRefs, submitMockSession, type MockExercise } from './mock-service';

const audioBytes = Buffer.from('mock-session-audio');
const changedAudioBytes = Buffer.from('changed mock session audio');
const passageBytes = Buffer.from('%PDF mock session passage');
const audioSha256 = createHash('sha256').update(audioBytes).digest('hex');
const changedAudioSha256 = createHash('sha256').update(changedAudioBytes).digest('hex');
const passageSha256 = createHash('sha256').update(passageBytes).digest('hex');
const audioRef = 'CAMBRIDGE IELTS/CAMBRIDGE 11/IELTS11_Test1_Section1.mp3';
const changedAudioRef = 'CAMBRIDGE IELTS/CAMBRIDGE 11/ChangedSection1.mp3';
const passageRef = 'CAMBRIDGE IELTS/CAMBRIDGE 11/Cambridge-IELTS-11-Academic.pdf';
let mediaRoot = '';
let previousMediaRoot: string | undefined;

beforeAll(async () => {
  mediaRoot = await mkdtemp(path.join(tmpdir(), 'ieos-mock-session-'));
  await mkdir(path.join(mediaRoot, 'content'), { recursive: true });
  await mkdir(path.join(mediaRoot, path.dirname(audioRef)), { recursive: true });
  await mkdir(path.join(mediaRoot, path.dirname(passageRef)), { recursive: true });
  await writeFile(path.join(mediaRoot, audioRef), audioBytes);
  await writeFile(path.join(mediaRoot, changedAudioRef), changedAudioBytes);
  await writeFile(path.join(mediaRoot, passageRef), passageBytes);
  await writeFile(path.join(mediaRoot, 'content', 'source_catalog.json'), JSON.stringify({
    roots: { ielts: mediaRoot },
    files: [
      { sourceId: 'src-audio', rootId: 'ielts', relativePath: audioRef, absolutePath: path.join(mediaRoot, audioRef), kind: 'audio', bytes: audioBytes.length },
      { sourceId: 'src-changed-audio', rootId: 'ielts', relativePath: changedAudioRef, absolutePath: path.join(mediaRoot, changedAudioRef), kind: 'audio', bytes: changedAudioBytes.length },
      { sourceId: 'src-9c0de2efd4c7d4dc', rootId: 'ielts', relativePath: passageRef, absolutePath: path.join(mediaRoot, passageRef), kind: 'pdf', bytes: passageBytes.length },
    ],
  }));
  previousMediaRoot = process.env.IEOS_ROOT;
  process.env.IEOS_ROOT = mediaRoot;
});

afterAll(async () => {
  if (previousMediaRoot === undefined) delete process.env.IEOS_ROOT;
  else process.env.IEOS_ROOT = previousMediaRoot;
  if (mediaRoot) await rm(mediaRoot, { recursive: true, force: true });
});

function makeExercise(id: string, skill: MockSkill, answer: unknown, exerciseType = `MOCK_${skill}`, payloadJson = '{}', provenanceJson = '{}', difficulty = 5): MockExercise {
  return { id, skill, exerciseType, title: id, promptMarkdown: id, payloadJson, answerKeyJson: JSON.stringify(answer === undefined ? {} : { answer }), provenanceJson, difficulty };
}

function withMapping(exercise: MockExercise, formId = 'form-a'): MockExercise {
  const payload = JSON.parse(exercise.payloadJson) as Record<string, unknown>;
  const provenance = JSON.parse(exercise.provenanceJson) as Record<string, unknown>;
  const stimulus = exercise.skill === 'LISTENING'
    ? { audioRef, audioSourceId: 'src-audio', audioSha256 }
    : exercise.skill === 'READING'
      ? { passageRef: 'cambridge-11-test-1-reading-passage-1', passageSourceId: 'src-9c0de2efd4c7d4dc', passageSha256 }
      : {};
  return {
    ...exercise,
    payloadJson: JSON.stringify({ ...stimulus, ...payload, formId }),
    provenanceJson: JSON.stringify({ sourceId: 'src-9c0de2efd4c7d4dc', sourcePath: passageRef, sourceSha256: passageSha256, locator: `question=${exercise.id}`, ...provenance }),
  };
}

function completeCandidates(writing: MockExercise[] = [makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('w2', 'WRITING', undefined, 'TASK_2')], speaking: MockExercise[] = [makeExercise('s1', 'SPEAKING', undefined, 'PART_1'), makeExercise('s2', 'SPEAKING', undefined, 'PART_2'), makeExercise('s3', 'SPEAKING', undefined, 'PART_3')]): Record<MockSkill, MockExercise[]> {
  const audio = JSON.stringify({ audioRef: 'CAMBRIDGE IELTS/CAMBRIDGE 11/IELTS11_Test1_Section1.mp3' });
  const readingPayload = JSON.stringify({ passageRef: 'cambridge-11-test-1-reading-passage-1' });
  const readingProvenance = JSON.stringify({ sourceId: 'src-9c0de2efd4c7d4dc', sourcePath: 'CAMBRIDGE IELTS/CAMBRIDGE 11/Cambridge-IELTS-11-Academic.pdf' });
  return {
    LISTENING: Array.from({ length: 40 }, (_, index) => withMapping(makeExercise(`l${index}`, 'LISTENING', 'yes', 'MOCK_LISTENING', audio))),
    READING: Array.from({ length: 40 }, (_, index) => withMapping(makeExercise(`r${index}`, 'READING', 'true', 'MOCK_READING', readingPayload, readingProvenance))),
    WRITING: writing.map((item) => withMapping(item)),
    SPEAKING: speaking.map((item) => withMapping(item)),
  };
}

function mockSession(expiresAt: string, response: ReturnType<typeof mockResponseSchema.parse>) {
  return {
    id: 'mock-session',
    status: 'ACTIVE',
    startedAt: new Date('2099-01-01T00:00:00.000Z'),
    metadataJson: JSON.stringify({
      kind: 'mock', version: 'mock-v1', options: {}, durationSeconds: 100,
      startedAt: '2099-01-01T00:00:00.000Z', expiresAt,
      questionIds: { LISTENING: ['l1'], READING: ['r1'], WRITING: ['w1'], SPEAKING: ['s1'] },
      response, lastSavedAt: null,
    }),
  };
}

function exercisesBySkill(exercises: MockExercise[]): Record<MockSkill, MockExercise[]> {
  return Object.fromEntries((['LISTENING', 'READING', 'WRITING', 'SPEAKING'] as const).map((skill) => [skill, exercises.filter((exercise) => exercise.skill === skill).map((exercise) => {
    const payload = JSON.parse(exercise.payloadJson) as Record<string, unknown>;
    const provenance = JSON.parse(exercise.provenanceJson) as Record<string, unknown>;
    return {
      ...exercise,
      optionOrder: Array.isArray(payload.options) ? payload.options.filter((item): item is string => typeof item === 'string') : [],
      media: stimulusRefs(exercise).map((stimulus) => ({
        ...stimulus,
        sourceId: typeof (stimulus.kind === 'AUDIO' ? payload.audioSourceId ?? provenance.audioSourceId : payload.passageSourceId ?? provenance.passageSourceId ?? provenance.sourceId) === 'string'
          ? String(stimulus.kind === 'AUDIO' ? payload.audioSourceId ?? provenance.audioSourceId : payload.passageSourceId ?? provenance.passageSourceId ?? provenance.sourceId)
          : null,
        sha256: typeof (stimulus.kind === 'AUDIO' ? payload.audioSha256 ?? provenance.audioSha256 : payload.passageSha256 ?? provenance.passageSha256 ?? provenance.sourceSha256) === 'string'
          ? String(stimulus.kind === 'AUDIO' ? payload.audioSha256 ?? provenance.audioSha256 : payload.passageSha256 ?? provenance.passageSha256 ?? provenance.sourceSha256)
          : null,
      })),
    };
  })])) as unknown as Record<MockSkill, MockExercise[]>;
}

function sessionPrisma(session: ReturnType<typeof mockSession>, exercises: MockExercise[], onAttempt: (input?: unknown) => void = () => {}, onAssessment: (input?: unknown) => void = () => {}) {
  const metadata = JSON.parse(session.metadataJson) as Record<string, unknown>;
  metadata.exerciseSnapshots ??= exercisesBySkill(exercises);
  session.metadataJson = JSON.stringify(metadata);
  const updateMany = async ({ where, data }: { where: { status?: string; metadataJson?: string }; data: Record<string, unknown> }) => {
    if (session.status !== where.status || where.metadataJson !== undefined && session.metadataJson !== where.metadataJson) return { count: 0 };
    Object.assign(session, data);
    return { count: 1 };
  };
  return {
    studySession: { findFirst: async () => ({ ...session }), updateMany },
    $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback({
      studySession: { updateMany },
      attempt: { upsert: async (input: unknown) => { onAttempt(input); } },
      assessment: { create: async (input: unknown) => { onAssessment(input); } },
    }),
  } as never;
}

function blockInitialSessionReads(prisma: unknown, count: number, onBlocked: () => void, wait: Promise<void>): void {
  const studySession = (prisma as { studySession: { findFirst: () => Promise<unknown> } }).studySession;
  const findFirst = studySession.findFirst;
  let reads = 0;
  studySession.findFirst = async () => {
    if (++reads <= count) {
      if (reads === count) onBlocked();
      await wait;
    }
    return findFirst();
  };
}

describe('mock response lifecycle helpers', () => {
  it('excludes flagged Practice without changing Mock readiness', async () => {
    const candidates = completeCandidates();
    const practice = makeExercise('practice', 'LISTENING', 'collars and trousers', 'short-answer', '{"practiceOnly":true}');
    const prisma = { exercise: { findMany: async () => [...Object.values(candidates).flat(), practice] } } as never;
    const readiness = await getMockReadiness(prisma);
    expect(readiness.status).toBe('READY');
    expect(readiness.sections.find((section) => section.skill === 'LISTENING')?.available).toBe(40);
  });

  it('admits fully sourced IEOS-owned Mock prompts and keeps the form title visible', async () => {
    const candidates = completeCandidates();
    const writingTask1 = candidates.WRITING[0]!;
    const payload = JSON.parse(writingTask1.payloadJson) as Record<string, unknown>;
    payload.formTitle = 'IELTS Compass Academic Mock 1 (composite)';
    writingTask1.payloadJson = JSON.stringify(payload);
    const provenance = JSON.parse(writingTask1.provenanceJson) as Record<string, unknown>;
    Object.assign(provenance, {
      sourceId: 'user-authored:ielts-compass',
      sourceSha256: 'c'.repeat(64),
      sourcePath: 'content/derived/open-ielts-writing-3/writing-process-problem-solving.json',
      locator: 'Original library-facilities table;exercise=open-w3-03',
      rightsStatus: 'USER_OWNED',
      storagePolicy: 'FULL_TEXT_ALLOWED',
    });
    writingTask1.provenanceJson = JSON.stringify(provenance);
    const prisma = { exercise: { findMany: async () => Object.values(candidates).flat() } } as never;
    const readiness = await getMockReadiness(prisma);
    expect(readiness.status).toBe('READY');
    expect(readiness.title).toBe('IELTS Compass Academic Mock 1 (composite)');

    delete provenance.sourceSha256;
    writingTask1.provenanceJson = JSON.stringify(provenance);
    expect((await getMockReadiness(prisma)).status).toBe('DRAFT');
  });

  it('blocks invalid answer keys, incomplete stimulus mappings, and cross-form composition', async () => {
    const candidates = completeCandidates();
    candidates.LISTENING[0]!.answerKeyJson = '{"answer":[]}';
    const legacyPayload = JSON.parse(candidates.LISTENING[2]!.payloadJson) as Record<string, unknown>;
    delete legacyPayload.audioSourceId;
    delete legacyPayload.audioSha256;
    candidates.LISTENING[2]!.payloadJson = JSON.stringify(legacyPayload);
    const legacyProvenance = JSON.parse(candidates.LISTENING[2]!.provenanceJson) as Record<string, unknown>;
    legacyProvenance.audioSha256 = 'b'.repeat(64);
    candidates.LISTENING[2]!.provenanceJson = JSON.stringify(legacyProvenance);
    const payload = JSON.parse(candidates.LISTENING[1]!.payloadJson) as Record<string, unknown>;
    delete payload.audioSha256;
    candidates.LISTENING[1]!.payloadJson = JSON.stringify(payload);
    let prisma = { exercise: { findMany: async () => Object.values(candidates).flat() } } as never;
    let readiness = await getMockReadiness(prisma);
    expect(readiness.status).toBe('DRAFT');
    expect(readiness.sections.find((section) => section.skill === 'LISTENING')?.available).toBe(38);

    const mixed = completeCandidates();
    mixed.READING = mixed.READING.map((item) => withMapping(item, 'form-b'));
    prisma = { exercise: { findMany: async () => Object.values(mixed).flat() } } as never;
    readiness = await getMockReadiness(prisma);
    expect(readiness.status).toBe('DRAFT');
    expect(() => buildForm(mixed)).toThrow('exact required section composition');
  });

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
      LISTENING: Array.from({ length: 41 }, (_, index) => withMapping(makeExercise(`l${index}`, 'LISTENING', 'yes', 'MOCK_LISTENING', JSON.stringify({ audioRef: `audio-${index}.mp3`, options: [`choice-${index}`] }), '{}', index === 40 ? 7 : 5), formId)),
      READING: Array.from({ length: 40 }, (_, index) => withMapping(makeExercise(`r${index}`, 'READING', 'yes', 'MOCK_READING', JSON.stringify({ passageRef: `passage-${index}.pdf`, options: [`choice-${index}`] }), '{}', 7), formId)),
      WRITING: [withMapping(makeExercise('w1', 'WRITING', undefined, 'TASK_1'), formId), withMapping(makeExercise('w2', 'WRITING', undefined, 'TASK_2'), formId)],
      SPEAKING: [withMapping(makeExercise('s1', 'SPEAKING', undefined, 'PART_1'), formId), withMapping(makeExercise('s2', 'SPEAKING', undefined, 'PART_2'), formId), withMapping(makeExercise('s3', 'SPEAKING', undefined, 'PART_3'), formId)],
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

  it('keeps a validated session snapshot when live prompt, key, options, and media change', async () => {
    const originalCandidates = completeCandidates();
    for (const exercise of originalCandidates.LISTENING) {
      exercise.payloadJson = JSON.stringify({ ...JSON.parse(exercise.payloadJson) as Record<string, unknown>, options: [`original-${exercise.id}-A`, `original-${exercise.id}-B`] });
    }
    const changedCandidates = structuredClone(originalCandidates);
    for (const exercise of changedCandidates.LISTENING) {
      exercise.title = `Changed ${exercise.id}`;
      exercise.promptMarkdown = `Changed prompt ${exercise.id}`;
      exercise.answerKeyJson = JSON.stringify({ answer: `changed-key-${exercise.id}` });
      exercise.payloadJson = JSON.stringify({ ...JSON.parse(exercise.payloadJson) as Record<string, unknown>, options: [`changed-${exercise.id}`], audioRef: changedAudioRef, audioSha256: changedAudioSha256, audioSourceId: 'src-changed-audio' });
    }

    let currentCandidates = originalCandidates;
    let nextId = 0;
    const sessions = new Map<string, { id: string; status: string; startedAt: Date | null; completedAt?: Date; summary?: string; metadataJson: string }>();
    const updateMany = async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const session = sessions.get(String(where.id));
      if (!session || where.status !== undefined && session.status !== where.status || where.metadataJson !== undefined && session.metadataJson !== where.metadataJson) return { count: 0 };
      Object.assign(session, data);
      return { count: 1 };
    };
    const prisma = {
      exercise: { findMany: async () => Object.values(currentCandidates).flat() },
      studySession: {
        create: async ({ data }: { data: { status: string; startedAt: Date | null; metadataJson: string } }) => {
          const session = { id: `mock-session-${nextId++}`, status: data.status, startedAt: data.startedAt, metadataJson: data.metadataJson };
          sessions.set(session.id, session);
          return session;
        },
        findFirst: async ({ where }: { where: { id: string } }) => sessions.get(where.id) ?? null,
        updateMany,
      },
      $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback({
        studySession: { updateMany },
        attempt: { upsert: async () => undefined },
      }),
    } as never;

    const started = await startMockSession(prisma);
    const question = started.questions.LISTENING[0]!;
    const originalExercise = originalCandidates.LISTENING.find((exercise) => exercise.id === question.id)!;
    const storedExercise = (JSON.parse(sessions.get(started.id)!.metadataJson) as { exerciseSnapshots: Record<MockSkill, Array<MockExercise & { optionOrder: string[]; media: Array<{ kind: string; ref: string; sha256: string | null }> }>> }).exerciseSnapshots.LISTENING.find((exercise) => exercise.id === question.id)!;
    expect(question.options).toEqual([`original-${question.id}-A`, `original-${question.id}-B`]);
    expect(storedExercise).toMatchObject({
      id: question.id,
      skill: 'LISTENING',
      exerciseType: originalExercise.exerciseType,
      title: originalExercise.title,
      promptMarkdown: originalExercise.promptMarkdown,
      payloadJson: originalExercise.payloadJson,
      answerKeyJson: originalExercise.answerKeyJson,
      provenanceJson: originalExercise.provenanceJson,
      optionOrder: [`original-${question.id}-A`, `original-${question.id}-B`],
    });
    expect(storedExercise.media).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'AUDIO', ref: audioRef, sha256: audioSha256 })]));
    expect(JSON.stringify(started)).not.toContain('answerKeyJson');

    currentCandidates = changedCandidates;
    const reloaded = await getMockSession(prisma, started.id);
    expect(reloaded.questions.LISTENING[0]).toMatchObject({ title: originalExercise.title, promptMarkdown: originalExercise.promptMarkdown, options: [`original-${question.id}-A`, `original-${question.id}-B`] });
    expect(reloaded.questions.LISTENING[0]?.stimuli).toEqual(started.questions.LISTENING[0]?.stimuli);
    expect(JSON.stringify(reloaded)).not.toContain('answerKeyJson');

    const submitted = await submitMockSession(prisma, started.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: question.id, answer: 'yes' }] }), started.revision);
    expect(submitted.result?.sections.LISTENING).toMatchObject({ correct: 1, incorrect: 0 });
    const next = await startMockSession(prisma);
    const nextQuestion = await getMockSession(prisma, next.id);
    expect(nextQuestion.questions.LISTENING[0]?.promptMarkdown).toContain('Changed prompt');
    expect(nextQuestion.questions.LISTENING[0]?.options[0]).toContain('changed-');
    expect(nextQuestion.questions.LISTENING[0]?.stimuli[0]?.ref).toBe(changedAudioRef);
  });

  it('rejects missing or hash-changed snapshot media without replacing saved responses', async () => {
    const exercises = [
      withMapping(makeExercise('l1', 'LISTENING', 'yes')),
      withMapping(makeExercise('r1', 'READING', 'true')),
      withMapping(makeExercise('w1', 'WRITING', undefined, 'TASK_1')),
      withMapping(makeExercise('s1', 'SPEAKING', undefined, 'PART_1')),
    ];
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const prisma = sessionPrisma(session, exercises);
    const saved = await saveMockResponses(prisma, session.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'saved answer' }] }), 0);
    const persisted = JSON.parse(session.metadataJson).response;

    await writeFile(path.join(mediaRoot, audioRef), Buffer.alloc(audioBytes.length, 120));
    await expect(getMockSession(prisma, session.id)).rejects.toMatchObject({ status: 409, code: 'MOCK_MEDIA_CHANGED' });
    expect(JSON.parse(session.metadataJson).response).toEqual(persisted);

    await rm(path.join(mediaRoot, audioRef));
    await expect(saveMockResponses(prisma, session.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'overwrite' }] }), saved.revision)).rejects.toMatchObject({ status: 409, code: 'MOCK_MEDIA_UNAVAILABLE' });
    expect(JSON.parse(session.metadataJson).response).toEqual(persisted);
  });

  it('returns a stable unavailable error for legacy sessions without content snapshots and preserves responses', async () => {
    const response = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'saved answer' }] });
    const session = mockSession('2099-01-01T00:00:00.000Z', response);
    let liveReads = 0;
    const prisma = {
      studySession: { findFirst: async () => session },
      exercise: { findMany: async () => { liveReads += 1; return [makeExercise('l1', 'LISTENING', 'yes')]; } },
    } as never;

    await expect(getMockSession(prisma, session.id)).rejects.toMatchObject({ status: 409, code: 'MOCK_CONTENT_UNAVAILABLE' });
    await expect(saveMockResponses(prisma, session.id, mockResponseSchema.parse({}), 0)).rejects.toMatchObject({ status: 409, code: 'MOCK_CONTENT_UNAVAILABLE' });
    expect(liveReads).toBe(0);
    expect(JSON.parse(session.metadataJson).response).toEqual(response);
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

    expect(result.sections.LISTENING).toEqual({ status: 'SCORED', total: 3, answered: 2, unanswered: 1, invalid: 0, correct: 1, incorrect: 1, incorrectExerciseIds: ['l2'] });
    expect(result.sections.READING).toEqual({ status: 'SCORED', total: 3, answered: 2, unanswered: 0, invalid: 1, correct: 2, incorrect: 0, incorrectExerciseIds: [] });
    expect(result.sections.WRITING).toEqual({ status: 'UNGRADED', total: 2, answered: 1, unanswered: 1, invalid: 0, correct: null, incorrect: null });
    expect(result.sections.SPEAKING).toEqual({ status: 'UNGRADED', total: 3, answered: 2, unanswered: 1, invalid: 0, correct: null, incorrect: null });
    expect(result.totals).toEqual({ total: 11, answered: 7, unanswered: 3, invalid: 1, scoredTotal: 6, correct: 3, incorrect: 1 });
    expect(mockResultSchema.parse(result)).toEqual(result);
  });

  it('includes assessed Writing band and tutorFeedback in buildMockResult when provided', () => {
    const exercises = {
      LISTENING: [makeExercise('l1', 'LISTENING', 'A')],
      READING: [makeExercise('r1', 'READING', 'B')],
      WRITING: [makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('w2', 'WRITING', undefined, 'TASK_2')],
      SPEAKING: [makeExercise('s1', 'SPEAKING', undefined, 'PART_1')],
    };
    const response = mockResponseSchema.parse({
      LISTENING: [{ exerciseId: 'l1', answer: 'A' }],
      READING: [{ exerciseId: 'r1', answer: 'C' }],
      WRITING: [{ exerciseId: 'w2', answer: 'Public investment in transit reduces congestion and urban pollution significantly.' }],
      SPEAKING: [],
    });
    const writingAssessment = {
      overallBand: 6.5,
      taskResponse: 6.5,
      coherenceCohesion: 6.5,
      lexicalResource: 6.5,
      grammaticalRangeAccuracy: 6.5,
      confidence: 0.7,
      strengths: ['Clear thesis'],
      priorityProblems: ['Add concrete examples'],
      evidence: [],
      recommendedFocus: ['Expand body paragraphs'],
    };
    const result = buildMockResult(
      exercises,
      response,
      new Date('2026-09-14T00:00:00.000Z'),
      undefined,
      writingAssessment,
      '### Writing\nWriting estimate: Band 6.5',
    );
    expect(result.sections.WRITING).toMatchObject({ status: 'ASSESSED', writingAssessment });
    expect(result.tutorFeedback).toContain('Band 6.5');
    expect(mockResultSchema.parse(result)).toEqual(result);
  });

  it('scores optional parenthesized fragments and preserves slash alternatives', () => {
    const exercises = {
      LISTENING: [
        makeExercise('l1', 'LISTENING', '(£)115'),
        makeExercise('l2', 'LISTENING', 'a/one hundred (and) fifteen'),
        makeExercise('l3', 'LISTENING', 'a/one hundred (and) fifteen'),
        makeExercise('l4', 'LISTENING', 'attitude/attitudes'),
      ],
      READING: [],
      WRITING: [],
      SPEAKING: [],
    };
    const sourceKeys = exercises.LISTENING.map((exercise) => exercise.answerKeyJson);
    const response = mockResponseSchema.parse({
      LISTENING: [
        { exerciseId: 'l1', answer: '115' },
        { exerciseId: 'l2', answer: 'a hundred fifteen' },
        { exerciseId: 'l3', answer: 'one hundred and fifteen' },
        { exerciseId: 'l4', answer: 'attitudes' },
      ],
    });

    const result = buildMockResult(exercises, response);

    expect(result.sections.LISTENING).toMatchObject({ answered: 4, correct: 4, incorrect: 0 });
    expect(exercises.LISTENING.map((exercise) => exercise.answerKeyJson)).toEqual(sourceKeys);
  });

  it('removes unsupported Speaking bands from new and historical transcript results', async () => {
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

    expect(result.sections.SPEAKING).toMatchObject({ status: 'ASSESSED', answered: 1, assessment: { ...assessment, overallBand: null, fluencyCoherence: null, pronunciation: null } });
    const session = mockSession('2099-01-01T00:00:00.000Z', response);
    session.status = 'COMPLETED';
    const legacy = { ...result, sections: { ...result.sections, SPEAKING: { ...result.sections.SPEAKING, assessment } } };
    session.metadataJson = JSON.stringify({ ...JSON.parse(session.metadataJson), result: legacy });
    const storedExercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), ...exercises.SPEAKING];
    const snapshot = await getMockSession(sessionPrisma(session, storedExercises), session.id);
    expect(snapshot.result?.sections.SPEAKING).toMatchObject({ assessment: { overallBand: null, fluencyCoherence: null, pronunciation: null } });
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
        exerciseSnapshots: exercisesBySkill(exercises), response: mockResponseSchema.parse({}), lastSavedAt: null,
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

    const snapshot = await submitMockSession(prisma, 'mock-session', response, 0);
    const persisted = JSON.parse(session.metadataJson) as { result: unknown };

    expect(snapshot.status).toBe('SUBMITTED');
    expect(snapshot.result?.sections.LISTENING.correct).toBe(1);
    expect(snapshot.result?.sections.READING.unanswered).toBe(1);
    expect(mockResultSchema.parse(persisted.result)).toEqual(snapshot.result);
    expect(mockSessionSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    const duplicate = await submitMockSession(prisma, 'mock-session', response, snapshot.revision);
    expect(duplicate).toEqual(snapshot);
    expect(updateCount).toBe(1);
  });

  it('rejects a stale full autosave after a newer save without replacing saved answers', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const prisma = sessionPrisma(session, exercises);
    const oldSnapshot = await getMockSession(prisma, session.id);
    const saved = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'newer tab answer' }] });

    const current = await saveMockResponses(prisma, session.id, saved, oldSnapshot.revision);

    expect(oldSnapshot.revision).toBe(0);
    expect(current.revision).toBe(1);
    await expect(saveMockResponses(prisma, session.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'stale tab answer' }] }), oldSnapshot.revision))
      .rejects.toMatchObject({ status: 409, code: 'MOCK_STALE_REVISION' });
    expect(JSON.parse(session.metadataJson).response).toEqual(saved);
  });

  it('rejects stale submission after a newer autosave', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const prisma = sessionPrisma(session, exercises);
    const oldSnapshot = await getMockSession(prisma, session.id);
    const saved = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'newer tab answer' }] });

    await saveMockResponses(prisma, session.id, saved, oldSnapshot.revision);

    await expect(submitMockSession(prisma, session.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'stale tab answer' }] }), oldSnapshot.revision))
      .rejects.toMatchObject({ status: 409, code: 'MOCK_STALE_REVISION' });
    expect(session.status).toBe('ACTIVE');
    expect(JSON.parse(session.metadataJson).response).toEqual(saved);
  });

  it('scores only persisted answers at expiry and rejects late autosaves', async () => {
    const response = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'yes' }] });
    const session = mockSession('2000-01-01T00:00:00.000Z', response);
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    let attempts = 0;
    const prisma = sessionPrisma(session, exercises, () => { attempts += 1; });

    const expired = await getMockSession(prisma, session.id);

    expect(expired.status).toBe('EXPIRED');
    expect(expired.result?.sections.LISTENING).toMatchObject({ correct: 1, answered: 1 });
    expect(JSON.parse(session.metadataJson).response).toEqual(response);
    expect(attempts).toBe(1);
    await expect(saveMockResponses(prisma, session.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'no' }] }), 0)).rejects.toMatchObject({ code: 'MOCK_EXPIRED' });
    expect(expired.revision).toBe(1);
    expect(JSON.parse(session.metadataJson).response).toEqual(response);
  });

  it('backfills results for expired sessions finalized before scoring was added', async () => {
    const response = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'yes' }] });
    const session = mockSession('2000-01-01T00:00:00.000Z', response);
    session.status = 'ABANDONED';
    session.metadataJson = JSON.stringify({ ...JSON.parse(session.metadataJson), expiredAt: '2000-01-01T00:00:00.000Z' });
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const prisma = sessionPrisma(session, exercises);

    const expired = await getMockSession(prisma, session.id);

    expect(expired.status).toBe('EXPIRED');
    expect(expired.result?.sections.LISTENING.correct).toBe(1);
  });

  it('rejects a racing stale autosave after one full snapshot commits', async () => {
    const initial = mockResponseSchema.parse({
      LISTENING: [{ exerciseId: 'l1', answer: 'before-listening' }],
      READING: [{ exerciseId: 'r1', answer: 'before-reading' }],
    });
    const session = mockSession('2099-01-01T00:00:00.000Z', initial);
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    let releaseReads!: () => void;
    let readsReady!: () => void;
    const bothReads = new Promise<void>((resolve) => { releaseReads = resolve; });
    const firstTwoReads = new Promise<void>((resolve) => { readsReady = resolve; });
    const prisma = sessionPrisma(session, exercises);
    blockInitialSessionReads(prisma, 2, readsReady, bothReads);
    const first = saveMockResponses(prisma, session.id, mockResponseSchema.parse({
      LISTENING: [{ exerciseId: 'l1', answer: 'listening-saved' }],
      READING: [{ exerciseId: 'r1', answer: 'before-reading' }],
    }), 0);
    const second = saveMockResponses(prisma, session.id, mockResponseSchema.parse({
      LISTENING: [{ exerciseId: 'l1', answer: 'before-listening' }],
      READING: [{ exerciseId: 'r1', answer: 'reading-saved' }],
    }), 0);
    await firstTwoReads;
    releaseReads();

    const results = await Promise.allSettled([first, second]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({ reason: { status: 409, code: 'MOCK_STALE_REVISION' } });
    expect([['listening-saved', 'before-reading'], ['before-listening', 'reading-saved']]).toContainEqual([
      JSON.parse(session.metadataJson).response.LISTENING[0].answer,
      JSON.parse(session.metadataJson).response.READING[0].answer,
    ]);
  });

  it('returns 409 when concurrent full snapshots change the same exercise', async () => {
    const initial = mockResponseSchema.parse({
      LISTENING: [{ exerciseId: 'l1', answer: 'before' }],
      READING: [{ exerciseId: 'r1', answer: 'untouched' }],
    });
    const session = mockSession('2099-01-01T00:00:00.000Z', initial);
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    let releaseReads!: () => void;
    let readsReady!: () => void;
    const bothReads = new Promise<void>((resolve) => { releaseReads = resolve; });
    const firstTwoReads = new Promise<void>((resolve) => { readsReady = resolve; });
    const prisma = sessionPrisma(session, exercises);
    blockInitialSessionReads(prisma, 2, readsReady, bothReads);
    const first = saveMockResponses(prisma, session.id, mockResponseSchema.parse({
      LISTENING: [{ exerciseId: 'l1', answer: 'first' }],
      READING: [{ exerciseId: 'r1', answer: 'untouched' }],
    }), 0);
    const second = saveMockResponses(prisma, session.id, mockResponseSchema.parse({
      LISTENING: [{ exerciseId: 'l1', answer: 'second' }],
      READING: [{ exerciseId: 'r1', answer: 'untouched' }],
    }), 0);
    await firstTwoReads;
    releaseReads();

    const results = await Promise.allSettled([first, second]);
    const saved = JSON.parse(session.metadataJson).response;

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { status: 409, code: 'MOCK_STALE_REVISION', message: expect.stringContaining('reload') },
    });
    expect(['first', 'second']).toContain(saved.LISTENING[0].answer);
    expect(saved.READING).toEqual([{ exerciseId: 'r1', answer: 'untouched' }]);
  });

  it('accepts ordered autosaves that update the same exercise', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const prisma = sessionPrisma(session, exercises);

    const first = await saveMockResponses(prisma, session.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'first' }] }), 0);
    await saveMockResponses(prisma, session.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'second' }] }), first.revision);

    expect(JSON.parse(session.metadataJson).response.LISTENING).toEqual([{ exerciseId: 'l1', answer: 'second' }]);
  });

  it('lets expiry win when submission crosses its deadline', async () => {
    vi.useFakeTimers();
    try {
      const startedAt = new Date('2099-01-01T00:00:00.000Z');
      const deadline = new Date(startedAt.getTime() + 1000);
      vi.setSystemTime(startedAt);
      const persisted = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'yes' }] });
      const session = mockSession(deadline.toISOString(), persisted);
      const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
      let releaseFirstRead!: () => void;
      let notifyFirstRead!: () => void;
      const firstRead = new Promise<void>((resolve) => { releaseFirstRead = resolve; });
      const firstReadStarted = new Promise<void>((resolve) => { notifyFirstRead = resolve; });
      const prisma = sessionPrisma(session, exercises);
      blockInitialSessionReads(prisma, 1, notifyFirstRead, firstRead);
      const submission = submitMockSession(prisma, session.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'no' }] }), 0);
      await firstReadStarted;
      vi.setSystemTime(deadline);

      const expired = await getMockSession(prisma, session.id);
      releaseFirstRead();

      expect(expired.status).toBe('EXPIRED');
      await expect(submission).rejects.toMatchObject({ code: 'MOCK_EXPIRED' });
      expect(JSON.parse(session.metadataJson).response).toEqual(persisted);
      expect(JSON.parse(session.metadataJson).result.sections.LISTENING.correct).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a submission committed before the deadline when expiry polling follows', async () => {
    vi.useFakeTimers();
    try {
      const startedAt = new Date('2099-01-01T00:00:00.000Z');
      const deadline = new Date(startedAt.getTime() + 1000);
      vi.setSystemTime(startedAt);
      const session = mockSession(deadline.toISOString(), mockResponseSchema.parse({}));
      const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
      const prisma = sessionPrisma(session, exercises);

      const submitted = await submitMockSession(prisma, session.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'yes' }] }), 0);
      vi.setSystemTime(deadline);
      const afterExpiryPoll = await getMockSession(prisma, session.id);

      expect(submitted.status).toBe('SUBMITTED');
      expect(afterExpiryPoll).toEqual(submitted);
      expect(session.status).toBe('COMPLETED');
    } finally {
      vi.useRealTimers();
    }
  });

  it('commits objective answers before Speaking assessment and keeps them when provider resolves after expiry', async () => {
    vi.useFakeTimers();
    const start = new Date('2099-01-01T00:00:00.000Z');
    const deadline = new Date(start.getTime() + 1000);
    vi.setSystemTime(start);
    const session = mockSession(deadline.toISOString(), mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const response = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'yes' }], SPEAKING: [{ exerciseId: 's1', transcript: 'I enjoy reading.' }] });
    let resolveAssessment!: (value: Awaited<ReturnType<typeof assessmentService.assessSpeakingTranscript>>) => void;
    let startAssessment!: () => void;
    const deferred = new Promise<Awaited<ReturnType<typeof assessmentService.assessSpeakingTranscript>>>((resolve) => { resolveAssessment = resolve; });
    const assessmentStarted = new Promise<void>((resolve) => { startAssessment = resolve; });
    let attempts = 0;
    let assessments = 0;
    const prisma = sessionPrisma(session, exercises, () => { attempts += 1; }, () => { assessments += 1; });
    const provider = vi.spyOn(assessmentService, 'assessSpeakingTranscript').mockImplementation(() => {
      startAssessment();
      return deferred;
    });

    try {
      const pending = submitMockSession(prisma, session.id, response, 0);
      await assessmentStarted;
      expect(session.status).toBe('COMPLETED');
      expect(JSON.parse(session.metadataJson).response).toEqual(response);
      expect(JSON.parse(session.metadataJson).result.sections.LISTENING).toMatchObject({ status: 'SCORED', correct: 1 });
      expect(JSON.parse(session.metadataJson).result.sections.SPEAKING.status).toBe('UNGRADED');
      expect(JSON.parse(session.metadataJson).result.submittedAt).toBe(start.toISOString());
      expect(attempts).toBe(2);
      await expect(saveMockResponses(prisma, session.id, mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'older autosave' }] }), 0))
        .rejects.toMatchObject({ status: 409, code: 'MOCK_STALE_REVISION' });
      expect(JSON.parse(session.metadataJson).response).toEqual(response);

      vi.setSystemTime(deadline);
      const retry = await submitMockSession(prisma, session.id, response, 0);
      expect(retry.status).toBe('SUBMITTED');
      expect(retry.response).toEqual(response);
      expect(attempts).toBe(2);
      expect(provider).toHaveBeenCalledTimes(1);

      resolveAssessment({
        assessment: speakingAssessmentSchema.parse({ overallBand: null, fluencyCoherence: null, lexicalResource: 6, grammaticalRangeAccuracy: 6, pronunciation: null, confidence: 0.8, strengths: [], priorityProblems: [], evidence: [], recommendedFocus: [] }),
        provider: { type: 'MOCK', model: 'deferred-test', promptVersion: 'test' },
      } as Awaited<ReturnType<typeof assessmentService.assessSpeakingTranscript>>);
      const submitted = await pending;
      expect(submitted.response).toEqual(response);
      expect(submitted.result?.sections.LISTENING).toMatchObject({ status: 'SCORED', correct: 1 });
      expect(submitted.result?.sections.SPEAKING.status).toBe('ASSESSED');
      expect(assessments).toBe(1);
      expect(await submitMockSession(prisma, session.id, response, 0)).toEqual(submitted);
      expect(provider).toHaveBeenCalledTimes(1);
      expect(attempts).toBe(2);
    } finally {
      provider.mockRestore();
      vi.useRealTimers();
    }
  });

  it('keeps objective submission when Speaking provider rejects', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const response = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'yes' }], SPEAKING: [{ exerciseId: 's1', transcript: 'I enjoy reading.' }] });
    let attempts = 0;
    const prisma = sessionPrisma(session, exercises, () => { attempts += 1; });
    const provider = vi.spyOn(assessmentService, 'assessSpeakingTranscript').mockRejectedValue(new Error('provider unavailable'));

    try {
      const submitted = await submitMockSession(prisma, session.id, response, 0);
      expect(submitted.status).toBe('SUBMITTED');
      expect(submitted.response).toEqual(response);
      expect(submitted.result?.sections.LISTENING).toMatchObject({ status: 'SCORED', correct: 1 });
      expect(submitted.result?.sections.SPEAKING.status).toBe('UNGRADED');
      expect(session.status).toBe('COMPLETED');
      expect(attempts).toBe(2);
    } finally {
      provider.mockRestore();
    }
  });

  it('reassesses a rejected section without changing committed objective results or submittedAt', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const response = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'yes' }], SPEAKING: [{ exerciseId: 's1', transcript: 'I enjoy reading.' }] });
    const rows: Array<Record<string, unknown>> = [];
    const prisma = sessionPrisma(session, exercises, () => {}, (input) => rows.push(input as Record<string, unknown>));
    const provider = vi.spyOn(assessmentService, 'assessSpeakingTranscript')
      .mockRejectedValueOnce(new Error('provider unavailable'))
      .mockResolvedValueOnce({
        assessment: speakingAssessmentSchema.parse({ overallBand: null, fluencyCoherence: null, lexicalResource: 6, grammaticalRangeAccuracy: 6, pronunciation: null, confidence: 0.8, strengths: [], priorityProblems: [], evidence: [], recommendedFocus: [] }),
        provider: { type: 'MOCK', model: 'retry-test', promptVersion: 'test' },
        examinerEstimate: { status: 'UNGRADED', band: null, confidence: 0.8, evidence: [], provider: 'MOCK', model: 'retry-test', promptVersion: 'test' },
        tutorFeedback: { nextSteps: [], strengths: [] },
      });

    try {
      const submitted = await submitMockSession(prisma, session.id, response, 0);
      const objectiveResult = submitted.result?.sections.LISTENING;
      const objectiveTotals = submitted.result?.totals;
      const submittedAt = submitted.result?.submittedAt;
      expect(submitted.result?.sections.SPEAKING.status).toBe('UNGRADED');

      const assessed = await assessMockSession(prisma, session.id);
      expect(assessed.result?.sections.SPEAKING.status).toBe('ASSESSED');
      expect(assessed.result?.sections.LISTENING).toEqual(objectiveResult);
      expect(assessed.result?.totals).toEqual(objectiveTotals);
      expect(assessed.result?.submittedAt).toBe(submittedAt);
      expect(assessed.revision).toBe(submitted.revision);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ data: { draftNumber: 2, assessmentType: 'SPEAKING' } });

      expect(await assessMockSession(prisma, session.id)).toEqual(assessed);
      expect(provider).toHaveBeenCalledTimes(2);
      expect(rows).toHaveLength(1);
    } finally {
      provider.mockRestore();
    }
  });

  it('assesses only the missing section and preserves prior assessment feedback', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const response = mockResponseSchema.parse({
      WRITING: [{ exerciseId: 'w1', answer: 'A clear response about the task.' }],
      SPEAKING: [{ exerciseId: 's1', transcript: 'I enjoy reading.' }],
    });
    const writingAssessment = writingAssessmentSchema.parse({ overallBand: 6, taskResponse: 6, coherenceCohesion: 6, lexicalResource: 6, grammaticalRangeAccuracy: 6, confidence: 0.8, strengths: [], priorityProblems: [], evidence: [], recommendedFocus: [] });
    const speakingAssessment = speakingAssessmentSchema.parse({ overallBand: null, fluencyCoherence: null, lexicalResource: 5, grammaticalRangeAccuracy: 5, pronunciation: null, confidence: 0.7, strengths: [], priorityProblems: [], evidence: [], recommendedFocus: [] });
    const rows: Array<Record<string, unknown>> = [];
    const prisma = sessionPrisma(session, exercises, () => {}, (input) => rows.push(input as Record<string, unknown>));
    const writingProvider = vi.spyOn(assessmentService, 'assessMockWriting').mockResolvedValue({ assessment: writingAssessment, wordCount: 7, provider: { type: 'MOCK', model: 'writing-test', promptVersion: 'test' } });
    const speakingProvider = vi.spyOn(assessmentService, 'assessSpeakingTranscript')
      .mockRejectedValueOnce(new Error('provider unavailable'))
      .mockResolvedValueOnce({
        assessment: speakingAssessment,
        provider: { type: 'MOCK', model: 'speaking-test', promptVersion: 'test' },
        examinerEstimate: { status: 'UNGRADED', band: null, confidence: 0.7, evidence: [], provider: 'MOCK', model: 'speaking-test', promptVersion: 'test' },
        tutorFeedback: { nextSteps: [], strengths: [] },
      });

    try {
      const submitted = await submitMockSession(prisma, session.id, response, 0);
      const writingResult = submitted.result?.sections.WRITING;
      const priorFeedback = submitted.result?.tutorFeedback;
      expect(writingResult?.status).toBe('ASSESSED');
      expect(submitted.result?.sections.SPEAKING.status).toBe('UNGRADED');

      const assessed = await assessMockSession(prisma, session.id);
      expect(assessed.result?.sections.WRITING).toEqual(writingResult);
      expect(assessed.result?.sections.SPEAKING.status).toBe('ASSESSED');
      expect(assessed.result?.tutorFeedback).toContain(priorFeedback);
      expect(assessed.result?.tutorFeedback).toContain('### Speaking');
      expect(writingProvider).toHaveBeenCalledTimes(1);
      expect(speakingProvider).toHaveBeenCalledTimes(2);
      expect(rows.map((row) => (row.data as Record<string, unknown>).draftNumber)).toEqual([1, 2]);
    } finally {
      writingProvider.mockRestore();
      speakingProvider.mockRestore();
    }
  });

  it('rejects assessment for a session that is not submitted', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const prisma = sessionPrisma(session, [makeExercise('w1', 'WRITING', undefined, 'TASK_1')]);

    await expect(assessMockSession(prisma, session.id)).rejects.toMatchObject({ status: 409, code: 'MOCK_NOT_SUBMITTED' });
  });

  it('does not call a provider again while the initial assessment is in flight', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const response = mockResponseSchema.parse({ SPEAKING: [{ exerciseId: 's1', transcript: 'I enjoy reading.' }] });
    let resolveProvider!: (value: Awaited<ReturnType<typeof assessmentService.assessSpeakingTranscript>>) => void;
    let markStarted!: () => void;
    const pendingProvider = new Promise<Awaited<ReturnType<typeof assessmentService.assessSpeakingTranscript>>>((resolve) => { resolveProvider = resolve; });
    const providerStarted = new Promise<void>((resolve) => { markStarted = resolve; });
    const prisma = sessionPrisma(session, exercises);
    const provider = vi.spyOn(assessmentService, 'assessSpeakingTranscript').mockImplementation(() => { markStarted(); return pendingProvider; });

    try {
      const submission = submitMockSession(prisma, session.id, response, 0);
      await providerStarted;
      const concurrent = await assessMockSession(prisma, session.id);
      expect(concurrent.result?.sections.SPEAKING.status).toBe('UNGRADED');
      expect(provider).toHaveBeenCalledTimes(1);

      resolveProvider({
        assessment: speakingAssessmentSchema.parse({ overallBand: null, fluencyCoherence: null, lexicalResource: 6, grammaticalRangeAccuracy: 6, pronunciation: null, confidence: 0.8, strengths: [], priorityProblems: [], evidence: [], recommendedFocus: [] }),
        provider: { type: 'MOCK', model: 'deferred-test', promptVersion: 'test' },
      } as Awaited<ReturnType<typeof assessmentService.assessSpeakingTranscript>>);
      await expect(submission).resolves.toMatchObject({ result: { sections: { SPEAKING: { status: 'ASSESSED' } } } });
      expect(provider).toHaveBeenCalledTimes(1);
    } finally {
      provider.mockRestore();
    }
  });

  it('rejects a request first received after deadline without calling Speaking provider', async () => {
    vi.useFakeTimers();
    const deadline = new Date('2099-01-01T00:00:00.000Z');
    vi.setSystemTime(deadline);
    const session = mockSession(deadline.toISOString(), mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const response = mockResponseSchema.parse({ SPEAKING: [{ exerciseId: 's1', transcript: 'I enjoy reading.' }] });
    const prisma = sessionPrisma(session, exercises);
    const provider = vi.spyOn(assessmentService, 'assessSpeakingTranscript');

    try {
      await expect(submitMockSession(prisma, session.id, response, 0)).rejects.toMatchObject({ status: 409, code: 'MOCK_EXPIRED' });
      expect(provider).not.toHaveBeenCalled();
    } finally {
      provider.mockRestore();
      vi.useRealTimers();
    }
  });

  it('returns exact committed snapshot for same-response retry without duplicating attempts', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const response = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'yes' }] });
    let attempts = 0;
    const prisma = sessionPrisma(session, exercises, () => { attempts += 1; });

    const submitted = await submitMockSession(prisma, session.id, response, 0);
    const retry = await submitMockSession(prisma, session.id, response, 0);

    expect(retry).toEqual(submitted);
    expect(attempts).toBe(1);
  });

  it('rejects changed response after submission without replacing the committed response', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const committed = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'yes' }] });
    const changed = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'no' }] });
    let attempts = 0;
    const prisma = sessionPrisma(session, exercises, () => { attempts += 1; });

    await submitMockSession(prisma, session.id, committed, 0);
    await expect(submitMockSession(prisma, session.id, changed, 0)).rejects.toMatchObject({ status: 409, code: 'MOCK_STALE_REVISION' });

    expect(JSON.parse(session.metadataJson).response).toEqual(committed);
    expect(attempts).toBe(1);
  });

  it('persists objective correctness snapshot for submitted attempts', async () => {
    const session = mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({}));
    const exercises = [makeExercise('l1', 'LISTENING', 'yes'), makeExercise('r1', 'READING', 'true'), makeExercise('w1', 'WRITING', undefined, 'TASK_1'), makeExercise('s1', 'SPEAKING', undefined, 'PART_1')];
    const response = mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l1', answer: 'yes' }], READING: [{ exerciseId: 'r1', answer: 'no' }] });
    const writes: Array<{ create: { isCorrect: boolean | null }; update: { isCorrect: boolean | null } }> = [];
    const prisma = sessionPrisma(session, exercises, (input) => writes.push(input as typeof writes[number]));

    const submitted = await submitMockSession(prisma, session.id, response, 0);

    expect(submitted.result?.sections.LISTENING).toMatchObject({ correct: 1, incorrect: 0 });
    expect(submitted.result?.sections.READING).toMatchObject({ correct: 0, incorrect: 1 });
    expect(writes.map((write) => write.create.isCorrect)).toEqual([true, false]);
    expect(writes.map((write) => write.update.isCorrect)).toEqual([true, false]);
  });

  it('scores PAIR_IN_EITHER_ORDER questions deterministically without double-counting duplicates', () => {
    const pairKey = JSON.stringify({
      answer: null,
      answerMode: 'PAIR_IN_EITHER_ORDER',
      answerCandidates: ['B', 'D'],
      answerConstraint: { questions: ['L14', 'L15'], answers: ['B', 'D'] },
    });
    const exercises = {
      LISTENING: [
        { ...makeExercise('l14', 'LISTENING', null), answerKeyJson: pairKey },
        { ...makeExercise('l15', 'LISTENING', null), answerKeyJson: pairKey },
      ],
      READING: [],
      WRITING: [],
      SPEAKING: [],
    };

    const scoreFor = (a14: string, a15: string) =>
      buildMockResult(
        exercises,
        mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l14', answer: a14 }, { exerciseId: 'l15', answer: a15 }] }),
      ).sections.LISTENING;

    expect(scoreFor('B', 'D')).toMatchObject({ total: 2, answered: 2, unanswered: 0, invalid: 0, correct: 2, incorrect: 0 });
    expect(scoreFor('D', 'B')).toMatchObject({ total: 2, answered: 2, unanswered: 0, invalid: 0, correct: 2, incorrect: 0 });
    expect(scoreFor('B', 'B')).toMatchObject({ total: 2, answered: 2, unanswered: 0, invalid: 0, correct: 1, incorrect: 1 });
    expect(scoreFor('B', 'A')).toMatchObject({ total: 2, answered: 2, unanswered: 0, invalid: 0, correct: 1, incorrect: 1 });
    expect(scoreFor('A', 'D')).toMatchObject({ total: 2, answered: 2, unanswered: 0, invalid: 0, correct: 1, incorrect: 1 });
    expect(scoreFor('', 'D')).toMatchObject({ total: 2, answered: 1, unanswered: 1, invalid: 0, correct: 1, incorrect: 0 });

    const incomplete = buildMockResult(
      { ...exercises, LISTENING: [exercises.LISTENING[0]!] },
      mockResponseSchema.parse({ LISTENING: [{ exerciseId: 'l14', answer: 'B' }] }),
    ).sections.LISTENING;
    expect(incomplete).toMatchObject({ total: 1, answered: 0, unanswered: 0, invalid: 1, correct: 0, incorrect: 0 });
  });

  it('persists attempt correctness for PAIR_IN_EITHER_ORDER submissions', async () => {
    const pairKey = JSON.stringify({
      kind: 'PAIR_IN_EITHER_ORDER',
      answers: ['B', 'D'],
      pairId: 'L14-15',
    });
    const session = {
      ...mockSession('2099-01-01T00:00:00.000Z', mockResponseSchema.parse({})),
      metadataJson: JSON.stringify({
        kind: 'mock', version: 'mock-v1', options: {}, durationSeconds: 100,
        startedAt: '2099-01-01T00:00:00.000Z', expiresAt: '2099-01-01T00:00:00.000Z',
        questionIds: { LISTENING: ['l14', 'l15'], READING: ['r1'], WRITING: ['w1'], SPEAKING: ['s1'] },
        response: mockResponseSchema.parse({}), lastSavedAt: null,
      }),
    };
    const exercises = [
      { ...makeExercise('l14', 'LISTENING', null), answerKeyJson: pairKey },
      { ...makeExercise('l15', 'LISTENING', null), answerKeyJson: pairKey },
      makeExercise('r1', 'READING', 'true'),
      makeExercise('w1', 'WRITING', undefined, 'TASK_1'),
      makeExercise('s1', 'SPEAKING', undefined, 'PART_1'),
    ];
    const response = mockResponseSchema.parse({
      LISTENING: [{ exerciseId: 'l14', answer: 'B' }, { exerciseId: 'l15', answer: 'B' }],
    });
    const writes: Array<{ create: { isCorrect: boolean | null } }> = [];
    const prisma = sessionPrisma(session, exercises, (input) => writes.push(input as typeof writes[number]));

    const submitted = await submitMockSession(prisma, session.id, response, 0);

    expect(submitted.result?.sections.LISTENING).toMatchObject({ total: 2, answered: 2, correct: 1, incorrect: 1 });
    expect(writes.map((write) => write.create.isCorrect)).toEqual([true, false]);
  });
});
