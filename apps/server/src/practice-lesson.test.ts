import { describe, expect, it, vi } from 'vitest';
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
    expect(searchTutorContext).not.toHaveBeenCalled();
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
