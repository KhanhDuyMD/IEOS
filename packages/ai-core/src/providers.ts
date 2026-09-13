import { z } from 'zod';
import { writingAssessmentSchema, type WritingAssessment } from '@ielts/shared';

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

export class MockProvider implements ModelProvider {
  readonly type = 'MOCK' as const;
  readonly model = 'mock-ielts-examiner';

  async chat(): Promise<string> {
    return 'Mock provider ready.';
  }

  async structured<T>(input: StructuredInput<T>): Promise<T> {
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
