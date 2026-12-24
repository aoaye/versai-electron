# VRS-459

## Design Review

design459 identified two lossy steps. The adapter collapses turns into one person and transcript views overwrite earlier turns. Use a boundary sweep, null simultaneous attribution and a shared display index without duplicating text or inventing word times. Preserve worship masks and reviewer edits. Use bounded transient centroid extraction for conservative short-cluster comparisons even when archive voiceprints are disabled. Reuse existing model runtime and cosine helpers. Check real model threshold sensitivity, three-voice stress and single-speaker controls separately from deterministic tests. Recheck both transcript surfaces, popover and export labels, build, typecheck, lint, Jest, desktop workflow and fresh independent reviews.

## Implementation review 1 — changes required

review459a and safety459a identified a lost split action when the same speaker pauses mid-line, and an inaccessible tooltip under the timeline input. The first review had typecheck, lint (two unrelated warnings), build and 311 focused passes. Full Jest pending at verdict. The two-speaker desktop case failed because a linked fixture was correctly rejected by the recording guard. Replaced that fixture with a regular file. Fixed repeated solo selection, colour and split from the first matching turn, excluded non-person entries from the popover and attached hover feedback to the actual seek control. Added component and desktop regressions. Intermediate rerun passed 312 focused and six X11 cases.

## Implementation review 2 — PASS

review459b and safety459b independently passed all seven dimensions on f05954f5 including compact screenshots, storage boundaries and the real utility process. Typecheck, lint (two unrelated warnings), build and full Jest passed (3,996 passed, one skipped). All 312 focused and six X11 desktop workflows passed including real local pair, panel and solo recording fixtures and actual hover over an overlap. A legacy preserved reviewer turn may reference an old cluster id after regeneration. Current Archive split and merge do not generate those records.

## Completion summary

Service Review now shows ordered speaker changes and neutral simultaneous intervals without assigning overlapping speech to a person. Keep transcript text intact without guessing word times. Timelines use recording duration. Short fragments up to seven seconds require a clear cosine match (0.8 with 0.12 margin) to a voice with ten seconds of solo evidence. No archive vectors by default.

The controlled panel and solo checks in scripts/diarization-benchmark stayed at three and one voices before and after. Thresholds 0.60, 0.68 and 0.80 produced those same counts so retained 0.68. Four group intervals detected on panel and none on solo. Simulated 17 matching fragments plus three hosts consolidated to three. On upstream 1/2/3-two-speakers-en.wav the production runner went from 2/3/3 to 2/3/2. File 2 remains over-segmented. Real-world podcast, service and choir accuracy requires independent annotated recordings.
