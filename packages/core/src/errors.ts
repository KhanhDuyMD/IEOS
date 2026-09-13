import { vocabularyStatus, type Skill, type VocabularyStatus } from '@ielts/shared';

export type ErrorFinding = {
  skill: Skill;
  category: string;
  subtype: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  fingerprint: string;
  sourceExcerpt: string;
  correction: string;
  explanation: string;
};

export function updateErrorMastery(current: number, status: 'ACTIVE' | 'IMPROVING' | 'MASTERED' | 'REGRESSED', correct: boolean): { masteryScore: number; status: 'ACTIVE' | 'IMPROVING' | 'MASTERED' | 'REGRESSED' } {
  const masteryScore = Math.max(0, Math.min(1, current + (correct ? 0.25 : -0.2)));
  return {
    masteryScore,
    status: correct ? (masteryScore >= 0.8 ? 'MASTERED' : 'IMPROVING') : status === 'MASTERED' ? 'REGRESSED' : 'ACTIVE',
  };
}

export function updateVocabularyProgress(status: VocabularyStatus, masteryScore: number, recalled: boolean, used: boolean): { status: VocabularyStatus; masteryScore: number } {
  const currentIndex = vocabularyStatus.indexOf(status);
  const nextIndex = recalled ? Math.min(vocabularyStatus.length - 1, currentIndex + (used ? 2 : 1)) : Math.max(0, currentIndex - 1);
  return {
    status: vocabularyStatus[nextIndex] ?? 'RECOGNISED',
    masteryScore: Math.max(0, Math.min(1, masteryScore + (recalled ? (used ? 0.2 : 0.12) : -0.15))),
  };
}

function excerpt(response: string, pattern: RegExp): string {
  const match = response.match(pattern);
  return match?.[0]?.slice(0, 160) ?? response.trim().slice(0, 160);
}

export function detectWritingErrors(response: string): ErrorFinding[] {
  const findings: ErrorFinding[] = [];
  if (/\b(people|students|children|companies)\s+(?:is|has)\b/i.test(response)) {
    findings.push({
      skill: 'GRAMMAR',
      category: 'grammar',
      subtype: 'subject_verb_agreement',
      severity: 'MEDIUM',
      fingerprint: 'grammar.subject_verb_agreement',
      sourceExcerpt: excerpt(response, /\b(?:people|students|children|companies)\s+(?:is|has)\b/i),
      correction: 'Match singular and plural subjects with the correct verb.',
      explanation: 'Plural subjects such as people and students normally take are, not is.',
    });
  }
  if (response.trim().split(/\s+/).filter(Boolean).length < 250) {
    findings.push({
      skill: 'WRITING',
      category: 'task_response',
      subtype: 'underdeveloped_response',
      severity: 'HIGH',
      fingerprint: 'writing.underdeveloped_response',
      sourceExcerpt: response.trim().slice(0, 160),
      correction: 'Extend each main idea with explanation and a specific example.',
      explanation: 'A short response often leaves claims unsupported and limits task-response evidence.',
    });
  }
  if (!/\b(for example|for instance|such as)\b/i.test(response)) {
    findings.push({
      skill: 'WRITING',
      category: 'task_response',
      subtype: 'missing_example',
      severity: 'MEDIUM',
      fingerprint: 'writing.missing_example',
      sourceExcerpt: response.trim().slice(0, 160),
      correction: 'Add one concrete example after each major claim.',
      explanation: 'Examples make the relationship between a claim and its support explicit.',
    });
  }
  return findings;
}
