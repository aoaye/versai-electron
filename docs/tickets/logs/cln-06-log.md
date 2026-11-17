# CLN-06 — Split `mediaStore` into `previewPlayback` & `livePlayback` and unify `useMediaPlaybackFollower`

## Completion Summary

- Added `src/shared/mediaPath.ts` (`classifyMediaPath`) as the single source of truth for video/audio/image extension classification across `MediaPreview.tsx` and `LiveRenderer.tsx`.
- Split `mediaStore` playback into `playback` (preview) and `livePlayback` (live/output), copied on `goLiveBackgroundMedia()`, initialized on `setLiveBackgroundMedia()`, and only mirrored during `setPlayback`/`seekPlayback` when preview and live point to the same media.
- Updated `syncOutputPayloads.ts` and `OutputPreview.tsx` Live `<LiveRenderer>` to use `livePlayback`, removed the duplicate `syncFollower` loop from `OutputPreview.tsx`, and added `SlideVideoBackground` with `releaseMediaElement` cleanup in `LiveRenderer.tsx`.
- Verified `npm run typecheck`, `tests/unit/utils/outputPayloads.test.ts`, and `tests/unit/outputs/useOutputPayloadSync.test.tsx`.

- **Blast radius:**
  - `src/shared/mediaPath.ts` (new shared `classifyMediaPath` helper used by `media.ts`, `localFileProtocol.ts`, `MediaPreview.tsx`, `OutputPreview.tsx`, `LiveRenderer.tsx`)
  - `src/renderer/src/stores/mediaStore.ts` (`livePlayback` alongside `playback` for preview, copied on `goLiveBackgroundMedia()`, initialized on `setLiveBackgroundMedia()`)
  - `src/renderer/src/outputs/syncOutputPayloads.ts` & `src/renderer/src/components/workspace/OutputPreview.tsx` (pass `livePlayback` to Live/Audience/Stream/Stage, `playback` to Preview; remove duplicate `syncFollower` in `OutputPreview.tsx`)
  - `src/renderer/src/components/workspace/LiveRenderer.tsx` (use `classifyMediaPath`; attach `releaseMediaElement` on per-slide `backgroundType === 'video'`)
- **Edge cases:**
  - Keep `playback` property name on `mediaStore` for preview so existing `MediaPreview.tsx` and unit tests remain backward-compatible, while adding `livePlayback` for live outputs!
  - When `previewBackgroundMedia === liveBackgroundMedia`, `setPlayback` / `setPreviewBackgroundMedia` sync or decouple cleanly: `goLiveBackgroundMedia()` copies `playback -> livePlayback`; independent previewing of a different clip only mutates `playback`, never `livePlayback`!
- **Test plan:** `tests/unit/utils/outputPayloads.test.ts`, `tests/unit/outputs/useOutputPayloadSync.test.tsx`, `npm run typecheck`.
