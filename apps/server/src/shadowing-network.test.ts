import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createShadowingClip } from './shadowing-service';

const youtubeVideoId = 'dQw4w9WgXcQ';
const youtubeUrl = `https://youtu.be/${youtubeVideoId}`;
const timedTextListUrl = `https://www.youtube.com/api/timedtext?type=list&v=${youtubeVideoId}`;
const directEnglishUrl = `https://www.youtube.com/api/timedtext?v=${youtubeVideoId}&lang=en&fmt=vtt`;
const directAsrUrl = `https://www.youtube.com/api/timedtext?v=${youtubeVideoId}&lang=en&kind=asr&fmt=vtt`;
const googleTimedTextUrl = `https://video.google.com/timedtext?v=${youtubeVideoId}&lang=en&fmt=vtt`;
const innertubeUrl = 'https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8&prettyPrint=false';
const watchUrl = `https://www.youtube.com/watch?v=${youtubeVideoId}`;
const fetchMock = vi.fn();

function response(body: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'text/plain' }),
    text: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

function prisma() {
  const upsert = vi
    .fn()
    .mockImplementation(
      async ({
        create,
      }: {
        create: {
          youtubeVideoId: string;
          sourceUrl: string;
          title: string | null;
          captionsJson: string;
        };
      }) => ({
        id: 'clip-1',
        youtubeVideoId: create.youtubeVideoId,
        sourceUrl: create.sourceUrl,
        title: create.title,
        captionsJson: create.captionsJson,
        createdAt: new Date('2026-09-16T00:00:00.000Z'),
      }),
    );
  return { db: { shadowingClip: { upsert } } as never, upsert };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('YouTube caption fetch', () => {
  it('falls back from an empty timedtext list to watch metadata', async () => {
    const { db, upsert } = prisma();
    fetchMock.mockResolvedValue(response(''));

    await expect(createShadowingClip(db, { youtubeUrl })).rejects.toMatchObject({
      status: 422,
      code: 'SHADOWING_CAPTIONS_UNAVAILABLE',
    });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      timedTextListUrl,
      directEnglishUrl,
      directAsrUrl,
      googleTimedTextUrl,
      innertubeUrl,
      watchUrl,
    ]);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('treats a rate-limited watch response as unavailable captions', async () => {
    const { db, upsert } = prisma();
    fetchMock
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response('Too Many Requests', 429));

    await expect(createShadowingClip(db, { youtubeUrl })).rejects.toMatchObject({
      status: 422,
      code: 'SHADOWING_CAPTIONS_UNAVAILABLE',
    });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      timedTextListUrl,
      directEnglishUrl,
      directAsrUrl,
      googleTimedTextUrl,
      innertubeUrl,
      watchUrl,
    ]);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('uses a usable caption track from an Innertube watch response', async () => {
    const { db, upsert } = prisma();
    const trackUrl = `https://www.youtube.com/api/timedtext?lang=en&v=${youtubeVideoId}`;
    const innertubeResponse = JSON.stringify({
      captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: trackUrl }] } },
    });
    fetchMock
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(innertubeResponse.replace('"baseUrl"', '"languageCode":"en","baseUrl"')))
      .mockResolvedValueOnce(response('00:00:01.000 --> 00:00:02.000\nKeep learning.'));

    const result = await createShadowingClip(db, { youtubeUrl });

    expect(result.captions).toEqual([
      { id: 'sentence-1', startMs: 1000, endMs: 2000, text: 'Keep learning.' },
    ]);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      timedTextListUrl,
      directEnglishUrl,
      directAsrUrl,
      googleTimedTextUrl,
      innertubeUrl,
      `${trackUrl}&fmt=vtt`,
    ]);
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('rejects a malformed caption track without fetching it', async () => {
    const { db, upsert } = prisma();
    const malformedWatchResponse =
      '{"captions":{"playerCaptionsTracklistRenderer":{"captionTracks":[{"baseUrl":"https://www.youtube.com/api/timedtext?lang=en\\q"}]}}}';
    fetchMock
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(response(malformedWatchResponse));

    await expect(createShadowingClip(db, { youtubeUrl })).rejects.toMatchObject({
      status: 422,
      code: 'SHADOWING_CAPTIONS_UNAVAILABLE',
    });
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('uses supplied captionsText without network access', async () => {
    const { db, upsert } = prisma();

    const result = await createShadowingClip(db, {
      youtubeUrl,
      captionsText: '00:00:01.000 --> 00:00:02.000\nUse this fallback.',
    });

    expect(result.captions).toEqual([
      { id: 'sentence-1', startMs: 1000, endMs: 2000, text: 'Use this fallback.' },
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});
