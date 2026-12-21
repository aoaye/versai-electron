# Check plan dependencies

## Design Review

Not recorded in original log.

Use **File → Check Plan Dependencies** or **Check plan** in standalone production preflight. The read-only scanner accepts a snapshot and inventories, so the planned rehearsal workflow can reuse it without starting a service. Opened portable plans use the same check. A missing primary clip can block a cue. An unavailable translation with prepared words is a warning.

Files are checked once per normalised path. Cached media with a digest filename is verified against that digest. Other readable files report presence without a checksum. The tool does not test codec playback. Network shares are unverified. Local font checks compare browser font metrics, so fonts with matching metrics may be misidentified. Template checks cover the current output assignments. Package warnings describe export-time limitations, including media omitted entirely from a package. A cue without a file reference needs manual preparation.

Preview a same-kind local replacement. Apply it to one cue or every matching use as one undoable edit. This does not update the media library or publish a take. The new path is checked again. **Check again** discards all cached file checks.

Type checks, lint, build, 74 focused tests and a desktop repair workflow passed. The desktop test cancelled a replacement, verified both warnings remained and then repaired both references while the original text stayed on air.

## Implementation Review

Not recorded in original log.

## Completion Summary

See log entries above for recorded implementation details.
