import { describe, expect, it } from 'vitest';
import { getRoadmapLesson, listRoadmapLessons, roadmapMetadata, saveLessonProgress } from './lesson-roadmap-service';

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
});
