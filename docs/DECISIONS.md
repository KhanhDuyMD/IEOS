# Decisions

## ADR-001: SQLite is source of truth

Local single-user scope favors restart-safe structured state without a service dependency.

## ADR-002: TypeScript end to end

Shared DTOs and Zod schemas reduce drift between API and UI.

## ADR-003: Deterministic planner before ML

Band gaps, confidence, and error counts are transparent and testable. LLM explanation can be added without moving the decision logic.

## ADR-004: Examiner isolation

Tutor feedback cannot contaminate first-draft assessment. The API stores assessment before formatting feedback.

## ADR-005: Public implementation references, no copied code

Patterns were compared against [AnythingLLM](https://github.com/Mintplex-Labs/anything-llm), [OpenIELTS-AI](https://github.com/Shpaldik/OpenIELTS-AI), [Moodle](https://github.com/moodle/moodle), and [Open WebUI](https://github.com/open-webui/open-webui). The project copies no branding, prompts, assets, or source code. License scope must be reviewed before borrowing code.

## ADR-006: LangGraph deferred

The current human-in-the-loop boundary is HTTP plus persisted session status. Add LangGraph when multiple resumable agent nodes need a shared runtime; do not add a graph wrapper around one synchronous Writing flow.
