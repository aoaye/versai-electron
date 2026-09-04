# VRS-278 Log — Ship speaker assignment and diarization review

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (MVP slice that meets ACs; full peak-waveform deferred as polish within same ticket if time)  
**Basis:** Explore design brief ([Explore VRS-278 blast radius](27503126-56d5-4cb5-90ef-0fcfb743bdd3))

### Blast radius

| Area                  | Path                                                                                                                                                     | Action                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Shared helpers        | `src/shared/speakerIdentity/currentAssignments.ts`                                                                                                       | Add tip-of-chain resolver |
| Shared review         | `previewDownstreamStale.ts` — add `'speaker'` domain **or** `previewSpeakerDownstreamStale`                                                              | Touch                     |
| Diarization repo/host | reviewer split/merge/relabel/boundary + optional playback URI                                                                                            | Extend                    |
| Diarization IPC       | `speakerDiarization.ts` + preload + `versaiApi`                                                                                                          | Extend                    |
| Identity IPC          | `src/main/ipc/handlers/speakerIdentity.ts` (new) + preload + `VersaiSpeakerIdentityApi`                                                                  | Add                       |
| Review store          | `serviceReviewStore.ts` — speaker layer + undo stack                                                                                                     | Extend                    |
| Archive loader        | `useArchiveDetailData.ts` — shared speaker bundle load                                                                                                   | Extend                    |
| UI                    | `serviceReview/ServiceReviewSpeakersPanel` + turn list, legend, assignment bar, person picker, suggestion rows, edit toolbar, audio strip, stale warning | Add                       |
| Workspace             | `ServiceReviewWorkspace.tsx`, `ArchiveServiceDetail.tsx`                                                                                                 | Mount Speakers            |
| Invariants            | live-mutation scan includes new speaker UI modules                                                                                                       | Extend                    |
| Tests                 | unit (resolver, IPC, reviewer edits) + component (panel)                                                                                                 | Add                       |

No voice embeddings / recognition (VRS-279/280). No graph viz (Epic 46). No transcript text mutation. No Live/Preview mutation.

### Duplication check

- Extend Service Review + Archive shells — do **not** add a separate Speakers workspace panel.
- Mirror `ServiceReviewCandidates` confirm/dismiss for suggestion accept/reject.
- Undo via existing `correctAssignment` supersession — no second persistence model.
- Identity never written onto `speaker_turns` / `speaker_clusters`.
- `SpeakerSuggestion` is never identity until `acceptSuggestion`.

### Interface proposal

**IPC — new `speakerIdentity:*` (operator-gated):**
`getReviewBundle`, `listPersons`, `createPerson`, `updatePerson`, `listParticipants`,
`createParticipant`, `linkParticipantToPerson`, `listAssignments`, `appendAssignment`,
`correctAssignment`, `listSuggestions`, `acceptSuggestion`, `rejectSuggestion`,
`bulkAcceptSuggestions`, `tombstonePerson`, `hardDeletePerson`, consent list/grant/revoke.

**IPC — extend diarization:**
`splitTurn`, `mergeTurns`, `relabelCluster`, `correctBoundary`, optional `getPlaybackUri`.

**UI:** `ServiceReviewSpeakersPanel` with virtualized turns, cluster legend (colour + label),
assignment bar, person picker dialog, suggestion rows (PENDING/STALE distinct), bulk accept,
edit toolbar, audio play/seek strip (peaks waveform optional polish), stale warning.

**Store:** extend `serviceReviewStore` with speaker layer + undo stack of assignment ids.

### Edge cases

Empty/skipped diarization; SUPERSEDED vs CURRENT; PENDING vs STALE suggestions; anonymous-only;
no recording / manual_baseline; long services (pagination + VirtualList); null confidence /
overlap badges; keyboard + Escape; deletion never touches transcript/Live; cross-run person reuse.

### Test plan

- Unit: `resolveCurrentAssignments`; IPC operator gate; split/merge writes `source: 'reviewer'`;
  live-mutation invariant includes speaker modules; transcript unchanged after assign.
- Component: turn select → evidence; suggestion styling; person create vs select; bulk accept;
  anonymous assign; archive mounts Speakers without store races.
- Gates: typecheck, lint, test.

### Scope decision (MVP that meets ACs)

| Include                                                   | Defer (polish / later ticket if needed)              |
| --------------------------------------------------------- | ---------------------------------------------------- |
| Identity IPC + `getReviewBundle`                          | Peak waveform canvas polish                          |
| Virtualized turn list + transcript evidence sync          | Sample-accurate waveform scrub                       |
| Cluster colour **plus** text labels; overlap/stale badges | Graph viz (OOS)                                      |
| Person create/select + anonymous participant + assign     | Recognition (279/280)                                |
| Accept/reject/bulk accept suggestions                     | Full consent enrollment UX beyond grant/revoke stubs |
| Undo via `correctAssignment` + local stack                | Full edit-history browser                            |
| Selective speaker stale warning                           | Deep notes regen coupling                            |
| Audio play/seek via `local-file` when recording exists    | Heavy peaks decode                                   |
| Minimal split/merge/relabel                               | Fancy boundary drag handles                          |
| Mount in Service Review **and** Archive detail            | Separate Dockview panel                              |

### Dependencies

VRS-271 Complete · VRS-276 Complete · VRS-277 merged (PR #199).

## Progress

### What shipped

Speaker review UI is mounted on both Service Review (`ServiceReviewWorkspace.tsx`) and Archive
detail (`ArchiveServiceDetail.tsx`) via `ServiceReviewSpeakersPanel`, driven by props so a single
component renders identically for the mutable reviewer flow and the read-only archive flow.

**Shared** (`src/shared/`):

- `speakerIdentity/currentAssignments.ts` — pure resolvers for the append-only assignment chain
  (`resolveCurrentAssignments`, `resolveClusterAssignment`, `resolveTurnAssignment`,
  `resolveTurnEffectiveAssignment`, `resolveAssignmentChain`) exported from the identity barrel.
- `serviceUnderstanding/review/previewDownstreamStale.ts` — added `previewSpeakerDownstreamStale`
  - `SpeakerStalePreview` for selectively-stale downstream analyses (facts, notes) after a
    speaker edit. Notes/facts are never rewritten by review — the reviewer must trigger the rerun.
- `ipc/versaiApi.ts` — new `VersaiSpeakerIdentityApi` (`getReviewBundle`, person/participant/
  assignment/suggestion/consent CRUD, `bulkAcceptSuggestions`, `tombstonePerson`,
  `hardDeletePerson`, `linkParticipantToPerson`, `grantConsent`, `revokeConsent`) and reviewer
  channels on `VersaiSpeakerDiarizationApi` (`splitTurn`, `mergeTurns`, `relabelCluster`,
  `correctBoundary`, `assignTurnCluster`, `getPlaybackUri`).

**Main** (`src/main/`):

- `db/repositories/diarizationRepository.ts` — reviewer mutations `splitTurn`, `mergeTurns`,
  `relabelCluster`, `correctBoundary`, `assignTurnToCluster`. Auto-source turns are never
  mutated in place; edits mark the original stale and insert a `reviewer`-source turn so
  history and citations survive.
- `speakerDiarization/speakerDiarizationHost.ts` — thin wrappers over the reviewer mutations
  plus `getRecordingPlaybackUri` (returns `local-file://` for the retained WAV or `null`).
- `ipc/handlers/speakerDiarization.ts` — new operator-gated + Zod-validated channels
  (`speakerDiarization:splitTurn`/`mergeTurns`/`relabelCluster`/`correctBoundary`/
  `assignTurnCluster`/`getPlaybackUri`), added to `SPEAKER_DIARIZATION_IPC_CHANNELS`.
- `ipc/handlers/speakerIdentity.ts` — new handler module and `SPEAKER_IDENTITY_IPC_CHANNELS`
  registered from `registerIpcHandlers.ts`. `loadReviewBundle` performs a single round-trip
  for the review UI (diarization run/summary, clusters, turns, participants, current
  assignments, PENDING/STALE suggestions, bounded persons list, playback URI).

**Preload** (`src/preload/index.ts`): exposed `window.api.speakerIdentity.*` and the new
`window.api.speakerDiarization.*` reviewer methods.

**Renderer** (`src/renderer/src/`):

- `stores/serviceReviewStore.ts` — added speaker layer state (`diarizationRun`,
  `diarizationSummary`, `speakerClusters`, `speakerTurns`, `participants`, `assignments`,
  `suggestions`, `persons`, `speakerPlaybackUri`, `speakerSelection`, `speakerUndoStack`,
  `speakerBusy`, `speakerError`, `speakerStalePreview`) and actions
  (`loadSpeakerLayer`, `selectSpeaker`, `assignCluster`, `assignTurn`, `acceptSpeakerSuggestion`,
  `rejectSpeakerSuggestion`, `bulkAcceptSpeakerSuggestions`, `splitSpeakerTurn`,
  `mergeSpeakerTurns`, `relabelSpeakerCluster`, `correctSpeakerBoundary`, `createParticipant`,
  `createSpeakerPerson`, `linkParticipantToPerson`, `undoSpeakerEdit`,
  `clearSpeakerStalePreview`, `clearSpeakerError`). `ReviewSelectionSource` gained
  `speaker_turn` and `speaker_cluster`.
- `components/archive/useArchiveDetailData.ts` — loads the same `getReviewBundle` output into a
  `speakerBundle` field so Archive detail can mount the Speakers panel in read-only mode
  without racing the reviewer store.
- `components/serviceReview/` — new components:
  `ServiceReviewSpeakersPanel` (shell composing everything below),
  `SpeakerClusterLegend` (colour + index + text label for a11y),
  `SpeakerTurnList` (virtualized, overlap / confidence-unknown / stale / reviewer badges),
  `SpeakerAssignmentBar` (assign to participant, create anonymous inline, open person picker,
  undo),
  `SpeakerSuggestionRow` (PENDING is actionable, STALE is reject-only, visually distinct from
  accepted assignments),
  `SpeakerBulkAcceptBar` (only accepts PENDING with a linked participant),
  `SpeakerEditToolbar` (split by offset, merge multi-selection, rename cluster, correct
  start/end deltas),
  `SpeakerAudioStrip` (`<audio>` + Seek button, honest empty when no `playbackUri`),
  `SpeakerStaleWarning` (modal built on the shared preview),
  `PersonPickerDialog` (explicit Select vs Create tabs — suggestions still cannot become
  identity through this dialog),
  plus `speakerClusterColour.ts` for the shared palette + cluster-index helper.

**Tests**:

- `tests/unit/speakerIdentity/currentAssignments.test.ts` — supersession tip, cluster + turn
  resolvers, effective attribution (turn overrides cluster), chain walk, cycle defence.
- `tests/unit/repositories/diarizationRepositoryReviewerMutations.test.ts` — split/merge/
  relabel/correctBoundary/assignTurnToCluster; verifies `stale` handling, transcript rows are
  untouched, anonymous label enforcement, boundary validation.
- `tests/unit/components/serviceReviewSpeakersPanel.test.tsx` — cluster chip renders colour +
  text, PENDING accept path, STALE cannot be accepted (reject only), read-only mode omits all
  editing controls, bulk-accept sends only PENDING with linked participants.
- `tests/unit/serviceUnderstanding/review/liveMutationInvariant.test.ts` — scan roots widened
  to include `speakerIdentity/currentAssignments.ts` and `useArchiveDetailData.ts` so the new
  surface stays behind the Live/Preview firewall.

### Divergences from the plan

- Multi-select for merge is a small in-panel affordance (a "pin selected" toggle + explicit
  Clear), not a table selection column. It keeps the interaction simple in the compact panel
  and defers a full row-multi-select story to a follow-up ticket.
- `undoSpeakerEdit` reverts through `correctAssignment` (i.e. append a new tip pointing back at
  the previous participant). If the reviewer tries to undo the very first assignment we surface
  a friendly message rather than fabricate a phantom predecessor — the append-only chain has
  nothing to point at.
- Peak-waveform canvas was left as polish. The audio strip renders a native `<audio>` element
  - a Seek button that jumps to the selected turn's `startServiceUs`. `getPlaybackUri` returns
    `null` when the recording was not retained; the strip shows an honest empty state.

### Quality gates

- `npm run typecheck` — pass (node + web).
- `npm run lint` — pass, zero warnings.
- `npm test` — 395 suites (1 skipped), 2609 tests pass. Coverage: 62.10% statements / 50.84%
  branches / 54.00% functions / 64.51% lines (unchanged threshold behaviour).

### Follow-ups deferred

- Peak waveform canvas + boundary drag handles.
- Voice enrolment / recognition UI (VRS-279/280).
- Multi-select column in the turn list (candidate for the merge/relabel iteration ticket).

## Implementation review — iteration 1

Independent reviews after the implement pass:

- [Bugbot](053e3638-04b3-4f40-928f-007222690928): **CHANGES_REQUIRED** — 3 high, 2 medium
  1. `selectSpeaker` never populated `ReviewSelection` evidence for the inspector
  2. `speakerUndoStack` survived run switches
  3. `loadSpeakerLayer` had no `selectedRunId` race guard
  4. `mergeTurns` skipped temporal adjacency / intervening-turn checks
  5. Person picker always linked/assigned at cluster scope when a turn was selected
- [Security Review](4c8abe65-9bda-460e-8d8c-74a2cbe9f0e5): **PASS** (no medium+); recommended
  hardening — cross-run binding on `appendAssignment` / `correctAssignment`

### Fixes

1. `selectSpeaker` builds a `ReviewSelection` (`speaker_turn` / `speaker_cluster`) with
   transcript `evidenceIds`, provenance, and service timestamps.
2. `loadRun` + `loadSpeakerLayer` clear `speakerUndoStack` / selection; apply results only
   when `selectedRunId` still matches the requested run.
3. `mergeTurns` requires abutting start/end µs and refuses intervening non-stale turns.
4. Person picker uses `resolveTurnEffectiveAssignment` + `onAssignTurn` for turn selection.
5. `appendAssignment` / `correctAssignment` verify participant (and diarization run) belong
   to the assignment's service run.

### Re-verify

- `npm run typecheck` — pass (node + web).
- `npm run lint` — 0 errors, 0 warnings.
- `npm test` — 395 suites (1 skipped); **2611** tests pass (+2: non-adjacent merge,
  cross-run appendAssignment).

## Completion summary

Merged PR [#201](https://github.com/aoaye/versai-electron/pull/201) into `main`
(`9b27c74`). Shipped Speakers panel (Review + Archive), identity IPC, reviewer diarization
mutations, selective speaker staleness, and review-iteration fixes for evidence selection,
undo/race guards, adjacent merge, turn-scoped person linking, and cross-run assignment
binding. Peak-waveform canvas remains polish. Status → Complete.
