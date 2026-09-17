import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TutorChatRequest } from '@ielts/shared';

const mocks = vi.hoisted(() => ({
  getProviderConfig: vi.fn(),
  recordAgentRun: vi.fn(),
  searchTutorContext: vi.fn(),
  structured: vi.fn(),
}));

vi.mock('@ielts/ai-core', () => ({
  createProvider: vi.fn(() => ({ type: 'MOCK', model: 'mock-tutor', structured: mocks.structured })),
}));
vi.mock('./agent-log', () => ({ recordAgentRun: mocks.recordAgentRun }));
vi.mock('./repositories', () => ({ getProviderConfig: mocks.getProviderConfig }));
vi.mock('./retrieval-service', () => ({ searchTutorContext: mocks.searchTutorContext }));

import { answerTutorChat } from './tutor-service';

const input: TutorChatRequest = {
  skill: 'GRAMMAR',
  messages: [{ role: 'user', content: 'Explain conditionals.' }],
};

describe('Tutor chat reliability', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getProviderConfig.mockResolvedValue(null);
    mocks.recordAgentRun.mockResolvedValue(undefined);
  });

  it('logs retrieval failures as failed runs instead of returning no-source', async () => {
    mocks.searchTutorContext.mockRejectedValue(new Error('FTS unavailable'));

    await expect(answerTutorChat({} as never, input)).rejects.toThrow('Tutor context retrieval failed: FTS unavailable');

    expect(mocks.structured).not.toHaveBeenCalled();
    expect(mocks.recordAgentRun).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ status: 'FAILED', errorMessage: 'Tutor context retrieval failed: FTS unavailable' }),
    );
  });

  it('returns retrieved citations and grounded state unchanged on success', async () => {
    const citations = [{
      chunkId: 'chunk-1',
      sourceTitle: 'Grammar lesson',
      sourcePath: 'lesson.md',
      locator: 'p. 2',
      quote: 'Use the past perfect for an earlier past action.',
      score: 0.9,
    }];
    mocks.searchTutorContext.mockResolvedValue(citations);
    mocks.structured.mockResolvedValue({ reply: 'Use this form.', grounded: false, citations: [] });

    await expect(answerTutorChat({} as never, input)).resolves.toEqual({
      reply: 'Use this form.',
      grounded: true,
      citations,
    });
    expect(mocks.recordAgentRun).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ status: 'SUCCESS', outputSummary: 'Tutor reply 14 chars' }),
    );
  });
});
