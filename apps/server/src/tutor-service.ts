import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createProvider, type ChatMessage, type ModelProvider } from '@ielts/ai-core';
import { tutorReplySchema, type TutorChatRequest, type TutorReply } from '@ielts/shared';
import { config } from './config';
import { recordAgentRun } from './agent-log';
import { logger } from './logger';
import { getProviderConfig } from './repositories';
import { searchTutorContext } from './retrieval-service';

const promptVersion = 'tutor-chat-v1';

async function logTutorRun(
  prisma: PrismaClient,
  input: TutorChatRequest,
  provider: { type: string; model: string },
  status: 'SUCCESS' | 'FAILED',
  started: number,
  replyLength: number,
  errorMessage?: string,
): Promise<void> {
  try {
    await recordAgentRun(prisma, {
      runId: randomUUID(),
      learnerId: config.learnerId,
      agentRole: 'Tutor',
      provider: provider.type,
      model: provider.model,
      promptVersion,
      status,
      inputSummary: `${input.skill} tutor chat, ${input.messages.length} messages`,
      outputSummary: status === 'SUCCESS' ? `Tutor reply ${replyLength} chars` : '',
      latencyMs: Date.now() - started,
      errorMessage,
      trace: { skill: input.skill, messageCount: input.messages.length, schemaValidated: status === 'SUCCESS' },
    });
  } catch (error) {
    logger.warn({ err: error }, 'Could not log tutor run');
  }
}

export async function answerTutorChat(prisma: PrismaClient, input: TutorChatRequest): Promise<TutorReply> {
  const started = Date.now();
  let provider: ModelProvider | null = null;
  try {
    const profile = await getProviderConfig(prisma);
    const activeProvider = createProvider(
      profile
        ? {
            providerType: profile.providerType,
            strongModel: profile.fastModel,
            baseUrl: profile.baseUrl,
            apiKey: profile.apiKey,
        }
        : undefined,
    );
    provider = activeProvider;
    let citations: TutorReply['citations'];
    try {
      citations = await searchTutorContext(prisma, input.messages.at(-1)?.content ?? '', input.skill);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown retrieval error';
      throw new Error(`Tutor context retrieval failed: ${message}`);
    }
    const retrievedContext = citations.length
      ? `\n\nLocal source context. Use only this evidence for source claims:\n${citations.map((item) => `[${item.chunkId}] ${item.quote}`).join('\n')}`
      : '\n\nNo matching local source was found. Say that clearly instead of inventing a citation.';
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: `You are an IELTS Tutor. Skill: ${input.skill}. Explain in Vietnamese; use English for examples and corrections. Give concise, actionable guidance. Do not invent official scores, citations, or learner facts. Return JSON exactly as {"reply":"..."}; no code fence.${retrievedContext}`,
      },
      ...input.messages,
    ];
    const result = await activeProvider.structured({
      schemaName: 'TutorReply',
      schema: tutorReplySchema,
      messages,
      context: { skill: input.skill },
    });
    const groundedResult = { ...result, grounded: citations.length > 0, citations };
    await logTutorRun(prisma, input, activeProvider, 'SUCCESS', started, groundedResult.reply.length);
    return groundedResult;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Tutor request failed';
    await logTutorRun(prisma, input, provider ?? { type: 'UNKNOWN', model: 'unknown' }, 'FAILED', started, 0, message);
    throw new Error(message);
  }
}
