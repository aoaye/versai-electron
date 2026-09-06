# VRS-195 — Pop workspace groups out across monitors safely

**Ticket:** VRS-195  
**Epic:** 35 — Dockable Workspace & UI Refresh  
**Status:** Complete  
**Updated:** 2026-09-01

---

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — integrate Dockview pop-out groups through a managed Electron path separate from Audience/Stage/Stream outputs. Do not relax Dockview URL validation or use unmanaged `window.open`.

### Production URL spike

Dockview 8.2.0 validates pop-out URLs with `assertSameOriginPopoutUrl`: **only `http:` / `https:`** on the **same origin** as the workspace document. Custom privileged schemes (`versai-renderer://`, `local-file://`) fail this guard.

| Strategy                        | Dev                     | Packaged prod               | Dockview guard     |
| ------------------------------- | ----------------------- | --------------------------- | ------------------ |
| `loadFile` + `file:` popout     | N/A                     | Fails (`file:` rejected)    | Fail               |
| Custom `versai-renderer://`     | N/A                     | Same-origin possible        | Fail (not http(s)) |
| **Loopback static HTTP server** | `ELECTRON_RENDERER_URL` | `http://127.0.0.1:<port>/…` | Pass               |

**Decision:** Serve the packaged renderer from a loopback HTTP origin in production (`src/main/rendererOrigin.ts`). Main workspace and pop-outs share that origin; dev uses electron-vite `ELECTRON_RENDERER_URL`. Pop-out entry: `/popout.html` (minimal blank document — Dockview injects `#dv-popout-window` on `load`).

**Fallback if loopback fails:** Redock all groups into the main workspace; never disable URL validation.

### Blast radius

| Area             | Paths / callers                                                                     |
| ---------------- | ----------------------------------------------------------------------------------- |
| Renderer origin  | New `rendererOrigin.ts`; `windowManager.createMainWindow` prod load path            |
| Pop-out registry | New `workspacePopoutWindows.ts`; `setWindowOpenHandler` on main webContents         |
| IPC              | New `handlers/workspacePopouts.ts`; preload + `VersaiWorkspacePopoutApi`            |
| Pop-out entry    | `popout.html`, `popout_index.tsx`; `electron.vite.config.ts` input                  |
| Dock shell       | `DockviewWorkspace.tsx`, `workspacePanelActions.ts`, `applyWorkspaceLayout.ts`      |
| Snapshot         | `workspaceLayoutSnapshot.ts` — retain `popoutGroups`, add `popouts` bounds metadata |
| Panels policy    | `workspacePanels.ts` — `popOutEligible`                                             |
| Shutdown         | `closeSecondaryWindows`, `before-quit`                                              |

### Test plan

Unit: pop-out menu gating, bounds clamp/recovery, URL allowlist. Extend workspace layout tests. Gates: typecheck, lint, test.

---

## Implementation Review

### Iteration 1 — PASS

Gates: `npm run typecheck`, `npm run lint`, `npm test` (1796 passed).

| Dimension    | Verdict                                                                        |
| ------------ | ------------------------------------------------------------------------------ |
| UX           | PASS — Pop out via Dockview tab menu; theme sync to pop-out documents          |
| Correctness  | PASS — Managed `setWindowOpenHandler`, loopback origin, bounds persist/recover |
| Edge cases   | PASS — Missing display clamp, allowlist deny, shutdown redock                  |
| Performance  | PASS — No live-path work; bounds debounced via move/resize                     |
| Testing      | PASS — popout menu, bounds, URL allowlist, snapshot retention tests            |
| Architecture | PASS — Separate registry from outputs; shared types in `src/shared`            |
| Consistency  | PASS — Reuses display IPC, preload bridge, Dockview `popoutGroups`             |
| **Overall**  | **PASS**                                                                       |

---

## Completion Summary

Merged via squash PR [#139](https://github.com/aoaye/versai-electron/pull/139) on 2026-09-01 (`3dff94feb3b5d11605ec0c6d3e9361bc871192d3`). CI `build-and-test` passed.

**Shipped:** Managed Dockview workspace pop-outs across monitors (loopback renderer origin in prod, allowlisted `setWindowOpenHandler`, pop-out registry separate from Audience/Stage/Stream, bounds persist/clamp/recovery, shutdown redock).

**Gates:** typecheck, lint, test, CI — pass.

## 2026-09-06 — Post-completion defect fixed under VRS-327

Two of the three `workspacePopout:*` IPC handlers shipped here never received their
payload. `wrapHandler` forwards only the invoke arguments and never the
`IpcMainInvokeEvent`, but the handlers were declared `(_event, payload)`, so each read the
payload out of the event slot and got `undefined` as the payload.

Consequences, both silent:

- `workspacePopout:broadcastTheme` always broadcast `undefined`, so **pop-out theme sync
  never worked** from the day it shipped.
- `workspacePopout:setPendingBounds` always stored `undefined`, so **persisted pop-out
  bounds were never restored** on reopen; a pop-out fell back to default placement.

Found and fixed while verifying the pop-out theme criterion in VRS-327 — see
`docs/tickets/logs/vrs-327-log.md` (defect item 9). The three handlers now omit `_event`,
and both payloads are validated at the main-process boundary (`normalizePopoutsMeta` for
bounds, an allowlist for the theme string) with regression tests in
`tests/unit/workspacePopoutHandlers.test.ts`. These were the only three handlers in
`src/main` using that signature.
