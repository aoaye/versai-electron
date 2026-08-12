# VRS-047 — Add Slide Deck Presentation Support

**Ticket:** VRS-047  
**Epic:** 11 (Slides Module)  
**Status:** Complete  
**Opened:** (Epic 11 — slide deck presentation)  
**Updated:** 2026-08-07

---

## Summary

Present full decks or single slides to Preview and Live outputs, with keyboard navigation, auto-advance, and deck loop settings. Post–Epic 17: Preview and Live (and Audience) share one compositor so Go Live matches what the operator previewed.

## What Was Implemented

### Keyboard navigation (`App.tsx`)

- `ArrowRight` / `ArrowLeft` — next / previous **Live** slide.
- Preview nav remappable (see VRS-071); historically Shift+arrows for Preview.
- `Space` — Go Live (configurable shortcut).

### Presentation store

- `nextSlide` / `prevSlide` / `nextPreviewSlide` / `prevPreviewSlide`.
- Deck `loop` flag; auto-advance from per-slide `duration`.
- Pauses auto-advance during blackout / logo / clear output modes.

### Outputs — shared compositor (2026-08-07)

- Extracted **`SlideStageContent`** + **`slideText.tsx`** as the single slide render path.
- **Preview**, **Live**, and **Audience** use the same stage content (via `LiveRenderer` / output panes).
- Removes Preview-vs-Live layout drift for imported image slides, scripture lower-third, and text layouts.
- Unit coverage: `tests/unit/slideStageContent.test.ts`.

### Earlier output wiring

- `OutputPreview` / `LiveRenderer` render backgrounds (color / image / video) and layout content.
- Transition animation respects per-slide transition type and duration.
- Decks can be previewed from Media Browser, added to Agenda, or sent live.

## Verification

- Load a multi-slide imported PPTX → Preview shows PNG slides → Go Live matches Preview pixel layout.
- Step Preview / Live; loop + auto-advance; blackout / logo / clear interrupt cleanly.
- `npm run typecheck`; related unit tests green.

## Notes

- Presentation depends on decks from SQLite (VRS-045) and import fidelity (VRS-048).
- Agenda temporary decks use the same stage path without library persistence.
