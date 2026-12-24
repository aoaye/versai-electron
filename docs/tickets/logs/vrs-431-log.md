# VRS-431

## Design Review

design431 traced ArchiveWorkspace → SyncedTranscriptPane, the existing service transcript repository, manager, host, utility runtime and live workloads. Keep the approved authoring model independent, install only by request and run the plain completion format in the utility with cancellation. Retain the original and provide a separate reversible read-only view. Validate ordered scripture references, lengths and loops in short chunks with raw fallback. Use the existing live workload gate, main-frame validation, revision checks and the transcript deletion boundary. Full tests, real model smoke, desktop UI, independent UX and security review and green CI apply. Official spokenly/cleanup-1-gguf revision 79936c95e5c0ea9162ae7a435e64cb3127020e36 publishes only Q8_0 (639442784 bytes, matching the expected 610 MiB), Apache-2.0. Use this pinned artifact in place of the proposal's Q4 label.

## Implementation review 1 — CHANGES_REQUIRED

review431sec and review431ux reproduced an edit race during automatic view switching. The cleaned array could become the source of a correction. Read originals directly for corrections and prevent both edit paths while cleaning. They also reproduced partial hundreds, swallowing adjacent numbered book ordinals and exceeding three sentences for unspaced quoted or digit-led text. Preserve ambiguous numbers, delimit next books and handle compact boundaries. Added deferred editor and identity-completion regressions. Real Q8 utility smoke found a dynamic module relative-path error before review. Resolve the utility from the driver. Original and Cleaned now both survive relaunch in the Linux desktop test.

## Implementation review 2 — CHANGES_REQUIRED

second431ux and second431sec found that zero continuations, punctuation, and the search parser’s single-chapter inference could alter meaning. Check explicit roles and values and preserve syntax between numbers, including range connectors and non-ASCII punctuation. The shared governor’s generic cancellation and status channels also need the operator main frame check, now shared with the dedicated handlers. Added guard and unauthorized-call regressions. Rebuilt manual edition 1.8 after the full Jest sync test caught a stale generated file. Round 2 focused 383 and 5 X11 passed. Repeat full gates at the corrected commit.

## Implementation review 3 — CHANGES_REQUIRED

third431sec reproduced punctuation changes between spoken addresses and across bounded prompts, plus a dropped “oh” following twenty. third431ux verified the cleaned desktop view. Check connectors between numeric and spoken address tokens both within and across prompts, and preserve ambiguous zero words. The user explicitly authorized further independent review cycles until passing for this queue.

## Implementation review 4 — CHANGES_REQUIRED

fourth431ux and fourth431sec reproduced ambiguous compound numbers swallowing the next instruction or book, altered punctuation around abbreviated books and verse suffixes, and quadratic scanning of repeated quotes. Preserve multi-token numbers verbatim and compare the entire interior of numbered speech, including the reassembled segment. This intentionally allows fewer stylistic edits in numbered passages. Replace backwards scanning with a forward token scan. Added regressions for aliases, suffixes, ambiguous endings and 30,000 closing quotes. All 65 chunk tests passed.

## Implementation review 5 — CHANGES_REQUIRED

five431ux reproduced an ambiguous “to one another” continuation and a malformed hyphenated ordinal becoming a verse number. five431sec found no additional security blocker. Limit formatting to explicit chapters, simple cardinal values, and ascending compact ranges or plural verses with “through”. Added identity regressions. All 71 chunk tests passed. Previous revision passed 415 focused and five X11 tests. Repeat full gates at the corrected revision.

## Implementation review 6 — CHANGES_REQUIRED

six431sec found a range endpoint that could consume “two” in “through two Corinthians”. six431ux checked the desktop view and all 66 canonical names. Guard ambiguous endings with numbered titles from the shipped alias list, including short forms, and add cross-book tests. All 77 chunk tests passed. Previous revision passed typecheck, lint, 421 focused and five X11 tests. Stopped the superseded full run to keep memory available for verification of the corrected revision.

## Implementation review 7 — CHANGES_REQUIRED

seven431ux found Arabic questions and Hindi sentences bypassing the three-sentence limit. Use Unicode sentence terminals and closing punctuation for forward scanning, sentence counts and terminal punctuation checks. Arabic, Hindi and compact Japanese tests bring the chunk suite to 80 passing tests. Previous revision passed typecheck, lint, 427 focused and five X11 tests. Stopped the superseded full run for a fresh pass.

seven431sec also found singular and phonetic variants outside the alias list. Avoid relying on title recognition here. Preserve endings one through three followed by speech, including unrecognized words. This also leaves some valid citations in spoken form. All 83 chunk tests passed. Repeat full gates after both fixes.

## Implementation review 8 — CHANGES_REQUIRED

eight431ux reproduced an address split across ASR deltas being abbreviated before its continuation. eight431sec reported no security blocker. Preserve incomplete numbered rows and likely book boundaries when another delta follows. This trades punctuation coverage for fidelity while keeping timestamps, edits and row identities intact. Added production orchestrator cases for split verse numbers, ranges, aliases and numbered titles. 94 cleanup tests passed. Previous revision passed 433 focused, typecheck, lint, build and five desktop workflows. The superseded full run was stopped for a clean run.

## Implementation review 9 — PASS

nine431ux and nine431sec independently passed all seven dimensions at 3eb31727. They verified the operator frame checks, download hash, original export and stale-write protections, preemption, bounded prompts, split citations, read-only view and operator guidance. Typecheck, lint (two existing formatting warnings), build and full Jest passed with 4,188 passing and one skipped. 438 focused tests and five Linux X11 workflows passed, including real Q8_0 cleanup of 1 Kings 8:28, Original and Cleaned through relaunch at 1200×768.

## Completion summary

Service Review offers an explicit verified 610 MiB installation and separate cleanup action for a closed local transcript. The cleaned copy never replaces the editable source or raw export. Archive work yields to live workloads. Numbered or incomplete speech may retain original wording by design. The pinned published Q8_0 is used in place of the proposed Q4. The real model smoke covers function, not field quality or every language.
