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

export const SHADOWING_ALIGNMENT_MAX_RAW_TEXT_LENGTH = 20_000;
const maxTokenCount = 2_000;
const maxMatrixCells = 1_000_000;
export const SHADOWING_ALIGNMENT_TOO_LARGE_CODE = 'SHADOWING_ALIGNMENT_TOO_LARGE';

const tokenPattern = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

function normalizedTokens(text: string | null): string[] {
  return text?.normalize('NFKC').toLowerCase().match(tokenPattern)?.map((token) => token.replaceAll('’', "'")) ?? [];
}

export function isShadowingAlignmentTooLarge(input: ShadowingAlignmentInput): boolean {
  if (input.targetText.length > SHADOWING_ALIGNMENT_MAX_RAW_TEXT_LENGTH
    || (input.transcript?.length ?? 0) > SHADOWING_ALIGNMENT_MAX_RAW_TEXT_LENGTH) return true;

  const targetLength = normalizedTokens(input.targetText).length;
  const transcriptLength = normalizedTokens(input.transcript).length;
  return targetLength > maxTokenCount || transcriptLength > maxTokenCount
    || (targetLength + 1) * (transcriptLength + 1) > maxMatrixCells;
}

export class ShadowingAlignmentTooLargeError extends Error {
  readonly status = 422;
  readonly code = SHADOWING_ALIGNMENT_TOO_LARGE_CODE;

  constructor() {
    super('Shadowing alignment input exceeds configured limits.');
    this.name = 'ShadowingAlignmentTooLargeError';
  }
}

export function alignShadowingTranscript(input: ShadowingAlignmentInput): ShadowingAlignmentResult {
  if (isShadowingAlignmentTooLarge(input)) throw new ShadowingAlignmentTooLargeError();

  const target = normalizedTokens(input.targetText);
  const transcript = normalizedTokens(input.transcript);
  const lcs = Array.from({ length: target.length + 1 }, () => new Array<number>(transcript.length + 1).fill(0));

  // ponytail: 1,000,000-cell cap; switch to linear-space LCS if larger inputs are needed.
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
