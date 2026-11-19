### CLN-18 — Unify Slide & Scripture Navigation Engine

**Epic:** Consolidation & Clean-up (Wave 6 — Post-UI Audit)
**Status:** Not started
**Blocked by:** None
**Blocks:** CLN-21

<!-- Do not create docs/tickets/logs/cln-18-log.md while Status is Not started.
Create it when design review begins and the ticket moves to In progress. -->

## Background

Song/slide-deck viewing (`SlideEditor`) and scripture viewing (`ScriptureViewer`) currently behave like two disconnected engines:

1. In `SlideEditor`, double-clicking a slide takes it Live and arrow keys advance the Live output — but arrow keys leave Preview decoupled on whichever slide was last clicked manually, making it easy for operators to lose track of where they are.
2. In `ScriptureViewer`, single-click sends a verse to Preview and `Space` / `Go Live` sends it Live, but **double-clicking does not go Live** and **arrow keys do nothing at all** (neither stepping Preview nor Live).

## Proposal

- Extract or standardize a single keyboard + pointer navigation contract shared across Song, Slide Deck, and Scripture viewers:
  - **Single-click:** selects the slide/verse into Preview (decoupling Preview from Live if needed).
  - **Double-click** (or `Space` / `Go Live` button): takes the slide/verse Live.
  - **Arrow keys (`ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight`):** step through slides or scripture verses consistently, keeping **Preview locked to Live** during keyboard navigation until the operator manually single-clicks a different slide/verse to decouple.

## Implementation plan

1. Audit the global keyboard navigation handler in `src/renderer/src/App.tsx` (or command bus) alongside `SlideEditor.tsx` and `ScriptureViewer.tsx`.
2. Unify arrow-key stepping so it handles both slide decks/songs and scripture chapters/verses through one shared navigation path and keeps Preview synced to Live while stepping via keyboard.
3. Wire `onDoubleClick` on verse rows in `ScriptureViewer.tsx` to go Live, matching `SlideEditor.tsx`.
4. Add unit/component tests covering single-click, double-click, Space, and arrow-key navigation for both slides and scripture verses.

## References

- `src/renderer/src/components/workspace/SlideEditor.tsx` — `onDoubleClickSlide` and slide selection.
- `src/renderer/src/components/workspace/ScriptureViewer.tsx` — verse rendering and selection handlers.
- `src/renderer/src/App.tsx` — global keyboard shortcut handling.

## Acceptance criteria

- [ ] Single-clicking a slide or scripture verse loads it into Preview without changing Live.
- [ ] Double-clicking a slide or scripture verse takes it Live immediately.
- [ ] Arrow keys step through both slides and scripture verses consistently, and keep Preview synchronized with Live during arrow-key navigation until a user manually clicks another item in Preview.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit/component tests pass.

## Out of scope

- Visual layout of the Bible book grid or Library tabs → `UI-18`.
