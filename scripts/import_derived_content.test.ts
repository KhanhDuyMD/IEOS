import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertDerivedLessonOwnership, assertGenericDerivedPath, isRoadmapDerivedPath } from './derived-content-policy';
import { exerciseSkill, markdownFor, oldMarkdownFor } from './import_derived_content';
import { resolvePythonCommand } from './python';

describe('generic derived importer boundaries', () => {
  it('uses validated exercise skill before falling back to lesson skill', () => {
    expect(exerciseSkill({ skill: 'GRAMMAR' }, ['VOCABULARY'])).toBe('GRAMMAR');
    expect(exerciseSkill({}, ['LISTENING'])).toBe('LISTENING');
    expect(exerciseSkill({}, [])).toBe('VOCABULARY');
  });

  it('renders concept examples in source order, handles multiline text, and leaves lessons without examples unchanged', () => {
    const baseLesson = {
      id: 'lesson-1',
      title: 'Lesson Title',
      level: 'IELTS 6.0',
      skills: ['GRAMMAR'],
      objectives: ['Objective 1'],
      steps: [{ type: 'teach', instruction: 'Review examples.', minutes: 5 }],
      exercises: [],
      provenance: {
        sourceIds: ['src-1'],
        locators: ['page 1'],
        rightsStatus: 'LICENSED',
        storagePolicy: 'FULL_TEXT_ALLOWED',
        method: 'manual',
        extractorVersion: 'v1',
      },
    };

    const withoutExamples = {
      ...baseLesson,
      concepts: [
        { name: 'Concept A', explanation: 'Explanation A.' },
        { name: 'Concept B', explanation: 'Explanation B.', examples: [] },
      ],
    };
    expect(markdownFor(withoutExamples)).toBe(oldMarkdownFor(withoutExamples));

    const withExamples = {
      ...baseLesson,
      concepts: [
        { name: 'No Example Concept', explanation: 'Plain explanation.' },
        {
          name: 'Multiple And Multiline Concept',
          explanation: 'Concept with examples.',
          examples: ['First example', 'Second example line 1\nSecond example line 2', 'Third example'],
        },
      ],
    };
    expect(markdownFor(withExamples)).toBe(
      [
        '# Lesson Title',
        '',
        'Level: IELTS 6.0',
        '',
        '## Objectives',
        '- Objective 1',
        '',
        '## Concepts',
        '### No Example Concept',
        'Plain explanation.',
        '',
        '### Multiple And Multiline Concept',
        'Concept with examples.',
        '- First example',
        '- Second example line 1',
        '  Second example line 2',
        '- Third example',
        '',
        '## Steps',
        '- teach: Review examples. (5 min)',
      ].join('\n'),
    );
  });

  it('agrees 100% with repair_derived_content.py on old and new renderer bodies across all derived lessons and multiline fixtures', () => {
    const root = path.resolve(__dirname, '..');
    const derivedRoot = path.join(root, 'content', 'derived');
    const allFiles = (readdirSync(derivedRoot, { recursive: true }) as string[])
      .filter((file) => file.endsWith('.json') && !file.includes('source_catalog') && !isRoadmapDerivedPath(file));
    const lessons = allFiles.map((relative) => JSON.parse(readFileSync(path.join(derivedRoot, relative), 'utf8')));
    lessons.push({
      id: 'synthetic-multiline',
      title: 'Synthetic Multiline',
      level: 'IELTS 6.5',
      skills: ['WRITING'],
      objectives: ['Obj 1', 'Obj 2'],
      concepts: [
        { name: 'C1', explanation: 'E1', examples: ['Single', 'Multi 1\r\nMulti 2\n\nMulti 3'] },
        { name: 'C2', explanation: 'E2' },
      ],
      steps: [{ type: 'recall', instruction: 'Step 1' }, { type: 'review', instruction: 'Step 2', minutes: 4 }],
      exercises: [],
      provenance: { sourceIds: ['src-1'], locators: ['p1'], rightsStatus: 'LICENSED', storagePolicy: 'FULL_TEXT_ALLOWED', method: 'manual', extractorVersion: 'v1' },
    });

    const pyCheck = spawnSync(resolvePythonCommand(), [
      '-X',
      'utf8',
      '-c',
      `import json, sys; sys.path.insert(0, 'scripts'); import repair_derived_content as r; lessons = json.loads(sys.stdin.read()); print(json.dumps([{'old': r.old_markdown_for(l), 'new': r.markdown_for(l)} for l in lessons]))`,
    ], {
      cwd: root,
      input: JSON.stringify(lessons),
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
    expect(pyCheck.status).toBe(0);
    const pyRendered = JSON.parse(pyCheck.stdout) as Array<{ old: string; new: string }>;
    expect(pyRendered).toHaveLength(lessons.length);
    lessons.forEach((lesson, index) => {
      expect(oldMarkdownFor(lesson)).toBe(pyRendered[index]!.old);
      expect(markdownFor(lesson)).toBe(pyRendered[index]!.new);
    });
  }, 20_000);

  it('excludes roadmap paths and rejects explicit roadmap selection', () => {
    expect(isRoadmapDerivedPath('roadmap-5-7/roadmap-s1-listening.json')).toBe(true);
    expect(isRoadmapDerivedPath('content\\derived\\roadmap-5-7\\roadmap-s1-listening.json')).toBe(true);
    expect(isRoadmapDerivedPath('cambridge3-listening/example.json')).toBe(false);
    expect(() => assertGenericDerivedPath('roadmap-5-7/roadmap-s1-listening.json'))
      .toThrow('ROADMAP lessons must use scripts/import_lesson_roadmap.ts');
    expect(() => assertGenericDerivedPath('cambridge3-listening/example.json')).not.toThrow();
  });

  it('refuses roadmap and other-source lessons before generic updates', () => {
    expect(() => assertDerivedLessonOwnership({ lessonType: 'ROADMAP', sourceId: 'src-primary' }, 'lesson-1', 'src-primary'))
      .toThrow('Refusing to overwrite unowned lesson: lesson-1');
    expect(() => assertDerivedLessonOwnership({ lessonType: 'DERIVED', sourceId: 'src-other' }, 'lesson-1', 'src-primary'))
      .toThrow('Refusing to overwrite unowned lesson: lesson-1');
    expect(() => assertDerivedLessonOwnership({ lessonType: 'DERIVED', sourceId: 'src-primary' }, 'lesson-1', 'src-primary')).not.toThrow();
    expect(() => assertDerivedLessonOwnership(null, 'lesson-1', 'src-primary')).not.toThrow();
  });

  it('rejects an explicitly selected ROADMAP before opening the isolated database', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'ieos-derived-roadmap-'));
    const database = path.join(directory, 'isolated.sqlite');
    try {
      const result = spawnSync(process.execPath, [
        '--import', 'tsx', path.resolve(__dirname, 'import_derived_content.ts'),
        'content/derived/roadmap-5-7/roadmap-s1-listening.json',
      ], {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, DATABASE_URL: `file:${database}` },
        encoding: 'utf8',
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('ROADMAP lessons must use scripts/import_lesson_roadmap.ts');
      expect(existsSync(database)).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('allows importing this script as a helper without running main', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'ieos-derived-import-'));
    try {
      const importer = pathToFileURL(path.resolve(__dirname, 'import_derived_content.ts')).href;
      const script = `process.argv[2] = 'roadmap-5-7/roadmap-s1-listening.json'; await import(${JSON.stringify(importer)});`;
      const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, DATABASE_URL: `file:${path.join(directory, 'isolated.sqlite')}` },
        encoding: 'utf8',
      });
      expect(result.status).toBe(0);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe('');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
