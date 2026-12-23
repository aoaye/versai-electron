# VRS-426

## Design Review

Independent review required a split. The Media Browser header moved to VRS-438 and navigation/help spacing to VRS-439 before implementation. App.tsx 2677–2698 supplies the transcript and separate scripture panel, both using SuggestionCardStrip. Reuse recentCommittedLines and the slim event. Add applySlimTranscriptHeight in workspacePanelActions using shared group constraints to address the 120px minimum versus 88px requested. Respect hidden and collapsed states, tab changes and restoration. Filter pinned-first history before limiting display to ten. Keep the 12+3 backing list, keyboard safety and accessible shown status. Test sizing, auto modes, history and recall in unit tests and actual ticker geometry and detach in Electron at both sizes.

The desktop round trip initially restored 145px of the prior 185px. Capture the stack height before inserting suggestions. Dockview also subtracts a sash gutter on resize, so compensate once for the measured difference. The regression switches tabs and collapses/reopens Transcript before redocking. A simulated speaker memory event exercises real Recent controls with a fixture microphone.

## Implementation Review 1 — CHANGES_REQUIRED

Two reviewers identified a locked Media Browser after moving the slim transcript and insufficient room for Recent at minimum height. Restore the original group independently, reuse the shared group minimum calculation and test a surviving sibling. Reserve space for the first active reference with inline history. Typecheck and lint passed with four existing warnings. Serial Jest passed 3,638 with one skip. All 67 focused and three desktop tests passed, including 1024px and 1440px detach, but the history fixture exercised a roomy detached panel.

The inline fixture showed the Memory Suggestion badge squeezing the reference to a few pixels and status text crowding the tabs. Narrow headers now use named icons and narrow cards stack with wrapping labels. The desktop test checks the actual reference width and viewport. The expanded transcript minimum is 216px to accommodate the ticker, status, Recent and an active reference. The temporary slim constraint stays on the original group only.

## Implementation Review 2 — CHANGES_REQUIRED

Both independent reviewers passed performance, architecture and consistency including moved-tab cleanup. The remaining gap was the 160px detached minimum with overflowing Recent, where the scrollbar could push the first active reference out of view. Increase the detached minimum and verify the actual split at its limit with ten passages. Typecheck and lint passed with four existing warnings. Jest passed 3,639 with one skip. The 68 focused tests, Electron build and three X11 workflows passed.
