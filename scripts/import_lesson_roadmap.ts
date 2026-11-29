import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient, type Skill } from '@prisma/client';
import { resolveSqliteTarget } from '../apps/server/src/db/sqlite-target';
import type { LessonRoadmapMetadata } from '@ielts/shared';
import { resolvePythonCommand } from './python';

type Lesson = {
  id: string; title: string; skills: Skill[]; objectives: string[]; roadmap: LessonRoadmapMetadata;
  concepts: Array<{ name: string; explanation: string; examples: string[] }>;
  steps: Array<{ type: string; instruction: string; minutes: number }>;
  exercises: Array<{ id: string; type: string; prompt: string; options: string[]; answer: string; explanation: string; difficulty?: number; metadata?: Record<string, unknown> }>;
  provenance: { sourceIds: string[]; locators: string[]; [key: string]: unknown };
};
const root = path.resolve(__dirname, '..');
const stepNames: Record<string, string> = { recall: 'Ôn kiến thức', teach: 'Học kiến thức', guided: 'Luyện có hướng dẫn', independent: 'Tự luyện', review: 'Ôn và sửa lỗi' };
function body(lesson: Lesson): string {
  return [`# ${lesson.title}`, ...lesson.concepts.map((concept) => `## ${concept.name}\n\n${concept.explanation}\n\n${concept.examples.map((example, index) => `### Ví dụ ${index + 1}\n${example}`).join('\n\n')}`),
    '## Thực hành theo từng bước', ...lesson.steps.map((step) => `### ${stepNames[step.type]} · ${step.minutes} phút\n${step.instruction}`)].join('\n\n');
}

async function main() {
  execFileSync(resolvePythonCommand(), ['scripts/validate_lesson_roadmap.py'], { cwd: root, stdio: 'inherit' });
  const folder = path.join(root, 'content/derived/roadmap-5-7');
  const lessons = await Promise.all((await readdir(folder)).filter((file) => file.endsWith('.json')).map(async (file) => JSON.parse(await readFile(path.join(folder, file), 'utf8')) as Lesson));
  const exerciseCount = lessons.reduce((count, lesson) => count + lesson.exercises.length, 0);
  if (!process.argv.includes('--import')) { console.log(JSON.stringify({ dryRun: true, lessons: lessons.length, exercises: exerciseCount })); return; }
  const { databaseUrl } = resolveSqliteTarget();
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    await prisma.$transaction(async (tx) => {
      const sources = await tx.contentSource.findMany({ where: { catalogSourceId: { in: [...new Set(lessons.flatMap((lesson) => lesson.provenance.sourceIds))] } } });
      const bySourceId = new Map(sources.map((source) => [source.catalogSourceId, source]));
      for (const lesson of lessons) {
        const primary = bySourceId.get(lesson.provenance.sourceIds[0]!);
        if (!primary) throw new Error(`Missing DB source for ${lesson.id}`);
        for (const sourceId of lesson.provenance.sourceIds) {
          const source = bySourceId.get(sourceId);
          if (!source?.sha256 || !lesson.provenance.locators.some((locator) => locator.includes(`sourceId=${sourceId};`) && [...locator.matchAll(/(?:^|;)sha256=([0-9a-f]{64})(?=;|$)/g)].map((match) => match[1]).join(',') === source.sha256)) throw new Error(`DB source hash disagrees with lesson provenance: ${sourceId}`);
        }
        const existingLesson = await tx.lesson.findUnique({ where: { id: lesson.id } });
        if (existingLesson && (existingLesson.lessonType !== 'ROADMAP' || JSON.parse(existingLesson.provenanceJson).roadmap?.courseId !== lesson.roadmap.courseId)) throw new Error(`Refusing to overwrite unowned lesson: ${lesson.id}`);
        const data = { contentSourceId: primary.id, title: lesson.title, skill: lesson.skills[0], lessonType: 'ROADMAP', bodyMarkdown: body(lesson), objectivesJson: JSON.stringify(lesson.objectives), provenanceJson: JSON.stringify({ ...lesson.provenance, roadmap: lesson.roadmap }) };
        await tx.lesson.upsert({ where: { id: lesson.id }, update: data, create: { id: lesson.id, ...data } });
        for (const locator of lesson.provenance.locators) {
          const sourceId = lesson.provenance.sourceIds.find((id) => locator.includes(id));
          const source = sourceId && bySourceId.get(sourceId);
          if (!source) throw new Error(`Locator does not map to a DB source: ${locator}`);
          const id = `roadmap-citation-${createHash('sha256').update(`${lesson.id}:${locator}`).digest('hex').slice(0, 24)}`;
          const existingCitation = await tx.contentCitation.findUnique({ where: { id } });
          if (existingCitation && (existingCitation.lessonId !== lesson.id || existingCitation.contentSourceId !== source.id)) throw new Error(`Refusing to overwrite unowned citation: ${id}`);
          const citation = { contentSourceId: source.id, lessonId: lesson.id, locator, note: 'Original lesson derived from local references; source rights are user-stated local-only.' };
          await tx.contentCitation.upsert({ where: { id }, update: citation, create: { id, ...citation } });
        }
        for (const exercise of lesson.exercises) {
          const externalId = `${lesson.id}:${exercise.id}`;
          const existingExercise = await tx.exercise.findUnique({ where: { externalId } });
          if (existingExercise && (existingExercise.lessonId !== lesson.id || existingExercise.source !== 'USER_IMPORTED')) throw new Error(`Refusing to overwrite unowned exercise: ${externalId}`);
          const offset = parseInt(createHash('sha256').update(externalId).digest('hex').slice(0, 8), 16) % exercise.options.length;
          const options = [...exercise.options.slice(offset), ...exercise.options.slice(0, offset)];
          const data = { lessonId: lesson.id, contentSourceId: primary.id, skill: lesson.skills[0]!, exerciseType: exercise.type, title: `${lesson.title} · ${exercise.id}`, promptMarkdown: exercise.prompt,
            payloadJson: JSON.stringify({ practiceOnly: true, options, explanation: exercise.explanation, metadata: exercise.metadata ?? {} }), answerKeyJson: JSON.stringify({ answer: exercise.answer }), difficulty: exercise.difficulty ?? lesson.roadmap.toBand,
            source: 'USER_IMPORTED' as const, tagsJson: JSON.stringify(['ielts-5-to-7', lesson.id]), rubricJson: '{}', provenanceJson: JSON.stringify(lesson.provenance) };
          await tx.exercise.upsert({ where: { externalId }, update: data, create: { externalId, ...data } });
        }
      }
    }, { timeout: 120_000 });
    console.log(JSON.stringify({ importedLessons: lessons.length, importedExercises: exerciseCount, backupCreated: false }));
  } finally { await prisma.$disconnect(); }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
