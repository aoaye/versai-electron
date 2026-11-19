### CLN-16 — Fix Live/Preview Media Playback Sync & Single-Owner Audio Routing

**Epic:** Consolidation & Clean-up (Wave 6 — Post-UI Audit)
**Status:** Not started
**Blocked by:** None
**Blocks:** None

<!-- Do not create docs/tickets/logs/cln-16-log.md while Status is Not started.
Create it when design review begins and the ticket moves to In progress. -->

## Background

Hands-on testing of live video playback revealed two related bugs across `mediaStore.ts`, `OutputPreview.tsx`, and `MediaPreview.tsx`:

1. **Mute (and Play/Loop toggles) do not sync to the Audience window:** `useOutputPayloadSync.ts:46-58` watches `state.livePlayback` to push playback updates to external output windows. In `src/renderer/src/stores/mediaStore.ts:539-571`, `setPlayback()` and `seekPlayback()` update both `playback` and `livePlayback` when preview and live point to the same clip, but `togglePlaybackMuted()`, `togglePlaybackPlaying()`, and `togglePlaybackLooping()` (`mediaStore.ts:573-586`) only update `state.playback`. Clicking Mute therefore never updates `livePlayback.isMuted`, leaving the Audience window unmuted.
2. **Duplicate echo audio when Audience window is open, and total silence when closed:** `OutputPreview.tsx:395-420` renders `<LiveRenderer>` for the workspace Live Monitor without passing `muteProgramAudio`, while the Audience window also renders `<LiveRenderer>` unmuted with `livePlayback`. When both are open, both `<video>` elements play audio simultaneously with an IPC/decode delay (echo). Conversely, when testing on a single screen with no Audience window open, `MediaPreview.tsx:73-74` mutes itself (`sameMediaIsLive ? true : playback.isMuted`), leaving no reliable single-screen audio fallback.

## Proposal

- Update `togglePlaybackPlaying`, `togglePlaybackMuted`, and `togglePlaybackLooping` in `src/renderer/src/stores/mediaStore.ts` to update `livePlayback` alongside `playback` when preview and live share the same media clip (mirroring `setPlayback` and `seekPlayback`), and provide explicit live-playback toggle support when controlling Live directly.
- Enforce a **single authoritative audio owner** rule:
  - When an external Audience (or Stream) output window is open/active, pass `muteProgramAudio={true}` to the workspace `OutputPreview` Live Monitor and keep `MediaPreview` muted when `sameMediaIsLive` is true so only the external output window plays audio (zero echo).
  - When **no** external Audience/Stream output window is open (single-laptop rehearsal/testing), allow the workspace Live Monitor to play audio controlled directly by `livePlayback.isMuted` (with a subtle indicator that audio is playing locally because no output display is open).

## Implementation plan

1. Update `togglePlaybackPlaying`, `togglePlaybackMuted`, and `togglePlaybackLooping` in `src/renderer/src/stores/mediaStore.ts` to keep `livePlayback` synchronized.
2. Track whether an external Audience/Stream output window is currently open in the renderer output state and wire `muteProgramAudio` in `OutputPreview.tsx` and `MediaPreview.tsx` to enforce single-owner audio.
3. Add unit tests covering `mediaStore` playback toggles (`playback` + `livePlayback` sync) and `OutputPreview`/`MediaPreview` mute-owner behavior with output windows open vs. closed.

## References

- `src/renderer/src/stores/mediaStore.ts:539-587` — `setPlayback`, `seekPlayback`, and toggle actions.
- `src/renderer/src/outputs/useOutputPayloadSync.ts:46-58` — `livePlayback` IPC sync subscription.
- `src/renderer/src/components/workspace/OutputPreview.tsx:124-135, 395-420` — workspace Live Monitor `<LiveRenderer>` mute handling.
- `src/renderer/src/components/workspace/MediaPreview.tsx:69-75, 410-414` — workspace preview mute logic.

## Acceptance criteria

- [ ] Clicking Mute, Play/Pause, or Loop while a clip is Live updates `livePlayback` and immediately applies to the open Audience window.
- [ ] With an Audience window open, playing a live video produces exactly one audio stream (zero duplicate/echo audio).
- [ ] With no Audience/Stream window open (single-screen laptop testing), unmuted live video plays locally through the workspace Live Monitor and responds to Mute/Unmute.
- [ ] `npm run typecheck`, `npm run lint`, and targeted playback/output unit tests pass.

## Out of scope

- Multi-channel audio topology routing in live video playback → future production audio work; UI disclosure is in `UI-19`.
