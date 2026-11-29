import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { getPracticeExerciseLesson } from './repositories';

const searchTutorContext = vi.hoisted(() => vi.fn());
vi.mock('./retrieval-service', () => ({ searchTutorContext }));

describe('practice lesson fallback', () => {
  it('returns linked lesson before searching sources', async () => {
    const prisma = {
      exercise: { findFirst: vi.fn().mockResolvedValue({ lesson: { title: 'Grammar', bodyMarkdown: 'Use present perfect.', objectivesJson: '["Tense"]' } }) },
    };
    const lesson = await getPracticeExerciseLesson(prisma as never, 'GRAMMAR', 'exercise-1');
    expect(lesson).toMatchObject({ title: 'Grammar', objectives: ['Tense'] });
    expect(prisma.exercise.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        exerciseType: { notIn: ['MOCK_LISTENING', 'MOCK_READING'] },
        NOT: { payloadJson: { contains: 'ieos-composite-' } },
      }),
    }));
    expect(searchTutorContext).not.toHaveBeenCalled();
  });

  it('does not reveal a Mock-only exercise lesson', async () => {
    const prisma = {
      exercise: {
        findFirst: vi.fn().mockResolvedValue({
          title: 'Mock Task 1',
          promptMarkdown: 'Mock prompt.',
          payloadJson: '{"formId":"cambridge-12-test-8","sourceFormId":"cambridge-12-test-8"}',
          tagsJson: '["mock","TASK_1"]',
          provenanceJson: '{"formId":"cambridge-12-test-8"}',
          lesson: { title: 'Mock lesson', bodyMarkdown: 'Private test content.', objectivesJson: '[]' },
        }),
      },
    };

    await expect(getPracticeExerciseLesson(prisma as never, 'WRITING', 'mock-exercise')).rejects.toThrow('Practice exercise not found');
    expect(searchTutorContext).not.toHaveBeenCalled();
  });

  it('rejects direct Practice POST of Mock3 ID before creating a session or Attempt', async () => {
    const tx = { studySession: { create: vi.fn() }, attempt: { create: vi.fn() } };
    const prisma = {
      learnerProfile: { upsert: vi.fn().mockResolvedValue({ id: 'local-learner', targetListeningBand: 6.5, targetReadingBand: 6.5, targetWritingBand: 6.5, targetSpeakingBand: 6.5 }) },
      skillState: { upsert: vi.fn().mockResolvedValue({}) },
      modelProfile: { upsert: vi.fn().mockResolvedValue({}) },
      exercise: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'mock3-writing-task2',
          title: 'Mock Task 2',
          skill: 'WRITING',
          exerciseType: 'TASK_2',
          promptMarkdown: 'Mock essay.',
          payloadJson: '{"formId":"cambridge-12-test-8","sourceFormId":"cambridge-12-test-8"}',
          answerKeyJson: '{}',
          tagsJson: '["mock","TASK_2"]',
          provenanceJson: '{"formId":"cambridge-12-test-8"}',
        }),
      },
      $transaction: vi.fn(async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)),
    };

    const response = await request(createApp(prisma as never))
      .post('/api/v1/practice/skills/WRITING/exercises/mock3-writing-task2/attempts')
      .send({ answer: 'My essay.' });

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.studySession.create).not.toHaveBeenCalled();
    expect(tx.attempt.create).not.toHaveBeenCalled();
  });

  it('builds reference-only lesson from verified local citations', async () => {
    searchTutorContext.mockResolvedValueOnce([{ sourceTitle: 'Local IELTS guide', sourcePath: 'guide.pdf', locator: 'p. 4', quote: 'Use a clear topic sentence.' }]);
    const prisma = {
      exercise: { findFirst: vi.fn().mockResolvedValue({ title: 'Task', promptMarkdown: 'Write a paragraph.', lesson: null }) },
    };
    const lesson = await getPracticeExerciseLesson(prisma as never, 'WRITING', 'exercise-2');
    expect(lesson).toMatchObject({ referenceOnly: true, sourceTitle: 'Local IELTS guide', locator: 'p. 4' });
    expect(lesson?.bodyMarkdown).toContain('Use a clear topic sentence.');
  });
});
