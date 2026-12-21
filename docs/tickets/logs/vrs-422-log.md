# VRS-422 — Switch service recordings to compact Opus/M4A audio, auto-retain local transcripts, and add post-service transcription fallback

## Design Review

**Verdict:** **SPLIT / PHASE RECOMMENDED** (3 sequential slices: **A** Storage & Streaming Decode → **B** Retention Coupling UX → **C** Post-Service VAD+Parakeet Transcription Fallback).
**Reviewed against:** `main` (`f3c9e9e7`)

### 1. Blast Radius

- **Slice A — Storage & Streaming Decode:**
  - `src/shared/serviceRecording.ts:21-67,92-100` — widen `sampleFormat` (`'pcm_s16le' | 'opus' | 'aac'`), add optional `codec`/`bitrateKbps`/`container`/`incomplete`, add `RECORDING_AUDIO_EXTENSIONS` helper.
  - `src/main/recording/recordingService.ts:25,61-73,115-157,200-246,252` — streaming `ffmpegAudioEncoder.ts` (Ogg/Opus preferred) with `WavWriter` fallback; note `stopRecording()` is currently sync (called synchronously on shutdown at `src/main/index.ts:274-275`).
  - `src/main/recording/retention.ts:18,29,38,62,86,134` — generalize `.wav` filtering and sidecar matching.
  - `src/main/localFileProtocol.ts:29-35` — `.ogg` and `.m4a` already mapped; add `.opus` only if needed.
  - `src/main/speakerDiarization/sherpaSpeakerDiarizationRunner.ts:80,191-263,371-372` & `sherpaSpeakerDiarizationAdapter.ts:20,41,57` — replace sync `readWavMono16k()` full-file `readFileSync` with async streaming `decodeAudioMono16k()`.
  - Callers verified: `src/main/ipc/handlers/recording.ts`, `src/main/ipc/handlers/serviceEvents.ts:70`, `src/main/index.ts:274-275`, `src/main/speakerDiarization/speakerDiarizationHost.ts:55,105-139`, `src/main/ipc/handlers/app.ts:11`.
- **Slice B — Retention Coupling UX:**
  - `src/renderer/src/components/service/ServiceStartDialog.tsx:110-131`
  - `src/renderer/src/stores/serviceStartPromptStore.ts:22-76,83-152`
  - `src/renderer/src/live/serviceLifecycle.ts:39-49`
  - `src/renderer/src/components/settings/sections/AudioSection.tsx:102,105,617-667`
  - `src/main/transcription/transcriptPersistService.ts:23-25` (plus `serviceEvents.ts:219`, `speakerDiarizationHost.ts:100`, etc.)
- **Slice C — Post-Service Transcription Fallback:**
  - New `src/main/transcription/serviceRecordingTranscriber.ts`
  - `src/main/ipc/handlers/recording.ts`, `src/preload/index.ts:367-377`, `src/shared/ipc/versaiApi.ts:1441`
  - `src/renderer/src/components/archive/ReviewTranscript.tsx:168-170`
  - `src/main/ipc/handlers/serviceEvents.ts:225-239` (extract `rebuildPostServiceArtifacts`)

### 2. Duplication Check (Reuse Existing Helpers)

- Reuse `resolveFfmpegPath()` (`src/media/ffmpegService.ts:61-92`).
- Reuse `findLowestEnergyCut`, `splitAudioAtSilenceValleys`, `normalizePeakGain`, and `ParakeetOfflineDecoder` (`src/main/transcription/parakeetOfflineDecoder.ts:93-300+`).
- Reuse `resolveSileroVadModelPath()` (`src/main/audio/sileroVad.ts:42-56`) with `createSherpaModel` (`src/main/ml/inferenceProvider.ts`) for offline utterance slicing (since `SileroVad.process()` pops and discards segment buffers).
- Extract shared `readRecordingSidecarSync()` (currently duplicated in `recordingService.ts:61-73` and `speakerDiarizationHost.ts:105-114`).
- Extract shared `rebuildPostServiceArtifacts(runId, retentionMode)` from `serviceEvents.ts:225-239`.

### 3. Interface Proposal

- `src/shared/serviceRecording.ts`: `RECORDING_AUDIO_EXTENSIONS`, `RECORDING_SAMPLE_FORMATS`, widened `serviceRecordingMetadataSchema`.
- `src/main/recording/ffmpegAudioEncoder.ts` (new): streaming Ogg/Opus encoder with backpressure + finalize.
- `src/main/recording/recordingDecoder.ts` (new): `decodeAudioMono16k(filePath, signal?)` using `resolveFfmpegPath()` streaming pipe; keep `readWavMono16k` fallback for legacy `.wav`.
- Per-session retention override `Map<runId, TranscriptRetentionMode>` (preferred over mutating global `transcriptRetentionMode`) + `recordAudioOnly` checkbox in `ServiceStartDialog.tsx`.
- IPC channels: `recording:transcribe`, `recording:transcribeCancel`, event `recording:transcribe-progress` exposed via `window.api.recording`.

### 4. Edge Cases & Failure Modes

- Crash/mid-recording kill: Ogg/Opus flushes pages continuously; app shutdown (`src/main/index.ts:274-275`) must finalize with bounded timeout; encoder spawn failure degrades gracefully to `WavWriter`.
- Legacy `.wav` playback, discovery, retention, and decoding remain supported.
- Missing `ffmpeg-static`: degrade recording start to `WavWriter`; fallback decode for `.wav`.
- Zero-speech recording: return `{ segmentCount: 0, cancelled: false }` with clear non-error UI notice.
- Cancellation & duplicate runs: abort between decode/VAD/utterances, dispose decoder in `finally`, transactional persist (no partial garbage), guard via `activeTranscriberByRun`, require `force: true` to replace existing segments.
- Missing offline model pack: fail fast before decoding (`parakeet-tdt-en` is the only installed offline decoder; `nemotron-en` is streaming-only).

### 5. Test Plan

- Unit: `recordingService.test.ts`, `retention.test.ts`, new `recordingDecoder.test.ts`, new `serviceRecordingTranscriber.test.ts`.
- Component / IPC: `ServiceStartDialog.test.tsx`, `recordingHandlers.test.ts`, `ReviewTranscript.test.tsx`.
- Manual/E2E: record 30–60 s Ogg/Opus & verify size + seeking via `local-file://`; verify legacy `.wav` playback; run `"Transcribe Recording"` on a 0-transcript recording.

### Design Update (2026-12-21) — Added Slice D

- **Slice D — Storage Settings Rework:** Move `transcriptRetentionMode` into **Settings → Production → Audio & recording** next to recording defaults. Redesign **Settings → System → Storage** into a usable storage overview (disk usage breakdown for Recordings / AI Models / Media / Backups, Open Folder actions, retention caps, and cache cleanup).

## Implementation Reviews

### Pass 1

- **Reviewer 1 (7 dimensions):** `CHANGES_REQUIRED` — `Performance`, `Architecture` PASS; `UX`, `Correctness`, `Edge cases`, `Testing`, `Consistency` CHANGES_REQUIRED.
- **Reviewer 2 (Defect-First & Security):** `CHANGES_REQUIRED`.
- **Key fixes applied:**
  - Wired `onTranscriptReload={reload}` from `ArchiveServiceDetail.tsx` into `ReviewTranscript.tsx`.
  - Cleared `sessionRetentionOverride` on `discardRun` and after `flushDiarization()` in `serviceEvents.ts`; updated `retentionAllowsDiarization(serviceRunId)` in `speakerDiarizationHost.ts`.
  - Fixed `ServiceStartDialog.tsx` literal backticks, hid `saveTranscript` checkbox when run is already `ACTIVE`, preserved global `'SESSION_ONLY'`/`'OFF'` unless touched.
  - Hardened `FfmpegAudioEncoder` (`stdio: ['pipe', 'ignore', 'pipe']`, abort unlink on `close`, error logging) and sync `stopRecording()` (`.catch()`, `fs.existsSync` guard, `encoder.abort()` on fallback).
  - Checked `controller.signal.aborted` before WAV fallback in `serviceRecordingTranscriber.ts`; triggered diarization rebuild; refreshed `RecordingsStorageOverview` after Wipe with consistent `MiB/hr` units.
  - Updated `docs/tickets/vrs-422.md` to honestly document Slice D scope.

### Pass 2

- **Reviewer 1 (7 dimensions):** `CHANGES_REQUIRED` (`UX`, `Correctness`, `Testing`).
- **Reviewer 2 (Defect-First & Security):** `CHANGES_REQUIRED`.
- **Key fixes applied:**
  - Fixed `listSegments(existing.id, { limit: 1 })` (was mistakenly passing `serviceRunId`) in `serviceRecordingTranscriber.ts`.
  - Wrapped post-service diarization rebuild in `serviceRecordingTranscriber.ts` with temporary `setSessionTranscriptRetentionOverride(serviceRunId, 'SAVE_LOCAL')` / `finally` clear.
  - Switched `<RecordingsStorageOverview>` group visibility from `showAdvanced(...)` to `show(...)` in `AudioSection.tsx`.
  - Added `transcriptRetentionMode: 'SAVE_LOCAL'` assertion in `ServiceStartDialog.test.tsx`.

### Pass 3 (Final)

- **Reviewer 1 (7 dimensions):** **PASS** (all 7 dimensions PASS).
- **Reviewer 2 (Defect-First & Security):** **PASS** (0 HIGH/MEDIUM defects).

## Completion Summary

Delivered **Slices A–D** of `VRS-422`:

- **Slice A (Compact Recording & Streaming Decode):** Added streaming fragmented AAC `.m4a` encoder (`src/main/recording/ffmpegAudioEncoder.ts`), async streaming 16 kHz mono decoder (`src/main/recording/recordingDecoder.ts`), generalized extensions/sidecars (`src/shared/serviceRecording.ts`, `src/main/recording/retention.ts`, `src/main/localFileProtocol.ts`), shared `readRecordingSidecarSync`, and `WavWriter` fallback when `ffmpeg` is missing.
- **Slice B (Retention Coupling UX):** Added per-session `sessionRetentionOverride.ts` so `ServiceStartDialog.tsx` defaults `"Save transcript locally for this service"` ON when recording without mutating global `transcriptRetentionMode` (preserving `'SESSION_ONLY'` and explicit opt-out).
- **Slice C (Post-Service VAD + Parakeet Fallback):** Added `src/main/transcription/serviceRecordingTranscriber.ts` (Silero VAD + `splitAudioAtSilenceValleys` + `ParakeetOfflineDecoder`), operator-gated IPC (`recording:transcribe`, `recording:transcribeCancel`, `recording:transcribe-progress`), preload bridge, and `ReviewTranscript.tsx` empty-state `"Transcribe Recording"` CTA with cancel, progress, and automatic reload.
- **Slice D (Settings Polish):** Moved `transcript-retention-mode` and `transcript-retention-days` to `section: 'audio'` in `settingsSearch.ts`, updated tooltip copy, and added `<RecordingsStorageOverview>` (count, `MiB`/`GiB` usage, `.m4a` note, **Prune now**, refreshes after **Wipe recordings**).

### Verification

- **ESLint (`--max-warnings=0`):** PASS (0 errors, 0 warnings on touched files).
- **`npm run typecheck` (`typecheck:node` + `typecheck:web`):** PASS (0 errors).
- **Jest (7 suites):** PASS (`44/44` tests — `recordingFormats`, `recordingService`, `retention`, `recordingHandlers`, `ServiceStartDialog`, `sherpaSpeakerDiarization`, `speakerDiarizationHost`).
