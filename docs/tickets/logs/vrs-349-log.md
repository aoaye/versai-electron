# VRS-349 — Enable Windows DirectML GPU acceleration for Sherpa ONNX models

## Design Review

**Reviewed against:** `main` (`e86f01fc`)  
**Verdict:** **READY TO IMPLEMENT (with staged scope split)**

### 1. Blast Radius & Codebase Drift

#### On-Disk Binary Verification

- `node_modules/sherpa-onnx-win-x64` (`2.0.2`): contains CPU-only `onnxruntime.dll`, `onnxruntime_providers_shared.dll`, `sherpa-onnx-c-api.dll`, `sherpa-onnx-cxx-api.dll`, `sherpa-onnx.node`. **No `DirectML.dll` present.**
- `node_modules/onnxruntime-node` (`1.21.0`) `bin/napi-v3/win32/x64/`: already ships `DirectML.dll` (18.5 MB). Per `inferenceProvider.ts:7`, Sherpa and Transformers.js own separate ONNX Runtimes and must never infer provider availability from one another.

#### Files to Add / Modify

- `scripts/stage-win-directml.mjs` (new): mirrors `scripts/stage-linux-cuda.mjs` with `win32`/`x64` guard, version check, `VERSAI_DIRECTML_ARCHIVE_DIR` offline cache support, SHA-256 verification before extraction, and `.versai-directml.json` marker; **fail-closed** until official upstream DirectML archive URL + SHA-256 are pinned.
- `package.json`: add `inference:stage-win-directml` and `build:win:dml` alongside `build:linux:cuda`. Keep `build:win` as CPU-only.
- `electron-builder.yml`: no change needed (`asarUnpack` already includes `node_modules/sherpa-onnx-*/**/*` at line 28).
- `src/shared/types.ts`: add `InferenceDevicePreference = 'auto' | 'cpu'`, `normalizeInferenceDevicePreference(value)`, and `AppSettings.inferenceDevicePreference?: InferenceDevicePreference`.
- `src/main/ml/inferenceProvider.ts`: add `INFERENCE_DEVICE_PREFERENCE_ENV`, `setInferenceDevicePreference`, `getInferenceDevicePreference`, `isSherpaDirectMlStaged()` (checks `DirectML.dll` in `sherpa-onnx-win-x64`, normalizing `app.asar` → `app.asar.unpacked`), update `preferredProvider` (`win32` + `sherpa` pre-flight check, `cpu` override for both runtimes, `transformers` still returns `'dml'` in `'auto'`).
- `src/main/store.ts` & `src/main/ipc/handlers/settings.ts`: default `'auto'`, normalize on read/write, hydrate on startup, and sync `setInferenceDevicePreference(...)` on `settings:update` (updating `process.env.VERSAI_INFERENCE_DEVICE_PREFERENCE` so forked utility processes inherit it).
- `src/renderer/src/stores/settingsStore.ts`: add `inferenceDevicePreference: InferenceDevicePreference` (default `'auto'`).
- `src/renderer/src/components/settings/sections/AudioSection.tsx` & `settingsSearch.ts`: register `id: 'inference-device-preference'` under `section: 'ai'` and `ADVANCED_ROW_IDS`.
- `tests/unit/transcription/inferenceProvider.test.ts`: expand unit coverage for `win32` staged vs unstaged DirectML, `cpu` override for both runtimes, `transformers` independence, `linux`/`darwin` regressions, and init-time fallback diagnostics.

#### Codebase Drift Noted

- `preferredProvider` spans lines 8–21, `createSherpaModel` spans 30–79 (`requested` assignment at line 35).
- `scripts/smoke-packaged-inference.mjs:10–16` defaults to Linux `dist/linux-unpacked/versai-electron`; Windows smoke runs need an explicit binary path argument.

### 2. Duplication Check

- Mirror `scripts/stage-linux-cuda.mjs` cleanly without refactoring the already-verified Linux script.
- Reuse existing `maybeApply*` pattern in `src/main/ipc/handlers/settings.ts` and existing `AudioSection` / `settingsSearch` (`section: 'ai'`, `ADVANCED_ROW_IDS`) plumbing.

### 3. Interface Proposal

- `InferenceDevicePreference = 'auto' | 'cpu'` + `normalizeInferenceDevicePreference(raw: unknown)`.
- `INFERENCE_DEVICE_PREFERENCE_ENV = 'VERSAI_INFERENCE_DEVICE_PREFERENCE'` + `setInferenceDevicePreference` / `getInferenceDevicePreference` / `isSherpaDirectMlStaged()`.
- `scripts/stage-win-directml.mjs` (fail-closed until upstream `sherpa-onnx@2.0.2` DirectML Windows x64 archive URL + SHA-256 are verified).

### 4. Edge Cases & Failure Modes

- Unstaged CPU-only dev checkout returns `'cpu'` with zero fallback warning spam.
- `transformers` (`onnxruntime-node`) stays on `'dml'` on `win32` even when Sherpa lacks `DirectML.dll` (unless preference is `'cpu'`).
- `utilityProcess.fork` children inherit `VERSAI_INFERENCE_DEVICE_PREFERENCE` from `process.env`.
- DirectML init/runtime errors still fall back to `'cpu'` cleanly and record reason in `inferenceDiagnostics`.
- Linux/macOS paths strictly unaffected.

### 5. Scope Split (In-Repo vs External)

- **In-repo (implement now):** `inferenceProvider.ts` pre-flight check + preference setter/env propagation, `types.ts` + `store.ts` + `settings.ts` + `settingsStore.ts` + `settingsSearch.ts` + `AudioSection.tsx`, fail-closed `scripts/stage-win-directml.mjs` + `package.json` scripts, and comprehensive unit tests.
- **External / deferred until verified:** pinning the real upstream DirectML `sherpa-onnx-win-x64@2.0.2` archive URL + SHA-256 checksum, and packaged Windows GPU hardware validation (iGPU + dGPU + CPU-only parity and frame-time measurements, closing `VRS-340`).

## Implementation Review Log (3-Pass Cap Reached)

### Pass 1

- **Reviewer 1 (7-dimension):** `CHANGES_REQUIRED` (`UX: PASS`, `Correctness: CHANGES_REQUIRED`, `Edge cases: CHANGES_REQUIRED`, `Performance: PASS`, `Testing: PASS`, `Architecture: PASS`, `Consistency: CHANGES_REQUIRED`)
- **Reviewer 2 (defect-first & security):** `CHANGES_REQUIRED`
- **Findings fixed after Pass 1:**
  - `scripts/stage-win-directml.mjs`: imported `mkdir` and `access` from `node:fs/promises`; called `await mkdir(extracted)` before `tar`; dropped GNU-only `--wildcards` flag for Windows `bsdtar` compatibility; added `new URL()` HTTPS-only check, redirect HTTPS check, and `basename(parsedUrl.pathname)` sanitization; preflight-checked all `release.files` before copying any DLL into `node_modules/sherpa-onnx-win-x64`.
  - `src/shared/types.ts`: moved `InferenceDevicePreference` and `normalizeInferenceDevicePreference` into `src/shared/types.ts` and reused them across `inferenceProvider.ts` (re-exported), `store.ts`, and `settingsStore.ts`.
  - `src/main/ipc/handlers/settings.ts`: handled `clearKeys?.includes('inferenceDevicePreference')` in `maybeApplyInferenceDevicePreference`.

### Pass 2

- **Reviewer 1 (7-dimension):** `CHANGES_REQUIRED` (`UX: PASS`, `Correctness: PASS`, `Edge cases: CHANGES_REQUIRED`, `Performance: PASS`, `Testing: CHANGES_REQUIRED`, `Architecture: PASS`, `Consistency: PASS`)
  - Flagged that `tests/unit/transcription/inferenceProvider.test.ts` did not mock `sherpa-onnx-win-x64/package.json`, which is absent on Linux/macOS CI runners.
- **Reviewer 2 (defect-first & security):** `PASS` (no blocking defects or security issues).
- **Attempted fix after Pass 2:** Added `jest.mock('sherpa-onnx-win-x64/package.json', ..., { virtual: true })` and an `isSherpaDirectMlStaged()` test in `tests/unit/transcription/inferenceProvider.test.ts` (first tried spying on `node:module`'s `_resolveFilename`, which threw `TypeError: Cannot redefine property: _resolveFilename` on the ESM namespace object).

### Pass 3 (Final Allowed Pass)

- **Reviewer 1 (7-dimension):** `CHANGES_REQUIRED` (`UX: PASS`, `Correctness: PASS`, `Edge cases: PASS`, `Performance: PASS`, `Testing: CHANGES_REQUIRED`, `Architecture: PASS`, `Consistency: PASS`)
- **Remaining blocker:** Verified in `node_modules/jest-runtime/build/index.js:4014-4022` that `RequireBuilder.prototype.resolve` calls `this.resolution.resolveCjs(...)` and falls back only to manual mocks on disk (`getCjsMockModule`), NOT `jest.mock(..., factory, { virtual: true })`. As a result, `tests/unit/transcription/inferenceProvider.test.ts` passes locally on Windows only because `node_modules/sherpa-onnx-win-x64/package.json` exists on disk, and lines 74 & 85 will fail on Linux/macOS CI.
- **Cycle broken per `.agents/rules/agentic-review.md` §3.** Awaiting user decision before starting a 4th fix/review pass.

### Pass 4 (User-Approved — Option 1)

- **Fix applied:** Added `export type PackageResolver = (id: string) => string` and optional `resolvePkg: PackageResolver = defaultPackageResolver` parameter to `resolveSherpaWinDir`, `isSherpaDirectMlStaged`, and `preferredProvider` in `src/main/ml/inferenceProvider.ts`. Removed the ineffective virtual mock in `tests/unit/transcription/inferenceProvider.test.ts` and injected `fakeWinSherpaResolver` / `missingPackageResolver` directly.
- **Reviewer (7-dimension):** **`PASS`** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`). Confirmed genuinely OS-independent for Linux/macOS CI with zero regressions.

## Completion Summary (In-Repo Scope)

- Implemented pre-flight `DirectML.dll` detection for `sherpa-onnx-win-x64` (`isSherpaDirectMlStaged`) with `app.asar` → `app.asar.unpacked` normalization and clean CPU fallback when unstaged.
- Added shared `InferenceDevicePreference = 'auto' | 'cpu'` and `normalizeInferenceDevicePreference` in `src/shared/types.ts`, persisted in `src/main/store.ts`, hydrated/propagated via `process.env.VERSAI_INFERENCE_DEVICE_PREFERENCE` in `src/main/ipc/handlers/settings.ts` (including `clearKeys` handling), and exposed under Advanced AI settings in `AudioSection.tsx` + `settingsSearch.ts`.
- Added fail-closed `scripts/stage-win-directml.mjs` and `package.json` scripts (`inference:stage-win-directml`, `build:win:dml`) while leaving `build:win` CPU-only.
- Added comprehensive cross-platform unit tests in `tests/unit/transcription/inferenceProvider.test.ts` (10 tests) and UI test in `tests/unit/components/AudioSection.test.tsx` (24 tests).
- **Deferred (external):** Pinning the verified upstream DirectML `sherpa-onnx-win-x64@2.0.2` archive URL + SHA-256 and physical Windows iGPU/dGPU/CPU-only packaged validation (closing `VRS-340`).
- **Pre-existing unrelated note:** `typecheck:web` reports `TS2307: Cannot find module 'qrcode.react'` in untouched `src/renderer/src/components/settings/sections/LocalControlSection.tsx(1,27)`.
