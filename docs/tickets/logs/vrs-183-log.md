# VRS-183 — Add the deferred chord-aware musician Stage widget

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — register `chords` widget; view-model via `projectChordsForDisplay` only; special-case compositor like `current_slide`; gate add/activate on `outputs.stage.multiProfile`; wire lyricTracking document + song structure into Stage snapshot.

### Blast radius

| Area           | Touch                                                                           |
| -------------- | ------------------------------------------------------------------------------- |
| Shared         | `stageProfiles` types/registry/selectors/validate/presets; new `chordWidget.ts` |
| Song model     | reuse `projectChordsForDisplay` / `SongEditorProjectionState`                   |
| Lyric tracking | expose bound `document` on session snapshot                                     |
| Renderer       | `MusicianChordWidget`, compositor, Stage editor inspector, `syncOutputPayloads` |
| Capability     | hide Add when multi-profile denied                                              |

### YAGNI

No audio chord recognition; no remote chart sync; no new capability key beyond multi-profile Stage.

### Test plan

Selector occurrence/look-ahead/degraded/mismatch; compositor chord layout; flip deferred registry test; capability gate on add.

## Implementation notes

- Registered `chords` widget + `StageChordWidgetOptions`; view-model in `chordWidget.ts` via `projectChordsForDisplay` only.
- Mapped occurrence-scoped tracking line ids → definition chord line ids.
- Coordinator exposes `document`; optional structure bind via `toLyricTrackingDocument`.
- Stage chord context cache feeds `syncOutputPayloads` → selector context.
- `MusicianChordWidget` + compositor special-case; editor chord inspector; Add gated on `outputs.stage.multiProfile`.
- Worship Leader / Core Free builtins do not ship chords; Add gated on multi-profile.
- Tests: `tests/unit/stageChordWidget.test.ts` + compositor chord row coverage; registry test flipped.

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED

Structure bind page remap, suggestion dedupe, sync thrift, offset overlay, enharmonic inspector,
remove builtin chords, narrow item-key AC.

### Iteration 2 — fixes applied

- Overlay uses `ch` units 1:1 with UTF-16 offset
- Cache adopts latest document; notify gated; `undefined` document = unchanged on ASR ticks
- Coordinator omits unchanged `document` from published snapshots (getSnapshot still includes it)

_Pending re-review PASS._

### Iteration 3 — PASS

Independent re-check of overlay `ch` alignment, cache rebind identity, document thrift, and builtin exclusion: **PASS**.

## Completion summary

Shipped the deferred musician chords Stage widget (VRS-183):

- Registered `chords` with per-widget key/capo/notation/enharmonic/content/look-ahead options.
- View-model uses only `projectChordsForDisplay` + lyric-tracking occurrence walk; suggestions decorate only.
- Live bind prefers VRS-172 structure via `toLyricTrackingDocument` + `attachTrackingToFinalSlides`.
- Stage payload path caches tracking doc + song structure; ASR snapshots omit unchanged documents.
- Compositor renders offset-aligned chord overlays; editor Add gated on `outputs.stage.multiProfile`.
- Core Free builtins do not include chords; unit coverage for projection, look-ahead, dedupe, mismatch, cache thrift.

Quality gates: `npm run typecheck`, `npm run lint`, focused Stage/lyric tests green; full suite run as part of ticket close.
