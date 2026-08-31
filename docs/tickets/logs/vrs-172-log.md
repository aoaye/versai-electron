# VRS-172 — Establish the canonical versioned song and chord model

**Ticket:** VRS-172
**Epic:** 32 — Canonical Song & Music Model
**Status:** Complete
**Updated:** 2026-08-31

---

## Design Review

### Iteration 1

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

The ticket’s one concern (canonical versioned song/chord model) is sound and verified against the flat
`songs` schema, VRS-163 tracking types, and lossy chord-stripping imports—but several interface
decisions had to be named before code.

#### Blast radius

- Schema/persistence: `schema.ts`, new migrations, `songRepository`, FTS, new canonical migrator.
- IPC/preload/shared: songs handlers, `VersaiSongsApi`, `SongWithTags` / `ProjectItem`, new
  `src/shared/songModel/`, VRS-163 adapter.
- Callers: `songStore`, `SongEditor`, `songIO`, agenda builders, `lyricTrackingLiveBind`, App preview
  paths, lyricTracking host/IPC, characterization tests.
- Explicit non-blast: chord editor UX (VRS-173), Stage widget (VRS-183), audio chord detection.

#### Duplication check

Reuse `parseLyricsIntoSections`, `buildLyricStructure` / tracking types, `normalizeLyricMatchingText`,
scripture-style resumable migrators, and FTS projection. No second lyric parser for tracking. Chord
symbol parse/render is new.

#### Required amendments (applied to ticket before Iteration 2)

1. Dual-write latest `songs.lyrics` / `verseArrangement` in the same transaction as each content version.
2. Version triggers: content/structure/chords/key-tempo only; not title/artist/composer/tags/favorite.
3. Definition-owned `lyric_lines`; `chord_events` FK to definition lines; adapter expands to occurrence lines.
4. Stable persisted UUIDs; `sourceRevision = songVersionId` for tracking builds from persisted structure.
5. `ProjectItem` fields `librarySongId`, `songVersionId`, `songVersionPolicy`; default pinned; Live bind honors policy.
6. VRS-173 boundary: pure chord math in; ChordPro retention/editor out.
7. UTF-16 code-unit chord anchors; plain-text chord rendering is a projection.
8. Marker/parse order wins over conflicting `verseArrangement` string.
9. Migration: settings progress key, batches, `onConflictDoNothing`, `parseLyricsIntoSections`.
10. References and acceptance criteria for metadata-no-version, pinned Live/agenda equality, adapter parity.

#### Scope

One coherent concern. Do not split schema vs chords vs adapter. Keep 173/183 out. Service-plan fields
and bind behavior stay in 172 with defaults and no picker UI.

### Iteration 2

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

Iteration 1 amendments are present and coherent (dual-write, version triggers, definition-owned
lines + chord FK, `sourceRevision = songVersionId`, ProjectItem pin/follow, VRS-173 boundary,
UTF-16 anchors, marker precedence, named migration mechanics, ACs/References). Two interface
gaps remain before code.

#### Remaining amendments

1. **Adapter parity AC:** Clarify that “matches the flat-lyric tracking document” means
   structural/content equivalence (occurrence order, shared definitions for repeats, labels,
   `displayText` / `matchingText`, slide↔line mapping for the same deck) — **not** equality of
   line/definition/occurrence IDs or `sourceRevision`. Persisted UUIDs and
   `sourceRevision = songVersionId` necessarily diverge from VRS-163’s hash-derived IDs /
   `computeLyricSourceRevision`.
2. **Latest version resolution:** Name how `follow_latest` and dual-write resolve the concrete
   latest `songVersionId` (prefer `songs.latest_version_id` updated in the same transaction as
   projection dual-write; alternatively document `ORDER BY created_at DESC` as the sole rule).

#### Scope

Still one concern. Do not split. 173/183 remain out. Non-blocking clarifications deferred until
PROCEED (enharmonic default, beat-boundary anchor shape, agenda builder field wiring detail).

### Iteration 3

**Date:** 2026-08-31
**Verdict:** **PROCEED**

Both Iteration 2 gaps are on the ticket: adapter parity is structural/content only; tip resolution is
exclusively `songs.latest_version_id`. Implementation may begin. Non-blocking clarifications:
enharmonic default, beat-boundary anchor shape, agenda field wiring detail, FK insert order for
`latest_version_id`, missing pinned version error path.

## Implementation Review

### Iteration 1

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

Historical lyrics were re-synthesized with markers (breaking unmarked pin equality); `chord_events`
were schema-only; migration edge fixtures and tip-repair ordering were missing.

#### Fixes applied

- Persist `projected_lyrics` / `projected_verse_arrangement` on `song_versions`; historical
  `getById({ versionId })` returns the snapshot bytes.
- Insert/load `chord_events` in the structure write/read path.
- Migration tests for empty, Unicode, malformed markers, and repeated sections; tip repair uses
  `ORDER BY created_at DESC`.

### Iteration 2

**Date:** 2026-08-31
**Verdict:** **PASS**

Bugbot: no bugs. Independent general review: all seven dimensions PASS. Gates: typecheck, lint,
`npm test -- --runInBand` (218 suites / 1527 passed). Ticket moved to **In review** for PR.

## Completion Summary

Merged via [PR #112](https://github.com/aoaye/versai-electron/pull/112) (`d34ab71` → `main` as `ba477ae`).

Shipped the Core-Free canonical song/music model:

- Immutable `song_versions` with dual-written tip `songs.lyrics` / `verseArrangement` and
  `songs.latest_version_id`; definition-owned lines, arrangements/occurrences, and `chord_events`.
- Pure chord parse/transpose/render; VRS-163 adapter without a second lyric parser; agenda/Live
  `librarySongId` / `songVersionId` / `songVersionPolicy` (default pinned) with historical snapshot reads.
- Idempotent flat→canonical migration; ChordPro imports still strip chords until VRS-173.

Design review took three iterations to PROCEED; implementation review two iterations to PASS.
Gates at merge: typecheck, lint, 218 suites / 1527 tests; CI green.
