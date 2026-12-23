# VRS-429

## Design Review

Independent design429 review approved a single ticket. Share draft parsing and pagination between editor and import, attach pages after chord-safe reconstruction, retain history. Classify links in shared code, probe English OCR data and explain unavailable methods with retry. Preserve local results and expose provider warnings through typed IPC. Exercise both paste routes, chord conflicts, tools and partial source failures. Require two fresh reviews including security, local gates and green CI.

## Implementation review 1 — CHANGES_REQUIRED

Both independent reviewers at b26e812b requested changes despite passing typecheck, lint (four existing warnings), build, 3 Linux X11 workflows and 3,689 unit tests (one skipped). Preserve exact display variants, literal section words, explicit blank lines and chords on repeated lines. Reject lossy reconstruction with the draft intact and reject extension-only filenames. Added regressions for these, OCR readiness and IPC authorization. Temporary Tesseract 5.5 with English data successfully read both lines in a four-second synthetic video. Empty tessdata yielded setup guidance. No system installation.
