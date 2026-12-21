# Duplicate plans and named checkpoints

## Design Review

Not recorded in original log.

For a saved plan, choose **File → Duplicate Plan**. The suggested service date is one week after the plan date or one week from today. VersAI writes a dated copy beside the original, including unsaved Agenda edits. The original stays open. Open the copy from recent plans or the file picker. An existing filename is never overwritten.

The copy has a new plan ID and new occurrence IDs. Its slide arrays are keyed by the new occurrences. The prepared slides, library links and media references remain intact. Each plan has its own recovery directory and checkpoint history.

Choose **File → Plan Checkpoints** to name a snapshot of the draft. Checkpoints live under the local Electron profile, separate from rotating autosaves. Each has a unique ID and a parent when the current draft has a checkpoint base. Saving the plan persists that base. A checkpoint keeps the prepared words, slide data and file references. It does not back up media, library records or unsaved library editors.

**Preview** shows added, removed, moved and changed entries, an excerpt of the first changed slide text, and missing or unverified local media. **Restore to draft** first creates a checkpoint of the current draft. A failed write or a changed draft stops the restore. A successful restore is undoable, leaves Live alone and requires Save Plan to update the original file. Restoring a checkpoint cannot recover a deleted media file.

Type checks, lint, Electron build and 90 focused unit tests passed. A single-worker Electron test on a virtual display duplicated a service, saved a checkpoint, took new words live, restored the earlier words to Preview and verified that the safety checkpoint and Undo were available. Live retained the new words throughout.

## Implementation Review

Not recorded in original log.

## Completion Summary

See log entries above for recorded implementation details.
