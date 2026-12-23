# VRS-425

## Design Review

design425 recommends separating proposal section 4 into VRS-451–453. Timeline colours already exist in ArchiveWorkspace. A cluster centroid cannot support per-turn resplitting. Keep these new tickets in the queue. Share staged hash-checked download code with ASR, use a dedicated optional pack and typed operator-only IPC. Do not feed the pack into speaker memory or request centroid storage. Support saved recordings without transcript storage. Link the mounted ArchiveWorkspace and the legacy Speakers panel to the same Settings row. Validate real utility processing and persisted turns, consent, corrupt downloads and navigation. Two fresh reviewers including security required.

The production runner using pinned Reverb v1 and CAMPPlus on upstream 1/2/3-two-speakers-en.wav returned 2, 3 and 3 clusters respectively, without fallback or extracted centroids. These fixtures verify operation and show over-segmentation. They cannot establish accuracy on worship services.

## Implementation review 1 — CHANGES_REQUIRED

review425a and security425a found missing transcript links when installing after offline transcription, loss of playback on refresh, silent single-speaker results and a lint error. Typecheck and production build succeeded, 109 focused tests and four Linux X11 workflows passed. Full Jest was still running at review handoff, so rerun on the corrected tree. Fixed the test annotation, reciprocal dependencies and benchmark messaging. The host now loads only saved segment timing metadata with IDs and hashes, including on an explicit Review request after offline transcription. No words are supplied to the model. Same-service refresh preserves the player, and Review counts assigned speakers, excluding music and unassigned turns. Added consent, playback, zero/one speaker and saved timing regressions.

The first suite also exposed a multiple-alert assumption in AudioSection tests before termination (143). Assertions now check the specific alert and its role.

## Implementation review 2 — PASS

review425b and security425b passed all seven dimensions at 82ef1bc1. Confirmed main-frame consent and pack authorization, SHA repair, SQL timing-only projection, no centroid storage, cancellation and Archive refresh. Nonblocking follow-up for generic settings IPC: reject non-string clearKeys elements before key coercion. They cannot enable analysis and consent is rechecked before storage. VRS-451 should cover recording origin and trailing silence.

## Completion summary

Typecheck, lint (two unrelated warnings), production build and full serial Jest passed (3814 passed, one skipped). Focused 111 plus 25 AudioSection tests. Four X11 desktop workflows passed, including jump to focused setting at 1200×768 and two anonymous clusters with retention off using VERSAI_SPEAKER_FIXTURE. A separate AAC/M4A replay also passed. The fixture directory contains the pinned models/speaker-detection folder and upstream 1-two-speakers-en.wav as 1.wav. No media or weights committed. Automatic detection excludes session-only mode. Pack and processing require separate consent. No representative service accuracy claim.
