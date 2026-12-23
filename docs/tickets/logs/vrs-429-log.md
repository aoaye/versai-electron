# VRS-429

## Design Review

Independent design429 review approved a single ticket. Share draft parsing and pagination between editor and import, attach pages after chord-safe reconstruction, retain history. Classify links in shared code, probe English OCR data and explain unavailable methods with retry. Preserve local results and expose provider warnings through typed IPC. Exercise both paste routes, chord conflicts, tools and partial source failures. Require two fresh reviews including security, local gates and green CI.

## Implementation review 1 — CHANGES_REQUIRED

Both independent reviewers at b26e812b requested changes despite passing typecheck, lint (four existing warnings), build, 3 Linux X11 workflows and 3,689 unit tests (one skipped). Preserve exact display variants, literal section words, explicit blank lines and chords on repeated lines. Reject lossy reconstruction with the draft intact and reject extension-only filenames. Added regressions for these, OCR readiness and IPC authorization. Temporary Tesseract 5.5 with English data successfully read both lines in a four-second synthetic video. Empty tessdata yielded setup guidance. No system installation.

## Implementation review 2 — CHANGES_REQUIRED

Both independent reviewers at 63f107d2 requested changes after 3,695 unit tests passed (one skipped), 67 focused tests, three X11 workflows, typecheck, lint and build. Protect imported page groups on wording changes, block heading-only replacements, match cues by exact variant where normalized words collide and flag ambiguous duplicate chord lines. Updated the placeholder and regression tests. Extra review rounds authorized by the operator for this queue.

## Implementation review 3 — CHANGES_REQUIRED

Security passed at 0142d03d. UX found that display templates with section regions lost the label for authored slides. Typecheck, lint, build, 71 focused tests, 3 X11 workflows and 3,699 unit tests passed (one skipped). The operator authorized continuing until each ticket passes. Use performed section labels from tracking on single-section pages, omit the label for mixed pages and test the production display-fit path.

## Implementation review 4 — CHANGES_REQUIRED

Security passed at bad2fd1a. UX identified that changing punctuation on one repeated chorus could lose the shared chord or assign the wrong performance cue. All 3,700 active unit tests, 72 focused tests, three X11 workflows, typecheck, lint and build had passed. Match aligned repeat splits by occurrence, copy chords with distinct IDs to separate matching definitions and flag merges of ambiguous chord placements. Test both first and second repeat edits.

## Implementation review 5 — CHANGES_REQUIRED

Both reviewers found incorrect cue and chord assignment for mixed variants at 01890a33 despite 3,702 passing unit tests (one skipped), 74 focused tests and three desktop tests. Build, typecheck and lint passed. Reserve unchanged occurrences within each section type, then match exact moves and normalized variants before aligned wording edits. Cover three repeats, reordered variants, ambiguous joins and an edit adjacent to a shared chord.

## Implementation review 6 — CHANGES_REQUIRED

Both reviewers reproduced a shifted chord after punctuation insertion at 926359f0. Focused 76, desktop 3, build, typecheck and lint passed. The full test process terminated with signal 15 before completion. Share the review flow’s text position map, verify both point and range anchors against each edited repeat and block ambiguous changes. Repeat all gates on the corrected commit.

## Implementation review 7 — CHANGES_REQUIRED

Both reviewers found punctuation could move chords across otherwise distinct verses at 25cc9bfd. Build, typecheck, lint, 78 focused tests, 3 desktop workflows and 3,706 unit tests passed (one skipped). Replace global text matching with matched-section destinations. Guard ambiguous moves, test punctuation swaps in a single verse and across two verses and ignore blank multi-timestamp LRC rows.

## Implementation review 8 — CHANGES_REQUIRED

Both independent reviewers at cd08e5d8 reproduced cue swaps on changing an earlier chorus while appending a new one. Build, typecheck, lint, 80 focused tests, 3 desktop workflows and 3,708 unit tests passed (one skipped). Reserve exact aligned repeats within normalized groups independently of unrelated insertions. Use shared lines for unambiguous wording edits and test insertions before, between and after chorus repeats.

## Implementation review 9 — CHANGES_REQUIRED

At 6b5cdb44 the two independent reviews identified cue ordering across simultaneous wording edits and insertion, plus chord placement on inserting a blank page break. Typecheck failed TS18048. Lint, build, 85 focused tests, 3 desktop workflows and 3,713 active unit tests passed (one skipped). Guard missing source arrays, map identical source repeats in performance order after matching wording changes and count matching lyric lines independently of blank records. Test both edited repeat slots at all insertion positions, plus unique and duplicate chord lines after a break.

## Implementation review 10 — CHANGES_REQUIRED

Both independent reviewers at 6664762c reproduced missing or swapped performance cues after changing both repeated choruses and inserting another section. Typecheck, lint, build, 90 focused tests, 3 desktop workflows and 3,718 unit tests passed (one skipped). Match related runs of identical occurrences in performance order. Add an explicit operator decision when a bulk edit would drop performance settings and cover both simultaneous edits and intentional removal.

## Implementation review 11 — CHANGES_REQUIRED

Both independent reviewers at 5ae3cc5d identified incorrect cue assignments after edited verses with a common refrain were reordered. Typecheck, lint, build, 93 focused tests and 3,721 unit tests passed (one skipped). The X11 caption test timed out at 30 seconds, both paste routes passed. Remove positional guesses for unrelated sections. Match on distinguishing lines and request confirmation on ambiguous settings. Correct and test cue-only cancellation guidance. Repeat all desktop workflows without increasing the timeout.

## Implementation review 12 — CHANGES_REQUIRED

Security passed at 5f407a54. UX identified that reordered verses could exchange slide breaks and a shared refrain could attach an unrelated cue. Changing the number of identical sections also made an occurrence-specific cue ambiguous. Build, typecheck, lint, 95 focused tests, 6 repeated desktop workflows and 3,723 active unit tests passed (one skipped). Require preserved occurrence order before reusing page groups, check line uniqueness against all source definitions and prompt for ambiguous repeat changes.

## Implementation review 13 — CHANGES_REQUIRED

Security passed at 152a2df1. UX reproduced the loss of a cue when an accepted formatting proposal relabeled one of two repeated sections. Build, typecheck, lint, 98 focused tests, 3 desktop workflows and 3,726 unit tests passed (one skipped). Proposals conserve ordered source spans, so retain annotated occurrences by their exact source boundaries during relabeling and report conflicting splits or merges in the review dialog. Added a validated proposal regression for both repeats.

## Implementation review 14 — CHANGES_REQUIRED

UX at 36323761 reproduced an untouched verse losing its reviewed breaks when rewriting all words in a chorus. Security review found no new IPC or filesystem issue. Typecheck, lint, build, 151 focused tests, 3 desktop workflows and 3,727 unit tests passed (one skipped). Keep page boundaries when type, position and line shape are stable and no known occurrence moved. Cue matching remains stricter. Added the exact reproduction.

## Implementation review 15 — CHANGES_REQUIRED

Security passed at 73f4abb7. UX found that distinct punctuation and line-break variants could exchange cues after edits and an insertion. Typecheck, lint, build, 152 focused tests, 3 desktop workflows and 3,728 active unit tests passed (one skipped). Keep line shape in normalized occurrence identity, then pair remaining variants in group order without absolute position guesses. Cover both orderings and every insertion slot.

## Implementation review 16 — CHANGES_REQUIRED

Security passed at 6cff22ba. UX identified that deleting a repeat while changing punctuation on another could move cues or chords. The editor guide also described slide breaks as section markers. Typecheck, lint, build, 156 focused tests, 3 desktop workflows and 3,732 active unit tests passed (one skipped). After exact reservations, require matching residual counts for normalized variants and withhold ambiguous destinations from fallback matching. Added cue and chord regressions and corrected the guide.

## Implementation review 17 — PASS

Independent UX and security reviewers passed all seven dimensions at f246f2fd. Main-frame checks and credential-free bounded downloads reviewed. Typecheck and lint exited 0 with four existing warnings. Build, all 158 focused tests, all 3 Linux X11 workflows and 3,734 unit tests passed (one skipped). The independent probe confirmed 2/3/4-line slides and unchanged structure after removing a cue-bearing repeat and editing the survivor.

## Completion summary

Both paste paths share section recognition and slide preparation. Ambiguous changes to musician cues and chords require operator confirmation. Provider warnings reach the editor alongside usable results. Live Linux probes returned 12 LRCLIB matches each for Amazing Grace and Abide with Me and 1 and 2 Wikisource matches respectively. Local SRT, MP4 embedded captions and synthetic on-screen text with temporary English Tesseract worked. Missing tools and English data yielded setup guidance. Actual YouTube retrieval, packaged Windows and macOS remain unverified. Optional tools remain external.
