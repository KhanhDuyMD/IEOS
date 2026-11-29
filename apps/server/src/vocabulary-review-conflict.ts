export class VocabularyReviewConflictError extends Error {
  readonly status = 409;
  readonly code = 'VOCABULARY_REVIEW_CONFLICT';

  constructor() {
    super('Vocabulary item changed during review. Retry the request.');
  }
}

export class ErrorPatternReviewConflictError extends Error {
  readonly status = 409;
  readonly code = 'ERROR_PATTERN_REVIEW_CONFLICT';

  constructor() {
    super('Error pattern changed during review. Retry the request.');
  }
}
