# VRS-030 — Implement Scene Renderer MVP

## Summary of Changes

Implemented the scene rendering foundation to render text, animated WebGL motion backgrounds (using `@firecms/neat`), countdown timer overlays, and blackout/logo-only overrides on the Preview and Live screens. Integrated theme preview vs live segregation and custom timer presets.

### 1. WebGL Gradient Rendering

- Created a reusable `NeatGradientBg.tsx` canvas component that instantiates and renders smooth, animated `@firecms/neat` WebGL gradients.
- Added canvas context cleanup (`.destroy()`) on unmount to prevent WebGL resource leaks.

### 2. Separated Theme Backgrounds

- Replaced the single `activeBackgroundMedia` state in `mediaStore.ts` with independent `previewBackgroundMedia` and `liveBackgroundMedia` states.
- Configured the **Preview Display** to use `previewBackgroundMedia` and the **Live Display** to use `liveBackgroundMedia`.
- Configured the media browser selection callback to set the preview background and show a toast: `Selected background media: ${name} (Preview only)`.
- Modified presentation store's `goLive()` method, `handleDoubleClickSlide`, and `handleDoubleClickItem` to copy the previewed background media to the live screen state.

### 3. Custom Countdown Timer & Presets

- Extended `presentationStore.ts` with `timerPresets`, `addTimerPreset`, and `removeTimerPreset` actions, utilizing `localStorage` persistence.
- Added a **Custom Duration** input widget to the header Timer dropdown allowing numeric input for minutes and seconds:
  - **Start**: Runs the custom timer immediately as a one-time (session-based) event.
  - **Save**: Saves the custom duration as a persistent preset button in the dropdown.
- Rendered quick presets dynamically with a delete icon for custom presets.

---

## Technical Considerations & Issue Resolutions

- **TypeScript compilation error (TS2345):**
  - The initial `config` prop type definition on the `NeatGradientBg` component failed to typecheck because the required properties for `NeatGradient`'s constructor configuration were missing.
    _Resolution:_ Typed `config` using `Omit<ConstructorParameters<typeof NeatGradient>[0], 'ref'>`.
  - The validation toasts in the custom timer handlers initially used `'error'` which was not assignable to `ToastType`.
    _Resolution:_ Replaced `'error'` with `'danger'` (the correct parameter type).

---

## Verification Results

- **TypeScript Compiler Check:** Success with no warnings or errors.
- **Linter Check:** Passed linting checks (0 errors).
- **Unit Tests:** All 18 tests passed.
- **Production Build:** Successfully compiled and built with Electron-Vite.
