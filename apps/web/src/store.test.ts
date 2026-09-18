import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from './store';

const latest = {
  groupId: 'diagnostic-fixture',
  status: 'COMPLETED' as const,
  items: [{ skill: 'LISTENING' as const, isCorrect: true, feedback: 'Đúng.' }],
  scored: 1,
  total: 1,
};

describe('latest Diagnostic hydration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAppStore.setState({ diagnosticLatest: null, error: null });
  });

  it('hydrates result from the API response envelope', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ result: latest }), { status: 200 })));

    await useAppStore.getState().loadLatestDiagnostic();

    expect(useAppStore.getState().diagnosticLatest).toEqual(latest);
  });
});
