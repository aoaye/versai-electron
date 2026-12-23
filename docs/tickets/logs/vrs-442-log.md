# VRS-442

## Design Review

Independent design442 recommends one lifecycle change. Both document panels should supply lazy cached drafts, invalidate on edits and schedule through useAutosaveSession. Capture must include pending lyrics and native deck content. Reconcile before opening originals, use detached dirty copies and fresh identities to avoid upserts, preserve legacy hydration. Bound read and write, check shutdown and stale snapshots. Verify multiple edits, repeated crashes, missing originals, cancellation, copy saves, discard and malformed recovery. Require typecheck, lint, unit, build, disposable Linux restart and independent UX and security reviews before PR. Extra rounds authorized by user for this queue.

## Reproduction

Linux X11 disposable Electron, two revisions each of a new song and existing deck, 3 seconds idle, probe then SIGKILL. No snapshot, needsRecovery false and autosaveDir null (/tmp/vr442-base). No production caller set uiStore.isReady. Hook tests enabled the flag manually. Enable after boot resolution, preserving recovery until an explicit discard or clean close.

## Implementation review 1 — CHANGES_REQUIRED

Independent security442a and ux442a on f66fe92a. Consistency passed, remaining six dimensions required changes. Both identified unbounded main draft handling, restoration sending former live content without an operator cue and remeasuring unchanged drafts on Live changes. UX also found dismissal silently discarded drafts. Initial typecheck, lint (four pre-existing warnings), 3,747 unit passes with one skip, 86 focused and 11 X11 workflows plus build passed. Evidence /tmp/vr442a-*.

## Iteration 2

Removed live mutations from restore. Require explicit recovery decision, focus Restore and guard exit and plan opens. Validate envelopes before main persistence and IPC, limit total slot size to 64 MiB, cache bounded renderer capture, cap editor reads. Added tests for dismissal and discard/restart, previous live selection, oversized disk and IPC cases and repeated live changes. 96 focused checks passed.

## Implementation review 2 — CHANGES_REQUIRED

Independent security442b and ux442b on a82af8a2. Normal UX, cached capture and preview restoration verified. Plan metadata could lag flow replacement. Linked staging, unverified paths, malformed active selections and amplified song structures needed fixes and coverage. Typecheck and lint passed (four existing warnings), 3,749 unit passes with one skip, 96 focused tests and 11 X11 workflows plus build passed. Evidence /tmp/vr442b-*.

## Iteration 3

Use a synchronous current plan ref during flow replacement. Store drafts locally in the profile, key by plan identity and path, use exclusive staging, reject linked directories and detach legacy or mismatched paths. Guard active selection, warn if startup fails, bound expanded controls, reference lengths and legacy conversions. Added corresponding cases. 114 focused checks passed.

## Implementation review 3 — CHANGES_REQUIRED

Independent security442c and ux442c on 40d29eb2. Architecture, performance and local storage passed. Preserve recovery through startup failure and atomic replacement failure, reject inherited document keys and refresh save commands after deck registration. Typecheck and lint passed (four existing warnings), 3,754 unit passes with one skip, 114 focused tests and 11 X11 workflows plus build passed. Evidence /tmp/vr442c-*.

## Iteration 4

Extra rounds explicitly authorized. Keep current until atomic promotion, record ownership only in a writing session, guard document identifiers, show draft count separately and test the recovered deck shortcut. 116 focused checks passed.

## Implementation review 4 — CHANGES_REQUIRED

Independent security442d passed all seven dimensions at 7d381613. ux442d passed correctness, performance, architecture and consistency but required explicit notification when one payload fails. Typecheck and lint passed (four existing warnings), 3,756 unit passes with one skip, 116 focused tests and 11 X11 workflows plus build passed. Evidence /tmp/vr442d-*.

## Iteration 5

Report failed draft names once on partial restoration and prevent fallback to a library original. Test mixed valid and malformed payloads and startup feedback. 118 focused checks passed.

## Implementation review 5 — PASS

Independent ux442e and security442e passed all seven dimensions at 27756639. Both verified detached recovery, explicit decision and partial failure handling, bounded local storage, preview-only restoration, copy identities and cached draft revisions. Typecheck, lint (four existing warnings), 3,758 unit passes with one skip, 118 focused checks, build and 11 Linux X11 workflows passed in /tmp/vr442e-*.

## Completion summary

Verified repeated SIGKILL on the disposable Electron main process, newest edits in two tabs, Escape and backdrop protection, save as copy, shortcut targeting, subsequent deck save, discard and relaunch. Other tests cover linked directories, failed atomic replacement, malformed payloads, stale slots and plan switching. Limits and recovery timing in docs/operator-manual/non-ai-review.md. Native Windows and macOS qualification remains VRS-447.
