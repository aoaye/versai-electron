# VRS-444

## Design Review

Independent review identified Production as the sole publisher and PublicLayers as the Audience and Stream listener. Bind an operator-only begin/send/end session to one loaded destination document and invalidate on navigation, renderer loss, replacement or standby. Do not rely on window close callbacks alone. Share one bounded publisher, interrupt synchronously via the output store, distinguish pending from accepted, preserve emergency shortcuts and the existing layer expiry. Exercise stale sessions, rapid interruption, reload and independent clears. Two fresh implementation reviews including security, local gates, isolated Electron tests and green CI are required.

## Implementation review 1 — CHANGES_REQUIRED

Two reviewers identified a retained search intercepting Escape, Freeze ignoring a camera or notice on an otherwise empty program, notice clearing waiting on the first camera frame, and the risk of a previous frame appearing on reassignment. The original reload probe failed to report the interruption. The first implementation passed two X11 tests, 36 focused tests, typecheck, lint (four existing warnings), build and 3,663 unit tests with one skip. Added public-control priority, a blank frozen snapshot with safe resume, explicit session-scoped empty frames, latest pending update delivery, camera readiness status and fresh windows on reassignment of an authorized output. Added tests for those paths and extended the desktop shortcut sequence.

## Implementation review 2 — CHANGES_REQUIRED

Security passed. The UX reviewer reproduced Escape clearing a stale search after Send disabled its own button and returned focus to the body. Updated Clear priority for active public layers and resume while retaining focused search behavior. Added the exact unfocused desktop sequence. Typecheck, lint (four existing warnings), build, 45 focused tests, two X11 tests and 3,667 unit tests with one skip passed before the change.
