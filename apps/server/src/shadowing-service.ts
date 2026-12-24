import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import {
  shadowingAttemptSnapshotSchema,
  shadowingClipCreateSchema,
  shadowingClipSnapshotSchema,
  shadowingCaptionSchema,
  type ShadowingAttemptSnapshot,
  type ShadowingCaption,
  type ShadowingClipCreateInput,
  type ShadowingClipSnapshot,
} from '@ielts/shared';
import { config } from './config';
import { extractYouTubeVideoId, parseCaptions, splitCuesIntoSentences } from './shadowing-parser';
import { assertMockRecordingFile, mockRecordingMaxBytes, persistMockRecordingFile, recordingFormatFor, removeMockRecordingFile, resolveMockRecordingFile, transcribeLocalAudio } from './stt-service';

const shadowingIdSchema = z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/, 'Invalid Shadowing ID.');
const shadowingAttemptInputSchema = z.object({
  clipId: shadowingIdSchema,
  captionId: shadowingIdSchema,
  audio: z.custom<Buffer>((value) => Buffer.isBuffer(value), 'Audio is required.'),
  mimeType: z.string().trim().min(1).max(100),
  transcribe: z.boolean().default(true),
});

export type ShadowingAttemptInput = z.infer<typeof shadowingAttemptInputSchema>;
export type ShadowingPlayback = { filePath: string; contentType: string };

export class ShadowingServiceError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'ShadowingServiceError';
  }
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function xmlAttribute(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`${name}=["']([^"']+)["']`, 'i'));
  return match?.[1] ? match[1] : null;
}

type UpstreamText = { status: number; contentType: string | null; text: string };

async function fetchText(url: string, init: RequestInit = {}): Promise<UpstreamText | null> {
  try {
    const headers = new Headers(init.headers);
    headers.set('user-agent', headers.get('user-agent') ?? 'IELTS-Study-local/1.0');
    const response = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(15000) });
    return { status: response.status, contentType: response.headers.get('content-type'), text: await response.text() };
  } catch {
    return null;
  }
}

function isUpstreamBlocked(response: UpstreamText | null): boolean {
  return Boolean(
    response &&
    (response.status === 403 || response.status === 429 || (
      response.contentType?.includes('text/html') &&
      /captcha|bot|challenge|unusual traffic/i.test(response.text.slice(0, 5000))
    )),
  );
}

function usableCaptionText(response: UpstreamText | null): string | null {
  const text = response && response.status >= 200 && response.status < 300 ? response.text.trim() : '';
  if (!text) return null;
  try {
    parseCaptions(text);
    return text;
  } catch {
    return null;
  }
}

function captionTrackUrlFromHtml(html: string): string | null {
  const marker = html.indexOf('"captionTracks"');
  if (marker < 0) return null;
  const segment = html.slice(marker, marker + 200000);
  const match = segment.match(/"baseUrl":"((?:\\.|[^"\\])*)"/);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return null;
  }
}

function captionTrackUrlFromInnertube(body: string): string | null {
  try {
    const payload = JSON.parse(body) as {
      captions?: {
        playerCaptionsTracklistRenderer?: {
          captionTracks?: Array<{ languageCode?: unknown; baseUrl?: unknown }>;
        };
      };
    };
    const track = payload.captions?.playerCaptionsTracklistRenderer?.captionTracks?.find((item) => (
      typeof item.languageCode === 'string' && /^en(?:-|$)/i.test(item.languageCode)
    ));
    return typeof track?.baseUrl === 'string' && track.baseUrl ? track.baseUrl : null;
  } catch {
    return null;
  }
}

export async function fetchEnglishCaptions(videoId: string): Promise<string> {
  let upstreamBlocked = false;
  let innertubeMissingBaseUrl = false;
  const readCaption = async (url: string): Promise<string | null> => {
    const response = await fetchText(url);
    upstreamBlocked ||= isUpstreamBlocked(response);
    return usableCaptionText(response);
  };

  const trackListResponse = await fetchText(`https://www.youtube.com/api/timedtext?type=list&v=${encodeURIComponent(videoId)}`);
  upstreamBlocked ||= isUpstreamBlocked(trackListResponse);
  const trackList = trackListResponse?.text ?? '';
  const tags = [...trackList.matchAll(/<track\b[^>]*>/gi)].map((match) => match[0]);
  const englishTag = tags.find((tag) => /^(?:en|en-US|en-GB)$/i.test(xmlAttribute(tag, 'lang_code') ?? ''));
  const language = englishTag ? xmlAttribute(englishTag, 'lang_code') : null;
  if (language) {
    const caption = await readCaption(`https://www.youtube.com/api/timedtext?v=${encodeURIComponent(videoId)}&lang=${encodeURIComponent(language)}&fmt=vtt`);
    if (caption) return caption;
  }

  for (const url of [
    `https://www.youtube.com/api/timedtext?v=${encodeURIComponent(videoId)}&lang=en&fmt=vtt`,
    `https://www.youtube.com/api/timedtext?v=${encodeURIComponent(videoId)}&lang=en&kind=asr&fmt=vtt`,
    `https://video.google.com/timedtext?v=${encodeURIComponent(videoId)}&lang=en&fmt=vtt`,
  ]) {
    const caption = await readCaption(url);
    if (caption) return caption;
  }

  const innertubeResponse = await fetchText(
    'https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8&prettyPrint=false',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_5 like Mac OS X)', 'x-youtube-client-name': '5', 'x-youtube-client-version': '20.10.4' },
      body: JSON.stringify({ context: { client: { clientName: 'IOS', clientVersion: '20.10.4', hl: 'en', gl: 'US' } }, videoId, contentCheckOk: true, racyCheckOk: true }),
    },
  );
  upstreamBlocked ||= isUpstreamBlocked(innertubeResponse);
  const innertubeTrackUrl = captionTrackUrlFromInnertube(innertubeResponse?.text ?? '');
  innertubeMissingBaseUrl = Boolean(innertubeResponse && !innertubeTrackUrl);
  if (innertubeTrackUrl) {
    const caption = await readCaption(`${innertubeTrackUrl}${innertubeTrackUrl.includes('?') ? '&' : '?'}fmt=vtt`);
    if (caption) return caption;
  }

  const htmlResponse = await fetchText(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`);
  upstreamBlocked ||= isUpstreamBlocked(htmlResponse);
  const html = htmlResponse?.text ?? '';
  const trackUrl = captionTrackUrlFromHtml(html);
  if (trackUrl) {
    const caption = await readCaption(`${trackUrl}${trackUrl.includes('?') ? '&' : '?'}fmt=vtt`);
    if (caption) return caption;
  }
  const message = upstreamBlocked
    ? 'YouTube đang chặn truy cập phụ đề upstream (HTTP 429 hoặc bot challenge); Innertube không có baseUrl phụ đề dùng được. Dán nội dung VTT/SRT để tiếp tục.'
    : innertubeMissingBaseUrl
    ? 'YouTube không cung cấp phụ đề tiếng Anh công khai (timedtext trả rỗng và Innertube không có baseUrl dùng được). Dán nội dung VTT/SRT để tiếp tục.'
    : 'YouTube không cung cấp phụ đề tiếng Anh công khai hoặc endpoint timedtext trả rỗng. Dán nội dung VTT/SRT để tiếp tục.';
  throw new ShadowingServiceError(422, 'SHADOWING_CAPTIONS_UNAVAILABLE', message);
}

function sentenceCaptions(captionText: string): ShadowingCaption[] {
  const cues = parseCaptions(captionText);
  return shadowingCaptionSchema.array().max(500).parse(
    splitCuesIntoSentences(cues).map((sentence, index) => ({
      id: `sentence-${index + 1}`,
      startMs: sentence.start,
      endMs: sentence.end,
      text: sentence.text,
    })),
  );
}

function clipSnapshot(row: { id: string; youtubeVideoId: string; sourceUrl: string; title: string | null; captionsJson: string; createdAt: Date }): ShadowingClipSnapshot {
  const captions = shadowingCaptionSchema.array().max(500).parse(parseJson<unknown>(row.captionsJson, []));
  return shadowingClipSnapshotSchema.parse({ id: row.id, youtubeVideoId: row.youtubeVideoId, sourceUrl: row.sourceUrl, title: row.title, captions, createdAt: row.createdAt.toISOString() });
}

export async function createShadowingClip(prisma: PrismaClient, input: ShadowingClipCreateInput): Promise<ShadowingClipSnapshot> {
  const parsed = shadowingClipCreateSchema.parse(input);
  const videoId = extractYouTubeVideoId(parsed.youtubeUrl);
  if (!videoId) throw new ShadowingServiceError(400, 'SHADOWING_YOUTUBE_URL_INVALID', 'Chỉ hỗ trợ URL YouTube hợp lệ.');
  const captionText = parsed.captionsText?.trim() || await fetchEnglishCaptions(videoId);
  let captions: ShadowingCaption[];
  try {
    captions = sentenceCaptions(captionText);
  } catch (error) {
    if (error instanceof ShadowingServiceError) throw error;
    throw new ShadowingServiceError(422, 'SHADOWING_CAPTIONS_INVALID', 'Phụ đề không đúng định dạng VTT/SRT hoặc không có câu hợp lệ.');
  }
  const row = await prisma.shadowingClip.upsert({
    where: { learnerId_youtubeVideoId: { learnerId: config.learnerId, youtubeVideoId: videoId } },
    update: { sourceUrl: parsed.youtubeUrl, title: parsed.title?.trim() || null, captionsJson: JSON.stringify(captions) },
    create: { learnerId: config.learnerId, youtubeVideoId: videoId, sourceUrl: parsed.youtubeUrl, title: parsed.title?.trim() || null, captionsJson: JSON.stringify(captions) },
  });
  return clipSnapshot(row);
}

export async function getShadowingClips(prisma: PrismaClient): Promise<ShadowingClipSnapshot[]> {
  const rows = await prisma.shadowingClip.findMany({ where: { learnerId: config.learnerId }, orderBy: { updatedAt: 'desc' }, take: 50 });
  return rows.map(clipSnapshot);
}

export async function getShadowingClip(prisma: PrismaClient, clipId: string): Promise<ShadowingClipSnapshot> {
  const id = shadowingIdSchema.safeParse(clipId);
  if (!id.success) throw new ShadowingServiceError(400, 'SHADOWING_CLIP_ID_INVALID', 'Shadowing clip ID is invalid.');
  const row = await prisma.shadowingClip.findFirst({ where: { id: id.data, learnerId: config.learnerId } });
  if (!row) throw new ShadowingServiceError(404, 'SHADOWING_CLIP_NOT_FOUND', 'Shadowing clip not found.');
  return clipSnapshot(row);
}

function shadowingRecordingSessionId(clipId: string): string {
  return `shadow-${clipId}`;
}

function recordingRef(attemptId: string): string {
  return `/api/v1/shadowing/attempts/${encodeURIComponent(attemptId)}/audio`;
}

function attemptError(metadataJson: string): string | null {
  const value = parseJson<Record<string, unknown>>(metadataJson, {}).error;
  return typeof value === 'string' ? value : null;
}

function attemptSnapshot(row: { id: string; clipId: string; captionId: string; targetText: string; status: string; audioPath: string | null; transcript: string | null; durationMs: number | null; metadataJson: string }): ShadowingAttemptSnapshot {
  return shadowingAttemptSnapshotSchema.parse({
    id: row.id,
    clipId: row.clipId,
    captionId: row.captionId,
    targetText: row.targetText,
    status: row.status === 'COMPLETED' || row.status === 'FAILED' ? row.status : 'ACTIVE',
    recordingRef: row.audioPath ? recordingRef(row.id) : null,
    transcript: row.transcript,
    durationMs: row.durationMs,
    error: attemptError(row.metadataJson),
  });
}

export async function saveShadowingAttempt(prisma: PrismaClient, input: ShadowingAttemptInput): Promise<ShadowingAttemptSnapshot> {
  const parsed = shadowingAttemptInputSchema.parse(input);
  if (parsed.audio.length === 0) throw new ShadowingServiceError(400, 'SHADOWING_AUDIO_EMPTY', 'Audio is empty.');
  if (parsed.audio.length > mockRecordingMaxBytes) throw new ShadowingServiceError(413, 'SHADOWING_AUDIO_TOO_LARGE', 'Audio exceeds the 25 MB limit.');
  const format = recordingFormatFor(parsed.mimeType);
  if (!format) throw new ShadowingServiceError(415, 'SHADOWING_AUDIO_TYPE_UNSUPPORTED', 'Only WebM, WAV, OGG, or MP4 audio are supported.');
  const clip = await getShadowingClip(prisma, parsed.clipId);
  const caption = clip.captions.find((item) => item.id === parsed.captionId);
  if (!caption) throw new ShadowingServiceError(400, 'SHADOWING_CAPTION_NOT_FOUND', 'Shadowing sentence does not belong to this clip.');
  const attemptId = randomUUID();
  const stored = await persistMockRecordingFile(shadowingRecordingSessionId(clip.id), attemptId, parsed.audio, parsed.mimeType);
  let row;
  try {
    row = await prisma.shadowingAttempt.create({
      data: {
        id: attemptId,
        learnerId: config.learnerId,
        clipId: clip.id,
        captionId: caption.id,
        targetText: caption.text,
        audioPath: stored.relativePath,
        status: 'ACTIVE',
        metadataJson: JSON.stringify({ contentType: stored.contentType, bytes: stored.bytes, sha256: stored.sha256 }),
      },
    });
  } catch (error) {
    await removeMockRecordingFile(stored.filePath).catch(() => undefined);
    throw error;
  }
  if (parsed.transcribe) {
    try {
      const transcript = await transcribeLocalAudio(parsed.audio, parsed.mimeType);
      row = await prisma.shadowingAttempt.update({ where: { id: attemptId }, data: { status: 'COMPLETED', transcript: transcript.text.trim() || null, durationMs: transcript.duration === null ? null : Math.round(transcript.duration * 1000), sttProvider: 'faster-whisper-local', sttModel: 'faster-whisper-base', completedAt: new Date() } });
    } catch {
      row = await prisma.shadowingAttempt.update({ where: { id: attemptId }, data: { status: 'FAILED', metadataJson: JSON.stringify({ ...parseJson<Record<string, unknown>>(row.metadataJson, {}), error: 'STT_FAILED' }) } });
    }
  } else {
    row = await prisma.shadowingAttempt.update({ where: { id: attemptId }, data: { status: 'COMPLETED', completedAt: new Date() } });
  }
  return attemptSnapshot(row);
}

export async function getShadowingAttemptAudio(prisma: PrismaClient, attemptId: string): Promise<ShadowingPlayback> {
  const id = shadowingIdSchema.safeParse(attemptId);
  if (!id.success) throw new ShadowingServiceError(404, 'SHADOWING_AUDIO_NOT_FOUND', 'Shadowing recording not found.');
  const row = await prisma.shadowingAttempt.findFirst({ where: { id: id.data, learnerId: config.learnerId }, select: { id: true, clipId: true, audioPath: true } });
  if (!row?.audioPath) throw new ShadowingServiceError(404, 'SHADOWING_AUDIO_NOT_FOUND', 'Shadowing recording not found.');
  const stored = resolveMockRecordingFile(shadowingRecordingSessionId(row.clipId), row.id, row.audioPath);
  if (!stored || !(await assertMockRecordingFile(stored.filePath))) throw new ShadowingServiceError(404, 'SHADOWING_AUDIO_NOT_FOUND', 'Shadowing recording not found.');
  return stored;
}
