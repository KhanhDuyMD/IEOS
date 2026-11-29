export type AnswerKeyKind = 'EXACT' | 'ACCEPTED' | 'PAIR_IN_EITHER_ORDER';

export type PairInEitherOrderKey = {
  pairKey: string;
  expectedPair: readonly [string, string];
};

export type PairInEitherOrderExercise = {
  id: string;
  pairKey: string;
  expectedPair: readonly [string, string];
};

export type PairInEitherOrderResponseItem = {
  exerciseId: string;
  answer?: string | null;
};

/** Normalize objective IELTS answers for deterministic comparison. */
export function normalizeMockAnswer(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readMode(answerKey: Record<string, unknown>, payload?: Record<string, unknown>): string | undefined {
  const metadata = payload && isRecord(payload.metadata) ? payload.metadata : undefined;
  const metaAnswerKey = metadata && isRecord(metadata.answerKey) ? metadata.answerKey : undefined;
  const candidate = answerKey.kind ?? answerKey.answerMode ?? answerKey.mode ?? payload?.answerMode ?? metaAnswerKey?.kind;
  return typeof candidate === 'string' ? candidate.trim() : undefined;
}

/** Return true when an exercise is configured for PAIR_IN_EITHER_ORDER scoring. */
export function isPairInEitherOrderMode(answerKey: Record<string, unknown>, payload?: Record<string, unknown>): boolean {
  return readMode(answerKey, payload) === 'PAIR_IN_EITHER_ORDER';
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const items: string[] = [];
  for (const entry of value) {
    if (typeof entry === 'string') {
      const trimmed = entry.trim();
      if (!trimmed) return null;
      items.push(trimmed);
    } else if (typeof entry === 'number' && Number.isFinite(entry)) {
      items.push(String(entry));
    } else {
      return null;
    }
  }
  return items;
}

function readPairKey(answerKey: Record<string, unknown>, payload?: Record<string, unknown>): string | null {
  for (const candidate of [answerKey.pairId, answerKey.groupId, payload?.pairId, payload?.groupId]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  const constraint = isRecord(answerKey.answerConstraint)
    ? answerKey.answerConstraint
    : payload && isRecord(payload.answerConstraint)
      ? payload.answerConstraint
      : null;
  const questionList = stringList(constraint?.questions ?? answerKey.pairQuestions ?? payload?.pairQuestions);
  if (!questionList || questionList.length !== 2) return null;
  const [q0, q1] = questionList;
  if (!q0 || !q1 || q0 === q1) return null;
  return [q0, q1].sort().join('|');
}

/** Parse and validate a PAIR_IN_EITHER_ORDER key from answerKeyJson and optional payloadJson. */
export function parsePairInEitherOrderKey(
  answerKey: Record<string, unknown>,
  payload?: Record<string, unknown>,
): PairInEitherOrderKey | null {
  if (!isPairInEitherOrderMode(answerKey, payload)) return null;
  const constraint = isRecord(answerKey.answerConstraint)
    ? answerKey.answerConstraint
    : payload && isRecord(payload.answerConstraint)
      ? payload.answerConstraint
      : null;
  const rawAnswers = answerKey.answers ?? answerKey.answerCandidates ?? answerKey.answer ?? constraint?.answers ?? payload?.answerCandidates;
  const parsedAnswers = stringList(rawAnswers);
  if (!parsedAnswers || parsedAnswers.length !== 2) return null;
  const [a0, a1] = parsedAnswers;
  if (!a0 || !a1 || normalizeMockAnswer(a0) === normalizeMockAnswer(a1)) return null;
  const pairKey = readPairKey(answerKey, payload);
  if (!pairKey) return null;
  return { pairKey, expectedPair: [a0, a1] };
}

/**
 * Score an unordered pair of IELTS responses against a two-option expected set.
 * Each matching distinct option awards at most one point so duplicate answers cannot double-score.
 */
export function scorePairInEitherOrder(
  answers: readonly [string | null | undefined, string | null | undefined],
  expectedPair: readonly [string, string],
): [boolean | null, boolean | null] {
  const exp0 = normalizeMockAnswer(expectedPair[0]);
  const exp1 = normalizeMockAnswer(expectedPair[1]);
  if (!exp0 || !exp1 || exp0 === exp1) return [null, null];

  const remaining = new Set([exp0, exp1]);
  const scoreOne = (raw: string | null | undefined): boolean | null => {
    if (typeof raw !== 'string') return null;
    const normalized = normalizeMockAnswer(raw);
    if (!normalized) return null;
    if (remaining.has(normalized)) {
      remaining.delete(normalized);
      return true;
    }
    return false;
  };

  return [scoreOne(answers[0]), scoreOne(answers[1])];
}

function sameExpectedSet(left: readonly [string, string], right: readonly [string, string]): boolean {
  const leftSet = new Set(left.map(normalizeMockAnswer));
  const rightSet = new Set(right.map(normalizeMockAnswer));
  return leftSet.size === 2 && rightSet.size === 2 && [...leftSet].every((item) => rightSet.has(item));
}

/**
 * Group PAIR_IN_EITHER_ORDER exercises by pairKey and score each valid 2-question pair jointly.
 * Incomplete or mismatched pairs yield null so invalid keys never award points.
 */
export function scorePairInEitherOrderEntries(
  exercises: readonly PairInEitherOrderExercise[],
  items: readonly PairInEitherOrderResponseItem[],
): Map<string, boolean | null> {
  const itemByExerciseId = new Map(items.map((item) => [item.exerciseId, item]));
  const groups = new Map<string, PairInEitherOrderExercise[]>();
  for (const exercise of exercises) {
    const existing = groups.get(exercise.pairKey);
    if (existing) existing.push(exercise);
    else groups.set(exercise.pairKey, [exercise]);
  }

  const results = new Map<string, boolean | null>();
  for (const group of groups.values()) {
    if (group.length !== 2 || !sameExpectedSet(group[0]!.expectedPair, group[1]!.expectedPair)) {
      for (const exercise of group) results.set(exercise.id, null);
      continue;
    }
    const [first, second] = group as [PairInEitherOrderExercise, PairInEitherOrderExercise];
    const [scoreFirst, scoreSecond] = scorePairInEitherOrder(
      [itemByExerciseId.get(first.id)?.answer, itemByExerciseId.get(second.id)?.answer],
      first.expectedPair,
    );
    results.set(first.id, scoreFirst);
    results.set(second.id, scoreSecond);
  }
  return results;
}
