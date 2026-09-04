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
