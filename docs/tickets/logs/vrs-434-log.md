# VRS-434 Log

## Design Review (2026-12-25)

### Blast radius

- **Schema & migration:** `src/db/migrations/0046_service_run_tags.sql`, `src/db/migrations/meta/_journal.json`, `src/db/schema.ts` — adds nullable `tags_json TEXT` column to `service_runs`.
- **Shared types & pure logic:**
  - `src/shared/serviceArchive/types.ts` — adds `tags?: string[]` on `ArchivedServiceSummary`.
  - `src/shared/serviceReview/slmReview.ts` (new) — pure helpers for legacy-note gating, transcript chunking, SLM output validation/normalization, Markdown summary rendering, Study Guide rendering with hydrated verse text, topical YouTube chapter formatting, and series match/new-series resolution.
  - `src/shared/ipc/versaiApi.ts` — adds `tags?: string[]` on `updateMetadata` and new `serviceNotes:generateSlmReview` / `serviceNotes:exportSlmStudyGuide` / `serviceNotes:exportSlmChapters` (or single typed `serviceNotes:generateSlmReview` returning structured review bundle + markdown helpers).
- **Main process:**
  - `src/db/repositories/serviceArchiveRepository.ts` — reads/writes `tagsJson` in `summariseArchiveRow`, `loadServiceRunsByIds`, and `updateArchivedServiceMetadata`; adds `listExistingSeriesNames()`.
  - `src/main/serviceReview/slmReviewGenerator.ts` (new) — orchestrates strict SLM availability check via `getStructuredGenerationModelManager`, chunked generation via `getStructuredGenerationEngine`, Bible verse lookup via installed translations, and persistence into `service_note_versions` (marked `modelId`/metadata so `isSlmOrManualNote` distinguishes SLM-generated notes from legacy deterministic dumps).
  - `src/main/ipc/handlers/serviceArchive.ts` — extends `updateMetadata` Zod schema with optional `tags`.
  - `src/main/ipc/handlers/serviceNotes.ts` — adds `serviceNotes:generateSlmReview` handler guarded by `isOperatorSender` + `wrapHandler`.
  - `src/preload/index.ts` — exposes `generateSlmReview` on `window.api.serviceNotes`.
- **Renderer:**
  - `src/renderer/src/components/archive/ArchiveWorkspace.tsx` — filters out legacy deterministic notes when loading `Summary`, wires `handleRegenerateSummary` to `generateSlmReview`, tracks suggested tags/series state, wires `updateMetadata({ tags })` and `updateMetadata({ series })`, and uses SLM-generated `Study Guide` / `YouTube Chapters` when connected.
  - `src/renderer/src/components/archive/ServiceHeaderBar.tsx` — renders editable tag pills alongside `Series` / `Service type`.
  - `src/renderer/src/components/archive/ServiceInspectorPane.tsx` — displays honest no-SLM state when no SLM/manual summary is present, and renders editable suggested tags + series chip (`Apply` / `Create new series` / `Dismiss`).

### Duplication check

- Reuses existing `StructuredGenerationModelManager` / `StructuredGenerationHost` / `getStructuredGenerationEngine` instead of creating a parallel llama.cpp host.
- Reuses existing `formatElapsedMs` and `reviewMarkersForExport` / `formatReviewChapters` conventions from `src/shared/serviceReview/reviewExports.ts`.
- Reuses existing `serviceArchive:updateMetadata` IPC for saving both manual and SLM-accepted `series` and `tags`.
- Reuses existing `service_note_versions` table rather than creating a new summary table.

### Interface proposal

- Pure module `src/shared/serviceReview/slmReview.ts`:
  - `SlmServiceReviewOutput`: `{ mainTheme, keyPoints, coreScriptures, nextSteps, suggestedTags, suggestedSeries, discussionQuestions, topicalChapters }`
  - `isSlmOrManualNoteVersion(note)`
  - `chunkTranscriptForSlm(segments, maxChars)`
  - `resolveSeriesSuggestion(rawName, existingSeries)`
  - `parseSlmReviewResponse(rawText, existingSeries)`
  - `formatSlmSummaryMarkdown(review)`
  - `formatSlmStudyGuideMarkdown(input)`
  - `formatSlmYouTubeChapters(input)`
- Main service `src/main/serviceReview/slmReviewGenerator.ts`:
  - `generateSlmServiceReview(serviceRunId, options?)` — throws structured error when no active non-deterministic SLM is connected.
- Repository helper in `serviceArchiveRepository.ts`:
  - `listExistingSeriesNames(): string[]`
  - `tags?: string[]` on `updateArchivedServiceMetadata` and `ArchivedServiceSummary`.

### Edge cases & failure modes

- No SLM connected or active model is `deterministic-parser` → strict error; UI shows honest empty state with `Open AI Settings`.
- Legacy deterministic `serviceNotesHost` row exists in DB → `isSlmOrManualNoteVersion` returns `false`, so `Summary` tab stays gated unless user has manually edited/locked text.
- Very long transcript → `chunkTranscriptForSlm` splits into bounded chunks while preserving timestamp ranges and summarizes sequentially.
- Malformed or fenced JSON from local SLM → `parseSlmReviewResponse` extracts JSON safely and validates required fields with bounded array lengths; invalid output returns a clear error instead of partial garbage.
- `suggestedSeries` matches existing series case-insensitively → snaps to existing canonical casing (`isNew: false`); otherwise marks `isNew: true` so operator explicitly confirms creating a new series.
- Empty/missing installed Bible verse text → Study Guide still emits the deduplicated reference cleanly without crashing or inserting placeholder verses.
- Fewer than 3 chapters or `< 10s` spacing → `formatSlmYouTubeChapters` merges/filters chapters and enforces `00:00` start and `>= 10s` spacing.
- `serviceRuns.tagsJson` is `NULL` or invalid JSON → safely parses as `[]`.

### Test plan

- Unit tests in `tests/unit/serviceReview/slmReview.test.ts` covering:
  - `isSlmOrManualNoteVersion` (legacy deterministic vs SLM-generated vs manual lock override).
  - `chunkTranscriptForSlm` (bounded chunks, timestamp preservation, empty input).
  - `resolveSeriesSuggestion` (case-insensitive match to existing series vs new series proposal vs empty).
  - `parseSlmReviewResponse` (fenced JSON, normalization/dedup of tags, invalid JSON rejection).
  - `formatSlmYouTubeChapters` (`00:00` start, `>= 10s` spacing, deduplication, `< 3` chapter error).
  - `formatSlmStudyGuideMarkdown` (service metadata + series + tags, hydrated verse text, discussion questions, highlights).
- Run `npm run typecheck`, `npm run lint`, and targeted Jest tests.
- Run independent implementation review before PR.

## Implementation Review

### Pass 1 — `CHANGES_REQUIRED`

- Findings: export menu not gated when `!slmConnected`; silent fallback to legacy `formatReviewGuide`/`formatReviewChapters`; generated artifacts and suggestions banner not persisted across service switch; `chaptersError` swallowed; Study Guide omitted `highlights`; silent 8-chunk and `+12` verse caps; case-sensitive tag merge before `.max(24)` Zod check; missing generator/repository tests; runtime re-initialized per chunk; `0045` vs `0046` doc mismatch.
- Fixes: disabled `guide-pdf`/`guide-md`/`chapters` when `!slmConnected` with Settings tooltip; removed legacy fallbacks; persisted `slmStudyGuideMarkdown`/`slmChaptersText`/`slmChaptersError` in `sourceHashes`; surfaced `chaptersError` toast; removed 8-chunk cap and raised verse cap to `+50`; opened SLM session once per run; normalized merged tags with `normalizeServiceTags(..., 24)`; fixed `0046_service_run_tags.sql` reference; added `tests/unit/serviceReview/slmReviewGenerator.test.ts`.

### Pass 2 — `CHANGES_REQUIRED`

- Findings: `summarySectionId` not set to `SLM_REVIEW_SECTION_ID` after `generateSlmReview`; rejected legacy/non-SLM `getCurrent` did not clear `slmStudyGuide`/`slmChaptersText`/`slmChaptersError`/`showSuggestions`; Study Guide still omitted operator `highlights`; happy-path generator test missing.
- Fixes: set `setSummarySectionId(SLM_REVIEW_SECTION_ID)` on success; cleared all SLM state on legacy/invalid note rejection; threaded `highlights` through IPC/preload/`VersaiApi` into `generateSlmServiceReview` and called `getAppSettings()` once; added full happy-path test in `tests/unit/serviceReview/slmReviewGenerator.test.ts`.

### Pass 3 — `PASS`

- All 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`) passed.

## Completion Summary

- **Schema & metadata:** Added `0046_service_run_tags.sql` (`tags_json` on `service_runs`), updated `src/db/schema.ts`, `src/shared/serviceEvents.ts`, `src/shared/serviceArchive/types.ts`, `src/db/repositories/serviceArchiveRepository.ts` (`tags` read/write + `listExistingSeriesNames()`), and `serviceArchive:updateMetadata`.
- **Shared pure helpers:** Added `src/shared/serviceReview/slmReview.ts` for legacy-note gating (`isSlmOrManualNoteVersion`), bounded transcript chunking, JSON parsing/validation, tag/series normalization (`resolveSeriesSuggestion`), editable Markdown summary, Study Guide Markdown with hydrated verse text and highlights, and topical YouTube chapters (`00:00`, `>= 10s`, `>= 3` chapters, deduplication).
- **Main process & IPC:** Added `src/main/serviceReview/slmReviewGenerator.ts` (strict no-SLM gate, single SLM session per run, active Bible verse lookup, `serviceNoteVersions` persistence marked with `sourceHashes.slmModelId`), wired `serviceNotes:generateSlmReview` in `src/main/ipc/handlers/serviceNotes.ts`, `src/preload/index.ts`, and `src/shared/ipc/versaiApi.ts`.
- **UI:** Updated `ArchiveWorkspace.tsx`, `ServiceInspectorPane.tsx`, and `ServiceHeaderBar.tsx` with strict no-SLM gating on both Summary and Export menu, inline editable tag chips (`+ Tag`), and one-click Apply / Create & apply / Dismiss metadata suggestion banner.
- **Verification:**
  - `npm run typecheck` (node + web): exit 0, 0 errors.
  - `eslint` on all 10 touched/added TS/TSX files: exit 0, 0 errors, 0 warnings.
  - `tests/unit/serviceReview/slmReview.test.ts`: PASS.
  - `tests/unit/serviceReview/slmReviewGenerator.test.ts`: PASS (3/3).
  - `tests/unit/ipc/archiveReviewHandlers.test.ts`: PASS.
  - `tests/unit/components/ArchiveWorkspace.test.tsx`: PASS.
- **Follow-up noted:** `VRS-366` (_Benchmark Granite-4.0-H-1B vs Qwen3-1.7B (no-think)_) can now benchmark both models directly on the real `VRS-434` prompts.
