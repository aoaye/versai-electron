# VRS-453

## Design Review

design453 traced App → ArchiveWorkspace → SyncedTranscriptPane → SpeakersPopover. Reuse PersonPickerDialog with the legacy panel. Load the full active directory on demand, separate service labels and identity, identify duplicates and preserve focus and retry. Use a single main-process transaction for the mounted workflow, reusing existing identity operations to avoid partial creation, stale assignment or shared-participant mutation. Test the mounted keyboard workflow, inactive/duplicate/corrected identities, persisted mapping and zero voice side effects. Run full gates and two fresh reviews including security.
