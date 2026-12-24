# VRS-463

## Design Review

design463 reviewed the repository, identity IPC, preload and API, both PersonPickerDialog callers, speakerDisplay, ArchiveWorkspace, graph and speaker memory. Reuse directory paging, search and identity transactions. Add a validated operator-only directory change for rename and explicit source to destination confirmation. Validate both current records atomically including names, roles and revisions. Preserve historical participant labels and assignments. Resolve current names in the linked picker and archive search. Invalidate affected graph rows through migration 0045. Mark moved links review-only and retire pending suggestions so legacy recognition never follows a directory merge. Cover duplicate names, stale edits, malformed requests, cancel, busy, consent, cross-service graph and desktop UI in unit, component and X11 tests. Two independent implementation reviews including security required.
