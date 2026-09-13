# Agent Contracts

## Writing Examiner

- Input: Task 2 prompt and learner response only.
- Output: `writingAssessmentSchema` from `packages/shared`.
- Model role: `STRONG`.
- Forbidden context: current Tutor feedback, Tutor corrections, target answer generated for this draft.
- Failure: retry once; then persist failed `AgentRun`, preserve response, mark session `FAILED`.
- Persistence: `Assessment` and `AgentRun` after schema validation.
- Prompt version: `writing-examiner-v1`.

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
