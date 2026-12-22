import { describe, expect, it } from 'vitest';
import { analyzeSpeakingFluency } from './speaking-fluency';

describe('analyzeSpeakingFluency', () => {
  it('computes healthy balanced pace with no long pauses or excessive fillers', () => {
    const transcript = 'I really enjoy reading books in the evening because it helps me unwind after work and learn new perspectives.';
    const segments = [
      { start: 0, end: 4.2, text: 'I really enjoy reading books in the evening' },
      { start: 4.6, end: 9.0, text: 'because it helps me unwind after work and learn new perspectives.' },
    ];

    const metrics = analyzeSpeakingFluency(transcript, segments, 10);

    expect(metrics.wordCount).toBe(19);
    expect(metrics.durationSeconds).toBe(10);
    expect(metrics.wordsPerMinute).toBe(114);
    expect(metrics.pauseCount).toBe(0);
    expect(metrics.longestPauseSeconds).toBe(0);
    expect(metrics.pauseRatio).toBe(0);
    expect(metrics.fillerCount).toBe(0);
    expect(metrics.fluencySignals).toEqual([
      'Nhịp độ nói ổn định và cân bằng (balanced steady pace).',
    ]);
  });

  it('detects slow pace, frequent long pauses (>= 1.2s), and high filler density', () => {
    const transcript = 'Um well like I think uh my city is er very crowded you know.';
    const segments = [
      { start: 0, end: 2.0, text: 'Um well like' },
      { start: 3.5, end: 5.0, text: 'I think uh' },
      { start: 7.0, end: 9.0, text: 'my city is er' },
      { start: 10.4, end: 12.0, text: 'very crowded you know.' },
    ];

    const metrics = analyzeSpeakingFluency(transcript, segments, 15);

    expect(metrics.wordCount).toBe(14);
    expect(metrics.wordsPerMinute).toBe(56);
    expect(metrics.pauseCount).toBe(3);
    expect(metrics.longestPauseSeconds).toBe(2);
    expect(metrics.pauseRatio).toBe(0.327);
    expect(metrics.fillerCount).toBe(5);
    expect(metrics.fluencySignals.some((signal) => signal.includes('slow pace'))).toBe(true);
    expect(metrics.fluencySignals.some((signal) => signal.includes('frequent long pauses'))).toBe(true);
    expect(metrics.fluencySignals.some((signal) => signal.includes('high filler density'))).toBe(true);
  });

  it('detects fast pace (> 175 WPM) and infers duration from segments when omitted', () => {
    const words = Array.from({ length: 40 }, (_, idx) => `word${idx}`).join(' ');
    const segments = [
      { start: 0, end: 6.0, text: words },
      { start: 6.5, end: 12.0, text: 'more' },
    ];

    const metrics = analyzeSpeakingFluency(`${words} more`, segments);

    expect(metrics.durationSeconds).toBe(12);
    expect(metrics.wordsPerMinute).toBe(205);
    expect(metrics.fluencySignals.some((signal) => signal.includes('fast pace'))).toBe(true);
  });

  it('handles empty transcript and zero duration safely', () => {
    const metrics = analyzeSpeakingFluency('   ', [], 0);

    expect(metrics).toEqual({
      wordCount: 0,
      durationSeconds: 0,
      wordsPerMinute: 0,
      pauseCount: 0,
      longestPauseSeconds: 0,
      pauseRatio: 0,
      fillerCount: 0,
      fluencySignals: ['Chưa có dữ liệu lời nói để đánh giá độ trôi chảy (no speech detected).'],
    });
  });
});
