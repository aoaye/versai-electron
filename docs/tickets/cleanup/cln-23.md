### CLN-23 — Add `Direct Live` Mode (Single Monitor & Single-Click Live)

**Epic:** Consolidation & Clean-up (Wave 6 — Post-UI Audit)
**Status:** Not started
**Blocked by:** CLN-18, CLN-22
**Blocks:** None

<!-- Do not create docs/tickets/logs/cln-23-log.md while Status is Not started.
Create it when design review begins and the ticket moves to In progress. -->

## Background

VersAI currently enforces a two-stage broadcast workflow (`Preview` + `Live` dual monitors, single-click to Preview, double-click / `Space` to go Live). For solo operators, small setups, rehearsals, or compact laptops, having to double-click every slide/verse and dedicate screen width to two separate monitors adds friction. Combined with `Freeze` (`CLN-22`), operators can safely run a streamlined single-monitor `Direct Live` mode.

## Proposal

- Add a **Presentation Mode** setting (persisted in `settingsStore` / Settings UI, with an optional quick-toggle pill in the Output panel header that switches cleanly without blanking Live):
  - **`Preview & Live` (default):** Existing dual-monitor workflow (single-click Preview, double-click / `Space` Live).
  - **`Direct Live`:** Collapses the dual `Preview` + `Live` monitors into a single **Live** monitor (freeing workspace width), and makes **single-clicking a slide or scripture verse** immediately take it Live.
- Keep sidebar navigation non-destructive in `Direct Live` mode: single-clicking an Agenda or Library item opens its slides/verses in the center viewer *without* firing Slide 1 Live automatically (double-clicking an Agenda item can still jump straight to Slide 1 Live).
- Pair seamlessly with `Freeze` (`CLN-22`): when `Freeze` is active in `Direct Live` mode, the single monitor switches to a clearly badged **Staging (Audience Frozen)** view so the operator can visually inspect edits or the next item before unfreezing (`Unfreeze & Go Live` vs. `Return to On-Air`).

## Implementation plan

1. Add `presentationMode: 'preview-live' | 'direct-live'` to `settingsStore.ts` (and expose it in Settings + optional Output header quick-toggle).
2. Update slide/verse single-click handlers (`SlideEditor.tsx`, `ScriptureViewer.tsx`, `App.tsx`) to take the clicked slide/verse Live immediately when `presentationMode === 'direct-live'`, while keeping sidebar item clicks opening into the viewer without auto-taking Slide 1.
3. Update `OutputPreview.tsx` to render a single Live monitor (with `Freeze`, `Clear`, `Blackout`, `Logo` controls, and staging-when-frozen view) in `direct-live` mode.
4. Add unit/component tests covering mode switching, single-click-to-Live for slides and scripture verses, non-destructive sidebar item clicks, and frozen staging in `Direct Live` mode.

## References

- `src/renderer/src/stores/settingsStore.ts` — persisted workspace/presentation settings.
- `src/renderer/src/components/workspace/OutputPreview.tsx` — `Preview` + `Live` monitor layout.
- `src/renderer/src/components/workspace/SlideEditor.tsx` & `ScriptureViewer.tsx` — unified navigation from `CLN-18`.
- `docs/tickets/cleanup/cln-22.md` — Output `Freeze` control dependency.

## Acceptance criteria

- [ ] Operators can toggle between `Preview & Live` (default) and `Direct Live` in Settings (and via Output header toggle without interrupting Live).
- [ ] In `Direct Live` mode, the Output panel displays a single Live monitor and single-clicking a slide or scripture verse takes it Live immediately.
- [ ] In `Direct Live` mode, single-clicking an Agenda/Library item opens it in the center viewer without firing Slide 1 Live until a slide/verse is clicked.
- [ ] When `Freeze` (`CLN-22`) is active in `Direct Live` mode, the single monitor previews the operator's workspace selection with a clear Frozen/Staging indicator while Audience holds the frozen snapshot.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit/component tests pass.

## Out of scope

- Multi-channel output routing changes → existing audio/output routing tickets.
