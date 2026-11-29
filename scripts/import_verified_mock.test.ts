import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { backupSqliteDatabase, exerciseData, importBlockers } from './import_verified_mock';

describe('verified Mock importer gate', () => {
  it('backs up isolated importer database through SQLite online backup helper', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'ieos-import-backup-'));
    const source = path.join(directory, 'source.sqlite');
    const destination = path.join(directory, 'backup.sqlite');
    const python = process.platform === 'win32' ? 'py' : 'python3';
    const pythonArgs = process.platform === 'win32' ? ['-3'] : [];
    try {
      execFileSync(python, [...pythonArgs, '-c', "import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.execute('CREATE TABLE marker(value TEXT)'); c.execute('INSERT INTO marker VALUES (?)', ('isolated',)); c.commit(); c.close()", source]);
      backupSqliteDatabase(source, destination);
      expect(execFileSync(python, [...pythonArgs, '-c', "import sqlite3,sys; print(sqlite3.connect(sys.argv[1]).execute('SELECT value FROM marker').fetchone()[0])", destination], { encoding: 'utf8' }).trim()).toBe('isolated');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('checks file hash, rights, and locator for IEOS-owned Mock prompts', async () => {
    const row = exerciseData({
      externalId: 'mock:ieos:writing:task1',
      contentSourceId: 'user-authored:ielts-compass',
      skill: 'WRITING',
      type: 'TASK_1',
      title: 'IEOS Mock Writing Task 1',
      prompt: 'Prompt',
      payload: { formId: 'ieos-composite-academic-mock-1', task: 'TASK_1' },
      answer: {},
      provenance: {
        sourceId: 'user-authored:ielts-compass',
        sourceSha256: 'bc4cf54cb3692b67b7035afc44951722b7f4a847630948692ca880babc5ee21b',
        sourcePath: 'content/derived/open-ielts-writing-3/writing-process-problem-solving.json',
        locator: 'Original library-facilities table;exercise=open-w3-03',
        rightsStatus: 'USER_OWNED',
        storagePolicy: 'FULL_TEXT_ALLOWED',
      },
    });
    const sourceBlocker = 'mock:ieos:writing:task1: incomplete source/hash/locator provenance';

    expect(await importBlockers([row], [])).not.toContain(sourceBlocker);
    row.provenanceJson = JSON.stringify({ ...JSON.parse(row.provenanceJson), sourceSha256: 'a'.repeat(64) });
    expect(await importBlockers([row], [])).toContain(sourceBlocker);
  });

  it('blocks Practice-only content carried from source item into the import row', async () => {
    const row = exerciseData({
      externalId: 'mock:test:practice',
      contentSourceId: 'src-test',
      skill: 'LISTENING',
      type: 'MOCK_LISTENING',
      title: 'Practice item',
      prompt: 'Prompt',
      payload: { formId: 'form-test' },
      practiceOnly: true,
      answer: { answer: 'answer' },
      provenance: {},
    });

    expect(JSON.parse(row.payloadJson)).toMatchObject({ practiceOnly: true });
    expect(await importBlockers([row], [])).toContain('mock:test:practice: practiceOnly item');
  });

  it('requires answer text to match its source, page, question, and locator evidence', async () => {
    const row = exerciseData({
      externalId: 'mock:test:answer-map',
      contentSourceId: 'src-test',
      skill: 'LISTENING',
      type: 'MOCK_LISTENING',
      title: 'Mapped answer',
      prompt: 'Prompt',
      payload: { formId: 'form-test', questionNumber: 1 },
      answer: { answer: 'the answer' },
      provenance: {
        sourceId: 'src-test',
        sourcePath: 'source.pdf',
        sourceSha256: 'a'.repeat(64),
        locator: 'audio-question=1',
        answerKey: { sourceId: 'src-test', sourcePath: 'source.pdf', pdfPage: 8, question: 1, locator: 'pdf-page=8;question=1' },
        answerKeyText: 'The answer',
        answerKeyVerification: 'PASS',
        answerKeyPage: 8,
      },
    });
    const files = [{ sourceId: 'src-test', relativePath: 'source.pdf' }];
    const blocker = 'mock:test:answer-map: answer key lacks matching source/page/question/text evidence';

    expect(await importBlockers([row], files)).not.toContain(blocker);
    const provenance = JSON.parse(row.provenanceJson) as Record<string, unknown>;
    row.answerKeyJson = JSON.stringify({ answer: 'Straße' });
    provenance.answerKeyText = 'STRAẞE';
    row.provenanceJson = JSON.stringify(provenance);
    expect(await importBlockers([row], files)).not.toContain(blocker);
    row.answerKeyJson = JSON.stringify({ answer: 'the answer' });
    provenance.answerKeyText = 'The answer';
    provenance.answerKeyVerification = 'PENDING';
    row.provenanceJson = JSON.stringify(provenance);
    expect(await importBlockers([row], files)).toContain(blocker);
    provenance.answerKeyVerification = 'PASS';
    provenance.answerKeyPage = 9;
    row.provenanceJson = JSON.stringify(provenance);
    expect(await importBlockers([row], files)).toContain(blocker);
    provenance.answerKeyPage = 8;
    const evidence = provenance.answerKey as Record<string, unknown>;
    provenance.answerKey = { ...evidence, locator: 'pdf-page=9;question=1' };
    row.provenanceJson = JSON.stringify(provenance);
    expect(await importBlockers([row], files)).toContain(blocker);
    provenance.answerKey = { ...evidence, question: 2, locator: 'pdf-page=8;question=2' };
    row.provenanceJson = JSON.stringify(provenance);
    expect(await importBlockers([row], files)).toContain(blocker);
    provenance.answerKey = { ...evidence, pdfPage: '8' };
    row.provenanceJson = JSON.stringify(provenance);
    expect(await importBlockers([row], files)).toContain(blocker);
  });

  it('accepts audioRef as relativePath or sourceId and enforces hash and source integrity', async () => {
    const validHash = 'bc4cf54cb3692b67b7035afc44951722b7f4a847630948692ca880babc5ee21b';
    const audioPath = path.resolve(process.cwd(), 'content/derived/open-ielts-writing-3/writing-process-problem-solving.json');
    const audioSource = {
      sourceId: 'src-audio',
      relativePath: 'audio/cambridge12-test8.mp3',
      absolutePath: audioPath,
    };
    const row = exerciseData({
      externalId: 'mock:test:audio',
      contentSourceId: 'src-audio',
      skill: 'LISTENING',
      type: 'MOCK_LISTENING',
      title: 'Listening test',
      prompt: 'Prompt',
      payload: {
        formId: 'form-test',
        questionNumber: 1,
        audioSourceId: 'src-audio',
        audioRef: 'audio/cambridge12-test8.mp3',
        audioSha256: validHash,
      },
      answer: { answer: 'answer' },
      provenance: {},
    });
    const blocker = 'mock:test:audio: incomplete audio mapping';

    expect(await importBlockers([row], [audioSource])).not.toContain(blocker);

    const payload = JSON.parse(row.payloadJson) as Record<string, unknown>;
    row.payloadJson = JSON.stringify({ ...payload, audioRef: 'src-audio' });
    expect(await importBlockers([row], [audioSource])).not.toContain(blocker);

    row.payloadJson = JSON.stringify({ ...payload, audioRef: 'src-audio', audioSha256: '0'.repeat(64) });
    expect(await importBlockers([row], [audioSource])).toContain(blocker);

    row.payloadJson = JSON.stringify({ ...payload, audioRef: 'src-audio', audioSourceId: 'missing-source' });
    expect(await importBlockers([row], [audioSource])).toContain(blocker);
  });

  it('accepts slash-separated and parenthetical answer key alternatives matching accepted answers', async () => {
    const baseEvidence = {
      sourceId: 'src-test',
      sourcePath: 'source.pdf',
      sourceSha256: 'a'.repeat(64),
      locator: 'audio-question=1',
      answerKey: { sourceId: 'src-test', sourcePath: 'source.pdf', pdfPage: 8, question: 1, locator: 'pdf-page=8;question=1' },
      answerKeyVerification: 'PASS',
      answerKeyPage: 8,
    };
    const files = [{ sourceId: 'src-test', relativePath: 'source.pdf' }];
    const blocker = 'mock:test:alt: answer key lacks matching source/page/question/text evidence';

    // Positive: talk/presentation
    const slashRow = exerciseData({
      externalId: 'mock:test:alt',
      contentSourceId: 'src-test',
      skill: 'LISTENING',
      type: 'MOCK_LISTENING',
      title: 'Slash alternative',
      prompt: 'Prompt',
      payload: { formId: 'form-test', questionNumber: 1 },
      answer: { answer: ['talk', 'presentation'] },
      provenance: { ...baseEvidence, answerKeyText: 'talk/presentation' },
    });
    expect(await importBlockers([slashRow], files)).not.toContain(blocker);

    // Positive: garden(s)
    const parenRow = exerciseData({
      externalId: 'mock:test:alt',
      contentSourceId: 'src-test',
      skill: 'LISTENING',
      type: 'MOCK_LISTENING',
      title: 'Parenthetical alternative',
      prompt: 'Prompt',
      payload: { formId: 'form-test', questionNumber: 1 },
      answer: { answer: ['garden', 'gardens'] },
      provenance: { ...baseEvidence, answerKeyText: 'garden(s)' },
    });
    expect(await importBlockers([parenRow], files)).not.toContain(blocker);

    // Negative: extra candidate
    const extraRow = exerciseData({
      externalId: 'mock:test:alt',
      contentSourceId: 'src-test',
      skill: 'LISTENING',
      type: 'MOCK_LISTENING',
      title: 'Extra candidate',
      prompt: 'Prompt',
      payload: { formId: 'form-test', questionNumber: 1 },
      answer: { answer: ['talk', 'presentation', 'lecture'] },
      provenance: { ...baseEvidence, answerKeyText: 'talk/presentation' },
    });
    expect(await importBlockers([extraRow], files)).toContain(blocker);

    // Negative: mismatched candidate
    const mismatchRow = exerciseData({
      externalId: 'mock:test:alt',
      contentSourceId: 'src-test',
      skill: 'LISTENING',
      type: 'MOCK_LISTENING',
      title: 'Mismatched candidate',
      prompt: 'Prompt',
      payload: { formId: 'form-test', questionNumber: 1 },
      answer: { answer: ['talk', 'lecture'] },
      provenance: { ...baseEvidence, answerKeyText: 'talk/presentation' },
    });
    expect(await importBlockers([mismatchRow], files)).toContain(blocker);
  });

});
