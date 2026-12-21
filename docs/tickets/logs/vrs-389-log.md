# Open a portable service

## Design Review

Not recorded in original log.

Save any current edits, then use **File → Open Portable Service**. Review the cue list and warnings. **Open without importing** keeps the library intact. Select individual songs only to add the prepared words as new songs. A same-name entry stays in place. The incoming arrangement is a copy of the projected words, without source chord or editor history.

The local copy under the Electron profile retains the source plan and revision IDs separately from the local plan ID. Validated bytes are checked again during transfer. An unavailable cue is marked in the Agenda. A reference-only reading needs a local replacement. The receiving device can open the cached plan from recent plans after removing the transfer drive. Reopening the external package creates another local copy. There is no automatic cache eviction yet.

The selected song batch and search rows share a database transaction. A failed import removes its cache directory. A process crash between publishing the cache and committing the transaction may leave an unlisted cache directory. Local media copies and the database are separate durability boundaries.

45 tests passed, including a forced error inserting the second song, a failed cache commit and detached media playback paths. Two Electron workflows passed. A second disposable profile opened without importing, the source file was removed, and Live changed only after Go Live. A subsequent explicit import preserved both songs. This simulated transfer on one computer. Physical transfer is still a VRS-391 field check.

## Implementation Review

Not recorded in original log.

## Completion Summary

See log entries above for recorded implementation details.
