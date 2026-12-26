# VRS-463

## Design Review

design463 reviewed the repository, identity IPC, preload and API, both PersonPickerDialog callers, speakerDisplay, ArchiveWorkspace, graph and speaker memory. Reuse directory paging, search and identity transactions. Add a validated operator-only directory change for rename and explicit source to destination confirmation. Validate both current records atomically including names, roles and revisions. Preserve historical participant labels and assignments. Resolve current names in the linked picker and archive search. Invalidate affected graph rows through migration 0045. Mark moved links review-only and retire pending suggestions so legacy recognition never follows a directory merge. Cover duplicate names, stale edits, malformed requests, cancel, busy, consent, cross-service graph and desktop UI in unit, component and X11 tests. Two independent implementation reviews including security required.

## Implementation review 1 — CHANGES_REQUIRED

first463sec identified an active matcher retaining the retired record after SQL updates. Update its profiles after a successful change, dropping the native cache on removal so queued audio uses only surviving entries. Test scheduled work and unrelated renames. first463ux found that a legacy reserved name was selectable as a merge destination. Explain the required rename and offer another destination before confirmation. 402 focused tests passed, typecheck, lint (two unrelated warnings) and build succeeded. Eight of nine X11 workflows passed. The panel test attempted People from compact Transcript. Navigate via Past services and explicitly await dialog closure.

## Implementation review 2 — CHANGES_REQUIRED

second463ux reproduced a double-click on Review hitting the new Confirm merge button as the dialog recenters. Keep confirmation disabled for the first 500 ms after selecting a destination and ignore repeated click events. Exercise double-click on desktop plus delayed repeat and keyboard confirmation in the component. The earlier evidence passed typecheck, lint (two unrelated warnings), build, 403 focused tests, 4252 Jest tests with one skip and nine desktop workflows. The superseded first full Jest run was stopped to conserve memory. Removing an indexed legacy voice releases the native search cache and uses the existing cosine path for remaining profiles until restart.

## Implementation review 3 — PASS

third463ux and third463sec independently passed all seven dimensions at 17fd5d37. The second-round security verdict was also PASS. The operator-only bridge checks explicit directory edits and the transaction validates both records. Repository tests cover two retained archives, unchanged local labels and no consent transfer. Component tests verify stale selection, reserved names and keyboard confirmation. Queued work loses the retired profile. The panel test covers duplicate names, double-click, cancel and confirm. Typecheck, lint (two unrelated warnings), production build, 403 focused tests, 4252 Jest tests with one skip and nine X11 desktop workflows passed.

## Completion summary

Service Review › Past Services › People supports search by name or ID, rename and merge. Manual edition 1.11. Service labels and historical assignments stay unchanged. Archive search updates after reindexing. A retired legacy profile switches surviving searches to cosine matching until restart.

## Mainline reconciliation

PR 384 was waiting for Apple Silicon capacity when main advanced to 73845cd2. Merge kept the VRS-434 model-based exports and directory import. Full desktop run 51916553019 on main failed on three obsolete assumptions in Service Review, speaker setup and the AI settings page. Validate model-gated guides and chapters, real PDF printing with operator text, retained CSV/EDL downloads, the bundled speaker pack without copying models into the profile, and the model hub heading. Re-run reviews against the merged base before delivery.

## Implementation review 4 — PASS

fourth463sec and fourth463ux passed all seven dimensions at da3ef08d against 73845cd2, including strict operator edits, two retained services, stale, canceled and repeated actions, consent and matcher invalidation. The first local run used a stale settings test and one retry was interrupted. The clean rerun passed all 11 X11 cases including the three failed on main. Typecheck, lint (nine unrelated warnings), build and 426 focused tests passed. Full Jest passed 4281 with one skip.
