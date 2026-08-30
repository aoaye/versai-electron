# VRS-159 — Add responsive template variants and multi-output validation

**Ticket:** VRS-159
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In review
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** Proceed. Dependencies VRS-118 / VRS-119 Complete. Extend displayTemplates with aspect variants, `resolveVariant`, pagination authority, and `AvailableBox` for VRS-120. No text measurement or page splitting.

### Blast radius

| Area                   | Paths                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| Types / resolve        | variants, aspect family, diagnostics; `resolveVariant` / `materializeVariant`; `AvailableBox` |
| Settings / assignments | `paginationAuthority` default audience                                                        |
| Payloads               | resolve template + variant per output shape                                                   |
| Editor                 | aspect switcher, override indicators, multi-output preview, warnings                          |
| Do not touch           | TextMeasurer; pagination pages; native slide reflow; splitRules behaviour                     |

### Duplication check

Layer `resolveVariant` after `resolveDisplayTemplate`. Extend `geometry.ts`. Reuse DesignCanvas safe-area snap and AssignmentMatrix inheritance UX. Reject width-only breakpoints and per-output page graphs.

### Interface proposal

- `DisplayAspectFamily` / `DisplayAspectTarget` / `DisplayTemplateVariant` (sparse overrides)
- `resolveVariant` → exact | inherited | scale | letterbox | crop | variant-required-fallback
- `resolvePaginationAuthority` / `resolveAvailableBox` / `validateTemplateAgainstOutputs`
- Same page-count AC via authority stub contract (not VRS-121)

### Edge cases

Missing required variant → deterministic fallback + diagnostic; base edits flow to non-overrides; non-auth overflow warns without inventing pages; warnings never block Go Live; unknown display shape uses declared target.

### Test plan

Unit: resolveVariant matrix, inheritance, AvailableBox, authority, page-count stub. Component: aspect switcher, override badges, multi-output preview, warnings. Gates.

### Sequencing

1. Types + normalize.
2. resolveVariant + materializeVariant.
3. AvailableBox + pagination authority + stub page-count contract.
4. Editor aspect switching + overrides.
5. Multi-output preview + warnings + payload wiring.

---

## Implementation Notes

**Status:** In review (2026-08-30)

### What shipped

- **Sparse aspect variants** on `DisplayTemplate` (`variants[]` with `DisplayTemplateRegionOverride`), families `16:9` / `16:10` / `4:3` / `portrait` / `ultrawide` / `custom`, plus `paginationAuthority` on assignments (default Audience).
- **`resolveVariant` / `materializeVariant`** — exact match, base inheritance, and `scale` / `letterbox` / `crop` / `variant-required-fallback` with actionable diagnostics.
- **`resolveAvailableBox`** — subtracts safe area, region geometry, border, and padding for VRS-120 (no TextMeasurer).
- **`resolveSharedPageCounts` / `validateTemplateAgainstOutputs`** — one page count per cue from authority; non-authority overflow warns and never invents pages.
- **Editor** — `AspectSwitcher`, safe-area + aspect-policy controls, override badges / clear-overrides, `MultiOutputPreview` with pre-service warnings, pagination-authority select.
- **Payloads** — `resolvedTemplate` layers `resolveVariant` after `resolveDisplayTemplate` using optional `outputAspects` (defaults: audience/stream 1920×1080, stage 1280×720).

### Deviations from plan / ticket

- Available-box helpers live in `availableBox.ts` (not only `geometry.ts`) to keep frame-fit mapping colocated with `AvailableBox`.
- Editor multi-output preview uses diverse authoring canvases (16:9 / 16:10 / portrait) so variant-required and overflow diagnostics are visible during design; live payload defaults remain the window sizes above unless `outputAspects` is supplied.
- Page-count AC is the shared-authority stub (`resolveSharedPageCounts`), not real VRS-121 pagination.

### Risks / follow-ups

- Live outputs still need real display bounds fed into `OutputSnapshot.outputAspects` for accurate variant selection at Go Live (authoring preview shapes are intentional).
- VRS-120 must consume `resolveAvailableBox` + authority geometry; VRS-121 must honour `resolveSharedPageCounts` and never paginate per-output independently.
- Letterbox/crop fit is encoded in `fitMode` / AvailableBox frame mapping; compositor CSS letterboxing for live windows is not added here.

---

## Implementation Review

### Iteration 1 — 2026-08-30 — CHANGES_REQUIRED

Independent reviewers: Bugbot + general-purpose implementation review.

| Dimension    | Verdict          |
| ------------ | ---------------- |
| UX           | PASS             |
| Correctness  | CHANGES_REQUIRED |
| Edge cases   | PASS             |
| Performance  | PASS             |
| Testing      | CHANGES_REQUIRED |
| Architecture | PASS             |
| Consistency  | PASS             |

**Overall:** CHANGES_REQUIRED

Findings addressed next iteration:

1. **Blocker — typecheck TS2790** — `delete fields.id` on required `DisplayTemplateRegionOverride.id` in `mergeRegion` (`variants.ts`). Log incorrectly claimed typecheck 0 errors.
2. **Bugbot medium — declared target skips aspect policy** — `matchesBase` treated `aspectTargetsEqual(declared, base)` as inherited without requiring actual W×H to match the base aspect.
3. **High — visible `non_authority_overflow`** — editor multi-output preview never passed `fitsAtMinimum: false`; component tests did not assert the overflow warning.
4. **Medium — payload wiring proof** — no unit test that `build*Payload` / `resolveOutputDisplayTemplate` materializes variants when `outputAspects` is set.

Gates at Iteration 1: `npm run typecheck` **fail** (TS2790); `npm run lint` pass; `npm test` 193 suites / 1269 tests.

### Iteration 2 — 2026-08-30 — fixes

1. **TS2790** — `mergeRegion` skips required `id` when applying override keys (no `delete` on required property).
2. **Declared-target inheritance** — `matchesBase` uses only `dimensionsMatchTarget(width, height, baseTarget)`; family-name equality alone no longer short-circuits to `inherited`. Regression tests for letterbox/scale/crop/variant-required with `declaredTarget: { family: '16:9' }` + portrait pixels.
3. **Visible overflow** — editor `MultiOutputPreview` passes `fitsAtMinimum={{ stage: false, stream: false }}` for diverse non-authority canvases; component test asserts visible `pre-service-warning-non_authority_overflow` and shared page counts (never invents pages).
4. **Payload wiring** — `outputPayloads.test.ts` asserts `buildStagePayload` / `resolveOutputDisplayTemplate` materialize the portrait variant when `outputAspects` sets stage to portrait.

### Gates (Iteration 2)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 193 suites passed (1 skipped), 1273 tests passed

### Iteration 2 — 2026-08-30 — PASS (independent review)

Independent reviewer (did not author the code). Verified against ticket ACs, Iteration 1 findings, and live gates.

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

**Overall:** PASS — ticket may ship (commit / PR remaining; work is still uncommitted on `vrs-159`).

**Iteration 1 findings re-checked**

1. **TS2790** — `mergeRegion` skips `id` via `if (key === 'id') continue` (`variants.ts`); no `delete` on required property. `npm run typecheck` exit 0.
2. **`matchesBase`** — dimensions-only: `dimensionsMatchTarget(width, height, baseTarget)`. Declared-family short-circuit gone. Regression tests for scale/letterbox/crop/variant-required with `declaredTarget: { family: '16:9' }` + portrait pixels.
3. **Visible `non_authority_overflow`** — editor passes `fitsAtMinimum={{ stage: false, stream: false }}`; component tests assert `pre-service-warning-non_authority_overflow` and shared page counts.
4. **Payload materialization** — `outputPayloads.test.ts` asserts portrait variant on stage when `outputAspects` set; audience stays base/inherited.

**AC verification (evidence)**

| AC                                   | Evidence                                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Resolver matrix all families         | `displayTemplateVariants.test.ts` exact/inherited/scale/crop/letterbox/variant-required + custom         |
| Editor aspects + safe areas          | `AspectSwitcher` named+custom; `template-safe-area` / canvas safeArea; component tests                   |
| Base edits vs overrides              | `materializeVariant` inheritance test + override-indicator UI test                                       |
| Shared page count                    | `resolveSharedPageCounts` + `validateTemplateAgainstOutputs` integration test; editor page-count testids |
| Non-auth overflow, no extra pages    | paginationAuthority + MultiOutputPreview + editor/component tests                                        |
| Deterministic fallback + diagnostics | variant-required path + `missing_variant_assignment` / `variant_required_missing`                        |
| typecheck / lint / test              | exit 0; lint 0 warnings; 193 suites / 1273 tests                                                         |

**Residual (non-blocking, already in risks)**

- Editor hardcodes non-authority `fitsAtMinimum: false` until VRS-120 measurement — intentional stub so overflow UI is exercised; live Go Live still needs real `outputAspects`.

---

## Completion Summary

Merged via [PR #90](https://github.com/aoaye/versai-electron/pull/90).

Delivered sparse aspect variants with deterministic resolve/materialize (exact, inherited, scale, letterbox, crop, variant-required), `AvailableBox` and pagination authority stubs for VRS-120/121, editor aspect switcher + multi-output preview with shared page counts and non-authority overflow warnings, and payload wiring that materializes the matching variant when `outputAspects` is set. Iteration 1 CHANGES_REQUIRED (TS2790, declared-family short-circuit, invisible overflow, missing payload test) fixed in Iteration 2; independent review PASS. Residual: save-time geometry validation still targets base regions; live measurement remains VRS-120.
