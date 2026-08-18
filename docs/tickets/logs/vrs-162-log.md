# VRS-162 — Rebuild better-sqlite3 for Electron before the app starts

**Ticket:** VRS-162
**Epic:** 5 — Database + Local Data
**Status:** In progress
**Opened:** 2026-08-18

## Design Review

**Date:** 2026-08-18
**Tree:** `vrs-162` from `main` at `e138a67` (post VRS-102)
**Verdict:** **Proceed** — single concern, small blast radius, runtime evidence of root cause.

### Blast radius

- `scripts/ensure-better-sqlite3-for-electron.mjs` (new) — Electron constructor probe + `@electron/rebuild -f -o better-sqlite3`
- `scripts/ensure-better-sqlite3-for-node.mjs` — same constructor probe so Jest does not false-skip
- `package.json` — `predev`, `prestart`
- `src/db/db.ts` — export `isDatabaseInitialized()`
- `src/main/index.ts` — dialog on init failure; start workers only if DB is ready
- `src/main/canonicalBackfillDriver.ts` — skip when DB is not initialized (covers `scheduleCanonicalBackfill` after bible install)
- `src/main/verseTextDerivationDriver.ts` — same
- Tests: `tests/unit/canonicalBackfillDriver.test.ts`, `tests/unit/verseTextDerivationDriver.test.ts`

Callers of `getDb()` / bible IPC are unchanged. They keep failing with the wrapped IPC error if init still fails; the dialog is the operator-visible signal.

### Duplication check

`scripts/ensure-better-sqlite3-for-node.mjs` already rebuilds for Jest. This ticket adds the Electron inverse, not a second copy of init or backfill logic. `isDatabaseInitialized()` is the existing `dbInstance !== null` check, named so drivers do not catch `getDb()`'s generic throw.

### Interface proposal

- `isDatabaseInitialized(): boolean` on `src/db/db.ts`
- No new IPC channels, tables, or hooks

### Edge cases

- Probe must call `new Database(':memory:')` in a **child process**. `require('better-sqlite3')` does not `dlopen` the `.node` (lazy in `lib/database.js`), and a failed in-process `dlopen` caches the broken binding so a later rebuild in the same process still fails.
- ABI already matches Electron: probe succeeds, no rebuild
- ABI matches Node (post-`npm test`): probe fails, `@electron/rebuild` with `force: true`, probe again; `predev` exits 1 if still broken
- Init fails for a non-ABI reason (locked file, missing migrations): dialog with the raw message; workers skip; app window still opens
- `scheduleCanonicalBackfill` after a failed init: same skip
- Packaged app: `postinstall` / electron-builder already rebuilds; `prestart` is for unpackaged `electron-vite preview`

### Test plan

- Unit: both `start*` functions must not call `getInstalledBibles` when `isDatabaseInitialized()` is false; they must call it when true (empty translation list)
- Quality gates: typecheck, lint, test
- Runtime: not automated here; acceptance criterion is `npm test` then `npm run dev` leaves ABI 140

### Size / split

Fits one ticket. Do not dual-ship native binaries in this change.

## Implementation Review

**Date:** 2026-08-18
**Iteration:** 1
**Reviewers:** Bugbot (no findings); independent generalPurpose agent (7 dimensions)

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

**Overall: PASS**

Quality gates (reviewer-executed): `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 94 suites / 509 passed.

Live ABI sequence: after `npm test` the Electron constructor probe failed with `NODE_MODULE_VERSION 127` vs required `140`; `ensure-better-sqlite3-for-electron.mjs` rebuilt; a second run skipped. VRS-102 status files were excluded from this branch as out of scope. Electron probe `cwd` set to the repo root to match the Node pretest script.
