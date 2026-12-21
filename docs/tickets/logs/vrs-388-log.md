# Portable service export

## Design Review

Not recorded in original log.

Choose **File → Export Portable Service** after saving a plan. The review freezes the current Agenda draft and lists each cue, included media filenames, unresolved dependencies and the final byte estimate. Check that you have permission to share the included material. Export runs in the background. Later edits require another export.

The sender owns a cancellable review. A new review replaces the old job. The main process prompts for the destination and checks media against the reviewed digest while streaming a single copy per digest. An adjacent temporary file is flushed and verified before rename. Cancellation before publication, read errors and write failures leave an existing destination intact.

The desktop does not yet have reliable translation redistribution grants. Scripture cues therefore contain only dependency information and require local preparation. Custom formatting is reported when the portable representation cannot retain it. Embedded fonts are not distributed. The operator attests permission for the included content. This does not independently verify licences or identify restricted text pasted into an ordinary slide.

Tests use a duplicate file, missing poster and restricted reading. Failure checks cover cancellation, replacement of reviewed media and a simulated ENOSPC during copying. The Electron workflow checks the permission gate and publishes a service from a temporary profile.

## Implementation Review

Not recorded in original log.

## Completion Summary

See log entries above for recorded implementation details.
