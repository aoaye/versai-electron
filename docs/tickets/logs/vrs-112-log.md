# VRS-112 — Express verse selections as canonical references

**Ticket:** VRS-112
**Epic:** 24 — Canonical Scripture Model
**Status:** In progress
**Opened:** 2026-08-23

## Design Review

**Date:** 2026-08-23
**Tree:** `w1um` worktree; blockers VRS-104, VRS-108, VRS-110, VRS-111 reported Complete
**Verdict:** **Proceed as scoped.** One layering constraint (keep DB-backed canonical resolution out of the renderer bundle). Do not split unless implementation time forces persistence-only follow-up.

### Blast radius

| Module                                                                                  | Role in this ticket                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/shared/types.ts`                                                                   | Add `CanonicalRef`; extend `FavoriteScriptureInfo`; replace `ProjectItem.scriptureRef?: ScriptureRef` with `ScriptureSelection` (or equivalent); remove `ScriptureRef` when callers migrate                                                                                                            |
| `src/shared/scriptureReference.ts`                                                      | Add pure segment→local-verse expansion helpers; keep `VerseSegment` / `ScriptureSelection` as the only operator-facing contracts; extend alias-aware typed parsing tests; retire `toScriptureRef` / `scriptureRefsMatch` / `segmentsFromScriptureRef` once `ScriptureSelection` is the persisted shape |
| **New** `src/main/scriptureCanonicalResolution.ts` (or extend `alignmentRepository.ts`) | `toCanonicalSpans(selection, translationId)` calling VRS-110 `toCanonical`; optional `getVersesForSelection` orchestration                                                                                                                                                                             |
| `src/db/repositories/alignmentRepository.ts`                                            | Existing `toCanonical` / `resolveInTranslation` — **callers**, not reimplemented                                                                                                                                                                                                                       |
| `src/db/repositories/scriptureRepository.ts`                                            | **New** `getVersesByCanonicalIds(translationId, refs[])` preserving caller order; refactor `hydrateCanonicalRefs` to share join logic where sensible                                                                                                                                                   |
| `src/db/repositories/bookAliasRepository.ts`                                            | `resolveBookAlias` — wire into picker typed resolution (VRS-111)                                                                                                                                                                                                                                       |
| `src/db/schema.ts`                                                                      | `favorite_scriptures.segments_json`; keep legacy range columns until VRS-151                                                                                                                                                                                                                           |
| **New** `src/db/migrations/0021_favorite_segments_json.sql`                             | Add column + backfill one-segment JSON from `book_number` / `chapter` / `verse_start` / `verse_end`                                                                                                                                                                                                    |
| `src/renderer/src/utils/scriptureSlides.ts`                                             | Callers pass verses resolved in segment order; continuous layout already supports gapped `verseRunKey`                                                                                                                                                                                                 |
| `src/renderer/src/stores/scriptureStore.ts`                                             | Replace `filterVerses` + per-chapter `getVersesByRange` preview path with canonical resolution IPC; `loadPreviewVerses`, `toggleFavorite`, `addRecentScripture`; `applyScriptureRef` → `applyScriptureSelection`                                                                                       |
| `src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx`                     | Typed lookup: replace `resolveBookFromCatalog` with alias resolver; favorites/recents load via segments; slide build uses resolved verse list                                                                                                                                                          |
| `src/renderer/src/components/workspace/ScriptureViewer.tsx`                             | Same preview/slide path as library (already reads store `loadedVerses`)                                                                                                                                                                                                                                |
| `src/renderer/src/agenda/useAddToAgenda.ts`                                             | Persist `ScriptureSelection` on agenda items instead of `toScriptureRef`                                                                                                                                                                                                                               |
| `src/renderer/src/agenda/addToAgendaBuilders.ts`                                        | `buildScriptureAgendaItem` input type uses `ScriptureSelection`                                                                                                                                                                                                                                        |
| `src/renderer/src/App.tsx`                                                              | `handleProjectOpenSuccess` normalizes legacy scripture items on load; preview identity check uses selection equality                                                                                                                                                                                   |
| `src/renderer/src/stores/liveSuggestionStore.ts`                                        | `loadVersesForHydrated` can move to canonical fetch (already has canonical ids on `HydratedCanonicalRef`)                                                                                                                                                                                              |
| `src/main/ipc/handlers/bible.ts`                                                        | New handlers: `bible:getVersesByCanonicalIds`, `bible:getVersesForSelection` (or combined); extend `bible:addFavorite` for segments                                                                                                                                                                    |
| `src/preload/index.ts`, `src/shared/ipc/versaiApi.ts`                                   | Expose new IPC                                                                                                                                                                                                                                                                                         |
| `tests/unit/shared/scriptureReference.test.ts`                                          | Alias round-trip cases (`1 Cor`, `2 Kings`, `Jn`) via injected or DB-backed resolver                                                                                                                                                                                                                   |
| `tests/unit/shared/referenceParser.test.ts`                                             | Extend VRS-111 alias coverage after picker resolver change                                                                                                                                                                                                                                             |
| `tests/unit/repositories/scriptureRepository.test.ts`                                   | `getVersesByCanonicalIds` order + join                                                                                                                                                                                                                                                                 |
| **New** `tests/unit/main/scriptureCanonicalResolution.test.ts`                          | `toCanonicalSpans` with OFFSET / MERGED / SPLIT fixtures                                                                                                                                                                                                                                               |
| `tests/unit/utils/scriptureSlides.test.ts`                                              | Two-segment selection → slides in segment order                                                                                                                                                                                                                                                        |
| `tests/unit/stores/scriptureStore.test.ts`                                              | Favorite migration load; legacy agenda ref migration                                                                                                                                                                                                                                                   |
| `tests/unit/agenda/addToAgendaBuilders.test.ts`                                         | `ScriptureSelection` on plan items                                                                                                                                                                                                                                                                     |

**Callers of `ScriptureRef` / `getVersesByRange` today (must migrate or remain as internal legacy helpers):**

- `scriptureStore.loadPreviewVerses` — per-chapter `getVersesByRange` + `filterVerses`
- `liveSuggestionStore.loadVersesForHydrated` — loop `getVersesByRange` by chapter
- `scriptureRepository.hydrateCanonicalRefs` — `getVersesByRange` after canonical span parse
- `useAddToAgenda` / `App.tsx` — `toScriptureRef`, `scriptureRefsMatch`, `applyScriptureRef`
- `ScriptureLibraryBrowser` — `segmentsFromLegacyRange` for favorites/recents/context menu
- `addToAgendaBuilders.test.ts` — legacy `scriptureRef` fixtures

**Out of blast radius (ticket explicit):** browsing pointer grammar (VRS-104), spoken parsing (VRS-130), dual-translation display (Epic 25), live compositor output path (VRS-097), destructive `book_name` drop (VRS-151).

### Duplication check

| Existing code                                                                      | Decision                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `alignmentRepository.toCanonical` / `resolveInTranslation` (VRS-110)               | **Reuse** for every local address → canonical id. Do not add a second mapping table or inline ordinal math in the renderer.                                                                      |
| `canonRepository.getCanonicalVersesInRange` + `canonical_verses.ordinal` (VRS-107) | **Reuse** to expand `{ startId, endId }` spans to per-verse ids inside `toCanonicalSpans`.                                                                                                       |
| `retrieval/canonicalRef.ts` `parseCanonicalVerseId` / `formatCanonicalVerseId`     | **Reuse** for id validation and span endpoints. Do not introduce a second id format.                                                                                                             |
| `scriptureRepository.hydrateCanonicalRefs`                                         | Overlaps with canonical→translation verse fetch. **Extract** shared `fetchVersesForCanonicalSpan(translationId, startId, endId)` used by hydration and `getVersesByCanonicalIds`.                |
| `scriptureReference.filterVerses`                                                  | Stays for **in-memory** filtering when `bookVerses` / `chapterVerses` are already loaded (pointer UX). Canonical path replaces it for **cross-translation-stable fetch** and persistence replay. |
| `scriptureReference.resolveBookFromCatalog`                                        | **Replace** in typed picker input with VRS-111 `resolveBookAlias` (main already uses this in `referenceParserService`). Keep catalog helper only if needed for offline/tests with mock catalogs. |
| `buildScriptureSlides`                                                             | **Single** scripture→slides function. New work is upstream verse resolution, not a second slide builder.                                                                                         |
| `VerseSegment` / `ScriptureSelection` (VRS-104)                                    | **Do not redefine.** This ticket adds canonical layer only.                                                                                                                                      |

### Interface proposal

#### `CanonicalRef` (`src/shared/types.ts`)

Ordered list elements describing one contiguous canonical run:

```ts
export type CanonicalRef = { canonicalVerseId: string } | { startId: string; endId: string }
```

Spans compare membership via `canonical_verses.ordinal` (`start.ordinal ≤ target ≤ end.ordinal`). Single-verse refs use the scalar form so retrieval collapse and favourites do not always carry redundant `startId === endId`.

#### `toCanonicalSpans` (`src/main/scriptureCanonicalResolution.ts`)

```ts
toCanonicalSpans(
  selection: ScriptureSelection,
  options?: { onUnresolved?: (segment: VerseSegment, local: LocalVerseAddress) => void }
): CanonicalRef[]
```

Algorithm per normalised `VerseSegment` (preserve segment list order; do not merge across segments):

1. **Whole chapter** — expand to local `(bookNumber, chapter, verse)` for `verse = 1…chapterVerseCount` using `getVersesCount` or chapter row scan.
2. **Verse range** — expand to each local verse in `[start, end]`.
3. For each local address, call `toCanonical(translationId, local)`:
   - `ONE_TO_ONE` / `OFFSET` → accumulate canonical verse id.
   - `MERGED` → one `CanonicalRef` span `{ startId, endId }` for the canonical span (do not fan out per local verse).
   - `SPLIT` → single canonical id for the covered local span.
   - `null` → invoke `onUnresolved`; skip or surface diagnostic (do not throw on live path).
4. Collapse consecutive canonical ids within the **same segment** into `{ startId, endId }` runs via ordinal adjacency; append each collapsed run to the output list.

**Layering:** implement here, not in `scriptureReference.ts`, because `toCanonical` pulls `getDb()`. Renderer calls IPC.

#### `getVersesByCanonicalIds` (`scriptureRepository.ts`)

```ts
getVersesByCanonicalIds(
  translationId: string,
  refs: readonly CanonicalRef[]
): Promise<ScriptureVerseInfo[]>
```

- Expand each ref to an ordered list of canonical verse ids (scalar or ordinal range via `getCanonicalVersesInRange`).
- Query `bible_verses` joined on `canonical_verse_id` for `translationId`.
- **Preserve caller order** (segment order × verse order within span). Use a Map for lookups, then emit in the requested id sequence.
- Missing rows (OMITTED translation, incomplete backfill): omit verse from result; caller may show gap or shorter slide list — same as hydration today.

Convenience orchestrator (recommended):

```ts
getVersesForSelection(translationId: string, selection: ScriptureSelection): Promise<ScriptureVerseInfo[]>
```

=`toCanonicalSpans` + `getVersesByCanonicalIds`.

#### IPC (`versaiApi` / `bible.ts`)

- `bible:getVersesForSelection(translationId, selection)` → `ScriptureVerseInfo[]`
- Optionally `bible:getVersesByCanonicalIds` if retrieval or tests need direct access.

#### Persistence migrations

**`favorite_scriptures`**

- Add `segments_json` `text` NOT NULL DEFAULT `'[]'` (or nullable with read-time fallback).
- Migration backfill: each row → `JSON.stringify([{ bookNumber, bookName, chapter, start: verseStart, end: verseEnd }])`.
- `FavoriteScriptureInfo` adds `segments: VerseSegment[]`; legacy columns remain for read fallback until VRS-151.
- `addFavoriteScripture` accepts `segments: VerseSegment[]` (normalised); write both `segments_json` and legacy range columns during compatibility window.

**Agenda / project items**

- `ProjectItem` stores `scriptureSelection?: ScriptureSelection` (or keep `scriptureRef` field name but change type — prefer explicit rename to avoid confusion during migration).
- On project load (`handleProjectOpenSuccess` or `serviceFlowStore.setItems`): if scripture item has legacy `verseStart`/`verseEnd` only, derive segments via existing `segmentsFromLegacyRange` / `segmentsFromScriptureRef` logic, attach to item in memory. No JSON file rewrite required on open.
- `buildScriptureAgendaItem` and `useAddToAgenda.addScripture` write full `ScriptureSelection` including `translationId` and `segments`.

**`ScriptureRef` removal**

- Delete interface and `toScriptureRef` after all callers use `ScriptureSelection`.
- `scriptureRefsMatch` → `scriptureSelectionsMatch` comparing normalised segments + `translationId`.

#### Typed reference parsing (VRS-111)

- `referenceParserService` already uses `resolveBookAlias` — **no change required** for main-process parsing.
- `ScriptureLibraryBrowser` typed lookup: replace `(part) => resolveBookFromCatalog(part, books)` with IPC `bible:parseReference` or a thin renderer helper that calls the same alias resolver via IPC. Extend round-trip tests for `1 Cor`, `2 Kings`, `Jn`, ordinal forms.

### Edge cases and failure modes

| Case                                                                                | Expected behaviour                                                                                                                                                 |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **OMITTED** canonical verse in active translation (e.g. John 7:53 in critical text) | `toCanonical` may return null or alignment `OMITTED`; verse omitted from fetch; slide list shorter; no crash.                                                      |
| **MERGED** local verse (Romans 16:25)                                               | One local click resolves to multi-verse canonical span; one `CanonicalRef` span; fetch returns all covered canonical ids / translation rows.                       |
| **SPLIT** local span                                                                | Map to single canonical id; fetch returns one translation row.                                                                                                     |
| **OFFSET** (Psalm superscription)                                                   | `toCanonical` OFFSET kind; selection in translation A resolves to correct spine for translation B when re-fetched.                                                 |
| **Whole-chapter segment** (`Psalm 23`)                                              | Expand to all chapter verses before canonical mapping; continuous slide uses full chapter text.                                                                    |
| **Multi-segment discontinuous** (`1 Kings 11:2-4,7`)                                | Output refs preserve segment order; slides follow `2-4` then `7`, not sorted global verse order.                                                                   |
| **Cross-chapter segments** (`1 John 2:1-3; 3:2`)                                    | Each segment expanded independently; canonical ids may span chapters within one book.                                                                              |
| **Incomplete VRS-108 backfill** (`canonical_verse_id` null)                         | `toCanonical` returns null; verse skipped; log diagnostic; surface in devtools not operator toast spam.                                                            |
| **Legacy favourite row** (range columns only)                                       | Read path builds one-segment `ScriptureSelection`; identical slides to pre-migration for single-range favourites.                                                  |
| **Legacy agenda item** (no `segments`)                                              | Load migration via `segmentsFromLegacyRange`; identical slides when rebuilt.                                                                                       |
| **Favourite without `translation_id`**                                              | Segments store operator numbers; opening favourite uses **active translation** for resolution (existing behaviour; translation-agnostic reference).                |
| **Empty selection**                                                                 | `toCanonicalSpans` → `[]`; `getVersesByCanonicalIds` → `[]`; no IPC call from preview.                                                                             |
| **Large selection**                                                                 | Cap span expansion using `CANONICAL_VERSE_RANGE_MAX_SPAN` (500) already in `canonRepository`; reject or truncate with error for operator selections exceeding cap. |

### Test plan

| Layer                           | Tests                                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unit — canonical resolution** | `toCanonicalSpans`: single verse; multi-segment order; MERGED/OFFSET fixtures from `verse-alignments.json`; unresolved local → skipped.           |
| **Unit — repository**           | `getVersesByCanonicalIds`: order preservation with mixed scalar + span refs; missing canonical id; translation join.                              |
| **Unit — scriptureReference**   | Formatter/parser round-trip after picker uses alias resolver (`1 Cor`, `2 Kings`, `Jn`); existing AC cases remain green.                          |
| **Unit — scriptureSlides**      | Two-segment selection → `buildScriptureSlides` per-verse order matches segment order (not global sort).                                           |
| **Unit — favourites**           | Migration backfill JSON; load legacy row → one-segment `ScriptureSelection`; slide text matches `getVersesByRange` baseline.                      |
| **Unit — agenda**               | Legacy `verseStart`/`verseEnd` item migrates on load; rebuilt slides match stored slides; `buildScriptureAgendaItem` stores `ScriptureSelection`. |
| **Unit — scriptureStore**       | `applyScriptureSelection` (renamed) with multi-segment ref; preview uses canonical fetch.                                                         |
| **Quality gates**               | `npm run typecheck`, `npm run lint`, `npm test` — ticket AC.                                                                                      |

## Implementation Review — Iteration 1

**Date:** 2026-08-23  
**Verdict:** **PASS** (after bugbot follow-ups)

Follow-ups applied from independent review:

- Autosave restore now runs `migrateScriptureProjectItems` (same as project open).
- Favorites/recents open via `favoriteSegmentsFromInfo` + `applyScriptureSelection`.
- IPC `getVersesForSelection` / `getVersesByCanonicalIds` / `addFavorite` cap arrays at 50 refs.

**Quality gates:** `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 995 passed / 1 skipped.

## Completion Summary

VRS-112 adds the canonical resolution layer between operator `ScriptureSelection` and translation rows:

- **`CanonicalRef`** + **`toCanonicalSpans`** in `src/db/repositories/scriptureCanonicalRepository.ts` (VRS-110 alignment).
- **`getVersesByCanonicalIds`** / **`getVersesForSelection`** in `scriptureRepository.ts` with caller-order preservation.
- IPC **`bible:getVersesForSelection`**, **`bible:getVersesByCanonicalIds`**; favorites API now accepts segment arrays.
- Migration **`0021_favorite_segments_json.sql`** backfills `segments_json` from legacy range columns.
- **`ProjectItem.scriptureSelection`** replaces `ScriptureRef`; legacy `scriptureRef` migrates on project open and autosave restore.
- Renderer preview uses canonical fetch for selection verses while still loading full chapter text for the grid.
- Typed reference input in `ScriptureLibraryBrowser` uses `bible:parseReference` (VRS-111 aliases) instead of catalog prefix matching.

**Issues encountered:** Circular import between canonical resolution and scripture repository resolved by inlining chapter verse count in the canonical repository. Chapter grid regression (only selected verses shown) fixed by retaining `getVersesByRange` for browse chapter display alongside canonical selection fetch.
