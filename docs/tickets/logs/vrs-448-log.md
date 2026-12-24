# VRS-448

## Design Review

design448 traced App and SlideDeckDocumentPanel callers. Use resolveLiveSongIdentity for the current Preview and Live song, require matching active service, item and slide deck. Reuse buildLyricFollowViewModel, automation gate and panel pagination resolver. Show only an early prediction as Suggested. Keep Preview and LIVE visible, no automatic actions or scroll. Scope updates to memoized cards with one shared renderer session listener and test late snapshots, render counts and mounted navigation. Run full gates, Electron and two independent reviews.
