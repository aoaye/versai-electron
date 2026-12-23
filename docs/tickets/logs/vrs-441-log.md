# VRS-441

## Design Review

Independent review traced native saves, Save and close, conversion and the unused store writer. Use one validated compare-and-update operation returning the persisted row. SQLite stores seconds. Advance the revision on each content write even in the same second, preserve it for favorite changes, and reject missing or stale baselines. Remove synthetic revisions and the redundant store writer. Cover real SQLite, editor conflict retention and repeated desktop saves. Two fresh reviews including IPC security, local gates and green CI are required.

## Implementation review 1 — CHANGES_REQUIRED

Both independent reviewers requested an actionable recovery path for unknown revisions, synchronized tab titles after reload and coverage. IPC and SQLite checks passed. Typecheck, lint (seven warnings), build, 18 focused tests, 3,652 unit tests (one skipped) and two X11 desktop tests passed. Added a visible warning for recovered drafts, retained dirty state, blocked writes with an unknown revision and moved confirmation to after validating the fetched row. Shared title synchronization between reload and save. Added recovery and tab regression assertions and fixed the three new formatting warnings.
