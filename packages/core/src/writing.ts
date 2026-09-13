import type { WritingAssessment, WritingComparison } from '@ielts/shared';

export function compareWritingAssessments(before: WritingAssessment, after: WritingAssessment, beforeErrors: readonly string[], afterErrors: readonly string[]): WritingComparison {
  const values: Array<[string, number, number]> = [
    ['Task Response', before.taskResponse, after.taskResponse],
    ['Coherence and Cohesion', before.coherenceCohesion, after.coherenceCohesion],
    ['Lexical Resource', before.lexicalResource, after.lexicalResource],
    ['Grammatical Range and Accuracy', before.grammaticalRangeAccuracy, after.grammaticalRangeAccuracy],
  ];
  const criteria = values.map(([criterion, previous, next]) => ({ criterion, before: previous, after: next, delta: Number((next - previous).toFixed(1)) }));
  const beforeSet = new Set(beforeErrors);
  const afterSet = new Set(afterErrors);
  return {
    beforeOverallBand: before.overallBand,
    afterOverallBand: after.overallBand,
    criteria,
    improved: criteria.filter((item) => item.delta >= 0.5).map((item) => item.criterion),
    persistent: [...afterSet].filter((item) => beforeSet.has(item)),
    resolved: [...beforeSet].filter((item) => !afterSet.has(item)),
  };
}
