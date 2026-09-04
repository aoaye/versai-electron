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
