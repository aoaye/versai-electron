# CLN-16 Log — Fix Live/Preview Media Playback Sync & Single-Owner Audio Routing

## Design Review

- **Status:** Approved (2026-11-19, Reviewer `43a40809-b7f6-418b-93da-661476d36b43`)
- **Blast Radius:**
  - `src/renderer/src/stores/mediaStore.ts` (`setPlayback`, `seekPlayback`, `togglePlaybackPlaying`, `togglePlaybackMuted`, `togglePlaybackLooping`, new `livePlayback` actions)
  - `src/renderer/src/hooks/useMediaPlaybackFollower.ts` & `src/renderer/src/components/workspace/LiveRenderer.tsx` (`muteProgramAudio` respected in follower `useEffect`)
  - `src/main/windowManager.ts`, `src/preload/index.ts`, `src/shared/ipc/versaiApi.ts`, `src/shared/types.ts` (open output window state notifications + optional `muteProgramAudio` on `AudiencePayload`/`StreamPayload`)
  - `src/renderer/src/stores/outputStore.ts`, `src/renderer/src/outputs/useOutputPayloadSync.ts`, `src/renderer/src/outputs/syncOutputPayloads.ts`
  - `src/renderer/src/AudienceApp.tsx`, `src/renderer/src/StreamApp.tsx`, `src/renderer/src/components/workspace/OutputPreview.tsx`, `src/renderer/src/components/workspace/MediaPreview.tsx`
- **Key Findings & Decisions:**
  1. Extract `isPreviewSyncedWithLive(state)` in `mediaStore.ts` to eliminate duplication between `setPlayback`/`seekPlayback` and mirror `togglePlaybackPlaying`, `togglePlaybackMuted`, and `togglePlaybackLooping` to `livePlayback` when synced. Add `setLivePlayback`, `seekLivePlayback`, `toggleLivePlaybackPlaying`, `toggleLivePlaybackMuted`, and `toggleLivePlaybackLooping` for `OutputPreview` Live Monitor controls.
  2. Fix `useMediaPlaybackFollower` overwriting `el.muted = playback.isMuted` when `LiveRenderer` sets `muteProgramAudio={true}`.
  3. Resolve `AudienceApp.tsx:41` hardcoded `muteProgramAudio`: compute single-owner audio routing based on `audioRouting` enabled state and actual open output windows (`openOutputWindows: { audience, stage, stream }` from `windowManager` -> `outputStore`).
- **Test Plan:**
  - `tests/unit/stores/mediaStore.playback.test.ts`
  - `tests/unit/hooks/useMediaPlaybackFollower.test.tsx`
  - `tests/unit/components/OutputPreview.test.tsx` & `tests/unit/components/MediaPreview.contentType.test.tsx`

## Implementation Review

### Iteration 1 — `CHANGES_REQUIRED` (2026-11-19, Reviewer `6d01c87c-80f0-4580-9362-2fa3c6b559b9`)

- **Finding:** `useSettingsStore.subscribe` in `src/renderer/src/outputs/useOutputPayloadSync.ts:67-83` omitted `state.audioRouting !== prev.audioRouting`, so toggling multichannel audio routing while Audience/Stream windows were open would not re-sync `muteProgramAudio` to the external windows.
- **Fix:** Added `state.audioRouting !== prev.audioRouting` to `useOutputPayloadSync.ts` and added a regression test in `tests/unit/outputs/useOutputPayloadSync.test.tsx`.

### Iteration 2 — `PASS` (2026-11-19, Reviewer `8942d3fb-400b-4239-a177-fca0ba4f4c6e`)

- **All 7 Dimensions + IPC/Preload Security:** PASS
  - **UX & Correctness:** Verified `mediaStore.ts` bidirectional `playback`/`livePlayback` sync when matched, `OutputPreview` Live Monitor controls bound to `livePlayback`, `useMediaPlaybackFollower` honoring `muteProgramAudio`, and `resolveProgramAudioMuteFlags` enforcing single-owner program audio.
  - **Edge Cases & Performance:** Verified Windows/POSIX path normalization, Stream `theme` vs non-`theme` handling, Stage-only open window handling, `rAF` coalescing, and boolean-only `outputs:windows-changed` IPC updates.
  - **Testing, Architecture, Consistency & Security:** Verified all 4 new/updated test suites and clean preload/IPC boundaries.

## Completion Summary

- Extracted `isPreviewSyncedWithLive(state)` in `src/renderer/src/stores/mediaStore.ts`, updated `togglePlaybackPlaying`, `togglePlaybackMuted`, and `togglePlaybackLooping` to mirror to `livePlayback` when synced, and added `setLivePlayback`, `seekLivePlayback`, `toggleLivePlaybackPlaying`, `toggleLivePlaybackMuted`, and `toggleLivePlaybackLooping`.
- Fixed `src/renderer/src/hooks/useMediaPlaybackFollower.ts` (and `LiveRenderer.tsx`) so `muteProgramAudio` is never overwritten by `playback.isMuted`.
- Added `getOpenOutputWindows` / `outputs:windows-changed` in `src/main/windowManager.ts`, `src/main/ipc/handlers/window.ts`, `src/preload/index.ts`, `src/shared/ipc/versaiApi.ts`, and `src/renderer/src/stores/outputStore.ts`.
- Added `src/renderer/src/outputs/audioOwner.ts` (`resolveProgramAudioMuteFlags`), wired `muteAudienceProgramAudio`/`muteStreamProgramAudio` through `syncOutputPayloads.ts` / `outputPayloads.ts` / `AudienceApp.tsx` / `StreamApp.tsx`, and updated `OutputPreview.tsx` Live Monitor to use `livePlayback` + `muteLiveMonitor` (fixing both duplicate echo audio when Audience is open and single-screen local audio fallback when closed).
- **Verification:** `npm run typecheck` (0 errors), `npm run lint` (0 errors; 1 pre-existing warning in untouched `App.tsx:904`), and targeted Jest suites (`mediaStore.playback.test.ts`, `useMediaPlaybackFollower.test.tsx`, `useOutputPayloadSync.test.tsx`, `MediaPreview.contentType.test.tsx`, `OutputPreview.test.tsx` — 5/5 suites, 14/14 tests passed).
