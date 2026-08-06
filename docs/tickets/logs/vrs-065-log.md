# VRS-065 - Logging + Diagnostics Log

## Summary

Add structured JSONL logging by product area, IPC for open/export/status, wire PanelErrorBoundary into real logs, and surface a pre-service system status strip in Application Settings so operators can check health and share a support zip without dumping the full library or media.

## Key Changes

### JSONL area logs (main)

- `src/main/diagnostics/logger.ts` appends `{ ts, level, area, message, meta? }` under `app.getPath('logs')` as `versai-YYYY-MM-DD.log`.
- Areas: presentation, outputs, media, database, files, settings, system.
- Light retention (~14 days of `versai-*.log` files). Failures are swallowed so logging never breaks the app.
- Shared types/helpers in `src/shared/diagnostics.ts`, including panel-area → log-area mapping from VRS-064.

### IPC (open / export / status)

| Channel                 | Purpose                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `diagnostics:log`       | Renderer → main structured write                                                                                                      |
| `diagnostics:open-logs` | Reveal today's log (or logs dir) via `shell.showItemInFolder`                                                                         |
| `diagnostics:export`    | Save-dialog zip (`adm-zip`): recent logs, crash-recovery.json, manifest (versions + status snapshot + FFmpeg paths); no full DB/media |
| `diagnostics:status`    | Pre-service checks snapshot                                                                                                           |

Preload exposes `window.api.diagnostics.*`. Light main failure logging on DB init, media import, and autosave write paths.

### PanelErrorBoundary wiring

- `PanelErrorBoundary` default/`onError` path logs via renderer `logPanelError`.
- **Open logs** calls `diagnostics:open-logs` (replaces VRS-064 stub toast).
- App workspace wraps pass `onError={logPanelError}`.

### Settings — System status & diagnostics

Near Backup & Restore: ok/warn/fail rows for displays, database, media folders, FFmpeg/FFprobe, logs folder; Refresh, Export diagnostics, Open logs folder.

### Tests

- `tests/unit/diagnostics.test.ts` + updated `panelErrorBoundary.test.tsx`
- `npx jest tests/unit/diagnostics.test.ts tests/unit/panelErrorBoundary.test.tsx --forceExit` — 14 passed

## How to verify

1. Trigger a panel error — structured error line appears in today's `versai-*.log`; Open logs reveals the folder.
2. Settings → System status & diagnostics — Refresh shows checks; Export diagnostics saves a zip without library/media blobs.
3. Fail media import / autosave write — corresponding area error is logged.
4. Unit tests above pass.

## Out of scope

- Crash-session UX polish / related follow-ons — **VRS-066** (and adjacent tickets)
- Remote telemetry / cloud crash reporting
- Full Settings Center redesign (status lives in the existing Application Settings modal only)
