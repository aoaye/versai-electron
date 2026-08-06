# VRS-064 — Panel Error Isolation Log

## Summary

Isolate React render failures by workspace area so a broken panel does not take down the whole operator UI or live output windows. Recovery is actionable (Retry, optional Remove item, Open logs stub) rather than a full-screen crash dialog.

## Key Changes

### PanelErrorBoundary

- Class boundary at `src/renderer/src/components/ui/PanelErrorBoundary.tsx` with `area` prop and optional `onRemoveItem` / `onError`.
- Compact inline fallback: message, **Retry** (clears error + remounts children), optional **Remove item**, **Open logs** stub toast that points operators at upcoming VRS-065 diagnostics.
- `variant="output"` for audience/stage/stream: minimal “Output error — waiting for next update” + Retry so soft-fail keeps the window process and sync path usable.

### WorkspaceLayout wraps (App.tsx)

Each `WorkspaceLayout` child is wrapped separately (never the whole layout):

| Zone          | Content                             | Area                                           |
| ------------- | ----------------------------------- | ---------------------------------------------- |
| Left upper    | `ServiceFlow`                       | `service` (+ Remove item for active flow item) |
| Left lower    | library / songs / scripture browser | `database` / `scripture`                       |
| Top center    | `OutputPreview`                     | `displays`                                     |
| Bottom center | editors / scripture / media preview | `editors` (+ Remove item closes open editor)   |
| Bottom        | `MediaBrowser`                      | `media`                                        |

Title bar, toast provider, autosave engine, and audience/stage/stream sync effects stay outside boundaries.

### Output windows soft-fail

Thin `PanelErrorBoundary` in `AudienceApp` / `StageApp` / `StreamApp` around render content; IPC sync subscriptions remain outside so a render fault does not tear down listeners.

### Async recovery (light)

- Import / media / relink failure toasts include retry / recovery hints (`MediaBrowser`, `mediaStore`).
- Missing-file recovery continues to use existing `MediaRecoveryModal`.
- Display disconnect messaging still guides reassignment in Settings.

### Tests / tooling

- Unit: `tests/unit/panelErrorBoundary.test.tsx` (4 cases) — Jest `.tsx` match + `jest-environment-jsdom` for React DOM tests.

## How to verify

1. Force a throw inside a wrapped panel — only that zone shows the fallback; other panels and title bar stay up.
2. Retry remounts the panel; Remove item (where offered) clears the offending selection/editor.
3. Crash audience/stage/stream render content — soft output fallback; sync path remains.
4. Open logs shows the VRS-065 stub toast (no real log export yet).
5. `npx jest tests/unit/panelErrorBoundary.test.tsx --forceExit`

## Out of scope

- Crash session Restore/Discard — **VRS-063** (already shipped)
- Structured logging / diagnostic export / pre-service status — **VRS-065**
