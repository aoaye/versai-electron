# Edit service lyrics without changing Live

## Design Review

Not recorded in original log.

Open a song’s Agenda menu and choose **Edit lyrics**. The default affects this occurrence. The wider scope lists all entries linked to the same song, including pinned versions and custom lyrics. Matching titles alone never link songs. Saving rebuilds the listed slides as one undoable change. Service edits use the prepared words and leave source arrangements and chords in the library.

**Compare with library** shows the current source alongside the service words. **Use library version in service** removes the listed overrides and rebuilds from that version. A missing or changed source blocks refresh. A changed plan blocks a pending save. **Edit library song** opens the existing library editor. Agenda undo only affects the plan. Library history remains separate.

The last take retains its slides, item metadata, playback and lyric binding through draft edits, source reconciliation and media relinks. A new take binds service words without applying potentially mismatched source chords. Changing the file on disk or unplugging its drive can still interrupt playback.

191 focused unit tests passed, including repeated songs, stale refresh, deletion, deck conversion, relinking and plan file round trips. The four Go Live workflows passed on a virtual display. The initial lyrics test timed out behind the start-service prompt. The revised test declines that prompt and verifies Preview, Live, refresh and undo. A further run saved the edited plan, restarted Electron, reopened the file and verified the override.

## Implementation Review

Not recorded in original log.

## Completion Summary

See log entries above for recorded implementation details.
