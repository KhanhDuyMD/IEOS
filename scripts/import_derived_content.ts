import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient, Skill } from '@prisma/client';

type DerivedLesson = {
  id: string;
  title: string;
  level: string;
  topic?: string;
  skills: string[];
  objectives: string[];
  concepts?: Array<{ name: string; explanation: string; examples?: string[] }>;
  steps: Array<{ type: string; instruction: string; minutes?: number }>;
  exercises: Array<{ id: string; type: string; prompt: string; options?: string[]; answer: unknown; explanation: string; difficulty?: number; metadata?: Record<string, unknown> }>;
  provenance: { sourceIds: string[]; locators: string[]; rightsStatus: string; storagePolicy: string; method: string; extractorVersion: string; model?: string; promptVersion?: string };
};

const prisma = new PrismaClient();
const root = path.resolve(__dirname, '..');

function markdownFor(lesson: DerivedLesson): string {
  const concepts = lesson.concepts?.map((item) => `### ${item.name}\n${item.explanation}`).join('\n\n') ?? '';
  const steps = lesson.steps.map((step) => `- ${step.type}: ${step.instruction}${step.minutes ? ` (${step.minutes} min)` : ''}`).join('\n');
  return `# ${lesson.title}\n\nLevel: ${lesson.level}\n\n## Objectives\n${lesson.objectives.map((item) => `- ${item}`).join('\n')}\n\n## Concepts\n${concepts}\n\n## Steps\n${steps}`;
}

function pageStart(locator: string): number | undefined {
  const match = locator.match(/(?:page|p\.?|pages?)\s*(\d+)/i);
  return match ? Number(match[1]) : undefined;
}

async function main(): Promise<void> {
  const catalog = JSON.parse(await readFile(path.join(root, 'content/source_catalog.json'), 'utf8')) as { files: Array<Record<string, unknown>> };
  const openCatalogPath = path.join(root, 'content/open_source_catalog.json');
  const openCatalog = JSON.parse(await readFile(openCatalogPath, 'utf8')) as { sources?: Array<Record<string, unknown>> };
  const rights = JSON.parse(await readFile(path.join(root, 'content/rights_override.json'), 'utf8')) as { rightsStatus: 'LICENSED'; storagePolicy: 'FULL_TEXT_ALLOWED'; basis: string };
  const catalogById = new Map([
    ...catalog.files,
    ...(openCatalog.sources ?? []).map((item) => ({ ...item, fileName: item.title, kind: 'WEB', relativePath: item.url ?? item.sourceId })),
  ].map((item) => [String(item.sourceId), item]));
  const files = await (await import('node:fs/promises')).readdir(path.join(root, 'content/derived'), { recursive: true });
  const jsonFiles = files.filter((file): file is string => file.endsWith('.json') && !file.includes('source_catalog'));
  let lessons = 0;
  let exercises = 0;
  for (const relative of jsonFiles) {
    const lesson = JSON.parse(await readFile(path.join(root, 'content/derived', relative), 'utf8')) as DerivedLesson;
    const catalogItem = catalogById.get(lesson.provenance.sourceIds[0] ?? '');
    if (!catalogItem) throw new Error(`Unknown sourceId in ${relative}`);
    const sourceRightsStatus = lesson.provenance.rightsStatus || String(catalogItem.rightsStatus ?? rights.rightsStatus);
    const sourceStoragePolicy = lesson.provenance.storagePolicy || String(catalogItem.storagePolicy ?? rights.storagePolicy);
    const sourceRightsNote = String(catalogItem.licenseName ?? rights.basis);
    const source = await prisma.contentSource.upsert({
      where: { catalogSourceId: String(catalogItem.sourceId) },
      update: { title: String(catalogItem.fileName), sourceKind: String(catalogItem.kind), sourcePath: String(catalogItem.relativePath), sha256: catalogItem.sha256 ? String(catalogItem.sha256) : null, rightsStatus: sourceRightsStatus as never, storagePolicy: sourceStoragePolicy as never, licenseName: typeof catalogItem.licenseName === 'string' ? catalogItem.licenseName : null, licenseUrl: typeof catalogItem.licenseUrl === 'string' ? catalogItem.licenseUrl : null, rightsNote: sourceRightsNote, metadataJson: JSON.stringify(catalogItem) },
      create: { catalogSourceId: String(catalogItem.sourceId), title: String(catalogItem.fileName), sourceKind: String(catalogItem.kind), sourcePath: String(catalogItem.relativePath), sha256: catalogItem.sha256 ? String(catalogItem.sha256) : null, rightsStatus: sourceRightsStatus as never, storagePolicy: sourceStoragePolicy as never, licenseName: typeof catalogItem.licenseName === 'string' ? catalogItem.licenseName : null, licenseUrl: typeof catalogItem.licenseUrl === 'string' ? catalogItem.licenseUrl : null, rightsNote: sourceRightsNote, metadataJson: JSON.stringify(catalogItem) },
    });
    await prisma.$transaction(async (tx) => {
      await tx.contentCitation.deleteMany({ where: { lessonId: lesson.id } });
      await tx.lesson.upsert({
        where: { id: lesson.id },
        update: { contentSourceId: source.id, title: lesson.title, skill: (lesson.skills[0] as Skill) ?? null, lessonType: 'DERIVED', bodyMarkdown: markdownFor(lesson), objectivesJson: JSON.stringify(lesson.objectives), provenanceJson: JSON.stringify(lesson.provenance) },
        create: { id: lesson.id, contentSourceId: source.id, title: lesson.title, skill: (lesson.skills[0] as Skill) ?? null, lessonType: 'DERIVED', bodyMarkdown: markdownFor(lesson), objectivesJson: JSON.stringify(lesson.objectives), provenanceJson: JSON.stringify(lesson.provenance) },
      });
      for (const locator of lesson.provenance.locators) {
        await tx.contentCitation.create({ data: { contentSourceId: source.id, lessonId: lesson.id, pageStart: pageStart(locator), locator, note: 'Derived local lesson provenance' } });
      }
      for (const item of lesson.exercises) {
        const externalId = `${lesson.id}:${item.id}`;
        const metadata = item.metadata ?? {};
        const metadataSource = metadata.source;
        const sourceId = metadataSource && typeof metadataSource === 'object' && typeof (metadataSource as Record<string, unknown>).sourceId === 'string'
          ? String((metadataSource as Record<string, unknown>).sourceId)
          : lesson.provenance.sourceIds[0];
        await tx.exercise.upsert({
          where: { externalId },
          update: { lessonId: lesson.id, contentSourceId: source.id, skill: (lesson.skills[0] as Skill) ?? 'VOCABULARY', exerciseType: item.type, title: `${lesson.title} · ${item.id}`, promptMarkdown: item.prompt, payloadJson: JSON.stringify({ options: item.options ?? [], explanation: item.explanation, metadata }), answerKeyJson: JSON.stringify({ answer: item.answer }), difficulty: item.difficulty ?? 5, source: 'USER_IMPORTED', tagsJson: JSON.stringify([lesson.id, lesson.topic ?? lesson.title, sourceId]), rubricJson: '{}', provenanceJson: JSON.stringify({ ...lesson.provenance, exerciseMetadata: metadata }) },
          create: { externalId, lessonId: lesson.id, contentSourceId: source.id, skill: (lesson.skills[0] as Skill) ?? 'VOCABULARY', exerciseType: item.type, title: `${lesson.title} · ${item.id}`, promptMarkdown: item.prompt, payloadJson: JSON.stringify({ options: item.options ?? [], explanation: item.explanation, metadata }), answerKeyJson: JSON.stringify({ answer: item.answer }), difficulty: item.difficulty ?? 5, source: 'USER_IMPORTED', tagsJson: JSON.stringify([lesson.id, lesson.topic ?? lesson.title, sourceId]), rubricJson: '{}', provenanceJson: JSON.stringify({ ...lesson.provenance, exerciseMetadata: metadata }) },
        });
      }
    });
    lessons += 1;
    exercises += lesson.exercises.length;
  }
  console.log(JSON.stringify({ importedLessons: lessons, importedExercises: exercises }));
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
