# VRS-452

## Design Review

design452 recommends a single review workflow through ArchiveWorkspace, SyncedTranscriptPane and SpeakersPopover including saved audio without text. Preserve manual split. Use a strict operator-only preview, cancel and apply bridge. Main owns one expiring plan and revalidates the recording, worship, consent, current completed run, turns and protected links before a synchronous transaction. Isolate ephemeral two-group cosine analysis in the existing diarization worker. Return no vectors. Use measured speech evidence, reject weak results, test confirmation, cancellation, staleness and retained recordings. Require security and implementation reviews plus full local and desktop gates.

## Implementation review 1 — CHANGES_REQUIRED

At e3cfd82a the security reviewer found a live workload transition could hold up transcription behind the speaker worker. The UX reviewer reproduced Space dispatching live.take after cancelling. Typecheck and lint passed (two existing warnings), 388 focused tests and six Electron scenarios passed. Superseded the full run with the revised gates. Added dispatch checks and a scoped 100 ms abort monitor, a queued worker and ASR handoff regression, and explicit keyboard focus transfers on cancellation, confirmation and menu dismissal. Checked the compact preview screenshot and limited each audio example to its selected turn or five seconds.

## Implementation review 2 — CHANGES_REQUIRED

At 470c3448 typecheck, lint, 391 focused tests and all six desktop tests passed. A reviewer reproduced an earlier unclosed recording clock shadowing the selected recording after a restart. Scoped the clock mappings consistently for playback and analysis and added a competing-source test. Superseded the in-progress full suite with a fresh run on this change.

## Implementation review 3 — CHANGES_REQUIRED

At ebe9be4f the 405 focused tests, typecheck, lint, build and six X11 scenarios passed. The UX reviewer found blanket key suppression prevented emergency controls when focus returned to Speakers. Reused the global emergency shortcut route and exercised Space, arrows, Blackout and Freeze through the mounted menu with the real keyboard handler. Replaced the running full suite with the revised gates. The user explicitly authorized additional review rounds until each ticket passes.

## Implementation review 4 — boundary correction

At 56fbb9f5 typecheck, lint, build, 405 focused tests and six desktop flows passed. Review identified floating-point subtraction could reject a speech turn lasting exactly 1.5 seconds. Compare integer sample indices and test 0.51 to 2.01 seconds. Reverify the full diff and suite.

## Implementation review 5 — CHANGES_REQUIRED

At 04375df9 typecheck, lint, build, 406 focused tests and six desktop flows passed. Both reviewers found the full suite failed three global IPC registration tests because their Electron mock omitted app.once. Added only that mock method and included registration in the focused set. Production code unchanged.

## Implementation review 6 — PASS

Independent UX and security reviewers passed all seven dimensions at e04d0dc1. Verified the mounted audio-only player, keyboard focus and emergency handling, strict operator IPC, isolated worker membership, stale evidence, clock selection and transactional rollback. Both inspected compact desktop evidence. npm run typecheck and npm run lint exited 0 (two existing formatting warnings). 409 focused Jest tests passed. npm test -- --runInBand --coverage=false passed 4051 tests, one skipped. Production build and six Linux X11 scenarios passed including saved audio, cancellation and corrected panel membership. No source or E2E changes since 04375df9.

## Completion summary

Service Review offers an explicit split for eligible anonymous model speakers. The verified local pack compares 4–128 clean turns, at least two per group. Only IDs leave the utility. A disposable panel with two speakers deliberately combined restored their original membership and left the third speaker untouched. The solo control returned no split. Thresholds remain provisional pending field audio. Memory for decoding scales with recording duration. Examples stop on player time updates near the turn end or five seconds.
