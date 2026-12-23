# VRS-438

## Design Review

design438 approved one cohesive change. Scope the active Media Browser header to its workspace. Reuse the existing handlers and portal the file actions and Quick Access toggle only, keeping chips in the pane and standalone controls in place. Preserve category restrictions, empty groups, separate slide preferences, recovery, breadcrumbs and audio channels. Use React context and a callback ref instead of a second document observer to handle replacement and popouts. Leave the transcript listener separate. Check keyboard activation, one-row tabs, cleanup, panel switching, standalone behavior, typecheck, lint, unit suite, build, desktop workflows and two fresh independent reviews.

Prior ticket VRS-447 passed final review by security447c and ux447c at a3dd8488. All eight PR checks passed including four native reports in 51337799924. Merged as d766ad9c.

## Implementation review 1 — CHANGES_REQUIRED

ux438a and review438a identified arrow and Escape leakage through the header outside the media grid DOM hierarchy. Restore the same keyboard scope on the header. Check each arrow independently on both grid and header, and exercise Escape, blackout and Space in the desktop app. The earlier desktop test also caught Space activating Go Live, now handled by the media button event boundary. Previous gates passed 3763 unit tests with one skip, 41 focused and 17 desktop tests, typecheck, lint and build.

## Implementation review 2 — CHANGES_REQUIRED

ux438b passed and review438b requested coverage of the newer vertical live shortcuts. All local gates passed with 42 focused, 3763 unit tests (one skip) and 17 desktop passes. Restored VRS-102 intent for the grid and header by claiming Up and Down in addition to Left and Right. Import the production mapping into the test and begin on slide two of three.
