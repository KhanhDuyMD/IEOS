export type ApiErrorBody = { error?: { code?: unknown; message?: unknown } };

export class ApiRequestError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export async function parseApiResponse<T>(response: Response, fallback: string): Promise<T> {
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // Keep HTTP status when an upstream returns non-JSON.
  }
  if (!response.ok) {
    const error = body && typeof body === 'object' ? (body as ApiErrorBody).error : undefined;
    const code = typeof error?.code === 'string' ? error.code : 'API_ERROR';
    const message = typeof error?.message === 'string' && error.message.trim() ? error.message : `${fallback} (HTTP ${response.status})`;
    throw new ApiRequestError(response.status, code, message);
  }
  return body as T;
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

export function optionalNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  return parseApiResponse<T>(await fetch(url, { headers: { 'content-type': 'application/json' }, ...init }), 'API request failed');
}

export async function uploadAudio<T>(url: string, blob: Blob): Promise<T> {
  return parseApiResponse<T>(await fetch(url, { method: 'POST', headers: { 'content-type': blob.type || 'audio/webm' }, body: blob }), 'Audio upload failed');
}
