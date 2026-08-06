# VRS-067 - Optimize Startup Time Log

## Summary

Shorten time-to-usable on cold start: keep early `signalReady`, add boot timing marks, defer full song-library warm-up and enabled output window opens until after operator-ready, and show an Opening project state while last-project loads without blocking the shell.

## Key Changes

### Early signalReady kept

- `signalReady` still fires on the existing short timer (~500ms) and is **not** gated on settings hydrate, crash probe, last-project open, song fetch, or output windows.
- Unit helper `isSignalReadyBeforeLastProject` documents the ordering invariant (splash/signal before last-project).

### Startup timing logs

- `createStartupTiming` (`src/renderer/src/boot/startupTiming.ts`) shares one boot origin across marks.
- Marks / diag logs: `signal_ready_ms`, `boot_settings_ms`, `operator_ready_ms` (after settings load), `last_project_ms` (duration of `project.open` when auto-loading).

### Deferred song fetch + output opens

- `SongLibraryBrowser` no longer calls `fetchSongs()` on mount; loads on Songs tab idle, focus/pointer, or search (and stays compatible with on-demand global search).
- Enabled audience/stage/stream windows open once via `openEnabledOutputWindows` after operator-ready (`requestIdleCallback` / timeout fallback), not from the settings-hydrate `useEffect`.
- Settings copy clarifies enabled windows reopen after the workspace is ready, not during cold start.

### Opening project UX

- Last-project path sets `isOpeningProject`, toasts "Opening project…", yields two animation frames so chrome can paint, then opens the project.
- `ServiceFlow` shows header + empty-state Opening indicators while the shell stays interactive.

### Tests

- `tests/unit/startupTiming.test.ts`, `tests/unit/openEnabledOutputs.test.ts`
- Re-run: `npx jest tests/unit/startupTiming.test.ts tests/unit/openEnabledOutputs.test.ts --forceExit` — **5 passed**.

## How to verify

1. Cold start: workspace chrome usable quickly; `signal_ready_ms` / `operator_ready_ms` appear in system diag logs before heavy deferred work.
2. Startup = last project: Opening indicator + toast; layout usable while project loads; success toast after open.
3. Songs library: full list does not block boot; focusing/searching Songs loads songs.
4. Enabled outputs: windows reopen after idle post-operator-ready, not immediately on settings hydrate; Go Live still does not open windows.
5. Unit tests above pass.

## Out of scope

- Crash recovery Restore/Discard UX — **VRS-063** (probe still runs after settings; not redesigned here)
- Large-library virtualization / FTS / import chunking — **VRS-066**
- Leak/cache teardown and long-session memory policy — **VRS-068**
