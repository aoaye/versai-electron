# VRS-324 — Add loss-aware chord format interchange

**Ticket:** VRS-324
**Epic:** 32 — Canonical Song & Music Model
**Status:** Complete
**Updated:** 2026-08-31

---

## Design Review

### Iteration 1

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

Authoring (VRS-173) is Complete; interchange still strips chords and commits via flat `createSong`.
Ticket under-specified persist/UI wiring for structure-bearing imports and export-from-tip-only.

#### Required amendments (applied to ticket)

1. Chordful/keyed imports commit only via `saveContentVersion` (`createIfMissing`).
2. Single-file UX: seed structure or persist-then-open — ban temp-id lyrics rebuild.
3. Bulk: aggregate review + Confirm; no silent MediaSection auto-commit for chordful formats.
4. Export always `getStructure`; extend filters; degradation confirm.
5. Provenance = report only (no new meta field).
6. Injected `DOMParser` for shared/Jest.
7. OpenLyrics support matrix named.
8. Façade migration; characterization tests updated intentionally.
9. Extra ACs for createSong ban and export fail-closed/confirm.

### Iteration 2

**Date:** 2026-08-31
**Verdict:** **PROCEED**

Amendments are on the ticket. Blast radius (songIO, App, MediaSection, songModel/interchange,
dialogs) is one concern. Implementation may begin.

## Implementation Walkthrough

### Shared interchange module (`src/shared/songModel/interchange/`)

- **`types.ts`** — `InterchangeFormat`, `ImportCapabilityReport`, `ExportDegradationReport`,
  `SongImportAdapter`, `SongExportAdapter`, `ImportedSong`, and the report/item shapes used by
  dialogs. Provenance lives on the report (`sourceFileName` + `format`); no new
  `SongVersionMeta` field, per the ticket's rejected alternatives.
- **`structureBuild.ts`** — `buildStructureFromInterchange` composes a
  `PersistedSongStructure` from parsed sections/lines/chords/meta, deduping definitions by
  `${type}:${contentHash}` and dual-writing the tip via `projectFlatFromStructure`. Preserves
  explicit-empty labels (`''`) so unlabeled intros do not produce arrangement codes.
- **`chordPro.ts`** — Import maps `{title/artist/composer/key/tempo/time/tags}` directives to
  meta + tags, `{start_of_*}/{end_of_*}` to sections (v/c/b/t/outro), and inline `[Am]` tokens
  to `lyric_range` anchors on the resulting displayText. Export emits `{key: …}` from
  `SongVersionMeta.originalKey` (never a `Key:` tag), inline chord tokens by descending
  offset, and reports beat/`line_boundary` anchors as degradation.
- **`openSong.ts`** — Import strips the `.` marker on chord tab lines, records each token's
  column, then anchors those tokens on the _next_ lyric line by column offset with the
  leading marker/whitespace stripped (chord offsets shifted accordingly). Unpaired chord
  lines become `line_boundary` anchors. Export writes a `<song>` XML with `.` chord tabs
  aligned to lyric offsets; beat anchors report degradation.
- **`openLyrics.ts`** — Import reads titles/authors/themes and `verse name="v1|c1|..."`
  blocks; converts `<br/>` to newlines (`normalized`), strips other inline HTML
  (`discarded`), and flags inline `<chord/>` elements as `unsupported` because offset
  alignment is not preserved. Key/tempo/time signature from `<properties>` map to
  `SongVersionMeta`. Export writes a v0.8 namespaced document and reports offset loss for
  any retained chord anchors.
- **`txtJson.ts`** — TXT/JSON import never invents chords. TXT respects `Title:` / `Artist:` /
  `Composer:` / `Tags:` / `Arrangement:` headers. JSON accepts an optional top-level
  `structure` field for lossless round-trip and top-level `key/tempoBpm/timeSignature` for
  meta. Structured JSON export writes `{ …meta, structure }` for full fidelity; TXT export
  flags `chord anchors` / `music meta` degradations when the source has either.
- **`facade.ts`** — `importSongs(content, fileName, { DOMParser? })` sniffs by extension
  first, then content shape (JSON tries `JSON.parse` before treating a `{` prefix as JSON;
  falls back to ChordPro/TXT). `exportSong(format, input)` dispatches to the adapter;
  `formatFromExtension` maps `.chordpro/.pro/.cho/.crd → chordpro`, `.xml → opensong`, etc.
  `reportRequiresReview` is a helper for the App/MediaSection review gates.
- **`index.ts`** re-exports everything; `songModel/index.ts` re-exports the interchange
  module so shared/renderer callers get a single import surface.

### Renderer `songIO.ts`

Rewritten as a thin facade:

- `parseImportedSong` → `importSongs(...)` and projects `ImportedSong[]` to the legacy
  `ParsedSong[]` shape (lyric/arrangement only) for backward-compat call sites and tests.
- `importSongsWithReport(...)` exposes the new structure-aware entry.
- `serializeSongToTxt` / `serializeSongToJson` route through `exportSong('txt' | 'json', …)`
  for the tip export tests (unchanged public shape).

### UI dialogs

- `SongImportReviewDialog` — per-file review with retained/normalized/unsupported/discarded
  buckets, Cancel / Import footer. Follows `UnsavedChangesDialog` and `Dialog` patterns.
- `SongExportDegradationDialog` — lists degradation items, Cancel / Export anyway footer.

### App.tsx wiring

- Import: `importSongs` → force-review for chordful formats (chordpro/opensong/openlyrics)
  or any song with chords / key / tempo / time signature meta. Confirm commits via
  `saveContentVersion({ createIfMissing: true, … })` (persist-then-open) and then previews
  the persisted song with its real `songId`. Multi-file JSON follows the same structure
  path.
- Export: filters now include ChordPro (`chordpro/pro/cho`) and XML. Always calls
  `getStructure(songId)` before dispatch (falls back to
  `buildPersistedStructureFromLyrics` for legacy tips). Degradation dialog gates the write
  whenever `report.items.length > 0`.

### MediaSection bulk import

- Aggregates per-file capability reports and per-song `ImportedSong` records, opens the
  review dialog once for chordful/keyed bulks, and only after confirm runs the persistence
  loop. Structure-bearing entries commit via `saveContentVersion({ createIfMissing: true })`;
  lyric-only entries continue to use `createSong` (the ticket's `createSong` ban is only for
  chordful/keyed rows). Progress toast is preserved.

### SongEditor

- No functional change was required: after Import Review confirms and the App runs
  `saveContentVersion(createIfMissing)`, the persisted song is opened by real
  `songId`; `SongEditor` loads its structure through `getStructure(song.id)` and no longer
  relies on the `imported-*` temp id + lyric rebuild path.

### Tests

- New: `tests/unit/shared/songInterchange.test.ts` — golden fixtures for
  ChordPro/OpenSong/OpenLyrics/TXT/JSON import + export, chord retention, degradation on
  beat anchors, structured-JSON round-trip, sniffer / facade coverage. 13 cases.
- Updated: `tests/unit/utils/songIO.test.ts` — TXT/JSON assertions unchanged (raw input is
  preserved as `projectedLyrics`); ChordPro/OpenSong/OpenLyrics assertions now expect the
  new arrangement codes (`C1` / `V1`) that flow from labeled sections in the canonical
  structure. Deep chord-level assertions moved into the shared test.

### Gates

- `npm run typecheck` (both projects) — pass.
- `npm run lint` — clean after `eslint --fix`.
- `npm test` — 220 suites, 1550 tests pass (1 pre-existing skip).

### Issues encountered

- **Format sniffing:** ChordPro directives start with `{`, colliding with JSON detection.
  Fix: filename extension takes precedence, and `{`-prefixed content only counts as JSON if
  `JSON.parse` succeeds.
- **Unlabeled intros:** `parseLyricsIntoSections` emits `label: ''` for intro sections;
  `buildStructureFromInterchange` initially clobbered that with a computed label, which
  caused every plain-TXT / plain-JSON body to project a spurious `V1` arrangement code.
  Fix: preserve explicit empty-string labels.
- **OpenSong indentation:** Old parser fully trimmed each lyric line; the new adapter needs
  the column layout to anchor chords. Fix: strip leading marker + all leading whitespace on
  the lyric line, but shift chord anchor offsets by the same amount so the anchors still
  land on the correct character in the trimmed displayText.

### Divergence from plan

The plan's SongEditor `initialStructure` prop was not needed: the App wiring now
persist-then-opens by real `songId`, so `SongEditor` loads via `getStructure` and the temp-id
rebuild path is bypassed. The `initialStructure` seed remains available for a future draft
mode but is not part of VRS-324.

---

## Implementation Review

### Iteration 1

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED** (bugbot + generalPurpose)

Findings fixed:

1. `.txt` / `[Chorus]` mis-sniff as ChordPro inventing chords — extension + tighter chord regex.
2. XML parse failure no longer silent TXT fallback — discarded report, empty songs.
3. OpenSong blank line no longer clears pending `.` chords.
4. OpenSong export emits line-boundary chords as column-0 tabs + degradation item.
5. OpenLyrics export selectable via `.openlyrics`; ticket matrix clarified (chord elements unsupported).
6. Regression tests added in `songInterchange.test.ts`.

### Iteration 2

**Date:** 2026-08-31
**Verdict:** **PASS**

Gates: typecheck green; interchange + songIO tests pass. Merged as PR #116.

---

## Completion Summary

**Date:** 2026-08-31
**PR:** https://github.com/aoaye/versai-electron/pull/116 (merged)

Shipped loss-aware ChordPro / OpenSong / OpenLyrics interchange on the VRS-172/173 model:

- Shared adapters under `src/shared/songModel/interchange/` with
  `ImportCapabilityReport` / `ExportDegradationReport`.
- `SongImportReviewDialog` and `SongExportDegradationDialog` gate commit/write.
- Chordful/keyed imports persist via `saveContentVersion({ createIfMissing })`;
  App persist-then-opens by real `songId`. MediaSection bulk aggregates reports.
- OpenSong `.` chord tabs retained; ChordPro `{key:}` → `SongVersionMeta` (no `Key:` tags);
  TXT/JSON invent no chords. OpenLyrics export via `.openlyrics`.

**Issues encountered**

1. Design review: named persist/UI wiring before PROCEED.
2. Implementation review: TXT mis-sniff, silent XML→TXT fallback, OpenSong blank-line chord
   drop, line-boundary export silence, OpenLyrics export unreachable — fixed before merge.
