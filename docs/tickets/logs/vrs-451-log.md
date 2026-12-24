# VRS-451

## Design Review

design451 recommends a display-only scale-aware grouping helper in the existing ServiceAudioPlayer, fed by ArchiveWorkspace and its existing recording clock conversion. No zoom control exists. Use observed CSS width and audio duration to protect detailed views. Require contiguous, anonymous and unedited solo intervals with matching outer identities and substantial flanks. Keep overlap, gaps and reviewer actions distinct. Keep raw label and seek time accessible. Test scale changes, clipping, named and reviewed turns, pointer and keyboard, saved audio and operator regressions. Run full gates and independent reviews.

## Implementation review 1 — changes required

review451a found that slider arrow keys could invoke global slide navigation, repeated interruptions skipped every second eligible change and a cluster merge could hide a reassignment. Typecheck, lint (two unrelated warnings), build and 317 focused passed, five of six X11 passed, full Jest pending at verdict. Guard native range navigation after emergency shortcuts. Evaluate candidates on the original flanks before grouping. Preserve reviewer source semantics and timestamp checks for historical splits. Record reassignment in empty turn notes on new merges and splits and protect annotated turns. Older anonymous merges without provenance cannot be distinguished reliably. Added actual repository, keyboard, production archive and repeated-interruption coverage.
