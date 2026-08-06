# VRS-068 - Leak / Cache Teardown & Long-Session Memory Log

## Summary

Harden long-session memory: release video/audio decoder buffers on media path clear/change and unmount, bound the thumbnail queue, add a light perf metrics harness (search / slide transition / memory samples via `diagnostics:memory`), and confirm Neat/App teardown paths are already sound. Epic 16 (performance) is complete pending merge of this PR.

## Key Changes

### Video / audio teardown (`releaseMediaElement`)

- New helper `src/renderer/src/utils/releaseMediaElement.ts`: pause, detach `src` / `<source>` children, then `load()` so elements stop retaining decoder memory.
- Wired cleanup on path clear/change and unmount in:
  - `LiveRenderer` (live video + audio)
  - `OutputPreview`
  - `MediaPreview`
  - `StreamApp` (stream background video; remount key on path change)
- Unit tests: `tests/unit/releaseMediaElement.test.ts`

### Neat / App audited OK

- `NeatGradientBg` already destroys the WebGL `NeatGradient` instance on unmount / name change — no code change required.
- `App` / presentation surfaces use the existing cleanup patterns; no additional Neat lifetime bugs found for this ticket.

### Bounded thumbnail queue

- `thumbnailQueue` (VRS-066) now caps pending depth (`maxQueueDepth`, default 64), drops oldest when exceeded, and supports `cancel(id)` / `queuedSize()`.
- `MediaBrowser` uses the bounded queue so long browsing sessions do not accumulate unbounded pending thumb work.
- Unit coverage extended in `tests/unit/thumbnailQueue.test.ts`.

### Metrics harness (search / slide / memory)

- `src/renderer/src/boot/perfMetrics.ts`: timers (`startPerfTimer` / `elapsedMs`), memory sample formatting, optional Chromium `performance.memory` read.
- Main IPC `diagnostics:memory` (+ preload / shared types) returns process memory usage for renderer sampling.
- `diagLog` helpers: `logPerfMs`, `sampleMemoryUsage`.
- Wired: global search latency (`search_ms`), slide transition timing in `presentationStore` (`slide_transition_ms`), memory sample at operator-ready (and related diag paths).
- Unit tests: `tests/unit/perfMetrics.test.ts`

### Tests re-run

- `npx jest tests/unit/releaseMediaElement.test.ts tests/unit/thumbnailQueue.test.ts tests/unit/perfMetrics.test.ts tests/unit/startupTiming.test.ts --no-coverage` — **4 suites, 17 passed**.

## How to verify

1. Play live/preview/stream video or audio, then clear or change the media path / unmount — decoder buffers should release (no stuck media after teardown).
2. Browse a large media library — thumbnail jobs stay within concurrency + queue depth; cancel/clear behave as expected.
3. Run a global search and change slides — diag logs include `search_ms` / `slide_transition_ms`; operator-ready (or memory sample) includes RSS/heap fields from `diagnostics:memory`.
4. Switch Neat backgrounds — WebGL context destroys cleanly on change/unmount (existing behavior).
5. Unit tests above pass.

## Out of scope

- Large-library virtualization / FTS / import redesign — **VRS-066** (already shipped; this ticket only bounds the thumb queue further)
- Startup / deferred boot redesign — **VRS-067**
- Product telemetry / analytics pipelines — not in scope (dev/diag metrics only)
- Crash restore UX — **VRS-063**

## Epic 16

Performance epic (VRS-066 / 067 / 068) is **complete pending merge** of this PR into `main`.
