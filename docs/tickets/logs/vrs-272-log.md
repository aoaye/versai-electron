# VRS-272 Log — Add saved archive queries, collections, and evidence exports

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (no slices)

### Blast radius

| Area      | Files / modules                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| Shared    | `src/shared/serviceArchive/savedQueries.ts` (+ collections/export manifest); export from barrel (no chunker) |
| Migration | `0034_archive_collections.sql` + schema + journal                                                            |
| Repo      | `archiveCollectionsRepository.ts` (saved queries + collections + items)                                      |
| Export    | Shared MD/JSON builders; main resolve + optional self-contained text                                         |
| IPC       | Extend `serviceArchive:*` (CRUD + export); preload + `VersaiServiceArchiveApi`                               |
| Store/UI  | Enable Save query; saved-query load in search bar; collection actions in Archive workspace                   |
| Tests     | Repo/export unit; store smoke; live-mutation invariant still holds                                           |

### Duplication check

- Persist Zod-validated `text` + `filters` (+ saved-query schema version); reuse `archiveSearchQuerySignature` for equality — do not invent a second filter model.
- Collections store `ArchiveEvidenceRef` (+ optional manual note), not silent transcript copies.
- Mirror notes/diagnostics local download — no upload paths.
- Do not pull VRS-273 recover/migrate/rebuild UI.

### Interface proposal

- Tables: `archive_saved_queries`, `archive_collections`, `archive_collection_items` (ordered).
- Saved query: `{ schemaVersion, name, text, filters }`; reopen via `safeParse` or explicit incompatible error.
- Collection items: evidence ref + `sortOrder` + optional `manualNote`; dedupe on add.
- Export: reference-only default; `selfContained: true` requires explicit flag and records scope + missing/deleted markers.
- Replace disabled Save query stub; keep note MD/JSON export as-is.

### Edge cases

- Deleted/tombstoned refs → missing markers in UI/export, never invent prose.
- Filter/schema version mismatch → explicit report.
- `mayExport` gates exports; self-contained private text only when opted in.
- No auto-upload / network.

### Test plan

- Save/load query round-trip; incompatible version error
- Collection order + duplicate add
- Export reference vs self-contained; deleted ref markers
- typecheck / lint / npm test

### Scope cuts

- Recover / migrate / full rebuild → VRS-273
- Collaborative collections / cloud sync
- AI collection summaries → Epic 47

## Progress

### 2026-09-04 — Implementation (one pass)

**Shared contracts** (`src/shared/serviceArchive/`)

- `savedQueries.ts` — `SAVED_QUERY_SCHEMA_VERSION = 1`, Zod payload schema, and
  `reopenSavedArchiveQueryPayload` that returns an explicit
  `{ ok: false, code: 'incompatible_version' | 'invalid_shape' }` result instead of throwing.
  Reuses `archiveSearchFiltersSchema` and `archiveSearchQuerySignature` — did not fork the
  VRS-270 filter surface.
- `collections.ts` — `COLLECTION_SCHEMA_VERSION = 1`, collection/item/manual-note types keyed by
  `ArchiveEvidenceRef`, plus `archiveEvidenceRefIdentity` (used as the dedupe key both in Zod and
  in the DB unique index).
- `exportManifest.ts` — pure `buildCollectionExportManifest` +
  `renderCollectionExportMarkdown` + `renderCollectionExportJson`. Records `scope`
  (`reference_only` | `self_contained`), schema versions, missing/deleted markers, and local-only
  invariants verbatim.
- Barrel exports the new modules; `chunker` still stays off the barrel so the renderer bundle does
  not pull `node:crypto`.

**DB** (`src/db/`)

- Migration `0034_archive_collections.sql` adds `archive_saved_queries`, `archive_collections`,
  and `archive_collection_items` (deterministic `sort_order`, `(collection_id, ref_identity)`
  unique index for dedupe). Journal + `schema.ts` updated.
- `archiveCollectionsRepository.ts` — full CRUD for saved queries and collections; returns
  `{ status: 'added' | 'already_present' }` for `addArchiveCollectionItem`; reorder assigns a
  fresh stride so gaps do not accumulate; `reopenSavedArchiveQuery` delegates to the shared
  parser and forwards the structured incompatibility error.

**Main / IPC** (`src/main/`)

- `serviceArchive/collectionExport.ts` — pure resolver + export runner. Resolves refs first via
  `archived_services.evidence_refs_json`, then falls back to `archive_chunks.source_record_id`.
  Self-contained scope only embeds `transcript_segment.text` when `owner.visibility.mayExport`
  is true; otherwise `resolvedText = null` and the item is counted under `privateTextRedacted`.
- `handlers/serviceArchive.ts` — 15 new operator-gated channels (`listSavedQueries`,
  `createCollection`, `addCollectionItem`, `exportCollection`, …). Every handler uses the shared
  Zod schemas via `wrapHandler`.
- Preload + `VersaiServiceArchiveApi` extended in `src/shared/ipc/versaiApi.ts`.

**Renderer**

- `archiveStore.ts` — new state slices (`savedQueries`, `collections`, `selectedCollection`,
  `activeSavedQueryId`, `savedQueryDialogOpen`) and actions (`createSavedQuery`,
  `applySavedQuery`, `deleteSavedQuery`, collection CRUD, per-item note edits, reorder, and
  markdown/JSON exports). Self-contained exports do not run immediately — they route through
  `pendingConfirmation` so the user must acknowledge the private-text scope.
- Enabled `Save query…` on `ArchiveServiceDetail` (replaced the disabled VRS-272 stub).
- New components under `components/archive/`: `ArchiveSaveQueryDialog`,
  `ArchiveSavedQueriesPanel`, `ArchiveCollectionsPanel` (with add-current-hit, up/down reorder,
  manual note editor, ref-only + self-contained exports). Wired into `ArchiveWorkspace`.
- `ArchiveConfirmDialog` handles the new `export-collection-self-contained` kind and explains
  the scope tradeoff before proceeding.

**Tests**

- `savedQueries.test.ts` — payload schema strictness, round-trip, incompatible-version reporting,
  deterministic query equality.
- `collections.test.ts` — repository CRUD, saved-query name uniqueness, deterministic ordering,
  duplicate/add policy, reorder.
- `collectionExport.test.ts` — shared manifest builder for reference-only / self-contained,
  missing-ref markers, JSON determinism, MD scope/invariants.
- `collectionExportService.test.ts` — main-process end-to-end: mayExport gate, embedded transcript
  text, missing-ref surfacing.
- `archiveStoreVrs272.test.ts` — store integration: createSavedQuery ships current draft filters,
  applySavedQuery loads inputs and triggers search, incompatible versions become danger notices,
  self-contained export routes through confirm gate, `already_present` outcome surfaces as info.
- `archiveStore.test.ts` reset extended so it does not stale-out the new store fields.
- Existing `archiveLiveMutationInvariant.test.ts` unchanged and still passes; new modules only
  touch `serviceArchive:*` IPC and shared archive schemas — no Preview/Live/output/live imports.

**Gates**

- `npm run typecheck` — pass (node + web).
- `npm run lint` — pass (0 warnings, 0 errors).
- `npm test` — pass (2333 passed, 1 skipped, 358 suites).

**Intentional gaps / follow-ups**

- Manifest resolver only materialises `transcript_segment` text in self-contained mode. Other ref
  kinds (`note_version`, `fact_version`, …) surface as citations without embedded prose — those
  domains own their own export shape and are out of scope for VRS-272.
- Reorder UI uses up/down buttons rather than drag-and-drop; the underlying store call accepts
  any deterministic id order so richer reorder can land later without a store change.
- Chunk fallback in the export service inspects `archive_chunks.source_record_id`, which is
  cheap for MVP; large corpora may want a dedicated (kind, id) → serviceRunId index once VRS-274
  scale fixtures land.
- Ticket left in **In review**; not marked Complete.

## Implementation review fixes (pre-PR)

Addressed Bugbot findings (security review: no medium+ issues):

1. **Chunk fallback** — indexed chunk matches resolve as present (use chunk text when needed);
   no longer stamped `evidence_deleted`.
2. **Hit→ref kind** — synthesised refs map `sourceKey` to the matching `ArchiveEvidenceKind`.
3. **Stale saved query on export** — clearing/editing search text or filters clears
   `activeSavedQueryId` so exports do not attach a superseded query.

## Completion summary

**PR:** https://github.com/aoaye/versai-electron/pull/189 (merged)

Shipped local saved archive queries (versioned reopen), curated evidence collections with ordered refs and manual notes, and reference-only / explicit self-contained Markdown & JSON exports with `mayExport` gating. Pre-PR fixes covered chunk-fallback export status, hit→evidence kind mapping, and clearing stale saved-query binding on manual search edits.

Recover / migrate / full rebuild deferred to VRS-273.
