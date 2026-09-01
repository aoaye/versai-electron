## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed

### Blast radius

| Area     | Files                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared   | `buildSourceDocumentFromEditor.ts`, `applyLyricFormattingProposal.ts`, `editorTypes.ts`, `applySongEditorCommand.ts`, `lyricFormatting.ts` |
| Renderer | `SongEditor.tsx`, `LyricStructureReviewDialog.tsx`, `useLyricStructureProposal.ts`                                                         |
| Tests    | `structuredGeneration.test.ts`, `applyLyricFormattingProposal.test.ts`, `songEditorCommands.test.ts`                                       |

### Interface proposal

- `buildSourceDocumentFromSongEditor(doc)` → stable `line:{lineId}` atoms
- `applyLyricFormattingProposal(structure, source, proposal)` → new `PersistedSongStructure`
- `apply_lyric_structure` editor command (single undo step)
- `useLyricStructureProposal` + review dialog wired to `window.api.structuredGeneration.run`

### Test plan

Unit tests for Unicode/grapheme validator, proposal→structure mapping, repeat dedupe, single-undo apply, stale hash rejection.

---

## Implementation Review (iteration 1)

**Date:** 2026-09-02  
**Verdict:** PASS (pending CI)

**Evidence:** typecheck, lint, npm test.

---

## Completion Summary

VRS-211 ships reviewed lyric structure proposals in the song editor.

**Source + apply bridge:** `buildSourceDocumentFromSongEditor` emits stable `line:{id}` spans; `applyLyricFormattingProposal` maps validated proposals into `PersistedSongStructure` without rewriting text; `apply_lyric_structure` editor command applies in one undo step.

**Validator hardening:** Rejects forbidden replacement fields and out-of-range grapheme `splitOffsets` (Unicode-safe via `segmentGraphemes`).

**UI:** `Structure lyrics` action in `SongEditor`, `useLyricStructureProposal` hook calling `window.api.structuredGeneration.run`, and `LyricStructureReviewDialog` with Accept / Edit (section type) / Reformat / Revert plus stale-source blocking.

**Graceful degradation:** Manual editing remains when structured generation is unavailable; model failures surface as review errors without mutating the document.
