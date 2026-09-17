export const MAX_CUES = 500;

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

export interface CaptionCue {
  start: number;
  end: number;
  text: string;
}

export interface ShadowingSentence {
  start: number;
  end: number;
  text: string;
}

function invalidInput(message: string): Error {
  return new Error(`Invalid shadowing input: ${message}`);
}

export function extractYouTubeVideoId(input: string): string | null {
  let url: URL;

  try {
    url = new URL(input);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    !YOUTUBE_HOSTS.has(host) ||
    url.username ||
    url.password ||
    url.port
  ) {
    return null;
  }

  const candidate = host === 'youtu.be'
    ? url.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/)?.[1]
    : url.searchParams.get('v');

  return candidate && VIDEO_ID_PATTERN.test(candidate) ? candidate : null;
}

function parseTimestamp(value: string): number | null {
  const timestamp = value.trim();
  const fullMatch = timestamp.match(/^(?:(\d{2,}):)?(\d{2}):(\d{2})[.,](\d{3})$/);
  const shortMatch = timestamp.match(/^(\d{2}):(\d{2})[.,](\d{3})$/);
  const hours = fullMatch ? Number(fullMatch[1] ?? 0) : 0;
  const minutes = Number(fullMatch?.[2] ?? shortMatch?.[1]);
  const seconds = Number(fullMatch?.[3] ?? shortMatch?.[2]);
  const milliseconds = Number(fullMatch?.[4] ?? shortMatch?.[3]);

  if (!fullMatch && !shortMatch) {
    return null;
  }

  if (minutes >= 60 || seconds >= 60) {
    return null;
  }

  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + milliseconds;
}

function parseCueBlocks(blocks: string[]): CaptionCue[] {
  const cues: CaptionCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n');
    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex < 0) {
      continue;
    }

    const timing = lines[timingIndex]!.match(/^\s*(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/);
    if (!timing) {
      throw invalidInput('cue timestamp range is malformed');
    }

    const start = parseTimestamp(timing[1]!);
    const end = parseTimestamp(timing[2]!);
    if (start === null || end === null || end <= start) {
      throw invalidInput('cue timestamp range is invalid');
    }

    const text = lines.slice(timingIndex + 1).join(' ').replace(/\s+/g, ' ').trim();
    if (!text) {
      throw invalidInput('cue text is empty');
    }

    const previous = cues[cues.length - 1];
    if (previous && start < previous.end) {
      throw invalidInput('cue ranges overlap or are out of order');
    }

    cues.push({ start, end, text });
    if (cues.length > MAX_CUES) {
      throw invalidInput(`caption count exceeds ${MAX_CUES}`);
    }
  }

  if (cues.length === 0) {
    throw invalidInput('no valid cues found');
  }

  return cues;
}

export function parseCaptions(input: string): CaptionCue[] {
  const normalized = input.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const blocks = normalized.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return parseCueBlocks(blocks);
}

function splitCompleteSentenceText(text: string): { complete: string[]; remainder: string } {
  const complete: string[] = [];
  const boundary = /[.!?]["'”’)]*(?=\s|$)/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = boundary.exec(text)) !== null) {
    const end = match.index + match[0].length;
    const sentence = text.slice(cursor, end).trim();
    if (sentence) complete.push(sentence);
    cursor = end;
    while (/\s/.test(text[cursor] ?? '')) cursor += 1;
  }
  return { complete, remainder: text.slice(cursor).trim() };
}

export function splitCuesIntoSentences(cues: readonly CaptionCue[]): ShadowingSentence[] {
  if (cues.length > MAX_CUES) {
    throw invalidInput(`caption count exceeds ${MAX_CUES}`);
  }

  const sentences: ShadowingSentence[] = [];
  let previousEnd = -1;
  let pendingText = '';
  let pendingStart = 0;
  let pendingEnd = 0;

  for (const cue of cues) {
    if (!Number.isInteger(cue.start) || !Number.isInteger(cue.end) || cue.start < 0 || cue.end <= cue.start) {
      throw invalidInput('cue timestamp range is invalid');
    }
    if (cue.start < previousEnd) {
      throw invalidInput('cue ranges overlap or are out of order');
    }
    previousEnd = cue.end;

    if (!pendingText) pendingStart = cue.start;
    pendingEnd = cue.end;
    const split = splitCompleteSentenceText(pendingText ? `${pendingText} ${cue.text}` : cue.text);
    for (const text of split.complete) {
      sentences.push({ start: pendingStart, end: cue.end, text });
    }
    pendingText = split.remainder;
  }

  if (pendingText) sentences.push({ start: pendingStart, end: pendingEnd, text: pendingText });
  return sentences;
}
