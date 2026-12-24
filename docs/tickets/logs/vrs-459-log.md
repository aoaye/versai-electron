# VRS-459

## Design Review

design459 identified two lossy steps. The adapter collapses turns into one person and transcript views overwrite earlier turns. Use a boundary sweep, null simultaneous attribution and a shared display index without duplicating text or inventing word times. Preserve worship masks and reviewer edits. Use bounded transient centroid extraction for conservative short-cluster comparisons even when archive voiceprints are disabled. Reuse existing model runtime and cosine helpers. Check real model threshold sensitivity, three-voice stress and single-speaker controls separately from deterministic tests. Recheck both transcript surfaces, popover and export labels, build, typecheck, lint, Jest, desktop workflow and fresh independent reviews.

## Implementation review 1 — changes required

review459a and safety459a identified a lost split action when the same speaker pauses mid-line, and an inaccessible tooltip under the timeline input. The first review had typecheck, lint (two unrelated warnings), build and 311 focused passes. Full Jest pending at verdict. The two-speaker desktop case failed because a linked fixture was correctly rejected by the recording guard. Replaced that fixture with a regular file. Fixed repeated solo selection, colour and split from the first matching turn, excluded non-person entries from the popover and attached hover feedback to the actual seek control. Added component and desktop regressions. Intermediate rerun passed 312 focused and six X11 cases.
