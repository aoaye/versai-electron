# VRS-168 — Ship suggestion-only lyric following

**Ticket:** VRS-168
**Epic:** 31 — Adaptive Lyric Following
**Status:** In progress
**Updated:** 2026-08-31

---

## Design Review

**Date:** 2026-08-31
**Verdict:** **Proceed**

### Blocker status

| Ticket  | Status   |
| ------- | -------- |
| VRS-102 | Complete |
| VRS-167 | Complete |

### Blast radius

| Area                                           | Change                                      |
| ---------------------------------------------- | ------------------------------------------- |
| `OutputPreviewColumn` + new `LyricFollowPanel` | Mount compact surface beside Preview/Live   |
| Thin snapshot adapter / selector               | Map VRS-167 snapshot → display model        |
| `lyricTracking:manualAnchor` IPC               | Re-anchor without mutating Live             |
| Cue action                                     | `setActiveSlideId` only (never `goLive`)    |
| Tests                                          | Component + e2e Suggestions Only invariance |

### Interface proposal

- `LyricFollowPanel` — collapsed / tracking / non-tracking / degraded / error
- Display model: health, mode label, confidence band, current line/section, primary suggestion + ≤3 alternatives with occurrence labels
- `cueSuggestion(slideId)` → `presentationStore.setActiveSlideId`
- `reanchorHere(slideId)` → main `manualAnchor` IPC (no Preview/Live mutation)
- Visible only when Live song session is not `OFF` and automation is `suggestions_only`
- Keyboard: buttons only; no new arrow/Space shortcuts

### Decisions

1. **Mount:** bottom sibling in `OutputPreviewColumn` (like scripture `SuggestionCardStrip`), not inside Preview canvas.
2. **Cue = Preview only** via existing `setActiveSlideId`.
3. **Re-anchor without take** via new validated IPC on the coordinator (Live slide unchanged).
4. **Collapse** hides UI only; does not unbind tracking.
5. **Honest uncertainty:** AD_LIB / INSTRUMENTAL / UNCERTAIN / REACQUIRING / DEGRADED / ERROR clear “fresh current” highlight.

### Edge cases

Missing slide IDs in deck; repeated chorus occurrences; stale snapshot after song switch; panel collapsed; automation level not suggestions_only; health OFF/STARTING; narrow column width.

### Test plan

- Unit/component: every tracker mode, cue/re-anchor side effects, no Preview/Live mutation on snapshot flood
- E2E: Live song + snapshot updates leave Preview/Live IDs unchanged until explicit cue

### Overall verdict

**Proceed**

---

## Implementation notes

- Mount: `LyricFollowPanel` in `OutputPreviewColumn` (automation `suggestions_only`; not gated on audio capture).
- Cue: `setActiveSlideId` after resolving deck IDs (`resolvePaginatedSlideId`); Live deck slides passed on bind via `attachTrackingToFinalSlides`.
- Re-anchor: `lyricTracking:manualAnchor` with `slideId` + optional `sourceRevision` / `occurrenceId`.
- Collapse is local UI state only.

---

## Implementation Review

### Iteration 1 — 2026-08-31

**Verdict:** **CHANGES_REQUIRED** — cue used pre-fit slide IDs; panel gated on audio; AC/e2e gaps.

### Iteration 2 — 2026-08-31

**Changes:** bind with final Live slides; cue ID resolution; automation-only visibility; richer manualAnchor payload; more tests.

**Quality gates:** typecheck 0; lint 0; test 1440 passed (1 skipped).

**Verdict:** **PASS**

### Security review — 2026-08-31

[Security Review](835d8e19-bbb2-4a54-bc4b-c718e79cec71): **no medium+ findings**. `manualAnchor` and `bindLiveSong` slides payload stay on the operator main-window gate with Zod validation; structural IDs resolve only against the bound document; INTERPRETED persist remains main-only.

---

## Completion Summary

Merged via [PR #102](https://github.com/aoaye/versai-electron/pull/102) into `main` (`13e73f7`).

Shipped Suggestions Only `LyricFollowPanel`: cue Preview via `setActiveSlideId`, re-anchor via IPC without Live mutation, bind with final Live deck slides, honest non-TRACKING states. Review fixed slide-ID mismatch and audio-gate visibility; security review PASS.

---
