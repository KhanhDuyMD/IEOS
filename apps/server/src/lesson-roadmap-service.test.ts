import { describe, expect, it } from 'vitest';
import { classifyLessonMetadata, getAnyLesson, getRoadmapLesson, listLibraryLessons, listRoadmapLessons, roadmapMetadata, saveLessonProgress } from './lesson-roadmap-service';

const roadmap = { courseId: 'ielts-5-to-7', stage: 1, order: 2, fromBand: 5, toBand: 5.5, minutes: 45, prerequisites: [], checkpoint: 'Giải thích bốn lựa chọn trong văn bản mới trước khi chuyển chặng.' };
const lesson = { id: 'roadmap-s1-reading', title: 'Đọc ý chính', skill: 'READING', lessonType: 'ROADMAP', objectivesJson: '["Tìm ý chính"]', provenanceJson: JSON.stringify({ roadmap }), bodyMarkdown: '## Kiến thức\nBài giảng.' };

describe('Lesson roadmap', () => {
  it('rejects invalid stages and non-increasing band targets', () => {
    expect(roadmapMetadata(lesson.provenanceJson)?.stage).toBe(1);
    expect(roadmapMetadata(JSON.stringify({ roadmap: { ...roadmap, toBand: 5 } }))).toBeNull();
    expect(roadmapMetadata(JSON.stringify({ roadmap: { ...roadmap, stage: 4 } }))).toBeNull();
  });
  it('lists only valid roadmap lessons and uses explicit completion records', async () => {
    const prisma = { lesson: { findMany: async () => [{ ...lesson, _count: { exercises: 5 } }, { ...lesson, id: 'invalid', provenanceJson: '{}' }] }, studySession: { findMany: async () => [{ status: 'COMPLETED', metadataJson: JSON.stringify({ kind: 'lesson-roadmap', lessonId: lesson.id }) }] } } as never;
    const result = await listRoadmapLessons(prisma);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: lesson.id, status: 'COMPLETED', exerciseCount: 5 });
  });
  it('returns questions without answer keys and reuses one progress session', async () => {
    const writes: Array<{ where: { id: string }; update: { status?: string; completedAt?: Date | null }; create: { status: string } }> = [];
    let sessionStatus: string | undefined;
    const prisma = { lesson: { findFirst: async () => ({ ...lesson, exercises: [{ id: 'q1', exerciseType: 'mcq', promptMarkdown: 'Main idea?', payloadJson: '{"options":["A","B"]}', answerKeyJson: '{"answer":"A"}' }], citations: [] }) }, studySession: { findMany: async () => [], upsert: async (input: typeof writes[number]) => { writes.push(input); sessionStatus = input.update.status ?? sessionStatus ?? input.create.status; return { status: sessionStatus }; } } } as never;
    const detail = await getRoadmapLesson(prisma, lesson.id);
    expect(detail.exercises[0]).toEqual({ id: 'q1', type: 'mcq', prompt: 'Main idea?', options: ['A', 'B'] });
    await saveLessonProgress(prisma, lesson.id, 'COMPLETED');
    const lateStart = await saveLessonProgress(prisma, lesson.id, 'IN_PROGRESS');
    expect(writes[0]!.where.id).toBe(writes[1]!.where.id);
    expect(writes[0]!.update.status).toBe('COMPLETED');
    expect(writes[1]!.update).toEqual({});
    expect(lateStart.status).toBe('COMPLETED');
  });

  it('classifies bandTier and questionTypes deterministically across sources', () => {
    expect(classifyLessonMetadata({
      id: 'basic-reading-unit03-tfng-ynng',
      title: 'Reading Strategy: True/False/Not Given and Yes/No/Not Given',
      skill: 'READING',
      sourceTitle: 'READING 5.0-6.5+ -Basic IELTS.pdf',
      objectives: ['Separate TRUE/YES from FALSE/NO and NOT GIVEN'],
      exercises: [{ exerciseType: 'mcq', promptMarkdown: 'Passage extract...' }],
    })).toEqual({
      bandTier: 'FOUNDATION',
      questionTypes: ['TFNG_YNNG', 'MCQ'],
    });

    expect(classifyLessonMetadata({
      id: 'mindset2-unit04-task1-maps-over-time',
      title: 'Writing Task 1: Describing Map Changes to the Present Day',
      skill: 'WRITING',
      sourceTitle: 'unit 4 - Model text.pdf',
      objectives: ['Summarize map changes'],
      exercises: [{ exerciseType: 'mcq', promptMarkdown: 'Two maps show...' }],
    })).toEqual({
      bandTier: 'BRIDGE',
      questionTypes: ['MAP_DIAGRAM', 'TASK_1', 'MCQ'],
    });

    expect(classifyLessonMetadata({
      id: 'simon-unit08-writing-task2-topic-ideas',
      title: 'Writing Task 2: Topic Language and Policy Arguments',
      skill: 'WRITING',
      sourceTitle: 'WRITING - SIMON Ideas for topics -.pdf',
      objectives: ['Develop Task 2 arguments'],
      exercises: [{ exerciseType: 'mcq', promptMarkdown: 'Essay prompt' }],
    })).toEqual({
      bandTier: 'TARGET',
      questionTypes: ['TASK_2', 'MCQ'],
    });

    expect(classifyLessonMetadata({
      id: 'grm-syn-42-04',
      title: 'Grammar: Quantifier-Headed Relative Clauses in Academic Synthesis',
      skill: 'GRAMMAR',
      sourceTitle: 'grammar-band9-synthesis-b42',
      bodyMarkdown: 'Target level: IELTS Academic 7.5–9.0.',
      objectives: ['Construct non-defining relative clauses with quantifiers'],
      exercises: [{ exerciseType: 'mcq', promptMarkdown: 'Select the accurate sentence.' }],
    })).toEqual({
      bandTier: 'TARGET',
      questionTypes: ['GRAMMAR_CORE', 'MCQ'],
    });

    expect(classifyLessonMetadata({
      id: 'derived-academic-collocation',
      title: 'Vocabulary: Precision Degree Modifiers',
      skill: 'VOCABULARY',
      bodyMarkdown: 'Designed for IELTS Academic 8.5–9.0 candidates.',
    })).toEqual({
      bandTier: 'TARGET',
      questionTypes: ['VOCAB_CORE'],
    });
  });

  it('populates bandTier and questionTypes in listLibraryLessons and getAnyLesson', async () => {
    const derivedRow = {
      id: 'achieve-unit01-grammar-modals-ability',
      title: 'Grammar: Modals of Obligation, Possibility, and Past Ability',
      skill: 'GRAMMAR',
      lessonType: 'DERIVED',
      objectivesJson: '["Use modals accurately"]',
      provenanceJson: '{}',
      bodyMarkdown: 'Modals express obligation and deduction in academic contexts.',
      contentSource: { title: 'Achieve IELTS - Grammar and Vocabulary.pdf' },
      _count: { exercises: 4 },
      exercises: [{ id: 'e1', exerciseType: 'mcq', promptMarkdown: 'Which modal?', payloadJson: '{"options":["A","B"]}' }],
      citations: [],
    };
    const prisma = {
      lesson: {
        findMany: async () => [derivedRow],
        findFirst: async () => derivedRow,
      },
      studySession: { findMany: async () => [] },
    } as never;

    const list = await listLibraryLessons(prisma);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: derivedRow.id,
      bandTier: 'TARGET',
      questionTypes: ['GRAMMAR_CORE', 'MCQ'],
    });

    const detail = await getAnyLesson(prisma, derivedRow.id);
    expect(detail.bandTier).toBe('TARGET');
    expect(detail.questionTypes).toEqual(['GRAMMAR_CORE', 'MCQ']);
  });
});
