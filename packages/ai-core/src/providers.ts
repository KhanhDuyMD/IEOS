import { z } from 'zod';
import { speakingAssessmentSchema, writingAssessmentSchema, type SpeakingAssessment, type WritingAssessment } from '@ielts/shared';

export type ProviderType = 'MOCK' | 'OPENAI_COMPATIBLE' | 'OLLAMA';
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export type StructuredInput<T> = {
  schemaName: string;
  schema: z.ZodType<T>;
  messages: ChatMessage[];
  context?: Record<string, unknown>;
};

export interface ModelProvider {
  readonly type: ProviderType;
  readonly model: string;
  chat(messages: ChatMessage[]): Promise<string>;
  structured<T>(input: StructuredInput<T>): Promise<T>;
  testConnection(): Promise<{ ok: boolean; message: string }>;
}

function wordCount(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function halfBand(value: number): number {
  return Math.round(value * 2) / 2;
}

function mockWritingAssessment(response: string): WritingAssessment {
  const words = wordCount(response);
  const paragraphs = response.split(/\n\s*\n/).filter((part) => part.trim()).length;
  const hasPosition = /\b(I agree|I disagree|I believe|in my view|this essay argues)\b/i.test(response);
  const hasExample = /\b(for example|for instance|such as)\b/i.test(response);
  const base = clamp(5 + (words >= 250 ? 0.6 : -0.4) + (paragraphs >= 4 ? 0.3 : 0) + (hasPosition ? 0.3 : -0.2), 4, 7.5);
  const taskResponse = halfBand(clamp(base + (hasExample ? 0.2 : -0.3), 0, 9));
  const coherenceCohesion = halfBand(clamp(base + (paragraphs >= 4 ? 0.2 : -0.3), 0, 9));
  const lexicalResource = halfBand(clamp(base, 0, 9));
  const grammar = halfBand(clamp(base - (words < 250 ? 0.3 : 0), 0, 9));
  const assessment: WritingAssessment = {
    overallBand: halfBand((taskResponse + coherenceCohesion + lexicalResource + grammar) / 4),
    taskResponse,
    coherenceCohesion,
    lexicalResource,
    grammaticalRangeAccuracy: grammar,
    confidence: words >= 250 ? 0.82 : 0.68,
    strengths: [
      hasPosition ? 'Clear position is stated.' : 'The response addresses the topic.',
      paragraphs >= 4 ? 'Paragraphing supports readability.' : 'Ideas are understandable at sentence level.',
    ],
    priorityProblems: [
      words < 250 ? 'Develop ideas to meet the expected Task 2 length.' : 'Make support more specific.',
      hasExample ? 'Link examples back to the main claim.' : 'Add concrete examples for major claims.',
    ],
    evidence: [
      {
        criterion: 'Task Response',
        excerpt: response.trim().slice(0, 120),
        explanation: hasPosition ? 'A position is visible in the response.' : 'The position needs clearer signalling.',
      },
    ],
    recommendedFocus: [
      words < 250 ? 'Develop each body paragraph with explanation and example.' : 'Strengthen links between claims and evidence.',
      'Review recurring grammar patterns after rewriting.',
    ],
  };
  return writingAssessmentSchema.parse(assessment);
}

function mockTutorReply(messages: ChatMessage[]): string {
  const system = messages.find((message) => message.role === 'system')?.content ?? '';
  const skill = system.match(/Skill:\s*([A-Z]+)/)?.[1] ?? 'IELTS';
  const question = [...messages].reverse().find((message) => message.role === 'user')?.content ?? '';
  return `Tutor local · ${skill}\n\nMình sẽ hỗ trợ theo 3 bước: xác định điểm cần sửa, giải thích ngắn gọn và đưa một bài tập nhỏ.\n\nCâu hỏi hiện tại: ${question.slice(0, 240)}`;
}

function mockSpeakingAssessment(transcript: string): SpeakingAssessment {
  const normalized = transcript.trim();
  const words = wordCount(normalized);
  const sentences = normalized.split(/[.!?]+/).filter((part) => part.trim()).length;
  const hasLinker = /\b(because|however|for example|although|therefore|so)\b/i.test(normalized);
  const base = clamp(5 + (words >= 60 ? 0.5 : -0.5) + (sentences >= 3 ? 0.25 : 0) + (hasLinker ? 0.25 : 0), 4, 7.5);
  const fluencyCoherence = halfBand(clamp(base + (words >= 100 ? 0.5 : 0), 0, 9));
  const lexicalResource = halfBand(clamp(base + (hasLinker ? 0.5 : 0), 0, 9));
  const grammaticalRangeAccuracy = halfBand(clamp(base + (sentences >= 3 ? 0.25 : -0.25), 0, 9));
  const pronunciation = halfBand(clamp(base + (words >= 40 ? 0.25 : -0.25), 0, 9));
  return speakingAssessmentSchema.parse({
    overallBand: halfBand((fluencyCoherence + lexicalResource + grammaticalRangeAccuracy + pronunciation + base) / 5),
    fluencyCoherence,
    lexicalResource,
    grammaticalRangeAccuracy,
    pronunciation,
    confidence: words >= 60 ? 0.82 : 0.65,
    strengths: [
      words >= 60 ? 'The response develops a clear spoken idea.' : 'The response communicates a basic idea.',
      hasLinker ? 'Linking language connects ideas.' : 'The main message is understandable.',
    ],
    priorityProblems: [
      words < 60 ? 'Extend answers with reasons and examples.' : 'Add more precise supporting detail.',
      sentences < 3 ? 'Use longer, connected sentences.' : 'Vary sentence structures while speaking.',
    ],
    evidence: [{
      criterion: 'Fluency and Coherence',
      excerpt: normalized.slice(0, 120),
      explanation: words >= 60 ? 'The transcript contains enough language to show connected development.' : 'The short transcript gives limited evidence of extended speech.',
    }],
    recommendedFocus: [
      words < 60 ? 'Answer with reason, example, and result.' : 'Practise precise collocations for common topics.',
      'Record another response and compare pauses and sentence variety.',
    ],
  });
}

function speakingTranscript(context: Record<string, unknown> | undefined, messages: ChatMessage[]): string {
  const value = context?.transcript ?? context?.response;
  if (typeof value === 'string') return value;
  return [...messages].reverse().find((message) => message.role === 'user')?.content ?? '';
}

export class MockProvider implements ModelProvider {
  readonly type = 'MOCK' as const;
  readonly model = 'mock-ielts-examiner';

  async chat(): Promise<string> {
    return 'Mock provider ready.';
  }

  async structured<T>(input: StructuredInput<T>): Promise<T> {
    if (input.schemaName === 'TutorReply') return input.schema.parse({ reply: mockTutorReply(input.messages) });
    if (input.schemaName === 'SpeakingAssessment') return input.schema.parse(mockSpeakingAssessment(speakingTranscript(input.context, input.messages)));
    if (input.schemaName !== 'WritingAssessment') throw new Error(`Mock schema unsupported: ${input.schemaName}`);
    const response = String(input.context?.response ?? '');
    return input.schema.parse(mockWritingAssessment(response));
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    return { ok: true, message: 'Mock provider ready.' };
  }
}

const openAiResponseSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

function endpoint(baseUrl: string, suffix: string): string {
  const trimmed = baseUrl.replace(/\/$/, '');
  return trimmed.endsWith(suffix) ? trimmed : `${trimmed}${suffix}`;
}

export class OpenAICompatibleProvider implements ModelProvider {
  readonly type = 'OPENAI_COMPATIBLE' as const;

  constructor(
    readonly model: string,
    private readonly baseUrl: string,
    private readonly apiKey?: string,
  ) {}

  async chat(messages: ChatMessage[]): Promise<string> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    const response = await fetch(endpoint(this.baseUrl, '/chat/completions'), {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: this.model, messages, temperature: 0.2, response_format: { type: 'json_object' } }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Provider request failed: ${response.status}`);
    const payload = openAiResponseSchema.parse((await response.json()) as unknown);
    return payload.choices[0]?.message.content ?? '';
  }

  async structured<T>(input: StructuredInput<T>): Promise<T> {
    const raw = await this.chat(input.messages);
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      throw new Error('Provider returned invalid JSON');
    }
    return input.schema.parse(parsed);
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      await this.chat([{ role: 'user', content: 'Reply with OK.' }]);
      return { ok: true, message: 'Provider connection succeeded.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Provider connection failed.' };
    }
  }
}

const ollamaResponseSchema = z.object({ message: z.object({ content: z.string() }) });

export class OllamaProvider implements ModelProvider {
  readonly type = 'OLLAMA' as const;

  constructor(readonly model: string, private readonly baseUrl = 'http://127.0.0.1:11434') {}

  async chat(messages: ChatMessage[]): Promise<string> {
    const response = await fetch(endpoint(this.baseUrl, '/api/chat'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: this.model, messages, stream: false, format: 'json' }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Ollama request failed: ${response.status}`);
    return ollamaResponseSchema.parse((await response.json()) as unknown).message.content;
  }

  async structured<T>(input: StructuredInput<T>): Promise<T> {
    const raw = await this.chat(input.messages);
    try {
      return input.schema.parse(JSON.parse(raw) as unknown);
    } catch {
      throw new Error('Ollama returned invalid structured output');
    }
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      await this.chat([{ role: 'user', content: 'Reply with OK.' }]);
      return { ok: true, message: 'Ollama connection succeeded.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Ollama connection failed.' };
    }
  }
}

export type ProviderConfig = {
  providerType: ProviderType;
  strongModel: string;
  baseUrl?: string | null;
  apiKey?: string | null;
};

export function createProvider(config?: ProviderConfig): ModelProvider {
  if (!config || config.providerType === 'MOCK') return new MockProvider();
  if (config.providerType === 'OLLAMA') return new OllamaProvider(config.strongModel, config.baseUrl ?? undefined);
  return new OpenAICompatibleProvider(config.strongModel, config.baseUrl ?? 'http://127.0.0.1:1234/v1', config.apiKey ?? undefined);
}
