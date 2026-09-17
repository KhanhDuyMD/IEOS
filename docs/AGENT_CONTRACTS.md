# Agent Contracts

## Writing Examiner

- Input: Task 2 prompt and learner response only.
- Output: `writingAssessmentSchema` from `packages/shared`.
- Model role: `STRONG`.
- Forbidden context: current Tutor feedback, Tutor corrections, target answer generated for this draft.
- Failure: retry once; then persist failed `AgentRun`, preserve response, mark session `FAILED`.
- Persistence: `Assessment` and `AgentRun` after schema validation.
- Prompt version: `writing-examiner-v1`.

## Speaking Examiner

- Input: STT transcript, optional Speaking prompt, and Mock session ID.
- Output: `speakingAssessmentSchema` from `packages/shared`.
- Model role: `STRONG`.
- Forbidden context: API keys and raw transcript in agent logs.
- Failure: retry once; then preserve transcript and keep Mock Speaking `UNGRADED`.
- Persistence: `Assessment` and `AgentRun` after schema validation.
- Prompt version: `speaking-examiner-v1`.

## Error Analyst

- Input: learner response.
- Output: deterministic `ErrorFinding[]` for canonical patterns currently supported.
- Model role: none.
- Persistence: `ErrorEvent` plus aggregated `ErrorPattern` in same transaction as assessment.

## Critic

- Input: validated assessment and error findings.
- Output: persisted run trace and targeted priorities.
- Model role: `STRONG` when model-backed critique is enabled.
- Current implementation: deterministic validation trace.

## Tutor

- Input: validated assessment and canonical errors.
- Output: persisted feedback markdown.
- Model role: `FAST`.
- Current implementation: deterministic feedback formatter.

## Planner

- Input: skill state and active error counts.
- Output: deterministic `PlanAllocation[]`.
- Persistence: supersedes active plan and creates a new `StudyPlan`.

## Vocabulary Extractor

- Input: learner-provided Writing or lesson text.
- Output: normalized lemmas persisted as `VocabularyItem`.
- Model role: none in current MVP; extraction is deterministic.
- Review: recall and correct use advance status; failed recall decreases mastery.
