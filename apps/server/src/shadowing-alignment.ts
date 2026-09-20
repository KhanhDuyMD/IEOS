export type ShadowingAlignmentInput = {
  targetText: string;
  transcript: string | null;
  durationMs?: number | null;
};

export type ShadowingAlignmentResult = {
  matchedWords: string[];
  omissions: string[];
  additions: string[];
  coverage: number;
  wpm: number | null;
  pause: null;
};

const tokenPattern = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

function normalizedTokens(text: string | null): string[] {
  return text?.normalize('NFKC').toLowerCase().match(tokenPattern)?.map((token) => token.replaceAll('’', "'")) ?? [];
}

export function alignShadowingTranscript(input: ShadowingAlignmentInput): ShadowingAlignmentResult {
  const target = normalizedTokens(input.targetText);
  const transcript = normalizedTokens(input.transcript);
  const lcs = Array.from({ length: target.length + 1 }, () => new Array<number>(transcript.length + 1).fill(0));

  // ponytail: O(target * transcript) DP, bounded by caption/transcript limits; optimize only if profiling finds cost.
  for (let targetIndex = target.length - 1; targetIndex >= 0; targetIndex -= 1) {
    for (let transcriptIndex = transcript.length - 1; transcriptIndex >= 0; transcriptIndex -= 1) {
      lcs[targetIndex]![transcriptIndex] = target[targetIndex] === transcript[transcriptIndex]
        ? lcs[targetIndex + 1]![transcriptIndex + 1]! + 1
        : Math.max(lcs[targetIndex + 1]![transcriptIndex]!, lcs[targetIndex]![transcriptIndex + 1]!);
    }
  }

  const matchedWords: string[] = [];
  const omissions: string[] = [];
  const additions: string[] = [];
  let targetIndex = 0;
  let transcriptIndex = 0;
  while (targetIndex < target.length && transcriptIndex < transcript.length) {
    const targetWord = target[targetIndex]!;
    const transcriptWord = transcript[transcriptIndex]!;
    if (targetWord === transcriptWord) {
      matchedWords.push(targetWord);
      targetIndex += 1;
      transcriptIndex += 1;
    } else if (lcs[targetIndex + 1]![transcriptIndex]! >= lcs[targetIndex]![transcriptIndex + 1]!) {
      omissions.push(targetWord);
      targetIndex += 1;
    } else {
      additions.push(transcriptWord);
      transcriptIndex += 1;
    }
  }
  omissions.push(...target.slice(targetIndex));
  additions.push(...transcript.slice(transcriptIndex));

  const durationMs = input.durationMs;
  return {
    matchedWords,
    omissions,
    additions,
    coverage: target.length === 0 ? 0 : matchedWords.length / target.length,
    wpm: typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > 0
      ? Math.round(transcript.length * 60000 / durationMs)
      : null,
    pause: null,
  };
}
