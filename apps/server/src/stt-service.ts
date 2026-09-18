import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { sttTranscriptSchema, type SttTranscript } from '@ielts/shared';

const execFileAsync = promisify(execFile);
export const mockRecordingMaxBytes = 25 * 1024 * 1024;
export const mockRecordingMimeTypes = ['audio/webm', 'audio/wav', 'audio/ogg', 'audio/mp4'] as const;

const recordingFormats = {
  'audio/webm': { extension: '.webm', contentType: 'audio/webm' },
  'audio/wav': { extension: '.wav', contentType: 'audio/wav' },
  'audio/ogg': { extension: '.ogg', contentType: 'audio/ogg' },
  'audio/mp4': { extension: '.m4a', contentType: 'audio/mp4' },
} as const;

export type StoredMockRecording = {
  relativePath: string;
  filePath: string;
  contentType: string;
  bytes: number;
  sha256: string;
};

function resolveRoot(): string {
  return process.env.IEOS_ROOT
    ? path.resolve(process.env.IEOS_ROOT)
    : path.resolve(__dirname, '../../../');
}

function safePathSegment(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,120}$/.test(value);
}

function normalizeMimeType(mimeType: string): string {
  return (mimeType.split(';')[0] ?? '').trim().toLowerCase();
}

export function recordingFormatFor(mimeType: string): (typeof recordingFormats)[keyof typeof recordingFormats] | null {
  return recordingFormats[normalizeMimeType(mimeType) as keyof typeof recordingFormats] ?? null;
}

function extensionFor(mimeType: string): string {
  if (mimeType.includes('wav')) return '.wav';
  if (mimeType.includes('ogg')) return '.ogg';
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return '.m4a';
  return '.webm';
}

export async function transcribeLocalAudio(audio: Buffer, mimeType: string): Promise<SttTranscript> {
  const workdir = await mkdtemp(path.join(os.tmpdir(), 'ielts-stt-'));
  const audioPath = path.join(workdir, `input${extensionFor(mimeType)}`);
  const root = resolveRoot();
  const scriptPath = path.join(root, 'scripts', 'local_stt.py');
  const bundledPython = path.join(root, 'runtime', 'python', 'python.exe');
  const bundledModel = path.join(root, 'runtime', 'whisper-base');
  try {
    await writeFile(audioPath, audio);
    const args = [scriptPath, audioPath];
    const modelPath = process.env.STT_MODEL_PATH || (existsSync(bundledModel) ? bundledModel : null);
    if (modelPath) args.push('--model-path', modelPath);
    const python = process.env.IEOS_PYTHON || (existsSync(bundledPython) ? bundledPython : 'python');
    const { stdout } = await execFileAsync(python, args, { timeout: 120000, maxBuffer: 1024 * 1024 });
    return sttTranscriptSchema.parse(JSON.parse(stdout));
  } finally {
    await rm(workdir, { recursive: true, force: true });
  }
}

export async function persistMockRecordingFile(sessionId: string, recordingId: string, audio: Buffer, mimeType: string): Promise<StoredMockRecording> {
  const format = recordingFormatFor(mimeType);
  if (!format) throw new Error('Unsupported recording MIME type.');
  if (audio.length === 0) throw new Error('Audio is empty.');
  if (audio.length > mockRecordingMaxBytes) throw new Error('Audio exceeds the 25 MB limit.');
  if (!safePathSegment(sessionId) || !safePathSegment(recordingId)) throw new Error('Unsafe recording path.');

  const relativePath = `recordings/${sessionId}/${recordingId}${format.extension}`;
  const recordingsRoot = path.resolve(resolveRoot(), 'data', 'recordings');
  const directory = path.join(recordingsRoot, sessionId);
  const filePath = path.join(directory, `${recordingId}${format.extension}`);
  await mkdir(directory, { recursive: true });
  const tempPath = `${filePath}.tmp-${recordingId}`;
  try {
    await writeFile(tempPath, audio, { flag: 'wx' });
    await rename(tempPath, filePath);
  } finally {
    await rm(tempPath, { force: true });
  }
  return {
    relativePath,
    filePath,
    contentType: format.contentType,
    bytes: audio.length,
    sha256: createHash('sha256').update(audio).digest('hex'),
  };
}

export async function removeMockRecordingFile(filePath: string): Promise<void> {
  await rm(filePath, { force: true });
}

export function resolveMockRecordingFile(sessionId: string, recordingId: string, relativePath: string): { filePath: string; contentType: string } | null {
  const normalized = relativePath.replaceAll('\\', '/');
  const match = /^recordings\/([A-Za-z0-9_-]{1,120})\/([A-Za-z0-9_-]{1,120})\.(webm|wav|ogg|m4a)$/i.exec(normalized);
  if (!match || match[1] !== sessionId || match[2] !== recordingId || !safePathSegment(sessionId) || !safePathSegment(recordingId)) return null;
  const extension = match[3]?.toLowerCase();
  const format = extension === 'webm' ? recordingFormats['audio/webm'] : extension === 'wav' ? recordingFormats['audio/wav'] : extension === 'ogg' ? recordingFormats['audio/ogg'] : extension === 'm4a' ? recordingFormats['audio/mp4'] : null;
  if (!format) return null;
  const recordingsRoot = path.resolve(resolveRoot(), 'data', 'recordings');
  const filePath = path.resolve(resolveRoot(), 'data', normalized);
  const relative = path.relative(recordingsRoot, filePath);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return { filePath, contentType: format.contentType };
}

export async function assertMockRecordingFile(filePath: string): Promise<boolean> {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}
