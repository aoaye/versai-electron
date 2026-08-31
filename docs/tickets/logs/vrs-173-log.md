# VRS-173 — Add chord-aware song authoring and transposition

**Ticket:** VRS-173
**Epic:** 32 — Canonical Song & Music Model
**Status:** Complete
**Updated:** 2026-08-31

---

## Design Review

### Iteration 1

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

Authoring and interchange were coherent as a product follow-up to VRS-172 but under-specified and too
large for one implementable ticket. Flat lyrics save would wipe chords; display key/capo/notation
session vs persisted state was unnamed; ChordPro/OpenSong/OpenLyrics writers do not exist yet.

#### Required amendments (applied)

1. Structure-preserving save via `PersistedSongStructure` / `saveContentVersion` IPC (P0).
2. Named `SongEditorDocument`, commands, `applySongEditorCommand`, `useSongEditorHistory`, conflicts.
3. Session-only projection: display key, capo, notation, enharmonic; persist original/default key,
   tempo, time signature on the version.
4. Editor load via structure, not lyrics-only `SongWithTags`.
5. Split interchange to **VRS-324** (import/export adapters, review/degradation dialogs, goldens).
6. Updated `vrs-master`, VRS-254 blocked-by → VRS-324, reciprocal Blocks.

#### Scope after split

VRS-173 = chord-lane authoring + projection controls + structure save. VRS-324 = format interchange.
VRS-183 / audio / CCLI remain out.

### Iteration 2

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

Split and core authoring interfaces are sound. Two remaining named decisions before PROCEED:

1. Section/arrangement authoring must be structure commands (not marker rebuild that wipes chords).
2. `projectChordsForDisplay` formula: concert baseline = defaultKey ?? originalKey;
   semitones = displayKey − concert − capo.

### Iteration 3

**Date:** 2026-08-31
**Verdict:** **PROCEED**

Both iteration-2 blockers are on the ticket: structure-as-source-of-truth with section/arrangement
commands, and the displayKey/capo projection formula. Split with VRS-324 remains clean.
Implementation may begin. Non-blocking: `pitchClass` helper, identity when keys unset, Nashville
keyRoot = display, `[` palette emits commands, legacy flat create/update remains for plain paths.

---

## Implementation notes

**Date:** 2026-08-31

- Shared editor model: `SongEditorDocument`, `applySongEditorCommand` (incl. insert/delete line),
  `projectChordsForDisplay` (concert/display/capo formula), `songEditorHistory`,
  `remapPersistedStructureIds` for immutable version inserts.
- Persistence: `getSongStructure` / `saveContentVersion` IPC + repo; full ID remap so chords survive
  tip→new-version saves (`onConflictDoNothing` would otherwise drop reused PKs).
- UI: structure-driven `SongEditor` with chord lane, `SongMusicControls`, `useSongEditorHistory`;
  content saves via `saveContentVersion`; metadata-only path still uses `updateSong`.
- Tests: `tests/unit/shared/songEditorCommands.test.ts` (commands, projection, undo, save round-trip,
  metadata-only version invariant).
- Interchange remains VRS-324.

---

## Implementation Review

### Iteration 1

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED** (bugbot + generalPurpose)

Findings fixed:

1. Metadata-only save no longer passes `lyrics`/`verseArrangement` into `updateSong` (chord wipe).
2. Chord edit prompts concert `sourceToken`, not projected display string.
3. Move-anchor UI (`↦` + lyric click) wires `move_chord_anchor` with optional `lineId`.
4. Zero-width anchors shift on prefix insert/delete; regression tests added.

### Iteration 2

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED** — end zero-width remap conflicted before shift.

Fixed: apply prefix-delta + clamp before exceed check; regression
`clamps end zero-width anchors when suffix is deleted`.

### Iteration 3

**Date:** 2026-08-31
**Verdict:** **PASS**

- Metadata-only path omits lyrics; concert `sourceToken` edit; move-anchor UI;
  remap shift/clamp; `saveContentVersion` ID remap; gates: typecheck/lint green;
  `songEditorCommands` tests pass. Interchange remains VRS-324.

---

## Completion Summary

**Date:** 2026-08-31
**PR:** https://github.com/aoaye/versai-electron/pull/114 (merged)

Shipped chord-aware authoring on top of the VRS-172 canonical model:

- Shared `SongEditorDocument` / `applySongEditorCommand` / `projectChordsForDisplay` /
  `useSongEditorHistory`, with concert baseline = `defaultKey ?? originalKey` and
  `semitones = display − concert − capo`.
- Structure-driven `SongEditor` + `SongMusicControls`; chords live as line-anchored events,
  not lyric text. Move via `↦` + lyric caret; edit uses concert `sourceToken`.
- Persistence: `getStructure` / `saveContentVersion` with `remapPersistedStructureIds` so
  immutable versions do not collide on global PKs. Tip dual-write from `projectFlatFromStructure`.
- Metadata-only editor saves omit lyrics/arrangement so `updateSong` cannot rebuild and wipe
  chords. Format interchange deliberately deferred to **VRS-324**.

**Issues encountered**

1. Design review: ticket too large → split interchange to VRS-324; named projection formula.
2. Implementation review: metadata wipe via `updateSong(lyrics)`, projected token edit,
   missing move UI, end-anchor remap order — all fixed before merge.
3. Flaky unrelated latency test (`lyricEvidenceMatcher`) failed once under full suite; passed
   on re-run; not part of this ticket.
