# VRS-453

## Design Review

design453 traced App → ArchiveWorkspace → SyncedTranscriptPane → SpeakersPopover. Reuse PersonPickerDialog with the legacy panel. Load the full active directory on demand, separate service labels and identity, identify duplicates and preserve focus and retry. Use a single main-process transaction for the mounted workflow, reusing existing identity operations to avoid partial creation, stale assignment or shared-participant mutation. Test the mounted keyboard workflow, inactive/duplicate/corrected identities, persisted mapping and zero voice side effects. Run full gates and two fresh reviews including security.

## Implementation review 1 — CHANGES_REQUIRED

At de4f44d3 both independent reviewers identified duplicate service names could make merge targets indistinguishable and collapse adjacent transcript voices. Render the stable voice number alongside colliding names, including picker context, action labels, timeline and transcript. Keep raw names for editing. Added mounted merge and adjacent transcript tests. Typecheck, lint, build and 426 focused tests passed. The two desktop identity cases timed out looking for Service tools after renderer reload. Verify persistence by relaunching the desktop with the same profile.

## Implementation review 2 — CHANGES_REQUIRED

At 742e0573 the desktop relaunch passed for both panel and solo. All six Electron scenarios, typecheck, lint, build and 428 focused tests passed. The security reviewer found old centroid files could be joined to the new links on a recognition index rebuild. Added a private review-only marker for archive participants, excluded these identities from named voice matching and verified a rebuild with two matching legacy files stays anonymous. Added explicit reopen guidance for stale submissions. Superseded the in-progress full suite with the revised gates.

## Implementation review 3 — CHANGES_REQUIRED

At 428b3d85 a reviewer identified a manual split could empty a cluster but leave impossible identity actions. Exclude historical empty clusters from the archive display model after resolving active turns. Assert the displayed count, picker and merge targets omit a stale-only voice. Typecheck, lint, build, 429 focused tests and all six desktop scenarios passed. The user authorized additional reviews until all gates pass.

## Implementation review 4 — CHANGES_REQUIRED

At 846e29b0 the independent review identified a service-only label edit would remove legacy recognition eligibility. Preserve the prior classification on a label edit only. Explicit archive links still receive the review-only marker. Verify before and after legacy profile rebuilds. Added local reserved-label feedback. Six desktop scenarios, build, typecheck, lint and 430 focused tests passed. Superseded full suite for the revised gates.

## Implementation review 5 — PASS

Independent UX and security reviewers passed all seven dimensions at 55b0422a. Both verified the mounted archive workflow, person directory, focus, active speaker filtering, assignment transaction, legacy recognition boundaries, duplicate name cases and relaunch evidence. Typecheck and lint exited 0 with two existing warnings. 431 focused tests passed. Full Jest passed 4073 tests with one skipped. Production build and six X11 scenarios passed, including panel and solo relaunch on the same disposable profile.

## Completion summary

Service Review separates service naming from deliberate person links, correction and unlinking. An operator-only mutation reuses existing person and assignment operations atomically. Migration 0042 permits duplicate service names, retains assignment history and marks review participants separately. Full directory search loads on demand and shows 50 entries per page. Reopen after a conflict to see the refreshed assignment. No enrollment or live output command is issued.
