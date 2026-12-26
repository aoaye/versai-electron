# VRS-464 Log

## Design Review (2026-12-26)

### Blast radius

- **Migration:** `src/db/migrations/0047_learned_patterns.sql` + `src/db/migrations/meta/_journal.json` (`idx: 47`) — adds `kg_learned_patterns` table with temporal `valid_from`/`valid_until`, `override_value`, `dismissed_at`, `recency_bucket`, `seasonal_score`, and `evidence_json`.
- **Shared pure module:** `src/shared/serviceReview/learnedPatterns.ts` (new) — types, recency bucketing (`active` / `recent_weeks` / `archive`), seasonal recurrence + decay scoring, and strict quiet-hint gating (`evaluateLivePatternHint`: requires verified active speaker + validated installed translation + non-dismissed active pattern; advisory-only, zero Live mutations).
- **Main repository:** `src/main/knowledgeGraph/learnedPatternsRepository.ts` (new) — temporal upsert (closes prior `valid_until` on preference shift without erasing retained history), list, override, immediate dismissal (persisted across restart), privacy purge (`purgeEvidenceForRun`), and live quiet-hint evaluation.
- **IPC & preload:** `src/main/ipc/handlers/serviceArchive.ts`, `src/shared/ipc/versaiApi.ts`, `src/preload/index.ts` — adds operator-guarded `listLearnedPatterns`, `overrideLearnedPattern`, `dismissLearnedPattern`, and `evaluateLivePatternHint`.
- **UI:**
  - `src/renderer/src/components/archive/LearnedPatternsDrawer.tsx` (new) — inspect evidence, recency bucket, override value, and dismiss immediately.
  - `src/renderer/src/components/archive/ServiceHeaderBar.tsx` — adds `Learned Patterns` under the `•••` overflow menu.
  - `src/renderer/src/components/archive/ArchiveWorkspace.tsx` — wires drawer open/close and IPC actions.

### Duplication check

- Extends `VRS-433`'s SQLite knowledge graph schema (`kg_*` tables + `kg_local_scope`) directly rather than introducing a separate store.
- Reuses `ServiceHeaderBar`'s existing `•••` overflow menu and existing `serviceArchive` IPC handler module.

### Edge cases & failure modes

- Preference shift (e.g. speaker moves from `KJV` to `NIV`) → prior active row has `valid_until` closed (`= nowMs`), never deleted; new active row is inserted with `valid_until = NULL`.
- Dismissed pattern re-observed in a later service → dismissal persists across restart (`dismissed_at` preserved by `pattern_key`) so dismissed habits never resurface silently.
- Privacy removal / archive deletion → `purgeEvidenceForRun(serviceRunId)` strips that run's evidence and removes patterns with zero remaining evidence.
- Uncertain or unknown active speaker (`speakerVerified !== true` or `!activeSpeakerPersonId`) → `evaluateLivePatternHint` strictly returns `null` (zero hints, zero Live changes).
- Uninstalled or unrecognized translation in a learned preference → `evaluateLivePatternHint` strictly returns `null`.

### Test plan

- Unit tests in `tests/unit/knowledgeGraph/learnedPatterns.test.ts` covering:
  - Temporal preference shift closing `valid_until` while preserving retained history.
  - Recency bucketing (`active`, `recent_weeks`, `archive`) and seasonal recurrence decay scoring.
  - Privacy removal (`purgeEvidenceForRun`) stripping deleted-run evidence.
  - Override and immediate dismissal persisting across re-query / restart and suppressing hints.
  - Strict gating: unknown/uncertain speaker and uninstalled translation return `null`; valid verified speaker + installed translation returns advisory-only hint.
- Run `npm run typecheck`, `eslint`, and Jest tests, followed by independent read-only implementation review.

## Implementation Review

### Pass 1 — `CHANGES_REQUIRED`

- Findings: `recordLearnedPatternObservation` / `purgeLearnedPatternEvidenceForRun` / `evaluateLivePatternHint` not wired end-to-end; stale read-time `recency_bucket` / `seasonal_score`; `LIMIT 200` scan in live hint lookup; TOCTOU in purge; zero-arg IPC tuple rejected; `isOperatorSender` instead of `operatorFrame`; drawer accessibility/error/in-flight/history gaps.
- Fixes: wired projection & purge into `graphRepository.ts`; recomputed recency/seasonal scores at read time; indexed per-speaker query; moved `SELECT *` into transaction; wired `'versai:pattern-dismissed'` + `fetchQuietSpeakerPatternHint` in `useLiveSuggestions.ts`; upgraded IPC handlers to `operatorFrame` + zero-arg union; added dialog ARIA, Escape/backdrop close, error state, `busyId`, `Show history` toggle, `KIND_LABELS`, `<Sparkle size={13} />`.

### Pass 2 — `CHANGES_REQUIRED`

- Findings: multi-theme projection clobbered sibling themes; `mapRow` missed `nowMs` on write returns; missing `subject_key`-leading index; empty-run early return skipped purge; `reanchor()` didn't clear pending cards; drawer Save/Dismiss lacked `catch`; missing multi-theme and IPC handler tests.
- Fixes: added `SINGLE_VALUED_PREFERENCE_KINDS` so multi-valued kinds keep siblings active; passed `nowMs` into `mapRow`; added `kg_learned_patterns_live_idx (subject_key, valid_until, dismissed_at)`; purged on empty/cleared run; switched dismissal listener to `reset()`; added `catch` toasts in drawer; added multi-theme & IPC `operatorFrame`/Zod tests.

### Pass 3 — `PASS`

- All 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`) passed.

## Completion Summary

- Added migration `0047_learned_patterns.sql` (`kg_learned_patterns` + 3 indexes including `kg_learned_patterns_live_idx`) and `_journal.json` entry.
- Added pure contracts, recency bucketing, seasonal recurrence decay, and strict advisory-only gating in `src/shared/serviceReview/learnedPatterns.ts`.
- Added `src/main/knowledgeGraph/learnedPatternsRepository.ts` and wired projection + privacy purge into `src/main/knowledgeGraph/graphRepository.ts`.
- Exposed `operatorFrame`-guarded IPC handlers (`listLearnedPatterns`, `overrideLearnedPattern`, `dismissLearnedPattern`, `evaluateLivePatternHint`) in `serviceArchive.ts`, `preload/index.ts`, and `versaiApi.ts`.
- Added accessible `LearnedPatternsDrawer.tsx` under `ServiceHeaderBar.tsx`'s overflow menu and immediate dismissal reset + quiet hint helper in `useLiveSuggestions.ts`.
- **Verification:** `npm run typecheck` (0 errors), `eslint` (0 errors, 0 warnings), Jest (`tests/unit/knowledgeGraph/learnedPatterns.test.ts` + `tests/unit/ipc/archiveReviewHandlers.test.ts`: 2/2 suites, 12/12 tests passed).
