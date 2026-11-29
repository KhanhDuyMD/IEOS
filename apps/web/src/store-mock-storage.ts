import type { MockResponse, MockSessionSnapshot } from '@ielts/shared';
import { ApiRequestError, apiErrorMessage, record } from './store-api';

export const mockSessionStorageKey = 'ieos.mock.sessionId';
export const mockPendingStoragePrefix = 'ieos.mock.pending.';
export const mockTabStorageKey = 'ieos.mock.tabId';
export const mockDraftOrders = new Map<string, number>();
export const mockDraftProtection = new Map<string, { order: number; protected: boolean }>();
export let mockTabId: string | null = null;

export type MockPendingResponse = { sessionId: string; tabId: string; baseRevision: number | null; order: number; response: MockResponse; protected: boolean };

export function isStoredMockResponse(value: unknown): value is MockResponse {
  const response = record(value);
  const limits = { LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 } as const;
  const parts = ['TASK_1', 'TASK_2', 'PART_1', 'PART_2', 'PART_3'];
  return (Object.keys(limits) as Array<keyof typeof limits>).every((skill) => {
    const items = response[skill];
    if (!Array.isArray(items) || items.length > limits[skill]) return false;
    const ids = new Set<string>();
    return items.every((entry) => {
      const item = record(entry);
      const id = item.exerciseId;
      if (typeof id !== 'string' || !id.trim() || id.length > 120 || ids.has(id)) return false;
      ids.add(id);
      return (item.answer === undefined || (typeof item.answer === 'string' && item.answer.length <= 20000))
        && (item.transcript === undefined || (typeof item.transcript === 'string' && item.transcript.length <= 20000))
        && (item.part === undefined || parts.includes(item.part as string));
    });
  });
}

export function safeMockResponse(response: MockResponse, includeRecordingRef = false): MockResponse {
  const items = (entries: MockResponse['LISTENING']) => entries.map((item) => ({
    exerciseId: item.exerciseId,
    ...(item.answer === undefined ? {} : { answer: item.answer }),
    ...(item.transcript === undefined ? {} : { transcript: item.transcript }),
    ...(includeRecordingRef ? { recordingRef: item.recordingRef } : {}),
    ...(item.part === undefined ? {} : { part: item.part }),
  }));
  return { LISTENING: items(response.LISTENING), READING: items(response.READING), WRITING: items(response.WRITING), SPEAKING: items(response.SPEAKING) };
}

export function currentMockTabId(): string {
  if (mockTabId) return mockTabId;
  const createId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  try {
    const existing = typeof window === 'undefined' ? null : window.sessionStorage.getItem(mockTabStorageKey);
    if (existing && /^[\w-]{1,120}$/.test(existing)) return mockTabId = existing;
  } catch {
    // Restricted session storage still gets a per-page identifier.
  }
  mockTabId = createId();
  try { if (typeof window !== 'undefined') window.sessionStorage.setItem(mockTabStorageKey, mockTabId); } catch { /* Tab ID remains in memory. */ }
  return mockTabId;
}

export function mockPendingSessionPrefix(sessionId: string): string {
  return `${mockPendingStoragePrefix}${encodeURIComponent(sessionId)}.`;
}

export function mockPendingStorageKey(draft: MockPendingResponse): string {
  return `${mockPendingSessionPrefix(draft.sessionId)}${encodeURIComponent(draft.tabId)}.${draft.order}.${draft.baseRevision ?? 'null'}`;
}

export function sameMockDraft(left: MockPendingResponse, right: MockPendingResponse): boolean {
  return left.sessionId === right.sessionId && left.tabId === right.tabId && left.order === right.order && left.baseRevision === right.baseRevision;
}

export function parseMockPendingResponse(value: string, sessionId: string, fallbackTabId?: string): MockPendingResponse | null {
  try {
    const draft = record(JSON.parse(value));
    const tabId = typeof draft.tabId === 'string' && /^[\w-]{1,120}$/.test(draft.tabId) ? draft.tabId : fallbackTabId;
    if (draft.sessionId !== sessionId || !tabId || !Number.isSafeInteger(draft.order) || Number(draft.order) < 1
      || (draft.baseRevision !== null && (!Number.isSafeInteger(draft.baseRevision) || Number(draft.baseRevision) < 0))
      || !isStoredMockResponse(draft.response)) return null;
    return { sessionId, tabId, baseRevision: draft.baseRevision as number | null, order: Number(draft.order), response: safeMockResponse(draft.response as MockResponse), protected: true };
  } catch {
    return null;
  }
}

export function writeMockPendingResponse(draft: MockPendingResponse): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const { sessionId, tabId, baseRevision, order } = draft;
    window.localStorage.setItem(mockPendingStorageKey(draft), JSON.stringify({ sessionId, tabId, baseRevision, order, response: safeMockResponse(draft.response) }));
    return true;
  } catch {
    return false;
  }
}

export function removeMockPendingResponse(draft: MockPendingResponse): boolean {
  try {
    if (typeof window === 'undefined') return false;
    window.localStorage.removeItem(mockPendingStorageKey(draft));
    return true;
  } catch { return false; }
}

export function readMockPendingResponses(sessionId: string): MockPendingResponse[] | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const storage = window.localStorage;
    const prefix = mockPendingSessionPrefix(sessionId);
    const drafts: MockPendingResponse[] = [];
    const legacyKey = mockPendingStoragePrefix + encodeURIComponent(sessionId);
    for (const getLegacyStorage of [() => window.sessionStorage, () => storage]) {
      try {
        const legacyStorage = getLegacyStorage();
        const legacy = legacyStorage.getItem(legacyKey);
        const parsed = legacy && parseMockPendingResponse(legacy, sessionId, currentMockTabId());
        if (parsed && writeMockPendingResponse(parsed)) legacyStorage.removeItem(legacyKey);
      } catch { /* Preserve readable local drafts when legacy storage is unavailable. */ }
    }
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const value = storage.getItem(key);
      const draft = value && parseMockPendingResponse(value, sessionId);
      if (draft && mockPendingStorageKey(draft) === key) drafts.push(draft);
    }
    return drafts.sort((left, right) => left.order - right.order || left.tabId.localeCompare(right.tabId));
  } catch { return undefined; }
}

export function sameMockResponse(left: MockResponse, right: MockResponse): boolean {
  return JSON.stringify(safeMockResponse(left)) === JSON.stringify(safeMockResponse(right));
}

export function shouldReplaceSavedMockResponse(current: MockResponse, saved: MockResponse): boolean {
  return !sameSavedMockResponse(current, saved);
}

export function sameSavedMockResponse(left: MockResponse, right: MockResponse): boolean {
  return JSON.stringify(safeMockResponse(left, true)) === JSON.stringify(safeMockResponse(right, true));
}

export function preserveSavedMockRecordingRefs(draft: MockResponse, saved: MockResponse): MockResponse {
  return {
    ...draft,
    SPEAKING: draft.SPEAKING.map((item) => {
      const savedItem = saved.SPEAKING.find((candidate) => candidate.exerciseId === item.exerciseId);
      return savedItem?.recordingRef && savedItem.answer === item.answer && savedItem.transcript === item.transcript
        ? { ...item, recordingRef: savedItem.recordingRef }
        : item;
    }),
  };
}

export function mockResponseToSave(current: MockResponse, saved: MockResponse, pending?: MockResponse, event: 'local-change' | 'save-ack' | 'remote-refresh' | 'pagehide' = 'local-change'): MockResponse | null {
  if (event === 'remote-refresh') return null;
  if (event === 'pagehide' && pending) return sameSavedMockResponse(current, pending) ? null : current;
  return sameSavedMockResponse(current, saved) || (pending !== undefined && sameSavedMockResponse(current, pending)) ? null : current;
}

export function mockResponseAfterAcknowledgement(current: MockResponse, submitted: MockResponse, saved: MockResponse): MockResponse | null {
  return sameSavedMockResponse(current, submitted) ? saved : null;
}

export function nextMockPendingResponse(sessionId: string, response: MockResponse, baseRevision: number | undefined): { draft: MockPendingResponse; protected: boolean } {
  const tabId = currentMockTabId();
  const orderKey = `${sessionId}:${tabId}`;
  const storedOrder = (readMockPendingResponses(sessionId) ?? []).filter((item) => item.tabId === tabId).reduce((max, item) => Math.max(max, item.order), 0);
  const order = Math.max(mockDraftOrders.get(orderKey) ?? 0, storedOrder) + 1;
  const draft = { sessionId, tabId, baseRevision: baseRevision ?? null, order, response: safeMockResponse(response), protected: false };
  draft.protected = writeMockPendingResponse(draft);
  mockDraftOrders.set(orderKey, order);
  mockDraftProtection.set(orderKey, { order, protected: draft.protected });
  return { draft, protected: draft.protected };
}

export function refreshMockPendingBaseRevision(draft: MockPendingResponse, baseRevision: number): MockPendingResponse {
  if (draft.baseRevision === baseRevision) return draft;
  const current = (readMockPendingResponses(draft.sessionId) ?? []).find((item) => sameMockDraft(item, draft));
  const updated = { ...(current ?? draft), baseRevision };
  if (writeMockPendingResponse(updated)) {
    if (current) removeMockPendingResponse(current);
    updated.protected = true;
  } else {
    updated.protected = false;
  }
  mockDraftProtection.set(`${draft.sessionId}:${draft.tabId}`, { order: draft.order, protected: updated.protected });
  return updated;
}

export const mockDraftProtectionError = 'Bản nháp Mock mới nhất chưa được bảo vệ vì localStorage không khả dụng hoặc đã đầy.';

export function mockSaveError(error: unknown, fallback: string, sessionId: string): string {
  const orderKey = `${sessionId}:${currentMockTabId()}`;
  const protection = mockDraftProtection.get(orderKey);
  const message = error instanceof ApiRequestError && error.code === 'MOCK_STALE_REVISION'
    ? 'Phiên Mock đã thay đổi ở tab khác. Đáp án đang nhập trên tab này vẫn được giữ; hãy sao chép nội dung chưa lưu, rồi tải lại đáp án đã lưu để tiếp tục.'
    : apiErrorMessage(error, fallback);
  return protection && protection.order === mockDraftOrders.get(orderKey) && !protection.protected
    ? `${message} ${mockDraftProtectionError}`
    : message;
}

export function acknowledgeMockDraft(draft: MockPendingResponse, response: MockResponse): boolean {
  if (!sameMockResponse(draft.response, response)) return false;
  if (!draft.protected) return true;
  const current = readMockPendingResponses(draft.sessionId)?.find((item) => sameMockDraft(item, draft));
  return Boolean(current && sameMockResponse(current.response, response) && removeMockPendingResponse(current));
}

export function shouldPersistMockSession(session: MockSessionSnapshot): boolean {
  return session.status === 'CREATED' || session.status === 'ACTIVE' || session.status === 'SUBMITTED';
}

export function persistMockSessionId(sessionId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (sessionId) window.localStorage.setItem(mockSessionStorageKey, sessionId);
    else window.localStorage.removeItem(mockSessionStorageKey);
  } catch {
    // Local storage can be unavailable in private or restricted browser contexts.
  }
}

export function getPersistedMockSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(mockSessionStorageKey);
  } catch {
    return null;
  }
}
