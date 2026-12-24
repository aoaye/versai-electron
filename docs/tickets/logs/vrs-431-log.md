# VRS-431

## Design Review

design431 traced ArchiveWorkspace → SyncedTranscriptPane, the existing service transcript repository, manager, host, utility runtime and live workloads. Keep the approved authoring model independent, install only by request and run the plain completion format in the utility with cancellation. Retain the original and provide a separate reversible read-only view. Validate ordered scripture references, lengths and loops in short chunks with raw fallback. Use the existing live workload gate, main-frame validation, revision checks and the transcript deletion boundary. Full tests, real model smoke, desktop UI, independent UX and security review and green CI apply. Official spokenly/cleanup-1-gguf revision 79936c95e5c0ea9162ae7a435e64cb3127020e36 publishes only Q8_0 (639442784 bytes, matching the expected 610 MiB), Apache-2.0. Use this pinned artifact in place of the proposal's Q4 label.
