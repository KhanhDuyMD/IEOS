import { create } from 'zustand';
import type { DashboardSnapshot, ErrorPatternSnapshot, ProfileUpdate, ProviderConfigInput, WritingAssessment, WritingComparison } from '@ielts/shared';

type PracticeResult = {
  sessionId: string;
  wordCount: number;
  assessment: WritingAssessment;
  findings: ErrorPatternSnapshot[] | Array<Record<string, unknown>>;
  feedback: string;
  comparison: WritingComparison | null;
  planId: string;
};

type ProgressSnapshot = {
  skills: Array<{ skill: string; band: number; target: number; confidence: number }>;
  history: Array<{ skill: string; band: number; createdAt: string }>;
  activity: Array<{ date: string; skill: string; status: string }>;
};

type ProviderView = ProviderConfigInput & { apiKeyConfigured: boolean };
type WritingExercise = { id: string; title: string; promptMarkdown: string; skill: string; exerciseType: string };

type AppState = {
  dashboard: DashboardSnapshot | null;
  progress: ProgressSnapshot | null;
  errors: ErrorPatternSnapshot[];
  provider: ProviderView | null;
  writingExercise: WritingExercise | null;
  loading: boolean;
  error: string | null;
  loadDashboard: () => Promise<void>;
  loadProgress: () => Promise<void>;
  loadErrors: () => Promise<void>;
  loadProvider: () => Promise<void>;
  loadWritingExercise: () => Promise<void>;
  reviewError: (id: string, correct: boolean) => Promise<void>;
  updateProfile: (input: ProfileUpdate) => Promise<void>;
  saveProvider: (input: ProviderConfigInput) => Promise<void>;
  testProvider: (input: ProviderConfigInput) => Promise<{ ok: boolean; message: string }>;
  startWriting: () => Promise<{ id: string }>;
  submitWriting: (sessionId: string, response: string, draftNumber: number) => Promise<PracticeResult>;
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { headers: { 'content-type': 'application/json' }, ...init });
  const body = (await response.json()) as T & { error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? 'API request failed');
  return body;
}

export const useAppStore = create<AppState>((set) => ({
  dashboard: null,
  progress: null,
  errors: [],
  provider: null,
  writingExercise: null,
  loading: false,
  error: null,
  loadDashboard: async () => {
    set({ loading: true, error: null });
    try {
      set({ dashboard: await api<DashboardSnapshot>('/api/v1/dashboard'), loading: false });
    } catch (error) {
      set({ loading: false, error: error instanceof Error ? error.message : 'Không tải được dữ liệu.' });
    }
  },
  loadProgress: async () => {
    try {
      set({ progress: await api<ProgressSnapshot>('/api/v1/progress') });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được tiến độ.' });
    }
  },
  loadErrors: async () => {
    try {
      const result = await api<{ patterns: ErrorPatternSnapshot[] }>('/api/v1/errors');
      set({ errors: result.patterns });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được error notebook.' });
    }
  },
  loadProvider: async () => {
    try {
      const result = await api<{ provider: ProviderView }>('/api/v1/settings/provider');
      set({ provider: result.provider });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được cấu hình AI.' });
    }
  },
  loadWritingExercise: async () => {
    try {
      set({ writingExercise: await api<WritingExercise>('/api/v1/practice/writing/exercise') });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được đề Writing.' });
    }
  },
  reviewError: async (id, correct) => {
    await api(`/api/v1/errors/${id}/review`, { method: 'POST', body: JSON.stringify({ correct }) });
    await useAppStore.getState().loadErrors();
  },
  updateProfile: async (input) => {
    await api('/api/v1/profile', { method: 'PATCH', body: JSON.stringify(input) });
    await useAppStore.getState().loadDashboard();
  },
  saveProvider: async (input) => {
    const result = await api<{ provider: ProviderView }>('/api/v1/settings/provider', { method: 'PUT', body: JSON.stringify(input) });
    set({ provider: result.provider });
  },
  testProvider: (input) => api<{ ok: boolean; message: string }>('/api/v1/settings/provider/test', { method: 'POST', body: JSON.stringify(input) }),
  startWriting: () => api<{ id: string }>('/api/v1/practice/writing/sessions', { method: 'POST', body: '{}' }),
  submitWriting: (sessionId, response, draftNumber) =>
    api<PracticeResult>(`/api/v1/practice/writing/sessions/${sessionId}/submit`, { method: 'POST', body: JSON.stringify({ response, draftNumber }) }),
}));
