import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { createProvider, type ChatMessage } from '@ielts/ai-core';
import { skills, type Skill } from '@ielts/shared';
import { recordAgentRun } from './agent-log';
import { config } from './config';
import { logger } from './logger';
import { getProviderConfig } from './repositories';

const PROMPT_VERSION = 'remediation-coach-v1';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'about',
  'have', 'has', 'are', 'was', 'were', 'will', 'can', 'not', 'but', 'all',
  'ielts', 'practice', 'task', 'unit', 'lesson', 'question', 'questions',
  'exercise', 'exercises', 'part', 'section', 'passage', 'answer', 'answers',
  'choose', 'correct', 'best', 'following', 'based', 'text', 'read', 'listen',
  'write', 'speak', 'mcq', 'short', 'long',
]);

const SKILL_LABELS_VI: Record<Skill, string> = {
  LISTENING: 'Listening',
  READING: 'Reading',
  WRITING: 'Writing',
  SPEAKING: 'Speaking',
  GRAMMAR: 'Grammar',
  VOCABULARY: 'Vocabulary',
};

export const remediationRequestSchema = z.object({
  source: z.enum(['MOCK', 'PRACTICE', 'RECENT']).default('RECENT'),
  sessionId: z.string().min(1).optional(),
  skill: z.enum(skills).optional(),
  maxLessons: z.number().int().min(1).max(5).default(3),
}).strict();

export type RemediationRequest = z.input<typeof remediationRequestSchema>;

export type RemediationRecommendedLesson = {
  id: string;
  title: string;
  skill: Skill;
  reason: string;
  exerciseCount: number;
};

export type RemediationWeakSignal = {
  skill: Skill;
  source: 'ATTEMPT' | 'ERROR_PATTERN';
  label: string;
  keywords: string[];
  count: number;
};

export type RemediationPlanResult = {
  diagnosis: string;
  actionSteps: string[];
  recommendedLessons: RemediationRecommendedLesson[];
  weakSignals: RemediationWeakSignal[];
  provider: {
    type: string;
    model: string;
    mode: 'PROVIDER' | 'DETERMINISTIC_FALLBACK';
  };
};

const remediationCoachingModelSchema = z.object({
  diagnosis: z.string().min(10).max(1000),
  actionSteps: z.array(z.string().min(5).max(300)).min(2).max(5),
}).strict();

type AttemptRow = {
  id: string;
  sessionId: string;
  metadataJson: string;
  session: { mode: string; skill: Skill };
  exercise: {
    id: string;
    skill: Skill;
    exerciseType: string;
    title: string;
    promptMarkdown: string;
    tagsJson: string;
  };
};

type ErrorPatternRow = {
  id: string;
  skill: Skill;
  category: string;
  subtype: string;
  occurrenceCount: number;
};

type LessonRow = {
  id: string;
  title: string;
  skill: Skill | null;
  lessonType: string;
  objectivesJson: string;
  bodyMarkdown: string;
  _count: { exercises: number };
};

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function skillForAttempt(attempt: Pick<AttemptRow, 'metadataJson' | 'session' | 'exercise'>): Skill {
  if (attempt.session.mode !== 'MOCK') return attempt.session.skill;
  const snapshot = parseJson<Record<string, unknown>>(attempt.metadataJson, {});
  if (snapshot.mock === true && typeof snapshot.skill === 'string' && skills.includes(snapshot.skill as Skill)) {
    return snapshot.skill as Skill;
  }
  return attempt.exercise.skill;
}

function extractKeywords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token) && !/^\d+$/.test(token));
  return [...new Set(tokens)];
}

function buildWeakSignals(
  attempts: AttemptRow[],
  patterns: ErrorPatternRow[],
  targetSkill?: Skill,
): { weakSignals: RemediationWeakSignal[]; skillWeights: Map<Skill, number> } {
  const skillWeights = new Map<Skill, number>();
  const addSkillWeight = (skill: Skill, weight: number) => {
    skillWeights.set(skill, (skillWeights.get(skill) ?? 0) + weight);
  };

  const patternSignals = new Map<string, RemediationWeakSignal>();
  for (const pattern of patterns) {
    if (targetSkill && pattern.skill !== targetSkill) continue;
    const label = `${pattern.category}: ${pattern.subtype}`.trim();
    const key = `${pattern.skill}::${label.toLowerCase()}`;
    const keywords = extractKeywords(`${pattern.category} ${pattern.subtype}`);
    const count = Math.max(1, pattern.occurrenceCount);
    addSkillWeight(pattern.skill, count * 2);

    const existing = patternSignals.get(key);
    if (existing) {
      existing.count += count;
      existing.keywords = [...new Set([...existing.keywords, ...keywords])];
    } else {
      patternSignals.set(key, {
        skill: pattern.skill,
        source: 'ERROR_PATTERN',
        label,
        keywords,
        count,
      });
    }
  }

  const attemptSignals = new Map<string, RemediationWeakSignal>();
  for (const attempt of attempts) {
    const skill = skillForAttempt(attempt);
    if (targetSkill && skill !== targetSkill) continue;
    const tags = parseJson<unknown[]>(attempt.exercise.tagsJson, []).filter((t): t is string => typeof t === 'string');
    const topicLabel = attempt.exercise.title.trim() || attempt.exercise.exerciseType.trim() || 'Practice mistake';
    const key = `${skill}::${attempt.exercise.exerciseType.toLowerCase()}::${topicLabel.toLowerCase()}`;
    const keywords = extractKeywords(
      `${attempt.exercise.title} ${attempt.exercise.exerciseType} ${tags.join(' ')} ${attempt.exercise.promptMarkdown.slice(0, 200)}`,
    );
    addSkillWeight(skill, 2);

    const existing = attemptSignals.get(key);
    if (existing) {
      existing.count += 1;
      existing.keywords = [...new Set([...existing.keywords, ...keywords])];
    } else {
      attemptSignals.set(key, {
        skill,
        source: 'ATTEMPT',
        label: topicLabel,
        keywords,
        count: 1,
      });
    }
  }

  const weakSignals = [...patternSignals.values(), ...attemptSignals.values()]
    .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill) || a.label.localeCompare(b.label))
    .slice(0, 10);

  return { weakSignals, skillWeights };
}

function selectRecommendedLessons(
  lessons: LessonRow[],
  completedLessonIds: Set<string>,
  weakSignals: RemediationWeakSignal[],
  skillWeights: Map<Skill, number>,
  maxLessons: number,
  targetSkill?: Skill,
): RemediationRecommendedLesson[] {
  const candidates = lessons.filter((lesson): lesson is LessonRow & { skill: Skill } => {
    if (!lesson.skill) return false;
    if (targetSkill && lesson.skill !== targetSkill) return false;
    return true;
  });

  const scored = candidates.map((lesson) => {
    let score = 0;
    const isDerived = lesson.lessonType === 'DERIVED';
    const isCompleted = completedLessonIds.has(lesson.id);
    const exerciseCount = lesson._count.exercises;

    if (isDerived) score += 20;
    if (!isCompleted) score += 15;
    if (exerciseCount > 0) score += 5;

    const skillWeight = skillWeights.get(lesson.skill) ?? 0;
    if (skillWeight > 0) {
      score += 30 + Math.min(20, skillWeight * 2);
    }

    const lessonText = `${lesson.id} ${lesson.title} ${lesson.objectivesJson} ${lesson.bodyMarkdown.slice(0, 600)}`.toLowerCase();
    const matchedKeywords: string[] = [];
    let matchedSignalLabel: string | null = null;

    for (const signal of weakSignals) {
      if (signal.skill !== lesson.skill && weakSignals.some((s) => s.skill === lesson.skill)) {
        continue;
      }
      const hits = signal.keywords.filter((kw) => lessonText.includes(kw));
      if (hits.length > 0) {
        score += hits.length * 12;
        matchedKeywords.push(...hits);
        if (!matchedSignalLabel) matchedSignalLabel = signal.label;
      }
    }

    const uniqueHits = [...new Set(matchedKeywords)].slice(0, 3);
    let reason: string;
    if (matchedSignalLabel && uniqueHits.length > 0) {
      reason = `Khắc phục điểm yếu "${matchedSignalLabel}" (${uniqueHits.join(', ')}) ở kỹ năng ${SKILL_LABELS_VI[lesson.skill]}.`;
    } else if (skillWeight > 0) {
      reason = `Củng cố kỹ năng ${SKILL_LABELS_VI[lesson.skill]} đang có nhiều lỗi gần đây.`;
    } else if (!isCompleted) {
      reason = `Bài học nền tảng ${SKILL_LABELS_VI[lesson.skill]} chưa hoàn thành để duy trì nhịp luyện tập.`;
    } else {
      reason = `Ôn tập lại kiến thức trọng tâm kỹ năng ${SKILL_LABELS_VI[lesson.skill]}.`;
    }

    return {
      lesson,
      score,
      isDerived,
      isCompleted,
      exerciseCount,
      reason,
    };
  });

  scored.sort((a, b) => (
    b.score - a.score
    || b.exerciseCount - a.exerciseCount
    || a.lesson.title.localeCompare(b.lesson.title)
    || a.lesson.id.localeCompare(b.lesson.id)
  ));

  return scored.slice(0, maxLessons).map((entry) => ({
    id: entry.lesson.id,
    title: entry.lesson.title,
    skill: entry.lesson.skill,
    reason: entry.reason,
    exerciseCount: entry.exerciseCount,
  }));
}

function buildDeterministicCoachingSummary(
  source: 'MOCK' | 'PRACTICE' | 'RECENT',
  weakSignals: RemediationWeakSignal[],
  recommendedLessons: RemediationRecommendedLesson[],
  targetSkill?: Skill,
): { diagnosis: string; actionSteps: string[] } {
  const scopeLabel = source === 'MOCK'
    ? 'bài thi thử (Mock)'
    : source === 'PRACTICE'
      ? 'phiên luyện tập (Practice)'
      : 'hoạt động gần đây';

  if (weakSignals.length === 0) {
    const skillNote = targetSkill ? ` cho kỹ năng ${SKILL_LABELS_VI[targetSkill]}` : '';
    const diagnosis = `Chưa ghi nhận lỗi sai gần đây trong ${scopeLabel}${skillNote}. Bạn có thể bắt đầu với các bài học trọng tâm được gợi ý bên dưới để xây dựng nền tảng ổn định.`;
    const actionSteps = recommendedLessons.length > 0
      ? [
          `Hoàn thành bài học "${recommendedLessons[0]!.title}" (${SKILL_LABELS_VI[recommendedLessons[0]!.skill]}) và làm toàn bộ câu hỏi đi kèm.`,
          'Ghi chú lại từ vựng hoặc cấu trúc ngữ pháp mới sau mỗi bài để ôn tập định kỳ.',
          'Thực hiện một phiên luyện tập ngắn (10-15 phút) để hệ thống ghi nhận dữ liệu lỗi thực tế.',
        ]
      : [
          'Chọn một kỹ năng mục tiêu và bắt đầu phiên luyện tập ngắn để hệ thống thu thập dữ liệu.',
          'Kiểm tra lại lộ trình học hiện tại và hoàn thành bài học gần nhất.',
        ];
    return { diagnosis, actionSteps };
  }

  const topSignal = weakSignals[0]!;
  const secondSignal = weakSignals[1];
  const topSkills = [...new Set(weakSignals.slice(0, 3).map((s) => SKILL_LABELS_VI[s.skill]))];

  const diagnosis = secondSignal
    ? `Qua ${scopeLabel}, điểm yếu nổi bật nhất nằm ở ${topSkills.join(', ')}, đặc biệt là "${topSignal.label}" (${topSignal.count} lần) và "${secondSignal.label}" (${secondSignal.count} lần).`
    : `Qua ${scopeLabel}, điểm yếu nổi bật nhất nằm ở kỹ năng ${SKILL_LABELS_VI[topSignal.skill]} với lỗi "${topSignal.label}" (${topSignal.count} lần).`;

  const actionSteps: string[] = [];
  if (recommendedLessons[0]) {
    actionSteps.push(
      `Ưu tiên học bài "${recommendedLessons[0].title}" (${SKILL_LABELS_VI[recommendedLessons[0].skill]}) để xử lý trực tiếp lỗi "${topSignal.label}".`,
    );
  }
  if (recommendedLessons[1]) {
    actionSteps.push(
      `Tiếp tục luyện bài "${recommendedLessons[1].title}" (${SKILL_LABELS_VI[recommendedLessons[1].skill]}) và đối chiếu đáp án chi tiết từng câu sai.`,
    );
  }
  actionSteps.push(
    `Tổng hợp 3-5 ví dụ sai liên quan đến "${topSignal.label}" vào sổ tay lỗi và làm lại sau 48 giờ để kiểm tra mức độ cải thiện.`,
  );

  return { diagnosis, actionSteps: actionSteps.slice(0, 5) };
}

export async function buildRemediationPlan(
  prisma: PrismaClient,
  rawInput: RemediationRequest,
): Promise<RemediationPlanResult> {
  const started = Date.now();
  const parsed = remediationRequestSchema.parse(rawInput);

  const attemptWhere: Record<string, unknown> = {
    isCorrect: false,
    session: {
      learnerId: config.learnerId,
      ...(parsed.source === 'MOCK' ? { mode: 'MOCK' } : {}),
      ...(parsed.source === 'PRACTICE' ? { mode: 'PRACTICE' } : {}),
    },
    ...(parsed.sessionId ? { sessionId: parsed.sessionId } : {}),
  };

  const [attempts, patterns, lessons, completedSessions, profile] = await Promise.all([
    prisma.attempt.findMany({
      where: attemptWhere,
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      take: 30,
      select: {
        id: true,
        sessionId: true,
        metadataJson: true,
        session: { select: { mode: true, skill: true } },
        exercise: {
          select: {
            id: true,
            skill: true,
            exerciseType: true,
            title: true,
            promptMarkdown: true,
            tagsJson: true,
          },
        },
      },
    }),
    prisma.errorPattern.findMany({
      where: {
        learnerId: config.learnerId,
        status: { not: 'MASTERED' },
        ...(parsed.skill ? { skill: parsed.skill } : {}),
      },
      orderBy: [{ occurrenceCount: 'desc' }, { lastSeenAt: 'desc' }],
      take: 15,
      select: {
        id: true,
        skill: true,
        category: true,
        subtype: true,
        occurrenceCount: true,
      },
    }),
    prisma.lesson.findMany({
      where: parsed.skill ? { skill: parsed.skill } : {},
      select: {
        id: true,
        title: true,
        skill: true,
        lessonType: true,
        objectivesJson: true,
        bodyMarkdown: true,
        _count: { select: { exercises: true } },
      },
    }),
    prisma.studySession.findMany({
      where: {
        learnerId: config.learnerId,
        mode: 'LEARN',
        status: 'COMPLETED',
        metadataJson: { contains: '"kind":"lesson-roadmap"' },
      },
      select: { metadataJson: true },
    }),
    getProviderConfig(prisma),
  ]);

  const completedLessonIds = new Set<string>();
  for (const session of completedSessions) {
    const metadata = parseJson<{ kind?: unknown; lessonId?: unknown }>(session.metadataJson, {});
    if (metadata.kind === 'lesson-roadmap' && typeof metadata.lessonId === 'string') {
      completedLessonIds.add(metadata.lessonId);
    }
  }

  const { weakSignals, skillWeights } = buildWeakSignals(attempts, patterns, parsed.skill);
  const recommendedLessons = selectRecommendedLessons(
    lessons,
    completedLessonIds,
    weakSignals,
    skillWeights,
    parsed.maxLessons,
    parsed.skill,
  );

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

  let diagnosis: string;
  let actionSteps: string[];
  let mode: 'PROVIDER' | 'DETERMINISTIC_FALLBACK' = 'DETERMINISTIC_FALLBACK';
  let runStatus: 'SUCCESS' | 'FALLBACK' = 'FALLBACK';
  let errorMessage: string | undefined;

  if (activeProvider.type.toUpperCase() !== 'MOCK') {
    try {
      const messages: ChatMessage[] = [
        {
          role: 'system',
          content:
            'You are an IELTS Remediation Coach. Write concise, actionable coaching in Vietnamese (English allowed for IELTS terms/examples). Base your diagnosis and 2-5 actionSteps strictly on the provided weakSignals and recommendedLessons. Never invent scores or lessons. Return JSON strictly matching {"diagnosis":"...","actionSteps":["..."]}; no code fence.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            source: parsed.source,
            skill: parsed.skill ?? null,
            weakSignals,
            recommendedLessons,
          }),
        },
      ];
      const rawReply = await activeProvider.structured({
        schemaName: 'RemediationCoachingSummary',
        schema: remediationCoachingModelSchema,
        messages,
        context: { source: parsed.source, skill: parsed.skill ?? 'ALL', task: 'remediation-coach' },
      });
      const validated = remediationCoachingModelSchema.parse(rawReply);
      diagnosis = validated.diagnosis;
      actionSteps = validated.actionSteps;
      mode = 'PROVIDER';
      runStatus = 'SUCCESS';
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'Remediation provider failed';
      logger.warn({ err: error }, 'Falling back to deterministic remediation coaching');
      const fallback = buildDeterministicCoachingSummary(parsed.source, weakSignals, recommendedLessons, parsed.skill);
      diagnosis = fallback.diagnosis;
      actionSteps = fallback.actionSteps;
    }
  } else {
    const fallback = buildDeterministicCoachingSummary(parsed.source, weakSignals, recommendedLessons, parsed.skill);
    diagnosis = fallback.diagnosis;
    actionSteps = fallback.actionSteps;
  }

  try {
    await recordAgentRun(prisma, {
      runId: randomUUID(),
      learnerId: config.learnerId,
      sessionId: parsed.sessionId,
      agentRole: 'RemediationCoach',
      provider: activeProvider.type,
      model: activeProvider.model,
      promptVersion: PROMPT_VERSION,
      status: runStatus,
      inputSummary: `source=${parsed.source}, skill=${parsed.skill ?? 'ALL'}, maxLessons=${parsed.maxLessons}`,
      outputSummary: `${mode}: ${weakSignals.length} weak signals, ${recommendedLessons.length} lessons`,
      latencyMs: Date.now() - started,
      errorMessage,
      trace: {
        source: parsed.source,
        sessionId: parsed.sessionId ?? null,
        skill: parsed.skill ?? null,
        maxLessons: parsed.maxLessons,
        weakSignalCount: weakSignals.length,
        recommendedLessonIds: recommendedLessons.map((lesson) => lesson.id),
        mode,
      },
    });
  } catch (error) {
    logger.warn({ err: error }, 'Could not log remediation coach run');
  }

  return {
    diagnosis,
    actionSteps,
    recommendedLessons,
    weakSignals,
    provider: {
      type: activeProvider.type,
      model: activeProvider.model,
      mode,
    },
  };
}
