# VRS-446

## Design Review

Independent review recommended reusing the two launchers and single output session. Validate a typed draft and send a snapshot with an absolute deadline through Layers. Use the same banner for preview and output. Keep countdown and explicit clear visible on minimize. Handle late replies, edited or replaced drafts, RTL, expiry with a camera and stale frames. Require local gates and two fresh reviews including IPC security before PR.

## Implementation review 1 — CHANGES_REQUIRED

Both independent reviewers reproduced clipped large notices using eleven ten-character wide words, despite a single long word fitting. Added bounded measurement on text, size, host or font changes, with a regression for spaced words at both preview widths and on output. Added an explicit Clear notice check with the camera still live. The first run passed typecheck, lint (four existing warnings), build, 21 focused tests, three X11 workflows and 3,674 unit tests with one skip.

## Implementation review 2 — PASS

Two fresh reviewers passed all dimensions including security at 6cdf9be7. Typecheck, lint (four existing warnings), build, 21 focused tests, three X11 workflows and 3,674 unit tests with one skip passed. Verified wide words, long runs, RTL, independent clear and expiry, destination interruption and explicit replacement. Manual synchronization passed.

## Completion summary

Notices now has a private editable preview for position, size, background and duration, separate from the published snapshot. Current notice, timer and clear actions remain visible even when minimized. The same renderer fits the preview and public banner. Very long drafts can require scrolling to Replace. Windows and macOS remain unverified.
