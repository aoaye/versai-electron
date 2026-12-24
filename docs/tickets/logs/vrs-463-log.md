# VRS-463

## Design Review

design463 reviewed the repository, identity IPC, preload and API, both PersonPickerDialog callers, speakerDisplay, ArchiveWorkspace, graph and speaker memory. Reuse directory paging, search and identity transactions. Add a validated operator-only directory change for rename and explicit source to destination confirmation. Validate both current records atomically including names, roles and revisions. Preserve historical participant labels and assignments. Resolve current names in the linked picker and archive search. Invalidate affected graph rows through migration 0045. Mark moved links review-only and retire pending suggestions so legacy recognition never follows a directory merge. Cover duplicate names, stale edits, malformed requests, cancel, busy, consent, cross-service graph and desktop UI in unit, component and X11 tests. Two independent implementation reviews including security required.

## Implementation review 1 — CHANGES_REQUIRED

first463sec identified an active matcher retaining the retired record after SQL updates. Update its profiles after a successful change, dropping the native cache on removal so queued audio uses only surviving entries. Test scheduled work and unrelated renames. first463ux found that a legacy reserved name was selectable as a merge destination. Explain the required rename and offer another destination before confirmation. 402 focused tests passed, typecheck, lint (two unrelated warnings) and build succeeded. Eight of nine X11 workflows passed. The panel test attempted People from compact Transcript. Navigate via Past services and explicitly await dialog closure.

## Implementation review 2 — CHANGES_REQUIRED

second463ux reproduced a double-click on Review hitting the new Confirm merge button as the dialog recenters. Keep confirmation disabled for the first 500 ms after selecting a destination and ignore repeated click events. Exercise double-click on desktop plus delayed repeat and keyboard confirmation in the component. The earlier evidence passed typecheck, lint (two unrelated warnings), build, 403 focused tests, 4252 Jest tests with one skip and nine desktop workflows. The superseded first full Jest run was stopped to conserve memory. Removing an indexed legacy voice releases the native search cache and uses the existing cosine path for remaining profiles until restart.
