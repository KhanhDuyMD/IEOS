import { describe, expect, it } from 'vitest';
import {
  extractYouTubeVideoId,
  parseCaptions,
  splitCuesIntoSentences,
} from './shadowing-parser';

describe('shadowing parser', () => {
  it('extracts exactly 11-character IDs from supported YouTube hosts', () => {
    expect(extractYouTubeVideoId('https://youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://m.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('rejects unsupported hosts and IDs with anything other than 11 URL-safe characters', () => {
    expect(extractYouTubeVideoId('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYouTubeVideoId('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYouTubeVideoId('ftp://youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYouTubeVideoId('https://youtube.com/watch?v=dQw4w9WgXc')).toBeNull();
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ/extra')).toBeNull();
  });

  it('parses WebVTT and SRT timestamp formats and normalizes cue text', () => {
    expect(parseCaptions(`WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello\nworld!\n\n2\n00:00:03,000 --> 00:00:04,250\nNext cue.`)).toEqual([
      { start: 1000, end: 2500, text: 'Hello world!' },
      { start: 3000, end: 4250, text: 'Next cue.' },
    ]);
    expect(parseCaptions('00:01.000 --> 00:02.000\nShort WebVTT cue.')).toEqual([
      { start: 1000, end: 2000, text: 'Short WebVTT cue.' },
    ]);
  });

  it('rejects invalid, overlapping, empty, and over-limit cues', () => {
    expect(() => parseCaptions('00:00:02.000 --> 00:00:01.000\nBad')).toThrow();
    expect(() => parseCaptions('00:00:01.000 --> 00:00:03.000\nOne\n\n00:00:02.000 --> 00:00:04.000\nTwo')).toThrow();
    expect(() => parseCaptions('00:00:01.000 --> 00:00:02.000\n   ')).toThrow();

    const timestamp = (totalSeconds: number) => {
      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;
      return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.000`;
    };
    const cues = Array.from({ length: 501 }, (_, index) => {
      return `${timestamp(index)} --> ${timestamp(index + 1)}\nCue ${index}`;
    }).join('\n\n');
    expect(() => parseCaptions(cues)).toThrow();
  });

  it('splits sentences without empty output and preserves cue timing', () => {
    expect(splitCuesIntoSentences([
      { start: 1000, end: 5000, text: 'First sentence. Second sentence!  ' },
      { start: 6000, end: 7000, text: 'Question? Yes.' },
    ])).toEqual([
      { start: 1000, end: 5000, text: 'First sentence.' },
      { start: 1000, end: 5000, text: 'Second sentence!' },
      { start: 6000, end: 7000, text: 'Question?' },
      { start: 6000, end: 7000, text: 'Yes.' },
    ]);
    expect(splitCuesIntoSentences([])).toEqual([]);
  });

  it('joins a sentence split across caption cues', () => {
    expect(splitCuesIntoSentences([
      { start: 1000, end: 2000, text: 'This sentence is' },
      { start: 2000, end: 3500, text: 'split across cues. Next one.' },
    ])).toEqual([
      { start: 1000, end: 3500, text: 'This sentence is split across cues.' },
      { start: 1000, end: 3500, text: 'Next one.' },
    ]);
  });
});
