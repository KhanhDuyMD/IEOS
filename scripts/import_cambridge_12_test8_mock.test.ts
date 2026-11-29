import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, it } from 'vitest';
import { mapCandidate, sourceRights } from './import_cambridge_12_test8_mock';

it('maps validated Cambridge 12 Test 8 prompts, answers, parts, and source IDs', async () => {
  const root = path.resolve(__dirname, '..');
  const candidate = JSON.parse(await readFile(path.join(root, 'content/forms/source-expansion-20261018-cambridge12-test8/cambridge-12-test-8.json'), 'utf8'));
  const catalog = JSON.parse(await readFile(path.join(root, 'content/source_catalog.json'), 'utf8'));
  const { rows, sourceFiles } = mapCandidate(candidate, catalog.files);
  const findRow = (skill: string, suffix: string) => rows.find((row) => row.externalId === `mock:cambridge-12-test-8:${skill}:${suffix}`)!;
  const counts = Object.fromEntries(['LISTENING', 'READING', 'WRITING', 'SPEAKING'].map((skill) => [skill, rows.filter((row) => row.skill === skill).length]));

  expect(counts).toEqual({ LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 });
  expect(sourceFiles.map((file) => file.sourceId)).toHaveLength(6);
  expect(rows.every((row) => Boolean(row.promptMarkdown.trim()))).toBe(true);
  expect(rows.map((row) => row.promptMarkdown)).toEqual(candidate.sections.flatMap((section: { questions: Array<{ promptMarkdown: string }> }) => section.questions.map((item) => item.promptMarkdown)));
  expect(JSON.parse(findRow('LISTENING', '01').payloadJson)).toMatchObject({ audioRef: 'src-dee93734959f9049', audioSourceId: 'src-dee93734959f9049' });
  expect(JSON.parse(findRow('LISTENING', '11').payloadJson).options).toEqual(['A', 'B', 'C']);
  expect(JSON.parse(findRow('LISTENING', '01').payloadJson).options ?? []).toEqual([]);
  expect(JSON.parse(findRow('READING', '27').payloadJson).options).toEqual(['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii']);
  expect(JSON.parse(findRow('LISTENING', '15').payloadJson)).toMatchObject({ passageRef: 'CAMBRIDGE IELTS/CAMBRIDGE 12/Cambridge IELTS 12 .pdf', passageSourceId: 'src-775176025b8601ae', passagePdfPages: [76] });
  expect(JSON.parse(findRow('READING', '01').payloadJson)).toMatchObject({ passageRef: 'CAMBRIDGE IELTS/CAMBRIDGE 12/Cambridge IELTS 12 .pdf', passageSourceId: 'src-775176025b8601ae', passagePdfPages: [80, 81] });
  expect(JSON.parse(findRow('WRITING', 'TASK_1').payloadJson)).toMatchObject({ task: 'TASK_1', passageRef: 'CAMBRIDGE IELTS/CAMBRIDGE 12/Cambridge IELTS 12 .pdf', passageSourceId: 'src-775176025b8601ae', passagePdfPages: [92] });
  expect(rows.filter((row) => row.skill === 'WRITING').map((row) => JSON.parse(row.payloadJson).task).sort()).toEqual(['TASK_1', 'TASK_2']);
  expect(rows.filter((row) => row.skill === 'SPEAKING').map((row) => JSON.parse(row.payloadJson).part).sort()).toEqual(['PART_1', 'PART_2', 'PART_3']);
  expect(JSON.parse(findRow('LISTENING', '01').payloadJson).formTitle).toBe(candidate.title);
  expect(JSON.parse(findRow('LISTENING', '10').answerKeyJson).answer).toEqual(['talk', 'presentation']);
  expect(JSON.parse(findRow('LISTENING', '31').answerKeyJson).answer).toEqual(['garden', 'gardens']);
  expect(JSON.parse(findRow('READING', '40').answerKeyJson).answer).toEqual(['shareholders', 'investors']);
  expect(JSON.parse(findRow('LISTENING', '10').provenanceJson)).toMatchObject({
    answerKey: { locator: 'pdf-page=122;question=10', candidateLocator: 'pdf-page=122;test=8;skill=LISTENING;question=10' },
    answerKeyVerification: 'PASS',
    answerKeyText: 'talk/presentation',
    manifestQuestionLocator: candidate.sections[0].questions[9].questionLocator,
    manifestAnswerKeyLocator: candidate.sections[0].questions[9].answerKeyLocator,
  });
  expect(JSON.parse(findRow('WRITING', 'TASK_1').answerKeyJson)).toEqual({});
  expect(JSON.parse(findRow('SPEAKING', 'PART_1').answerKeyJson)).toEqual({});

  const groupedCandidate = JSON.parse(JSON.stringify(candidate));
  groupedCandidate.sections[0].questions[0].answerMode = 'PAIR_IN_EITHER_ORDER';
  expect(() => mapCandidate(groupedCandidate, catalog.files)).toThrow('not validated for import');

  const brokenMemberCandidate = JSON.parse(JSON.stringify(candidate));
  brokenMemberCandidate.sources.audioArchive.members['1'].memberSha256 = '0'.repeat(64);
  expect(() => mapCandidate(brokenMemberCandidate, catalog.files)).toThrow('does not match the catalog and local-only rights');
});

it('applies the local rights override only to scoped roots and honors explicit copy rights', () => {
  const rights = { scopeRoots: ['ielts', 'edmicro'], rightsStatus: 'LICENSED', storagePolicy: 'FULL_TEXT_ALLOWED', basis: 'User states rights are held for local-only use.' };
  expect(sourceRights({ sourceId: 'src-pdf', rootId: 'ielts' } as never, rights)).toEqual({
    rightsStatus: 'LICENSED',
    storagePolicy: 'FULL_TEXT_ALLOWED',
    rightsNote: rights.basis,
  });
  expect(sourceRights({ sourceId: 'src-copy', rootId: 'ieos-data-audio', rightsStatus: 'LICENSED', storagePolicy: 'FULL_TEXT_ALLOWED', rightsNote: 'Local-only; redistribution forbidden.' } as never, rights)).toEqual({
    rightsStatus: 'LICENSED',
    storagePolicy: 'FULL_TEXT_ALLOWED',
    rightsNote: 'Local-only; redistribution forbidden.',
  });
});
