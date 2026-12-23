# VRS-442

## Design Review

Independent design442 recommends one lifecycle change. Both document panels should supply lazy cached drafts, invalidate on edits and schedule through useAutosaveSession. Capture must include pending lyrics and native deck content. Reconcile before opening originals, use detached dirty copies and fresh identities to avoid upserts, preserve legacy hydration. Bound read and write, check shutdown and stale snapshots. Verify multiple edits, repeated crashes, missing originals, cancellation, copy saves, discard and malformed recovery. Require typecheck, lint, unit, build, disposable Linux restart and independent UX and security reviews before PR. Extra rounds authorized by user for this queue.

## Reproduction

Linux X11 disposable Electron, two revisions each of a new song and existing deck, 3 seconds idle, probe then SIGKILL. No snapshot, needsRecovery false and autosaveDir null (/tmp/vr442-base). No production caller set uiStore.isReady. Hook tests enabled the flag manually. Enable after boot resolution, preserving recovery until an explicit discard or clean close.

## Implementation review 1 — CHANGES_REQUIRED

Independent security442a and ux442a on f66fe92a. Consistency passed, remaining six dimensions required changes. Both identified unbounded main draft handling, restoration sending former live content without an operator cue and remeasuring unchanged drafts on Live changes. UX also found dismissal silently discarded drafts. Initial typecheck, lint (four pre-existing warnings), 3,747 unit passes with one skip, 86 focused and 11 X11 workflows plus build passed. Evidence /tmp/vr442a-*.

## Iteration 2

Removed live mutations from restore. Require explicit recovery decision, focus Restore and guard exit and plan opens. Validate envelopes before main persistence and IPC, limit total slot size to 64 MiB, cache bounded renderer capture, cap editor reads. Added tests for dismissal and discard/restart, previous live selection, oversized disk and IPC cases and repeated live changes. 96 focused checks passed.
