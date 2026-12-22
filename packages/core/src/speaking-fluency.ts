export type SpeakingSegment = {
  start: number;
  end: number;
  text: string;
};

export type SpeakingFluencyMetrics = {
  wordCount: number;
  durationSeconds: number;
  wordsPerMinute: number;
  pauseCount: number;
  longestPauseSeconds: number;
  pauseRatio: number;
  fillerCount: number;
  fluencySignals: string[];
};

const LONG_PAUSE_THRESHOLD_SECONDS = 1.2;
const FILLER_REGEX = /\b(um+|uh+|er+|erm+|like|you know)\b/gi;

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function resolveDurationSeconds(segments?: SpeakingSegment[], durationSeconds?: number): number {
  if (typeof durationSeconds === 'number') {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
    return roundTo(durationSeconds, 2);
  }
  if (!segments || segments.length === 0) return 0;
  const maxEnd = segments.reduce((max, segment) => {
    const end = Number.isFinite(segment.end) ? segment.end : 0;
    return Math.max(max, end);
  }, 0);
  return maxEnd > 0 ? roundTo(maxEnd, 2) : 0;
}

export function analyzeSpeakingFluency(
  transcript: string,
  segments?: SpeakingSegment[],
  durationSeconds?: number,
): SpeakingFluencyMetrics {
  const trimmed = transcript.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const effectiveDuration = resolveDurationSeconds(segments, durationSeconds);

  let pauseCount = 0;
  let longestPauseSeconds = 0;
  let totalPauseSeconds = 0;

  if (segments && segments.length > 1) {
    for (let index = 1; index < segments.length; index += 1) {
      const prev = segments[index - 1]!;
      const next = segments[index]!;
      const gap = next.start - prev.end;
      if (Number.isFinite(gap) && gap >= LONG_PAUSE_THRESHOLD_SECONDS) {
        pauseCount += 1;
        totalPauseSeconds += gap;
        if (gap > longestPauseSeconds) {
          longestPauseSeconds = gap;
        }
      }
    }
  }

  longestPauseSeconds = roundTo(longestPauseSeconds, 2);
  const pauseRatio = effectiveDuration > 0
    ? Math.min(1, Math.max(0, roundTo(totalPauseSeconds / effectiveDuration, 3)))
    : 0;

  const fillerMatches = trimmed ? trimmed.match(FILLER_REGEX) : null;
  const fillerCount = fillerMatches ? fillerMatches.length : 0;

  const wordsPerMinute = effectiveDuration > 0 && wordCount > 0
    ? roundTo((wordCount * 60) / effectiveDuration, 1)
    : 0;

  const fluencySignals: string[] = [];

  if (wordCount === 0) {
    fluencySignals.push('Chưa có dữ liệu lời nói để đánh giá độ trôi chảy (no speech detected).');
  } else if (effectiveDuration > 0) {
    if (wordsPerMinute > 0 && wordsPerMinute < 100) {
      fluencySignals.push('Tốc độ nói chậm (< 100 WPM) — nên luyện nối ý mượt hơn để tăng độ trôi chảy (slow pace).');
    } else if (wordsPerMinute > 175) {
      fluencySignals.push('Tốc độ nói khá nhanh (> 175 WPM) — cần giữ nhịp đều và ngắt cụm rõ ràng (fast pace).');
    }

    if (pauseCount >= 3 || pauseRatio >= 0.25) {
      fluencySignals.push(
        `Ngắt quãng dài thường xuyên (${pauseCount} lần >= 1.2s, tối đa ${longestPauseSeconds}s) — hạn chế dừng giữa câu (frequent long pauses).`,
      );
    }

    if (fillerCount >= 4 || fillerCount / wordCount >= 0.08) {
      fluencySignals.push(
        `Lặp từ đệm nhiều (${fillerCount} lần: um/uh/like/you know) — thay bằng từ nối tự nhiên (high filler density).`,
      );
    }

    if (fluencySignals.length === 0) {
      fluencySignals.push('Nhịp độ nói ổn định và cân bằng (balanced steady pace).');
    }
  } else {
    if (fillerCount >= 4 || fillerCount / wordCount >= 0.08) {
      fluencySignals.push(
        `Lặp từ đệm nhiều (${fillerCount} lần: um/uh/like/you know) — thay bằng từ nối tự nhiên (high filler density).`,
      );
    } else {
      fluencySignals.push('Chưa có thời lượng âm thanh để tính tốc độ nói (WPM) và khoảng ngừng.');
    }
  }

  return {
    wordCount,
    durationSeconds: effectiveDuration,
    wordsPerMinute,
    pauseCount,
    longestPauseSeconds,
    pauseRatio,
    fillerCount,
    fluencySignals,
  };
}
