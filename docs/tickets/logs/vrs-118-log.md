# VRS-118 — Introduce a full display template model

**Ticket:** VRS-118
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In review
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** Proceed. Dependencies VRS-097 / VRS-152 Complete. Reuse VRS-152 `TextStyle`/`BoxStyle` and `DEFAULT_REFERENCE_*`. Place model under `src/shared/displayTemplates/`; re-export into `types.ts`. Do not expand into VRS-159 aspect variants.

### Blast radius

| Area         | Paths                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| New modules  | `displayTemplates/{types,builtins,compatibility,normalize,resolve,geometry}.ts` + barrel               |
| Settings     | `AppSettings.displayTemplates` / `displayTemplateAssignments`; `settingsStore` migration               |
| Payloads     | `Audience`/`Stage`/`Stream` gain `template`; builders in `outputPayloads.ts`                           |
| Compositor   | `SlideStageContent`, `ScriptureSlideBody`, `getSlideStageContentProps`, Live/Stage/Stream/MediaPreview |
| Settings UI  | Retire layout writes in OutputConfigModal / ScriptureStyleDialog enough for grep AC                    |
| Do not touch | ServiceTemplate; NativeSlideLayout; split behaviour; auto-fit; aspect variants                         |

### Duplication check

Reuse TextStyle/BoxStyle by import. Replace scripture fullscreen/lower-third branches with region compositor. Supersede `OutputProfile.layout` / `scriptureLayout` via migration. Do not fork native deck layouts.

### Interface proposal

- `DisplayTemplate`, `DisplayTemplateRegion`, `DisplayTemplateAssignments`, `DisplayTemplateSplitRules`, `TemplateEdges`
- `normaliseDisplayTemplates` / `migrateLegacyDisplaySettings` / `resolveDisplayTemplate`
- Built-in ids: scripture-fullscreen, scripture-lower-third, presentation-fullscreen, lower-third, stage-confidence
- `auto-fit` declared but renders as fixed until VRS-120; `splitRules` persist-only

### Edge cases

Raw stored `margins` migration; conflict scripture vs profile layout; payload always carries template; LiveRenderer bg from template; hidden regions emit nothing; unsupported formatVersion typed failure; element slides keep authored geometry.

### Test plan

Unit: construct/round-trip, builtins, migrate, resolve parity, payloads, formatVersion. Component: padding geometry, scale invariance, roles without `\n\n`, hidden regions. Settings round-trip. Gates.

### Sequencing

1. Shared displayTemplates modules + builtins.
2. Settings + migration.
3. resolve + payload `template`.
4. SlideStageContent region compositor.
5. Strip legacy fields + UI writes; tests + grep.

---

## Implementation Notes

**Status moved to In review** after gates passed (typecheck / lint 0 warnings / 1220 tests).

### What shipped

- New `src/shared/displayTemplates/` model: types, five frozen built-ins, compatibility, normalize, migrate, resolve, geometry, `cloneJson` (Jest-safe deep clone).
- Re-exports via `src/shared/displayTemplates.ts` and a types.ts section banner.
- `AppSettings.displayTemplates` / `displayTemplateAssignments`; removed `scriptureFont` / `scriptureLayout` / `scriptureBackground*` and `OutputProfile.layout`.
- `migrateLegacyDisplaySettings` maps legacy scripture layout (+ optional font/bg overlay), profile layout, and untyped stored `margins` into templates/assignments; called from `settingsStore.loadSettings`.
- All three payloads carry resolved `template`; builders use `resolveDisplayTemplate`.
- `SlideStageContent` compositors regions from the template (padding → content box %, preferredSizePt → cqw against `referenceWidth`). Element slides keep authored coordinates. `auto-fit` renders as fixed.
- LiveRenderer scripture background reads `template.background`. ScriptureStyleDialog / OutputConfigModal no longer write retired keys.

### splitRules (explicit)

`DisplayTemplateSplitRules` is declared on every template and survives normalise/persist. **No production code reads or applies `splitRules`** — honouring is VRS-124.

### Deviations

- Authored slide `layout` modes (`image-only`, splits) still use a legacy branch inside the compositor until VRS-123 fully routes non-scripture through assignments; lower-third authored slides go through the template path when a template is supplied.
- Non-scripture content type for resolve defaults to `presentation` until item-type awareness lands in VRS-123.
- ScriptureStyleDialog keeps only verse-flow controls; layout/font/background editing deferred to VRS-119 (copy explains this).
- Deleted `normalizeOutputLayout` helper/tests (layout enum retired).

### Gates

- `npm run typecheck` — pass
- `npm run lint` — pass, 0 warnings
- `npm test` — 189 suites, 1220 passed / 1 skipped
- Grep: `scriptureLayout` / `scriptureFont` / `scriptureBackground` only in `migrate.ts` + migration call site in `settingsStore.ts`

### Risks

- Operators lose in-app layout/font/background toggles until VRS-119; migrated values still apply via templates.
- Plain-text scripture without `slide.scripture` puts all text in the body region (no `\n\n` split) — structured scripture is the supported path.
- Profile `layout` was also used for stream animation cues; StreamApp now infers lower-third motion from body region `y >= 50`.

---

## Implementation Review

### Iteration 1 — 2026-08-30 — CHANGES_REQUIRED

Independent reviewers: Bugbot + seven-dimension implementation review.

| Dimension    | Verdict          | Notes                                                                                                                           |
| ------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| UX           | PASS             | Layout/font/bg deferred to VRS-119 with explanatory copy                                                                        |
| Correctness  | CHANGES_REQUIRED | Legacy key clearance not persisted; region text chrome incomplete; title/section/caption empty; authored `lower-third` unmapped |
| Edge cases   | CHANGES_REQUIRED | Legacy keys survive on disk → remigrate every boot                                                                              |
| Performance  | PASS             | No live-path regression                                                                                                         |
| Testing      | CHANGES_REQUIRED | Missing clearance, role emit, and rich textStyle assertions                                                                     |
| Architecture | PASS             | Shared `displayTemplates/`; resolve-once payloads                                                                               |
| Consistency  | PASS             | Replaces enum helpers; Stage/Stream/Live take `template`                                                                        |

**Ordered findings (must fix):**

1. **High — Persist legacy key clearance.** `migrateLegacyDisplaySettings` builds `persistPatch.scriptureLayout/Font/Background* = undefined`, but `loadSettings` never applied those clears; electron-store merge left keys on disk so migration re-ran every boot and could overwrite assignment edits.
2. **High — Region rich `textStyle` end-to-end.** Outline/shadow/highlight/italic/underline set in AC fixtures but not rendered on the region path (`ScriptureSlideBody` voided `textStyle`).
3. **Medium — Title/section/caption role content.** `resolveRoleContent` only filled body/reference; visible title/section/caption always no-op vs AC.
4. **Bugbot High — `ProjectSlide.layout === 'lower-third'`.** Authored lower-third slides excluded from legacy compositor but not mapped to the lower-third template; `imagePath` backgrounds dropped.

---

### Iteration 2 — 2026-08-30 — fixes for Iteration 1

**Status:** In review (no commit; awaiting re-review)

#### What changed

1. **Legacy key clearance**
   - `loadSettings` applies full `persistPatch`, including `scriptureLayout` / `scriptureFont` / `scriptureBackground*` as `undefined`.
   - `updateAppSettings` omits keys whose patch value is `undefined` so they leave the electron-store blob (spread alone is insufficient).
   - Tests: `settingsStore.displayTemplates.test.ts` (keys gone after one load); `store.test.ts` (omit on update); `displayTemplates.test.ts` (persistPatch clearance).

2. **Region rich textStyle**
   - Exported `textStyleToCss` from `renderRichTextDocument` (same stroke/shadow/highlight path as marks).
   - Region wrappers apply outline/shadow/italic/underline; highlight on inner text so it does not replace `boxStyle.backgroundColor`.
   - Component test asserts italic, underline, `webkitTextStroke`, `textShadow`, and highlight.

3. **Title/section/caption roles**
   - `ProjectSlide.roleContent` optional map; `resolveRoleContent` fills those roles without `\n\n` parsing.
   - Positive component test with visible title/section/caption regions.

4. **Authored lower-third**
   - `resolveDisplayTemplate` maps `slide.layout === 'lower-third'` to the lower-third built-in on every output.
   - `SlideStageContent` draws `imagePath` as a full-bleed `data-lower-third-image` behind regions.
   - Tests cover resolve mapping and compositor image + geometry.

#### Gates (Iteration 2)

- `npm run typecheck` — pass
- `npm run lint` — pass, 0 warnings
- `npm test` — 190 suites, 1227 passed / 1 skipped

---

### Iteration 2 — 2026-08-30 — PASS

Independent seven-dimension implementation review (fresh agent; did not write the code). Unrelated ticket-markdown churn ignored. Working-tree + branch `vrs-118` (work uncommitted relative to `main`).

| Dimension    | Verdict | Notes                                                                                                   |
| ------------ | ------- | ------------------------------------------------------------------------------------------------------- |
| UX           | PASS    | ScriptureStyleDialog defers layout/font/bg to VRS-119 with explanatory copy                             |
| Correctness  | PASS    | All four Iteration 1 findings fixed; ACs verified end-to-end (evidence below)                           |
| Edge cases   | PASS    | Legacy clearance omit path; hidden regions; unsupported formatVersion; authored lower-third + imagePath |
| Performance  | PASS    | No new live-path work; resolve-once on payloads; clone only at resolve/normalize                        |
| Testing      | PASS    | Clearance, role emit, rich textStyle, lower-third resolve/image, margins, payload parity covered        |
| Architecture | PASS    | Shared `displayTemplates/`; payloads carry resolved `template`; legacy keys migration-only              |
| Consistency  | PASS    | Replaces layout enums; Stage/Stream/Live/Preview share `SlideStageContent`                              |

**Iteration 1 fix verification**

1. **Legacy key clearance** — `loadSettings` puts `scriptureLayout`/`scriptureFont`/`scriptureBackground*` as `undefined` on the persist patch (`settingsStore.ts`); `updateAppSettings` deletes keys whose patch value is `undefined` (`store.ts`). Tests: `settingsStore.displayTemplates.test.ts`, `store.test.ts` omit assertion, `displayTemplates.test.ts` persistPatch.
2. **Region textStyle chrome** — `textStyleToCss` exported; region wrappers apply italic/underline/outline/shadow; highlight on inner text so it does not replace `boxStyle`. Asserted in `SlideStageContent.test.tsx` custom-template case.
3. **Title/section/caption** — `ProjectSlide.roleContent` + `resolveRoleContent`; positive component test without `\n\n` parsing.
4. **Authored lower-third** — `resolveDisplayTemplate` maps `slide.layout === 'lower-third'` → lower-third built-in; compositor draws `data-lower-third-image` from `imagePath`. Resolve + compositor tests.

**Acceptance criteria (spot-check)**

- Model + padding/scale geometry + payload parity + margins migration + formatVersion + settings round-trip + splitRules persist-only: covered by unit/component tests cited above.
- Grep: `scriptureLayout` / `scriptureFont` / `scriptureBackground*` only in `migrate.ts` + `settingsStore` migration call site.
- `OutputProfile.layout` removed from type; no renderer reads it.

**Gates (re-run by reviewer)**

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 190 suites, 1227 passed / 1 skipped

**Residual (non-blocking):** Scripture body path inherits outline/shadow/italic/underline from the region wrapper but does not re-apply `textStyle.highlight` onto `ScriptureSlideBody` children (highlight is stripped from the wrapper to protect `boxStyle`). Built-in scripture templates do not set highlight; presentation/region path AC coverage is complete. Follow-up only if scripture regions need highlight before VRS-119.

**Overall:** PASS — ticket can ship.

---

### Iteration 2 follow-up — 2026-08-30 — Bugbot High fixes (no commit; keep In review)

Two post-PASS Bugbot High findings fixed:

1. **Legacy keys survive IPC update.** Iteration 2 cleared keys with `undefined` on the persist patch, but Electron IPC structured-clone drops undefined own properties, so main never deleted them and migration re-ran every boot. Fix: `migrateLegacyDisplaySettings` emits `clearKeys: string[]`; `loadSettings` forwards it; `updateAppSettings` deletes those keys (and strips `clearKeys` itself). Test proves keys are absent from the stored blob after a `structuredClone` round-trip of the renderer patch.

2. **Single-translation scripture without `slide.scripture`.** `buildDualContent` returned `undefined` when there was no secondary, so `buildScriptureSlides` emitted `contentKind: 'scripture'` + `\n\n` text only — compositor dumped citation into body. Fix: always attach structured `scripture` with at least `primary` (preferred path). Also added a compositor fallback in `resolveRoleContent` that splits legacy `\n\n` text into reference/body only when `isScripture` and no `slide.scripture` (for in-memory/fixture slides). Regression: text-only scripture slide renders distinct reference + body regions.

**Gates**

- `npm run typecheck` — pass
- `npm run lint` — pass, 0 warnings
- Focused tests — 15 suites / 146 passed (`settingsStore.displayTemplates`, `store.test`, `displayTemplates.test`, `scriptureSlides.test`, `SlideStageContent*`)
- Related — 5 suites / 25 passed (`outputPayloads`, `outputRenderGuards`, `scriptureSlide`, `useAlignedScripture`)

**Status:** In review (awaiting re-review; no commit)

---

## Completion Summary

Merged via [PR #88](https://github.com/aoaye/versai-electron/pull/88).

Delivered versioned DisplayTemplate model, five built-ins, settings migration with IPC-safe clearKeys, payload `template` on all outputs, region compositor with rich text styles, structured scripture generation, and authored lower-third mapping. Independent review PASS after review-loop fixes.
