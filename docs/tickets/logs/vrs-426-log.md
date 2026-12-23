# VRS-426

## Design Review

Independent review required a split. The Media Browser header moved to VRS-438 and navigation/help spacing to VRS-439 before implementation. App.tsx 2677–2698 supplies the transcript and separate scripture panel, both using SuggestionCardStrip. Reuse recentCommittedLines and the slim event. Add applySlimTranscriptHeight in workspacePanelActions using shared group constraints to address the 120px minimum versus 88px requested. Respect hidden and collapsed states, tab changes and restoration. Filter pinned-first history before limiting display to ten. Keep the 12+3 backing list, keyboard safety and accessible shown status. Test sizing, auto modes, history and recall in unit tests and actual ticker geometry and detach in Electron at both sizes.

The desktop round trip initially restored 145px of the prior 185px. Capture the stack height before inserting suggestions. Dockview also subtracts a sash gutter on resize, so compensate once for the measured difference. The regression switches tabs and collapses/reopens Transcript before redocking. A simulated speaker memory event exercises real Recent controls with a fixture microphone.

## Implementation Review 1 — CHANGES_REQUIRED

Two reviewers identified a locked Media Browser after moving the slim transcript and insufficient room for Recent at minimum height. Restore the original group independently, reuse the shared group minimum calculation and test a surviving sibling. Reserve space for the first active reference with inline history. Typecheck and lint passed with four existing warnings. Serial Jest passed 3,638 with one skip. All 67 focused and three desktop tests passed, including 1024px and 1440px detach, but the history fixture exercised a roomy detached panel.

The inline fixture showed the Memory Suggestion badge squeezing the reference to a few pixels and status text crowding the tabs. Narrow headers now use named icons and narrow cards stack with wrapping labels. The desktop test checks the actual reference width and viewport. The expanded transcript minimum is 216px to accommodate the ticker, status, Recent and an active reference. The temporary slim constraint stays on the original group only.

## Implementation Review 2 — CHANGES_REQUIRED

Both independent reviewers passed performance, architecture and consistency including moved-tab cleanup. The remaining gap was the 160px detached minimum with overflowing Recent, where the scrollbar could push the first active reference out of view. Increase the detached minimum and verify the actual split at its limit with ten passages. Typecheck and lint passed with four existing warnings. Jest passed 3,639 with one skip. The 68 focused tests, Electron build and three X11 workflows passed.

## Implementation Review 3 — CHANGES_REQUIRED

Two fresh reviewers verified the ticker, ten-item overflow and first reference at minimum height. Both traced a keyboard risk at 73f4dd6c. Below 640px (main.css 244–248) the stacked second card can be offscreen. With focus on the strip, ArrowDown changes only the index (SuggestionCardStrip.tsx 158–179), the global shortcut prevents scrolling (useGlobalKeyboardShortcuts.ts 246–249) and Enter can send the unseen selection live (App.tsx 1204–1218). The desktop fixture shows one active card and does not reproduce an actual live take.

Typecheck and lint passed with four existing warnings. Serial Jest without coverage passed 3,639 tests with one skip. All 68 focused tests, Electron build and three X11 workflows passed. The ten-passage test dragged the divider to minimum at 1024×768. The ticker tests passed at 1024 and 1440. Performance, architecture and consistency passed. UX, edge cases and test coverage require changes.

Paused before PR under the three-pass rule. Await explicit authorization for a fourth pass. Proposed fix moves focus and scrolls the selected reference into view. Test at least two simultaneous cards with Recent open using real keyboard scope, unchanged output during navigation and exactly one acceptance on Enter. Alternative is requiring explicit card focus before Enter can accept. VRS-438 and VRS-439 remain queued.

## Resumed after pass 3

The user authorized resuming on 2026-12-23. Apply the proposed keyboard fix and run a fresh fourth review. Keep bare strip focus separate from card acceptance and ensure the visible reference matches the focused card even if ranking changes.

## Implementation Review 4 — CHANGES_REQUIRED

One PASS and one CHANGES_REQUIRED. Both verified visible keyboard selection. The remaining issue is blanket key suppression on Recent, filters and recall which can prevent emergency shortcuts reaching the window handler. Limit suppression to button activation keys and test modified commands. Build, typecheck and lint passed (four existing warnings), 3,640 tests passed with one skip, 69 focused tests and three desktop tests passed. The user explicitly authorized further independent review rounds for this sequential queue until each ticket passes.
