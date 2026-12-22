# VRS-423 Log — Rebuild Service Review as a unified 3-zone workspace

## Design Review

**Date:** 2026-12-22
**Reviewer:** Independent `research` subagent (`1aaf51d3-cffe-4c05-a899-a14c10480c8a`)
**Verdict:** Proceed with implementation (tightened interfaces & invariant guards noted below).

### 1. Blast Radius

#### Database & Main Process

- **Add** `src/db/migrations/0041_service_run_review_metadata.sql` + register `idx: 41` in `src/db/migrations/meta/_journal.json` (latest is `0040_song_lyric_review.sql`).
- **Modify** `src/db/schema.ts` (`serviceRuns` table): add nullable `series` and `serviceType` (`service_type`) columns.
- **Modify** `src/shared/serviceEvents.ts` & `src/shared/serviceArchive/types.ts`: expose optional `series: string | null` and `serviceType: string | null` on `ServiceRun` and `ArchivedServiceSummary`.
- **Modify** `src/db/repositories/serviceArchiveRepository.ts`: map `series` and `serviceType`, and add `updateArchivedServiceMetadata(id, { title?, series?, serviceType? })` with existing tombstone/deleted/un-ended guardrails.
- **Modify** `src/db/repositories/transcriptRepository.ts`: add `updateSegmentText(segmentId, text)` and `replaceTextInSession(sessionId, find, replace, options)` that work on `CLOSED` sessions and when live `transcriptRetentionMode === 'OFF'`.
- **Modify** `src/db/repositories/diarizationRepository.ts` & `src/main/speakerDiarization/speakerDiarizationHost.ts`: add transactional `mergeClusters` and `splitClusterFromTurn` (preserving anonymous `speaker_N` labels per `diarizationNoIdentityInvariant`).
- **Modify** `src/main/transcription/serviceRecordingTranscriber.ts`: call `closeTranscriptSession(session.id)` in `finally` after persisting segments, and enqueue archive ingest for `transcript`, `facts`, and `notes`.
- **Modify** `src/main/ipc/handlers/serviceEvents.ts`: on `endRun`, enqueue archive ingest for `'transcript'` and `'facts'` in addition to `'notes'`.
- **Modify** IPC handlers & preload bridge (`serviceArchive.ts`, `serviceTranscript.ts`, `speakerDiarization.ts`, `app.ts`, `src/preload/index.ts`, `src/shared/ipc/versaiApi.ts`): add `app:writeClipboardText`, `serviceArchive:updateMetadata`, `serviceTranscript:updateSegmentText`, `serviceTranscript:replaceTextInSession`, `speakerDiarization:mergeClusters`, and `speakerDiarization:splitClusterFromTurn`.

#### Shared Pure Helpers (New)

- `src/shared/serviceReview/liveLog.ts`: 3-status bucketing (`Displayed` / `Mentioned` / `Unused`), content-type filtering (`scriptures` / `songs` / `slides_media`), conditional `Impromptu` flag, consecutive verse-range collapsing (`Ephesians 6:10–14`), and `Copy Scripture List`.
- `src/shared/serviceReview/recapAndExports.ts`: `Copy Recap` plain-text formatter, `Song Report (CSV)` (reusing `usage(events)` from `src/shared/libraryReview.ts`), and `Raw Transcript (Markdown / JSON)`.
- `src/shared/serviceReview/wordCorrection.ts`: safe whole-word replacement + `customHotwords` merge (reusing `parseCustomHotwords` / `formatCustomHotwords`).

#### Renderer Components & Callers

- **Modify** `src/renderer/src/App.tsx`: wire unified `ArchiveWorkspace` for panel `'service-review'` and pass `onOpenSettings={(section) => { setSettingsSection(section); setShowSettings(true) }}`.
- **Rebuild** `src/renderer/src/components/archive/` into modular 3-zone components (`ServiceReviewLayout` hosted by `ArchiveWorkspace.tsx`, `ServiceArchiveSidebar`, `ServiceHeaderBar`, `ServiceAudioPlayer`, `SyncedTranscriptPane`, `SpeakersPopover`, `ServiceInspectorPane` with `LiveLogTab` / `SummaryTab` / `MarkersTab`).
- **Modify** `src/renderer/src/stores/settingsStore.ts` & `src/shared/types.ts`: add optional `reviewMarkerNotes?: Record<string, Record<string, string>>` alongside existing `reviewMarkers` (100% backward-compatible).
- **Modify** `src/renderer/src/studio.ts`: route clipboard copy through `window.api.app.writeClipboardText` first with `navigator.clipboard.writeText` fallback.

#### Existing Tests & Invariants Impacted

- Update `tests/unit/components/ArchiveWorkspace.test.tsx` and `tests/unit/serviceArchive/archiveLabels.test.ts` to match the new 3-zone workspace & clean card metadata.
- Keep `tests/unit/serviceArchive/archiveLiveMutationInvariant.test.ts` and `tests/unit/speakerDiarization/diarizationNoIdentityInvariant.test.ts` passing unmodified.

### 2. Duplication Check

- Reuse `SearchInput`, `Button`, `Dropdown`, `Tabs`, `Input`, `useToast`, `VirtualList` from `src/renderer/src/components/ui`.
- Reuse `formatElapsedMs` / `formatServiceUs` (`src/shared/timeFormat.ts`), `resolveAudioSeekSeconds` (`src/shared/serviceClockMapping.ts`), `usage(events)` (`src/shared/libraryReview.ts`), `parseCustomHotwords` / `formatCustomHotwords` (`src/shared/transcription/customHotwords.ts`), `speakerClusterColour` (`speakerClusterColour.ts`), `window.api.structuredGeneration.listModels()` for strict SLM check, `window.api.speakerIdentity` for real speaker names, and `window.api.serviceNotes.appendOverride` for editable summary persistence.

### 3. Key Invariants & Edge Cases

- **No identity in diarization clusters:** Real speaker names MUST be saved via `speakerIdentity` participants (`assignCluster`), never via `relabelCluster`.
- **No live mutations from Archive:** Keep `components/archive/` free of live/preview store imports and forbidden substrings (`sendMessage`, `createTask`, `sendEmail`).
- **Strict SLM gate:** No deterministic fallback prose when no local SLM is connected (`activeModelId && activeModelId !== 'deterministic-parser'`).
- **Closed sessions & OFF retention:** Inline transcript edits and `"Replace all in this service"` operate directly on already-persisted `transcript_segments`.
- **Search without blanking:** Keep `ArchiveServiceList` mounted while typing; filter loaded services immediately and merge FTS hits asynchronously.
- **Audio & empty states:** Single hidden `<audio>` element inside custom `ServiceAudioPlayer`; hide `Find in transcript` when `transcript.length === 0` and show aligned empty state with `Transcribe Recording` CTA when audio exists.

### 4. Test Plan

- **Unit tests:** `liveLog.test.ts`, `recapAndExports.test.ts`, `wordCorrection.test.ts`, `transcriptAndArchiveMetadata.test.ts`, and `serviceRecordingTranscriber` session-close test.
- **Component tests:** Updated `ArchiveWorkspace.test.tsx` covering 3-zone layout, collapse/expand, auto-select, inline title + `Series`/`Service Type`, single custom audio player, hover actions + reliable copy + visual highlights + `Markers` notes, double-click word correction → `customHotwords`, `Speakers (N)` popover, `Live Log` filters/ranges, and strict SLM empty states.
- **Invariants:** `archiveLiveMutationInvariant.test.ts` and `diarizationNoIdentityInvariant.test.ts` pass unmodified.

### 5. Scope Assessment

Cohesive as one PR provided we stay strictly within scope: keep backend repos/IPC for collections/saved queries/Studio intact (only hiding/removing broken UI chrome), defer full SLM generation to `VRS-434`, real diarization / `Re-split (k=2)` to `VRS-425`, and Pre-Service Trim / Dual-Clock NLE markers to `VRS-432`.

## Implementation Review — Pass 1

- **Reviewer 1 (7-dimension):** `CHANGES_REQUIRED` — reuse `replaceWordInText` in `transcriptRepository.ts`, check `appendAssignment` result in `handleRenameCluster`, track per-run `transcribingRunId`, disable Raw Transcript MD/JSON when empty, don't redirect connected-SLM users to Settings for VRS-434 placeholders, queue seeks before `loadedmetadata`, clear timers on unmount, remove unused `React` import in `ArchiveWorkspace.test.tsx`.
- **Reviewer 2 (Security & Defect-First):** `CHANGES_REQUIRED` — no CRITICAL auth/SQLi issues. Fixed: recompute `sourceTurnCount` for all affected clusters in `splitClusterFromTurn`, add tombstoned/deleted guards on `updateSegmentText`/`replaceTextInSession`/`mergeClusters`/`splitClusterFromTurn`, move validation reads inside `db.transaction`, reset `clusterNames` when no `speakerBundle`, key `ServiceInspectorPane` by `serviceRunId`, pass `targetSectionId` on `lock_manual` summary save, return `Promise<boolean>` from transcript edit/replace handlers so errors don't swallow or falsely toast success, read latest `useSettingsStore.getState()` when merging markers/notes, add outside-click/`Escape` dismissal on `ServiceHeaderBar` and `SpeakersPopover`.
- **Fixes applied & verified:** `prettier`, `eslint`, `npm run typecheck`, and 7/7 targeted Jest suites (26/26 tests) all exit `0`.

## Implementation Review — Pass 2

- **Reviewer 1 (7-dimension):** **PASS** across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency). Verified all 10 Pass 1 items resolved, `npm run typecheck` PASS, `npm run lint` PASS, 7/7 Jest suites (26/26 tests) PASS.
- **Reviewer 2 (Security & Defect-First):** Flagged 2 `MAJOR` stale-state leaks across rapid service switches (reset seek/summary/events/clusterNames/transcribeProgress on `selectedServiceRunId` change, clear `pendingSeekRef` on URI change, key `SyncedTranscriptPane` & `ServiceAudioPlayer`, close header menus on `summaryKey` change, use literal `() => replace`, fail-closed deleted check in `mergeClusters`). All fixed and re-verified clean with unique sibling keys (`transcript-${id}`, `audio-${id}`).

## Completion Summary

VRS-423 rebuilt Service Review into a unified, volunteer-friendly 3-zone workspace:

- **DB & IPC:** Added `0041_service_run_review_metadata.sql` (`series`, `service_type` on `service_runs`), `app:writeClipboardText`, `serviceArchive:updateMetadata`, `serviceTranscript:updateSegmentText` & `replaceTextInSession` (working on `CLOSED` sessions with deleted/tombstone guards and shared `replaceWordInText`), and `speakerDiarization:mergeClusters` & `splitClusterFromTurn` (transactional, anonymous labels preserved). Fixed `serviceRecordingTranscriber` to close `transcript_sessions` in `finally`, and indexed `transcript`/`facts` alongside `notes` on `endRun`.
- **Shared Pure Helpers:** Added `src/shared/serviceReview/{liveLog,recapAndExports,wordCorrection}.ts` with unit tests.
- **Unified 3-Zone UI:** Consolidated `ArchiveWorkspace.tsx` with collapsible `Past Services` sidebar (instant filter + debounced FTS without blanking), `ServiceHeaderBar` (dashed-underline inline title, `Series`/`Service Type` pills, `Copy Recap`, consolidated `Export ▾`, `•••` with `Advanced > Reindex`, `Escape`/outside-click dismissal), single pinned custom `ServiceAudioPlayer` (queued seek, speed, volume, speaker-timeline-ready), `SyncedTranscriptPane` (hover-only `Copy`/`Highlight`/`Edit`/`Split speaker from here`, double-click word correction → `customHotwords`, `Speakers (N)` popover), and high-contrast right inspector (`Live Log` with 3-class + content-type + conditional `Impromptu` pills & collapsible verse ranges, editable `Summary` with strict SLM gate linking to `Settings → AI & intelligence`, and `Markers` with notes). Removed all legacy split/epistemic/collection chrome.
