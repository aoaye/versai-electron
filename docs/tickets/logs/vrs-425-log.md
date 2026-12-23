# VRS-425

## Design Review

design425 recommends separating proposal section 4 into VRS-451–453. Timeline colours already exist in ArchiveWorkspace. A cluster centroid cannot support per-turn resplitting. Keep these new tickets in the queue. Share staged hash-checked download code with ASR, use a dedicated optional pack and typed operator-only IPC. Do not feed the pack into speaker memory or request centroid storage. Support saved recordings without transcript storage. Link the mounted ArchiveWorkspace and the legacy Speakers panel to the same Settings row. Validate real utility processing and persisted turns, consent, corrupt downloads and navigation. Two fresh reviewers including security required.

The production runner using pinned Reverb v1 and CAMPPlus on upstream 1/2/3-two-speakers-en.wav returned 2, 3 and 3 clusters respectively, without fallback or extracted centroids. These fixtures verify operation and show over-segmentation. They cannot establish accuracy on worship services.

## Implementation review 1 — CHANGES_REQUIRED

review425a and security425a found missing transcript links when installing after offline transcription, loss of playback on refresh, silent single-speaker results and a lint error. Typecheck and production build succeeded, 109 focused tests and four Linux X11 workflows passed. Full Jest was still running at review handoff, so rerun on the corrected tree. Fixed the test annotation, reciprocal dependencies and benchmark messaging. The host now loads only saved segment timing metadata with IDs and hashes, including on an explicit Review request after offline transcription. No words are supplied to the model. Same-service refresh preserves the player, and Review counts assigned speakers, excluding music and unassigned turns. Added consent, playback, zero/one speaker and saved timing regressions.
