### CLN-06 — Split `mediaStore` into `previewPlayback` & `livePlayback` and unify `useMediaPlaybackFollower`

**Epic:** Consolidation & Clean-up (Wave 2)
**Status:** Not started
**Blocked by:** None
**Blocks:** CLN-07, CLN-08

### Background

`mediaStore.playback` is a single global clock shared between Preview and Live. `LiveRenderer.tsx:92-93` unconditionally runs `useMediaPlaybackFollower(liveVideoRef, playback)` even when `previewBackgroundMedia !== liveBackgroundMedia`, so pausing/seeking `MediaPreview` hijacks Live & Audience playback. `OutputPreview.tsx:169-210` also runs a competing `syncFollower` loop; per-slide `backgroundType === 'video'` (`LiveRenderer.tsx:122-138`) bypasses playback/audio/cleanup; and 4 files have inconsistent media extension regexes (`.avi`/`.mkv` render black).

### Proposal

- Split `mediaStore.playback` into `previewPlayback` and `livePlayback` (`goLiveBackgroundMedia()` copies `previewPlayback -> livePlayback`).
- Remove duplicate `syncFollower` from `OutputPreview.tsx` and consolidate on `useMediaPlaybackFollower`.
- Route per-slide `backgroundType === 'video'` through controlled playback + `releaseMediaElement`.
- Extract a single `classifyMediaPath(path)` helper in `src/shared/` used by main, protocol, and all renderer components; prefer explicit `mediaType` over filename heuristics in `isForegroundMediaPath`.

### Acceptance criteria

- [ ] Previewing/pausing a new clip does not affect an independent Live/Audience video.
- [ ] `.avi`/`.mkv`/`.aac`/`.flac` are classified consistently across import, protocol, preview, and live.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
