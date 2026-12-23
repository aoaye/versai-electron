# VRS-438

## Design Review

design438 approved one cohesive change. Scope the active Media Browser header to its workspace. Reuse the existing handlers and portal the file actions and Quick Access toggle only, keeping chips in the pane and standalone controls in place. Preserve category restrictions, empty groups, separate slide preferences, recovery, breadcrumbs and audio channels. Use React context and a callback ref instead of a second document observer to handle replacement and popouts. Leave the transcript listener separate. Check keyboard activation, one-row tabs, cleanup, panel switching, standalone behavior, typecheck, lint, unit suite, build, desktop workflows and two fresh independent reviews.

Prior ticket VRS-447 passed final review by security447c and ux447c at a3dd8488. All eight PR checks passed including four native reports in 51337799924. Merged as d766ad9c.

## Implementation review 1 — CHANGES_REQUIRED

ux438a and review438a identified arrow and Escape leakage through the header outside the media grid DOM hierarchy. Restore the same keyboard scope on the header. Check each arrow independently on both grid and header, and exercise Escape, blackout and Space in the desktop app. The earlier desktop test also caught Space activating Go Live, now handled by the media button event boundary. Previous gates passed 3763 unit tests with one skip, 41 focused and 17 desktop tests, typecheck, lint and build.

## Implementation review 2 — CHANGES_REQUIRED

ux438b passed and review438b requested coverage of the newer vertical live shortcuts. All local gates passed with 42 focused, 3763 unit tests (one skip) and 17 desktop passes. Restored VRS-102 intent for the grid and header by claiming Up and Down in addition to Left and Right. Import the production mapping into the test and begin on slide two of three.

## Implementation review 3 — PASS

ux438c and review438c independently passed all seven dimensions at c204c9e4. Typecheck and lint passed (four existing warnings), production build passed, 3763 unit tests with one skip, 42 focused tests and 17 X11 operator, planning and viewport scenarios passed. Reviewed 1024×768 and 1920×1080 screenshots. Detached windows were not independently exercised.

## Completion summary

Moved Quick Access, New Folder and Import File into the active Media Browser dock header. Kept category restrictions, standalone fallback, section preferences and keyboard focus. Verified single activation, cleanup and four-arrow isolation. Desktop checks include Escape, blackout, Space, one-row categories and switching back to the editor.
