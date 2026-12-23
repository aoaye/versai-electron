# VRS-442

## Design Review

Independent design442 recommends one lifecycle change. Both document panels should supply lazy cached drafts, invalidate on edits and schedule through useAutosaveSession. Capture must include pending lyrics and native deck content. Reconcile before opening originals, use detached dirty copies and fresh identities to avoid upserts, preserve legacy hydration. Bound read and write, check shutdown and stale snapshots. Verify multiple edits, repeated crashes, missing originals, cancellation, copy saves, discard and malformed recovery. Require typecheck, lint, unit, build, disposable Linux restart and independent UX and security reviews before PR. Extra rounds authorized by user for this queue.

## Reproduction

Linux X11 disposable Electron, two revisions each of a new song and existing deck, 3 seconds idle, probe then SIGKILL. No snapshot, needsRecovery false and autosaveDir null (/tmp/vr442-base). No production caller set uiStore.isReady. Hook tests enabled the flag manually. Enable after boot resolution, preserving recovery until an explicit discard or clean close.
