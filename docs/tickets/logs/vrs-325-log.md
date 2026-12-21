# VRS-325 — Restore bulk lyrics paste alongside chord authoring

**Ticket:** VRS-325
**Epic:** 32 — Canonical Song & Music Model
**Status:** In progress
**Updated:** 2026-09-03

---

## Design Review

### Iteration 1

**Date:** 2026-09-03
**Verdict:** **Proceed**

Bulk paste restoration is one concern, fits the existing editor model, and does not need a ticket
split. Implementation may begin once the first-ship UX (draft + Apply) and `apply_bulk_lyrics`
interfaces below are followed.

### Blast radius

| Area                                                | Touch           | Notes                                                                                           |
| --------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------- |
| `SongEditor.tsx`                                    | **Primary UI**  | Restore bulk `Textarea`, `[` palette, Apply; keep section/chord lane; empty-state copy          |
| `SongEditorHelpModal.tsx`                           | Docs copy       | Align help with draft + Apply + chord lane (today documents markers the UI dropped)             |
| `editorTypes.ts`                                    | Command union   | Add `apply_bulk_lyrics`                                                                         |
| `applySongEditorCommand.ts`                         | Switch case     | Dispatch new command; reuse `syncProjections`                                                   |
| New pure adapter (e.g. `applyBulkLyrics.ts`)        | **Core logic**  | Parse → scaffold → chord remount / conflicts                                                    |
| `useSongEditorHistory.ts`                           | Conflict gate   | Block commit on `apply_bulk_lyrics` + `resolveConflicts: 'block'` (same as `replace_line_text`) |
| `buildFromLyrics.ts` / `parseLyricsIntoSections.ts` | **Reuse only**  | No behaviour fork                                                                               |
| `applyLyricFormattingProposal.ts`                   | Precedent only  | Same-id `preserveChordsForLines`; bulk paste needs matching remount for **new** IDs             |
| Persistence / IPC (`saveContentVersion`)            | **Unchanged**   | Apply still lands in `SongEditorDocument`; save path stays structure-preserving                 |
| Callers of `applySongEditorCommand`                 | History + tests | No other production dispatch sites invent flat lyrics rebuild for editor content                |

**Not in blast radius:** VRS-324 interchange adapters, Stage chord widgets, repository
`buildPersistedStructureFromLyrics` create/update fallbacks for legacy tips (leave alone).

### Duplication check

- Lyrics → sections already exists: `parseLyricsIntoSections`.
- Lyrics → `PersistedSongStructure` already exists: `buildPersistedStructureFromLyrics` (empty chords).
- Structure → marker lyrics already exists: `projectFlatFromStructure`.
- Whole-structure replace already exists: `apply_lyric_structure` (AI formatting accept).
- Per-line chord remap / conflict already exists: `replace_line_text` + `remapAnchorsOnLineReplace`.
- Same-line-id chord keep already exists: `preserveChordsForLines` in formatting apply.

**Gap (do not duplicate parsers):** there is no command that takes a full pasted lyric sheet, rebuilds
structure, and remounts chords onto **new** line IDs with explicit conflicts. That adapter +
`apply_bulk_lyrics` is the only new shared surface. Do not add a second marker regex or a second
flat-save path.

### Interface proposal

```ts
// SongEditorCommand addition
| {
    type: 'apply_bulk_lyrics'
    lyrics: string
    resolveConflicts?: 'remove' | 'block' // default 'remove' or 'block' — match replace_line_text UI: try block first
  }
```

Pure helper (unit-tested, imported by the command):

```ts
applyBulkLyricsToStructure(
  current: PersistedSongStructure,
  lyrics: string,
  resolveConflicts: 'remove' | 'block'
): { structure: PersistedSongStructure; conflicts: ChordAnchorConflict[] }
```

Behaviour:

1. `buildPersistedStructureFromLyrics` with `current.version.songId`, preserved `version.meta`
   (keys/tempo/time/label), and stable version/arrangement IDs where safe.
2. Remount chords: walk old vs new lines in occurrence order; match on
   `normalizeLyricMatchingText`; transfer events to new `lineId`; clamp lyric-range anchors to new
   text length.
3. Unmatched chords → conflicts; on `block`, leave structure unchanged from caller’s perspective
   (command returns conflicts and history does not commit); on `remove`, drop orphans and commit.
4. `syncProjections` updates `projectedLyrics` / arrangement strings.

UI draft state (renderer-local, not in document):

- `bulkLyricsDraft: string` seeded from `doc.projectedLyrics ?? ''` on load / after successful apply
  and after undo/redo when projections change.
- Apply dispatches `apply_bulk_lyrics` with draft text.
- Palette inserts `[type]\n` at caret in the textarea only (does not dispatch structure until Apply).

### Edge cases / failure modes

| Case                                                 | Expected                                                                                      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Empty / whitespace paste                             | No sections (or no-op); clear empty-state messaging                                           |
| Unmarked block (no markers)                          | Single unlabeled verse via existing parser                                                    |
| Pre-marker intro                                     | Unlabeled intro section (parser already emits)                                                |
| Multi-section markers                                | Ordered sections/lines without manual +Verse/+Line                                            |
| CRLF / trailing blanks                               | Parser normalization                                                                          |
| Empty song, no chords                                | Apply replaces empty structure; one undo step                                                 |
| Lyrics-only song (no chords)                         | Apply rebuilds; keys/meta preserved                                                           |
| Chorded song, same line texts                        | Chords remount; no conflict                                                                   |
| Chorded song, rewritten/deleted lines                | Conflicts; confirm-remove or cancel                                                           |
| Shared/deduped definitions (identical verse content) | Scaffold may share definition lines; remount must not invent duplicate chords on shared lines |
| Draft dirty vs structure                             | Apply enabled; projected field may lag until Apply                                            |
| Undo after Apply                                     | Restores prior structure **and** draft should resync from projections                         |
| Inline ChordPro chords in paste                      | Treated as lyric text (out of scope); file import remains VRS-324                             |
| Save after Apply                                     | Still `saveContentVersion` when content fingerprint changes                                   |

### Test plan

**Unit (shared)**

- `applyBulkLyricsToStructure` / `apply_bulk_lyrics`:
  - multi-section paste on empty doc → sections/lines + projected markers
  - unmarked lyrics → single verse
  - preserves `version.meta` keys across apply
  - chord remount when matchingText unchanged
  - conflicts when chorded lines disappear (`block` leaves doc; `remove` drops chords)
  - one history undo restores prior structure (extend `songEditorCommands.test.ts`)

**Existing coverage to lean on (do not regress)**

- `lyricsParser.test.ts` — marker / intro / empty parse
- `songEditorCommands.test.ts` — `replace_line_text` conflicts, undo, `apply_lyric_structure`, save round-trip

**Manual / characterization (acceptance)**

- New song: paste EXAMPLE sheet from help modal → Apply → sections appear; save → reopen structure intact
- After lyrics exist: add chord → Apply identical draft → chord survives
- After lyrics exist: Apply rewritten draft → conflict confirm path
- `+♪` / chord lane still works after paste apply

**Gates:** `npm run typecheck`, `npm run lint`, `npm test`

### Size / split

**Proceed — do not split.** Scope is one UX gap (clipboard bulk lyrics) with one new command and
localized SongEditor chrome. Interchange, Stage, and live-sync polish remain out of scope as already
stated on the ticket.

### First-ship implementation steps (ordered)

1. Implement `applyBulkLyricsToStructure` + unit tests (empty, multi-section, meta preserve, remount, conflict).
2. Add `apply_bulk_lyrics` command + history block-on-conflict.
3. Wire SongEditor: draft textarea, `[` palette, Apply (+ shortcut), seed/resync draft; update empty copy.
4. Refresh help modal copy; run quality gates; smoke paste + chorded conflict manually.

### Required ticket amendments (applied)

- Status → **In progress**; log created.
- Proposal / plan pinned to **draft + Apply** (not live keystroke sync) and named `apply_bulk_lyrics`.
- Acceptance clarified that paste lands via Apply into structure (still one field, not +Line loops).

## Implementation notes

**Date:** 2026-09-03

Restored bulk lyrics paste alongside VRS-173 chord authoring:

- Added `applyBulkLyricsToStructure` + `apply_bulk_lyrics` command with chord remount by
  `matchingText` and `block`/`remove` conflicts (history mirrors `replace_line_text`).
- SongEditor: Bulk lyrics textarea, `[type]` palette, Apply (Ctrl/Cmd+Enter), empty-state copy;
  chord lane retained below.
- Help modal documents draft + Apply workflow.
- Unit tests cover multi-section apply, meta preserve, remount, and conflict paths.

Quality gates: typecheck, lint, songEditorCommands tests green.

## Completion Summary

**Date:** 2026-09-03  
**PR:** https://github.com/aoaye/versai-electron/pull/168 (merged)

Restored bulk lyrics paste via draft textarea + Apply + `[section]` palette, with
`apply_bulk_lyrics` remounting matching chords or surfacing conflicts. VRS-173 chord lane and
`saveContentVersion` path retained. CI `build-and-test` passed.

## Implementation Review

Not recorded in original log.
