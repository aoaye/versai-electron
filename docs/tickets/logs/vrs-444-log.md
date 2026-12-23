# VRS-444

## Design Review

Independent review identified Production as the sole publisher and PublicLayers as the Audience and Stream listener. Bind an operator-only begin/send/end session to one loaded destination document and invalidate on navigation, renderer loss, replacement or standby. Do not rely on window close callbacks alone. Share one bounded publisher, interrupt synchronously via the output store, distinguish pending from accepted, preserve emergency shortcuts and the existing layer expiry. Exercise stale sessions, rapid interruption, reload and independent clears. Two fresh implementation reviews including security, local gates, isolated Electron tests and green CI are required.

## Implementation review 1 — CHANGES_REQUIRED

Two reviewers identified a retained search intercepting Escape, Freeze ignoring a camera or notice on an otherwise empty program, notice clearing waiting on the first camera frame, and the risk of a previous frame appearing on reassignment. The original reload probe failed to report the interruption. The first implementation passed two X11 tests, 36 focused tests, typecheck, lint (four existing warnings), build and 3,663 unit tests with one skip. Added public-control priority, a blank frozen snapshot with safe resume, explicit session-scoped empty frames, latest pending update delivery, camera readiness status and fresh windows on reassignment of an authorized output. Added tests for those paths and extended the desktop shortcut sequence.
