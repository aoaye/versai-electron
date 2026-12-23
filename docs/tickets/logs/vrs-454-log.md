# VRS-454

## Design Review
Independent design454 recommended proceeding. Synthetic KJV replay starting after prior anchor and omitting “having” leaves tail coverage 1/3 despite four opening words. Test bounded ordered evidence, async loading and retry safety through the shared tracker and its single renderer hook, both automation modes and negative controls. Original audio unverified.

## Implementation review 1 — CHANGES_REQUIRED

review454 and safety454 reproduced a manual return / blackout regression with 120+ words. A revised partial displaced the rolling anchor and allowed a stale take. A 90-character suffix could also survive withdrawal of matching words during build. The test exceeded the expiry rather than isolating revision. Both reviewers passed architecture, consistency and performance. Typecheck and lint passed, two unrelated warnings, build, 95 focused tests and six X11 scenarios passed. Serial suite still running at review. Use a fixed transcript position before bounding, validate the entire evidence window and test positive and negative revisions after 100 ms.

## Implementation review 2 — CHANGES_REQUIRED

review454c reproduced duplicate provisional speech from a revised utterance in LocalAgreement2 after restoring Live. safety454c reproduced stale evidence from dwell and expired fetch becoming eligible when only commentary arrived. Both require UX, correctness, edge case and test changes. Performance, architecture and consistency passed. Typecheck and lint passed (two unrelated warnings), production build, 99 focused tests and six X11 scenarios passed. Stopped the queued full suite before launch after both verdicts. Rerun on the next revision.

## Supplemental design

design454extra recommends passing tracked utterance identity through TranscriptStabilizer into the internal LocalAgreement2 policy, keeping anonymous windows unchanged and avoiding duplicate queued heads. No IPC change. All stabilizer consumers (display, lyrics, phase and persistence) share this path. Keep a bounded previous speech window through dwell and load in the single follow-along hook, require new opening or continuation words in the tracker. Exercise real policy revisions through blackout, queue, expiry, commentary, failed retry and genuine rereading. Repeat all gates including two live reviewers. First serial run finished with 3844 passed, one skipped.

## Implementation review 3 — CHANGES_REQUIRED

review454d and safety454d found a delayed earlier final dropped the agreed part of a pending head. It could also move blocked speech past the absolute offset. Simultaneous corrections on both ends also revived the same opening. Replace suffix freshness with counts of the matched opening and continuation across bounded snapshots, replay a displaced pending head and cover both orders with production hypotheses. Architecture, performance and consistency passed. Types, lint, build and 133 focused tests passed. X11 pre-stage stayed on 13 in one run, 5/6 passed. Full Jest pending at verdict. User explicitly approved extra rounds for this queue.
