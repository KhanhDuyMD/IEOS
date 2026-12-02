import { describe, expect, it } from 'vitest';
import { calculateOverallBand, compareWritingAssessments, detectWritingErrors, buildStudyAllocation, updateErrorMastery, updateVocabularyProgress } from './index';

describe('IELTS core', () => {
  it('rounds overall band to IELTS half bands', () => {
    expect(calculateOverallBand([6, 6.5, 7, 6.5])).toBe(6.5);
    expect(calculateOverallBand([6, 6, 6.5, 6.5])).toBe(6.5);
  });

  it('aggregates repeated writing errors by stable fingerprint', () => {
    const findings = detectWritingErrors('People is affected by pollution. This is a short response.');
    expect(findings.map((finding) => finding.fingerprint)).toEqual([
      'grammar.subject_verb_agreement',
      'writing.underdeveloped_response',
      'writing.missing_example',
    ]);
  });

  it('does not flag valid singular agreement', () => {
    expect(detectWritingErrors('Government is responsible for policy. For example, citizens can participate.').some((finding) => finding.category === 'grammar')).toBe(false);
  });

  it('allocates daily study time to highest priorities', () => {
    const allocation = buildStudyAllocation([
      { skill: 'WRITING', estimatedBand: 5, targetBand: 6.5, confidence: 0.4, activeErrorCount: 3 },
      { skill: 'READING', estimatedBand: 6.5, targetBand: 7, confidence: 0.8, activeErrorCount: 0 },
      { skill: 'LISTENING', estimatedBand: 6.5, targetBand: 7, confidence: 0.8, activeErrorCount: 0 },
    ]);
    expect(allocation[0]?.skill).toBe('WRITING');
    expect(allocation.reduce((sum, item) => sum + item.minutes, 0)).toBe(50);
    expect(allocation[0]?.objective).toContain('Band 5.0→5.5');
    expect(allocation[1]?.objective).toContain('Band 6.5→7.0+');
  });

  it('moves error mastery through review states', () => {
    expect(updateErrorMastery(0.6, 'ACTIVE', true)).toEqual({ masteryScore: 0.85, status: 'MASTERED' });
    expect(updateErrorMastery(0.9, 'MASTERED', false)).toEqual({ masteryScore: 0.7, status: 'REGRESSED' });
  });

  it('compares independent writing drafts by criteria and fingerprints', () => {
    const assessment = (band: number, grammar: number) => ({
      overallBand: band,
      taskResponse: band,
      coherenceCohesion: band,
      lexicalResource: band,
      grammaticalRangeAccuracy: grammar,
      confidence: 0.8,
      strengths: [],
      priorityProblems: [],
      evidence: [],
      recommendedFocus: [],
    });
    const comparison = compareWritingAssessments(assessment(5, 4), assessment(5.5, 5), ['writing.missing_example', 'grammar.article_usage'], ['grammar.article_usage']);
    expect(comparison.improved).toContain('Grammatical Range and Accuracy');
    expect(comparison.persistent).toEqual(['grammar.article_usage']);
    expect(comparison.resolved).toEqual(['writing.missing_example']);
  });

  it('does not mark vocabulary mastered after one recall', () => {
    expect((updateVocabularyProgress('RECOGNISED', 0, true, false)).status).toBe('UNDERSTOOD');
    expect((updateVocabularyProgress('RECOGNISED', 0, true, true)).status).toBe('RETRIEVABLE');
  });
});
