# UI-23 Log — Polish Appearance & Outputs Settings, Output Aspect Ratio & Move Stage Messages to Live Workspace

## Design Review

Reviewed by subagent `ab4f0b78` (2026-12-02) before implementation.

### Blast Radius
- **New modules / components:**
  - `src/shared/outputAspectRatio.ts` — Shared presets (`16:9`, `16:10`, `4:3`), parser/validator (`MIN_OUTPUT_ASPECT_RATIO = 0.25`, `MAX_OUTPUT_ASPECT_RATIO = 6`, components `1..10000`), normalizer (`'16:9'` fallback), and CSS `aspectRatio` formatter.
  - `src/renderer/src/components/workspace/StageMessagePopover.tsx` — Live Stage Operator Messages popover mounted in `WorkspaceHeader.tsx` alongside `CountdownTimerPopover`.
- **Modified modules:**
  - `src/shared/types.ts` — Add `outputAspectRatio?: string` to `AppSettings`.
  - `src/main/store.ts` — Default `outputAspectRatio: '16:9'`; normalize in `getAppSettings`, `updateAppSettings`, and `restoreAppSettings`.
  - `src/renderer/src/stores/settingsStore.ts` — Add `outputAspectRatio: string`, normalize on `loadSettings()` and `updateSettings()`.
  - `src/renderer/src/components/workspace/outputMonitorLayout.ts` — Parameterize `aspectRatio?: number` (default `16 / 9`) and bound portrait/ultrawide monitor heights against `maxH`.
  - `src/renderer/src/components/workspace/OutputPreview.tsx` — Apply configured `outputAspectRatio` to Preview & Live monitors (layout helper + inline `style={{ aspectRatio }}` fallback at `0x0`).
  - `src/renderer/src/components/workspace/MediaPreview.tsx` — Apply configured `outputAspectRatio` with portrait/landscape containment.
  - `src/renderer/src/components/settings/sections/AppearanceSection.tsx` — Match `WorkspaceHeader` `Moon / Sun / Monitor` icon Theme toggle, trim redundant descriptions, apply configured `outputAspectRatio` to `church-logo-preview`, and relocate `Default Presentation Font` out to `OutputsSection.tsx`.
  - `src/renderer/src/components/settings/sections/OutputsSection.tsx` — Add `Output Aspect Ratio` row (`16:9`, `16:10`, `4:3`, `Custom`), add relocated `Default Presentation Font` with `(i)` `InfoTooltip`, align Display Routing cards with `OutputManager` drawer styling while preserving combobox `aria-label`s, tighten Stage Routes/Profiles using `SettingsFieldLabel` + `(i)` tooltips, and remove `stage-messages`.
  - `src/renderer/src/components/settings/settingsSearch.ts` — Move `default-presentation-font` to `'outputs'`, add `output-aspect-ratio` under `'outputs'`, and remove `stage-messages`.
  - `src/renderer/src/components/workspace/WorkspaceHeader.tsx` — Mount `<StageMessagePopover />` alongside `<CountdownTimerPopover />` in `viewControls`.
- **Impacted existing tests:**
  - `tests/unit/settingsSearch.test.ts` (`'presentation font'` → `'outputs'`)
  - `tests/unit/components/OutputPreview.test.tsx` (CSS `aspectRatio` style assertion at `0x0` instead of `'aspect-video'` class)
  - `tests/unit/components/OutputsAndGeneralSection.test.tsx` (preserve Display Routing combobox `aria-label`s, test new Outputs rows & absence of `stage-messages`)
  - Plus new/updated tests in `outputAspectRatio.test.ts`, `outputMonitorLayout.test.ts`, `AppearanceSection.test.tsx`, `StageMessagePopover.test.tsx`, `MediaPreview.contentType.test.tsx`, `workspaceHeader.test.tsx`.

### Duplication & Primitive Reuse
- Reuse `Popover`, `InfoTooltip`, `Select*`, `SegmentedControl`, `Button`, `Input`, `Textarea`, `Switch`, `Badge`, `SettingsFieldLabel` from `src/renderer/src/components/ui` and `SettingsSectionChrome.tsx`.
- Single shared `src/shared/outputAspectRatio.ts` shared across main store, renderer store, Settings, `OutputPreview`, `outputMonitorLayout`, and `MediaPreview`.
- Mirror `WorkspaceHeader` `Moon / Sun / Monitor` icon toggle grammar in `AppearanceSection`.

### Edge Cases & Decisions
- Custom ratios validate finite `W`, `H` in `[1, 10000]` and `0.25 <= W/H <= 6` (rejecting `0:0`, `999:1`, negatives, non-numeric, empty); corrupted disk values normalize to `'16:9'`.
- Portrait (`9:16`) and ultrawide (`32:9`) ratios use height+width bounding in `outputMonitorLayout.ts`, `MediaPreview.tsx`, and `AppearanceSection.tsx` (`church-logo-preview`) so images/monitors never overflow.
- `StageMessagePopover` checks profile selection, disables blank posts, guards `window.api?.stageRuntime?.applyMessage` availability and return `{ success }`, and clears safely.

## Implementation Review — Iteration 1

Reviewed by two independent subagents (`54773ae9` and `00af0d81`, 2026-12-02) against the `main...HEAD` diff.

- **Verdict:** **CHANGES_REQUIRED** (both reviewers)
- **Key findings addressed for Iteration 2:**
  1. **True proportional framing (`54773ae9`, `00af0d81`):** Replaced CSS `width: '100%'` + `max-h` clamping (which distorted non-ultrawide landscape ratios in `AppearanceSection`, `MediaPreview`, and `OutputPreview` fallback, and over-expanded portrait `1:4` or explicit `1:1` in `outputMonitorLayout.ts`) with shared `fitAspectBox()` explicit pixel sizing in `src/shared/outputAspectRatio.ts` plus `ResizeObserver` slot measurement in `MediaPreview.tsx`.
  2. **Parsing idempotency (`54773ae9`):** Rounded `width`/`height` to two decimal places before checking component/ratio bounds in `parseOutputAspectRatio` and simplified `formatAspectComponent`.
  3. **Custom ratio sync & keyboard ergonomics (`54773ae9`, `00af0d81`):** Replaced imperative state sync with `aspectDraft` state scoped by `resolvedRatio.canonical` (matching `ndiNameDraft` in the same file, keeping external store updates in sync without `useEffect`), preset snap-back when submitting a preset like `16:9` via Custom, `Enter` submit, accurate `>= 1` validation copy, and `SelectTrigger size="sm"` in `OutputsSection.tsx`.
  4. **Theme toggle deduplication (`54773ae9`, `00af0d81`):** Extracted `THEME_CONTROL_ITEMS` to `src/renderer/src/components/ui/themeControlItems.tsx` (re-exported via `components/ui/index.ts`) and shared it across `WorkspaceHeader.tsx` and `AppearanceSection.tsx`.
  5. **Stale profile guard (`00af0d81`):** Filtered `StageMessagePopover` custom target IDs against active `stageProfiles.profiles` before posting.
  6. **Test coverage (`54773ae9`, `00af0d81`):** Expanded tests for rounding idempotency/`fitAspectBox`, proportional pixel sizing across `AppearanceSection`, `MediaPreview`, `OutputPreview` `0x0` fallback, `outputMonitorLayout`, `OutputsSection` Custom+sync, and `StageMessagePopover` profile targeting / `Ctrl/Cmd+Enter` / rejection / active replace / stale target IDs.

## Implementation Review — Iteration 2

Reviewed by two independent subagents (`d1cf0875` and `1148595a`, 2026-12-02) against the `ui-23` diff and uncommitted changes on `origin/main` (`e0208f2`).

- **Verdict:** **PASS** (both reviewers, across all seven dimensions: UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Quality gate verification:**
  - `npm run typecheck` (`tsconfig.node.json` & `tsconfig.web.json`): **PASS** (0 errors).
  - `npx eslint` on changed/new `.ts`/`.tsx` files: **PASS** (0 errors, 0 warnings).
  - `npm run lint`: **PASS** (0 errors; 1 pre-existing warning in untouched `src/renderer/src/App.tsx:997`).
  - Targeted UI-23 Jest suites: **11/11 suites, 88/88 tests passed** (`outputAspectRatio.test.ts`, `store.test.ts`, `settingsStore.displayTemplates.test.ts`, `settingsSearch.test.ts`, `outputMonitorLayout.test.ts`, `MediaPreview.contentType.test.tsx`, `StageMessagePopover.test.tsx`, `AppearanceSection.test.tsx`, `OutputPreview.test.tsx`, `workspaceHeader.test.tsx`, `OutputsAndGeneralSection.test.tsx`).
  - Reviewer 1 (`d1cf0875`) additionally verified 13/13 targeted suites (93/93), 12/12 output/stage integration suites (61/61), and 3/3 `settingsStore` suites (10/10); Reviewer 2 (`1148595a`) additionally verified 10/10 targeted suites (86/86), 7/7 related suites (31/31), and exhaustive 2-decimal idempotency across `[1, 10000]`.
- **Non-blocking observations noted by reviewers:**
  - `OutputsSection.tsx` validation message omits the `10000` upper component bound (signaled via `<input max={10000}>`).
  - `settingsStore` normalization on malformed `outputAspectRatio` is covered via `outputAspectRatio.test.ts`, `store.test.ts`, and `OutputsAndGeneralSection.test.tsx` without a standalone `settingsStore` unit case.

## Completion Summary

- **Shared aspect ratio & proportional fitting (`src/shared/outputAspectRatio.ts`, `src/shared/types.ts`):** Added `OUTPUT_ASPECT_RATIO_PRESETS` (`16:9`, `16:10`, `4:3`), 2-decimal rounding-before-bounds `parseOutputAspectRatio`, `normalizeOutputAspectRatio`, `resolveOutputAspectRatio`, and pixel-accurate `fitAspectBox`, plus `AppSettings.outputAspectRatio`.
- **Persistence & store normalization (`src/main/store.ts`, `src/renderer/src/stores/settingsStore.ts`):** Defaulted `outputAspectRatio` to `'16:9'` and normalized persisted/updated/restored values cleanly (preserving exact mocks when undefined in `store.ts`).
- **Proportional previews (`outputMonitorLayout.ts`, `OutputPreview.tsx`, `MediaPreview.tsx`, `AppearanceSection.tsx`):** Wired `outputAspectRatio` and `fitAspectBox` across Preview/Live monitors (including `0x0` fallback), `MediaPreview` (`ResizeObserver`-measured slot), and `AppearanceSection` (`church-logo-preview`).
- **Settings & shared UI controls (`themeControlItems.tsx`, `ui/index.ts`, `AppearanceSection.tsx`, `OutputsSection.tsx`, `WorkspaceHeader.tsx`, `settingsSearch.ts`):** Extracted `THEME_CONTROL_ITEMS`, trimmed `AppearanceSection`, moved `Default Presentation Font` to `OutputsSection` with `(i)` tooltip, added `Output Aspect Ratio` preset + Custom `W:H` (`aspectDraft` store sync, `Enter` submit, preset snap-back), aligned Display Routing cards and `SelectTrigger size="sm"`, and tightened Stage/NDI rows with `SettingsFieldLabel`.
- **Live Stage Operator Messages (`StageMessagePopover.tsx`, `WorkspaceHeader.tsx`):** Moved stage messaging out of Settings into a workspace `View` toolbar popover alongside `CountdownTimerPopover`, supporting live active indicator/banner, per-profile targeting with active-profile validation, `Ctrl/Cmd+Enter` submit, and clear/error handling.
