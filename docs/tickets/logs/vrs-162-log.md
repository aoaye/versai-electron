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

## Design Review (iteration 2)

**Date:** 2026-08-18
**Tree:** `vrs-162` (PR #42) after user asked for a durable ABI workaround
**Verdict:** **Proceed** — replace the overwrite dance with two copies + `nativeBinding`.

### Blast radius

- `src/db/sqliteNativeBinding.ts` (new) — runtime file name, repo-root lookup, `sqliteDatabaseOptions()`
- `src/db/db.ts` — `initDatabase` passes `nativeBinding` unless packaged
- `tests/unit/db/testDatabase.ts` — same for Jest
- `scripts/ensure-sqlite-native-bindings.mjs` (new) — probe/copy Node and Electron copies independently
- Delete `scripts/ensure-better-sqlite3-for-{node,electron}.mjs`
- `package.json` pretest/predev/prestart all call the new script
- `native/better-sqlite3/` gitignored `*.node`
- Tests: `sqliteNativeBinding.test.ts`, rewrite `ensureSqliteElectron.test.ts`

Unchanged: driver skip guards, init dialog, FFmpeg (executables, not addons).

### Duplication check

One helper for every `new Database()` in production and tests. One ensure script instead of two overwrite scripts.

### Edge cases

- Packaged: no `nativeBinding`; electron-builder already rebuilt `node_modules`
- Missing copy: throw with path; dialog hint covers "native binding missing"
- Probe still uses a child process + `new Database(':memory:', { nativeBinding })`
- Rebuild Node must not delete `electron.node`; rebuild Electron must not delete `node.node`
- FFmpeg stays out of this mechanism

### Test plan

- Unit: filename/runtime/packaged/missing/present path behaviour
- Ensure script source asserts both filenames and `nativeBinding`
- Driver skip tests from iteration 1 stay
- Runtime: `npm test` then Electron constructor with `electron.node` succeeds without rebuilding if the copy exists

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

## Implementation Review (iteration 2)

**Date:** 2026-08-18
**Reviewers:** Bugbot (1 finding, fixed); independent generalPurpose agent (7 dimensions PASS)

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

Quality gates: typecheck 0 errors; lint 0 warnings; `npm test` 95 suites / 514 passed. After tests, `electron.node` still loaded under Electron and `ensure-sqlite-native-bindings.mjs` skipped (no rebuild).

Bugbot: `npm run test:unit` did not run the ensure script. Added `pretest:unit` and `pretest:e2e` so every test entry point builds the dual copies.

## Completion summary

VRS-162 shipped as PR #43 (`619f38e` on main). Unpackaged Electron and Jest no longer share one `better-sqlite3` addon: `native/better-sqlite3/electron.node` and `node.node` are selected through `sqliteDatabaseOptions()`, while packaged apps keep electron-builder's rebuilt `node_modules` binding. `predev`/`pretest` (and `pretest:unit`/`pretest:e2e`) rebuild only the missing ABI after a child-process constructor probe, so `npm test` no longer poisons `npm run dev`. `initDatabase` failure now shows an error dialog, and canonical backfill / verse-text derivation skip when the database is not initialized. FFmpeg was confirmed out of scope (executables, not Node addons). The stale `vrs-162-native-bindings` branch was deleted after merge.
