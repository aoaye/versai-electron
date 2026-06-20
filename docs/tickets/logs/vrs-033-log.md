# VRS-033 — Optimize Render Performance

**Completed:** 2026-06-20  
**Branch:** `vrs-033`

---

## Summary of Changes

### 1. Performance-Mode Settings Configuration

- Added a `performanceMode` preference to the `AppSettings` interface (`src/shared/types.ts`).
- Supported options: `'quality'`, `'balanced'` (default), and `'low-power'`.
- Synced the selected performance mode with `settingsStore` load and save processes (`src/renderer/src/stores/settingsStore.ts`).
- Configured default settings in the Electron store (`src/main/store.ts`) to initialize new setups with `'balanced'` performance.

### 2. Resolution Scaling by Display Context

- Extended `NeatGradientBg.tsx` with a `type` prop (`'preview' | 'live'`).
- Dynamically scale down WebGL canvas resolution based on display context and performance mode:
  - **Quality**: Live = `0.8` resolution scale, Preview = `0.5` scale.
  - **Balanced**: Live = `0.5` resolution scale, Preview = `0.3` scale.
  - **Low Power**: Live = `0.3` resolution scale, Preview = `0.2` scale.
- This significantly reduces GPU fill rate, vertex/pixel shader loads, and memory bandwidth, especially on modest hardware where full resolution is unnecessary for small workspace previews.

### 3. Window-State Aware Rendering (Auto-Pause on Blur)

- Registered global listeners for window `blur` and `focus` events inside `NeatGradientBg.tsx`.
- When the window loses focus (app is blurred or minimized), we set `_isVisible = false` on both NeatGradient WebGL instances (casting via `any` to bypass the private property modifier). This completely stops their internal requestAnimationFrame loop, dropping GPU usage to 0% when the operator is not using the app.
- When the window regains focus, we restore the animation loop cleanly by setting `_isVisible = true` and invoking the internal `_visibilityHandler()`.

### 4. Static Background Smart Pausing

- Implemented pausing for static motion backgrounds (`speed: 0` in config):
  - On mount or config change, we let the WebGL shader compile and draw the initial frames (200ms buffer).
  - We then pause the requestAnimationFrame loop by setting `_isVisible = false` while maintaining the canvas's visual buffer.
  - On window resize events, we wake the loop back up temporarily for 200ms to redraw the canvas to matching dimensions, and then re-pause.
- This completely eliminates CPU/GPU consumption for static backgrounds during presentation.

### 5. Settings Panel Integration

- Integrated a new "Render Performance Mode" segmented toggle button group in the Application Settings modal dialog in `App.tsx`.
- Users can switch between Quality, Balanced, and Low Power modes seamlessly. Changes take effect immediately.

---

## Issues Encountered & Resolutions

- **TypeScript compiler error on private property `_isVisible`:**
  - `NeatGradient`'s declaration file (`NeatGradient.d.ts`) marks `_isVisible` as private, causing compile-time errors when accessing it from `NeatGradientBg.tsx`.
  - _Resolution:_ Cast the property access via `any` (e.g. `(gradientRef.current as any)._isVisible = false`), bypassing the access restriction safely at compile time.
- **Jest test match directory constraint:**
  - Jest was configured to search only in `tests/unit/**/*.test.ts`, causing store tests in `tests/stores/` to be ignored.
  - _Resolution:_ Moved `outputStore.test.ts` to `tests/unit/stores/outputStore.test.ts` and corrected the relative import paths so the tests are successfully discovered and executed during `npm run test:unit`.

---

## Verification Results

- **TypeScript Compiler Check:** Success with no warnings or errors (`npm run typecheck`).
- **Unit Tests:** All 32 tests passed (`npm run test:unit`).
- **Production Build:** Compiled and bundled successfully (`npm run build`).
