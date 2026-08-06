# VRS-051 — Add Video Playback Support

**Ticket:** VRS-051  
**Epic:** 12 (Media Module)  
**Status:** Complete  
**Updated:** 2026-08-06

---

## Summary

Reliable video/audio playback with preload/loop options, workspace Media Preview controls, and synchronized Preview/Live outputs.

## What Was Implemented

### Persistence

- `media.loop` / `media.preload` columns + `media:updateOptions` IPC.
- Defaults: backgrounds loop; foreground videos typically play once (import sets loop by type).

### Media Preview (master controller)

- Large workspace player: play/pause, scrub, ±10s, mute, loop.
- Publishes shared `playback` state on `mediaStore` (`currentTime`, `isPlaying`, `isMuted`, `isLooping`, `seekEpoch`).
- Autoplay with muted fallback for Chromium policy.

### Synchronized outputs (`OutputPreview`)

- Small Preview window is a **silent mirror** (no duplicate HUD for media).
- Live follows the same clock: mute/loop/play/seek from Media Preview.
- **Go Live resumes mid-stream** (does not restart at 0); bumps `seekEpoch` so Live seeks to current time.
- While the same clip is live, workspace player stays silent to avoid double audio; mute still controls Live.

### Protocol

- Playback depends on `local-file` Range streaming (see VRS-050). Without it, duration stayed at 0 and controls appeared dead.

## Verification

- Import/play video → duration appears; scrub/seek works; audio unmute works.
- Pause/scrub in Media Preview → small Preview mirrors.
- Scrub halfway → Go Live → Live continues from that position with same mute/loop.

## Issues & Resolutions

| Issue                                        | Resolution                                   |
| -------------------------------------------- | -------------------------------------------- |
| Player never showed duration / wouldn’t play | Fixed `local-file` protocol (VRS-050)        |
| Two previews with desynced controls          | Shared `playback` store; one control surface |
| Go Live restarted from 0                     | Preserve `currentTime` + seek Live on load   |
