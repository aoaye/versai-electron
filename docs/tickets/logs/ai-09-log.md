# AI-09 Implementation Log

## Design Review

### 1. Blast Radius

- **Live scripture trigger provenance (`src/shared/`, `src/renderer/src/live/`, `src/renderer/src/stores/`, `src/renderer/src/components/workspace/`):**
  - `src/shared/types.ts`: Add optional `triggerSource?: 'live_suggestion' | 'manual_search' | 'planned_agenda'` on `ScriptureSlideContent`.
  - `src/shared/serviceEvents.ts`: Extend `agendaItemDisplayedPayloadSchema` with optional `triggerSource: z.enum(['live_suggestion', 'manual_search', 'planned_agenda']).optional()` (backwards-compatible with historical events).
  - `src/renderer/src/stores/liveSuggestionStore.ts`: Tag `resolveCardSlides` generated scripture slides with `triggerSource: 'live_suggestion'`.
  - `src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx`: Tag generated scripture slides with `triggerSource: 'manual_search'` (and pass/preserve on preview/present).
  - `src/renderer/src/live/serviceEventInstrumentation.ts`: Emit `AGENDA_ITEM_DISPLAYED` (`itemType: 'scripture'`) when transient scripture slides go live via `recordLiveTransition` or step via `recordLiveSlideChange`, recording `triggerSource` (`'live_suggestion' | 'manual_search' | 'planned_agenda'`).
- **Post-service fact extraction & embedded scripture parsing:**
  - `src/shared/serviceUnderstanding/facts/types.ts`: Add optional `triggerSource?: 'live_suggestion' | 'manual_search' | 'planned_agenda'` to `FactOccurrencePayload`.
  - `src/shared/serviceUnderstanding/materializeFactualOccurrences.ts` & `src/shared/serviceUnderstanding/facts/displayed.ts`: Propagate `triggerSource` from `AGENDA_ITEM_DISPLAYED` payloads onto `DISPLAYED_SCRIPTURE` occurrences.
  - `src/main/serviceUnderstanding/serviceFactsHost.ts`: Wire `parseEmbeddedScriptureReferences` (`AI-15`) as fallback in `parseReference` when `parseScriptureReferenceQuery` returns `!ok`.
- **Service Review UI, grouping & hierarchy (`src/renderer/src/components/serviceReview/`):**
  - `src/renderer/src/components/serviceReview/groupFactOccurrences.ts` (new): Pure grouping helper collapsing repeated `DISPLAYED_SONG` displays into one expandable parent row (`Amazing Grace (6 slides)`) and sequential same-chapter `DISPLAYED_SCRIPTURE` verses into one expandable range row (`John 3:16–20 (5 verses)`), while keeping single standalone visits flat.
  - `src/renderer/src/components/serviceReview/ServiceReviewCandidates.tsx`: Render grouped/expandable virtualized rows plus plain-language `Live Suggestion` / `Manual Search` / `On Plan` trigger badges on scripture rows.
  - `src/renderer/src/components/serviceReview/ServiceReviewWorkspace.tsx`: Elevate `Service Review` header typography (`text-base font-bold`) clearly above the section tabs (`text-xs`).
  - `src/renderer/src/components/serviceReview/buildTimelineTrackItems.ts` & `ServiceReviewTimeline.tsx`: Humanize alignment/timeline labels (`Plan matched` -> `On Plan`, `Plan added` -> `Added Live`, etc., plain sub-header counts).
  - `src/renderer/src/components/serviceReview/ServiceReviewNotes.tsx`: Clarify heading as `AI Service Summary / Notes` with explanatory subtitle.
  - `src/renderer/src/components/serviceReview/ServiceReviewEvidenceInspector.tsx`: Tuck raw technical `Provenance` fields inside a collapsed-by-default `<details>` disclosure (`Technical Details`, opened automatically when `advancedMode` is enabled), preserving `data-testid="service-review-provenance"` for VRS-226 tests.

### 2. Duplication Check

- Reuses `parseEmbeddedScriptureReferences` (`src/main/referenceParserService.ts`) from `AI-15` rather than adding a new reference parser.
- Reuses `AGENDA_ITEM_DISPLAYED` + `materializeFactualOccurrences` + `materializeDisplayedOccurrences` instead of introducing a new event table or parallel fact pipeline.
- Reuses `VirtualList` in `ServiceReviewCandidates.tsx` by flattening grouped headers + expanded children into a single virtualized row list.

### 3. Interface Proposal

- `ScriptureTriggerSource = 'live_suggestion' | 'manual_search' | 'planned_agenda'` exported from `src/shared/serviceEvents.ts`.
- `ScriptureSlideContent.triggerSource?: ScriptureTriggerSource` in `src/shared/types.ts`.
- `FactOccurrencePayload.triggerSource?: ScriptureTriggerSource` in `src/shared/serviceUnderstanding/facts/types.ts`.
- `groupFactOccurrences(occurrences: readonly FactOccurrence[]): GroupedFactEntry[]` in `src/renderer/src/components/serviceReview/groupFactOccurrences.ts`.

### 4. Edge Cases & Failure Modes

- Single standalone verse (`John 3:16`) -> stays a single flat row with no dropdown (`children.length === 1`).
- Non-contiguous or cross-chapter scripture visits (`John 3:16` followed by `Romans 8:28` or `John 3:16` then `John 5:1`) -> remain separate groups/rows rather than merging across chapters or large gaps.
- Missing `triggerSource` on historical runs or non-scripture items -> no badge rendered (clean graceful fallback).
- Preserving VRS-226 `recordKindBadge.test.tsx` (`RecordKindBadge` text and `service-review-provenance` `textContent`) while visually collapsing developer provenance by default.

### 5. Test Plan

- `tests/unit/components/serviceReviewWorkspace.test.tsx`: Header vs. tabs hierarchy, AI Notes heading, plain-language timeline labels, hidden-by-default technical provenance, grouped multi-slide songs, grouped contiguous scripture verse ranges vs. flat single verse, and `Live Suggestion` / `Manual Search` / `On Plan` badges.
- `tests/unit/serviceUnderstanding/facts/displayedScriptureProvenance.test.ts` (new or expanded facts test): Verify `triggerSource` propagates from `AGENDA_ITEM_DISPLAYED` -> `DISPLAYED_SCRIPTURE` and `serviceFactsHost` `parseEmbeddedScriptureReferences` resolves embedded references.
- Run `npm run typecheck`, `npm run lint`, and targeted Jest suites (`tests/unit/components/serviceReviewWorkspace.test.tsx`, `tests/unit/serviceUnderstanding/review/`, `tests/unit/serviceUnderstanding/facts/`, `tests/unit/live/`).

## Implementation Review — Iteration 1

**Reviewer:** Independent fresh `self` subagent (`c13c3845-c74b-4d56-8762-93334ef501ce`)  
**Verdict:** `PASS` across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`)

### Verified Evidence

- **`npm run typecheck`:** Exited `0` (`tsconfig.node.json` + `tsconfig.web.json`, 0 errors).
- **`npm run lint`:** Exited `0` (0 errors; 1 pre-existing warning in `src/renderer/src/App.tsx:997`).
- **Jest suites (`serviceReviewWorkspace.test.tsx`, `tests/unit/serviceUnderstanding/`, `tests/unit/live/`):** Exited `0` — `37 passed, 37 total` suites, `210 passed, 210 total` tests (`Time: 33.9 s`).

## Completion Summary

### What Was Implemented

1. **Live Scripture Presentation Provenance & Embedded Reference Parsing:**
   - Added `ScriptureTriggerSource` (`'live_suggestion' | 'manual_search' | 'planned_agenda'`) to `src/shared/serviceEvents.ts` (`agendaItemDisplayedPayloadSchema`), `src/shared/types.ts` (`ScriptureSlideContent.triggerSource`), and `src/shared/serviceUnderstanding/facts/types.ts` (`FactOccurrencePayload.triggerSource`).
   - Tagged generated scripture slides in `src/renderer/src/stores/liveSuggestionStore.ts` (`'live_suggestion'`) and `src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx` (`'manual_search'`), and updated `src/renderer/src/live/serviceEventInstrumentation.ts` (`recordLiveTransition` / `recordLiveSlideChange`) to emit `AGENDA_ITEM_DISPLAYED` with `triggerSource` for both agenda and transient scripture displays.
   - Propagated `triggerSource` through `materializeFactualOccurrences.ts` and `facts/displayed.ts`, and wired `parseEmbeddedScriptureReferences` fallback into `src/main/serviceUnderstanding/serviceFactsHost.ts`.
2. **Song & Contiguous Scripture Verse Grouping:**
   - Added pure `groupFactOccurrences` in `src/renderer/src/components/serviceReview/groupFactOccurrences.ts` to collapse repeated `DISPLAYED_SONG` displays (`Amazing Grace (6 slides)`) and sequential same-chapter `DISPLAYED_SCRIPTURE` verses (`John 3:16–20 (5 verses)`) into expandable parent rows while keeping standalone single verses flat.
   - Updated `ServiceReviewCandidates.tsx` to render virtualized expandable groups and `Live Suggestion` / `Manual Search` / `On Plan` badges.
3. **Service Review Hierarchy, Plain Language & Hidden Technical Provenance:**
   - Elevated `Service Review` title in `ServiceReviewWorkspace.tsx` (`text-base font-bold`), humanized `buildTimelineTrackItems.ts` (`On Plan`, `Added Live`, `Repeated`, `Skipped`, `Sermon`) and `ServiceReviewTimeline.tsx`, labeled `AI Service Summary / Notes` in `ServiceReviewNotes.tsx`, and tucked technical `Provenance` fields inside a collapsed-by-default `<details>` (`Technical Details`, opened when `advancedMode` is enabled) in `ServiceReviewEvidenceInspector.tsx`.
