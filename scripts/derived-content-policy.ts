export function isPracticeOnly(lesson: { practiceOnly?: unknown }): boolean {
  return lesson.practiceOnly === true;
}

export function exerciseSourceId(metadata: Record<string, unknown> | undefined, fallbackSourceId: string): string {
  const source = metadata?.source;
  if (!source || typeof source !== 'object') return fallbackSourceId;
  const sourceId = (source as Record<string, unknown>).sourceId;
  return typeof sourceId === 'string' && sourceId.trim() ? sourceId : fallbackSourceId;
}

export function exerciseSourceLocators(metadata: Record<string, unknown> | undefined, fallbackLocators: string[], sourceSha256?: string): string[] {
  const source = metadata?.source;
  const locator = source && typeof source === 'object' ? (source as Record<string, unknown>).locator : undefined;
  if (typeof locator !== 'string' || !locator.trim()) return fallbackLocators;
  return [...(sourceSha256 ? [`source-sha256:${sourceSha256}`] : []), locator];
}

export function isRoadmapDerivedPath(relative: string): boolean {
  const normalized = relative.replaceAll('\\', '/').replace(/.*content\/derived\//, '').replace(/^(?:\.\/)+/, '');
  return normalized === 'roadmap-5-7' || normalized.startsWith('roadmap-5-7/');
}

export function assertGenericDerivedPath(relative: string): void {
  if (isRoadmapDerivedPath(relative)) throw new Error('ROADMAP lessons must use scripts/import_lesson_roadmap.ts');
}

export function assertDerivedLessonOwnership(
  existing: { lessonType: string; sourceId?: string | null } | null,
  lessonId: string,
  sourceId: string,
): void {
  if (existing && (existing.lessonType !== 'DERIVED' || existing.sourceId !== sourceId)) {
    throw new Error(`Refusing to overwrite unowned lesson: ${lessonId}`);
  }
}
