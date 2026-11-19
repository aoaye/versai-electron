### CLN-17 — Fail-Fast FFmpeg Missing-Binary Guard (`ENOENT`)

**Epic:** Consolidation & Clean-up (Wave 6 — Post-UI Audit)
**Status:** Not started
**Blocked by:** None
**Blocks:** None

<!-- Do not create docs/tickets/logs/cln-17-log.md while Status is Not started.
Create it when design review begins and the ticket moves to In progress. -->

## Background

When `node_modules/ffmpeg-static/ffmpeg.exe` is absent (for example, if postinstall scripts were skipped or antivirus/sync software quarantined the binary), thumbnail generation in the main process repeatedly fails with `spawn ... ffmpeg.exe ENOENT`, immediately retries at `0s`, and loops again on subsequent refreshes — flooding logs and wasting background work for an unrecoverable binary-missing condition.

## Proposal

- Detect `ENOENT` (missing executable) when spawning `ffmpeg` in the main-process FFmpeg service.
- Optionally check whether a system `ffmpeg` binary is available on `PATH` as a fallback; if neither `ffmpeg-static` nor system `ffmpeg` exists, cache the unavailable state for the session, emit a single clear warning log, and skip the `0s` retry and repeated background thumbnail loops.

## Implementation plan

1. Locate the thumbnail generation and `ffmpeg` spawn helpers in `src/main/`.
2. Add an `ENOENT` check that skips the `0s` fallback retry and marks FFmpeg unavailable (with a single logged warning) until resolved.
3. Add unit tests verifying that an `ENOENT` spawn error fails fast without retrying at `0s` or looping.

## References

- `src/main/` FFmpeg thumbnail generation service (locate exact path during design review).

## Acceptance criteria

- [ ] When `ffmpeg` spawn fails with `ENOENT`, thumbnail generation does not retry at `0s` and logs a single clear warning instead of repeating per refresh.
- [ ] When `ffmpeg` is present, normal midpoint + `0s` fallback thumbnail generation works unchanged.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.

## Out of scope

- Bundling/packaging changes to `electron-builder.yml` unless required by the missing-binary check.
