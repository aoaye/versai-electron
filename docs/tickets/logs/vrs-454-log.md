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

## Implementation review 4 — CHANGES_REQUIRED

review454e found a withdrawn and restored opening could revive dwell evidence and a shortened final could block a new utterance. safety454e found a follow-up partial arriving before a delayed fetch could mask an eligible prior match. Architecture, performance and consistency passed. Types, lint, build and 142 focused passed. X11 5/6 and 2/6 repeated. Instrument the production hook in isolated runs to diagnose the intermittent failures. Full serial suite pending.

The isolated trace reproduced 4/6 failures and every failed decision was min_dwell. Empty transcription startup reset the clock after the operator took 13. Keep take time through empty resets, wait for the fixture host to finish starting before injecting separate test speech and cover empty startup during a reading. Keep bounded revision history and retained fetch events with their original arrival times. No diagnostics remain in production.

## Implementation review 5 — CHANGES_REQUIRED

Both reviewers found empty provisional text on a still-active partial discarded history. safety454f also identified a harmless commentary correction invalidating a delayed match. Architecture, performance and consistency passed. Types, lint, build and 150 focused passed. X11 passed 6/6 and 6/6 additional repeated starts. Serial suite still running at verdict. Use optional pending state on existing stabilized snapshot from main (no new channel), keep the actual ordered proof through async completion and test with production policies.

## Implementation review 6 — CHANGES_REQUIRED

review454g found repeated partials or blackout restoration could erase revision history. safety454g found a leading commentary correction invalidated the entire deferred event. Preserve unique partial evidence until finalization and retain the shortest sufficient ordered suffix. Architecture, performance and consistency passed. Types, lint, build and 154 focused tests passed. X11 6/6 and 6/6 repeated. Stopped the next queued serial run before launch on rejection.

## Implementation review 7 — CHANGES_REQUIRED

review454h and safety454h reproduced stalls when corrected tail wording or optional opening words invalidated literal comparisons. A longer final withdrawing blackout speech also left stale anchor counts. Recheck ordered eligibility on current speech using the original event's time and prior evidence. Reconcile anchored counts at finalization. Architecture, performance and consistency passed. Types, lint, build and 162 focused tests passed. X11 6/6 and 6/6 repeated. Serial suite pending at verdict.

## Implementation review 8 — CHANGES_REQUIRED

review454i and safety454i reproduced a withdrawn repeated opening leaving only a stale match from dwell during fetch and build. Carry original counts into revalidation and require the latest bounded snapshot to still contain an eligible occurrence. Both passed architecture, performance and consistency. Types, lint, build and 168 focused tests passed. X11 6/6 and 6/6 repeated. Serial suite pending at verdict.

## Implementation review 9 — CHANGES_REQUIRED

review454j reproduced a stale match when an earlier final inserted the opening before the tail. safety454j caught unsuccessful advances consuming cooldown and 32 distinct partials evicting earlier evidence. Validate the ordered occurrence, defer cooldown until successful execution, and suppress overflow through finalization. Architecture, performance and consistency passed. Types, lint, build and 172 focused tests passed. X11 6/6 and 6/6 repeated. Stopped the queued serial run before launch on rejection.

## Implementation review 10 — CHANGES_REQUIRED

safety454k reproduced 10–13 then a stalled 14 when “stand therefore” in an earlier sermon rolled outside the bounded transcript. Align previous counts to the shared window. review454k verified recovery on post-rejection speech. An in-flight build still intentionally ignores new triggers until it succeeds or fails. Architecture, performance and consistency passed. Types, lint, build and 176 focused tests passed. X11 6/6 and 6/6 repeated. Full suite pending.

## Implementation review 11 — CHANGES_REQUIRED

review454l reproduced stale anchor counts after a partial corrected “onto” to “unto” and safety454l reproduced an unintended transition on “the word stand therefore means…” after a long commentary gap. Compare stable overlap without requiring an unchanged ending and demand close evidence for weak openings. Types, lint, build and 176 focused tests passed. X11 6/6 and 6/6 repeated. Stopped the queued serial run before launch on rejection.

## Implementation review 12 — CHANGES_REQUIRED

Both reviewers reproduced an unintended transition after “what does stand therefore mean”. Enforce adjacency for weak evidence and reject reuse of the final word as the opening. Architecture, performance and consistency passed. Types, lint, build and 180 focused tests passed. X11 6/6 and 6/6 repeated. Serial suite pending at verdict.

## Implementation review 13 — CHANGES_REQUIRED

safety454n found ordinary word-by-word growth could trip the correction limit after long sermons. review454n found silent hold/release reset dwell at the next speech event. Count only distinct revisions and preserve take time on pause invalidation. Architecture, performance and consistency passed. Types, lint, build and 186 focused tests passed. X11 6/6 and 6/6 repeated. Serial suite pending at verdict.

## Implementation review 14 — PASS

review454o and safety454o independently passed all seven dimensions at 23d935ca, including security of optional pending state in the existing snapshot (transcriptStabilizer.ts:94–124,157–218). No new privileges. UX and consistency use shared live helpers at useScriptureFollowAlong.ts:40–79. Ordered tail and opening matching at verseFollowAlong.ts:103–110,307–367. Loading, stale work and bounded histories at hook:141–224,264–348. The tests “reads 10–14 with one missing word”, “tracks actual … LocalAgreement2”, “resumes … after a silent hold” and “follows word-by-word … after a long sermon” cover both modes and production policies. X11 voice-navigation.test.ts:106–141 verifies separate monitors.

## Completion summary

Types, lint (two unrelated warnings), production build, 192 focused and 3912 serial tests passed with one skipped. Linux X11 6/6 passed. The first repeat timed out once before setup at the Welcome dialog in launchElectron.ts:88. All six reruns passed unchanged. Investigate intermittent Welcome dismissal during the wider application review. Earlier full runs include 3896 passing at iteration 10 and 3906 at iteration 12.

Synthetic KJV replay covers the observed symptom. Original service recording unavailable. Direct quotation of the next two words immediately after a complete reading remains indistinguishable from continuing to read. A failed or expired build needs fresh post-failure speech. More than 32 distinct conflicting partials suspend automation until finalization.
