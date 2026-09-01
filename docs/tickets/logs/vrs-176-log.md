# VRS-176 Log

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed with soft-unblock of VRS-187 (capability key + single-active invariant only).

### Blast radius

| Area            | Files / modules                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Contracts       | New `src/shared/stageProfiles/*` (types, registry, validate, normalize, migrate, presets, library, capability, selectors) |
| Settings        | `AppSettings.stageProfiles`; `settingsStore` hydrate/migrate; `main/store` defaults                                       |
| Runtime         | `StagePayload` (+ widget snapshot); `outputPayloads` / `useOutputPayloadSync`; `StageApp` widget compositor               |
| Editor          | New `src/renderer/.../stageProfileEditor/*`; entry from `OutputsSection`                                                  |
| Reuse (read)    | `designCanvas/*`, `TextStyle`/`BoxStyle`, display-template history/canvas patterns                                        |
| Must not mutate | `displayTemplates`, assignment matrix, pagination authority, Audience payloads                                            |

Callers of Stage today: `StageApp`, `buildStagePayload`, Outputs enable path, `outputRenderingParity` tests.

### Duplication check

No existing widget registry. Closest analogue is `DisplayTemplateRegion` — **do not** overload it for Stage. Reuse styling tokens, canvas overlays, undo/history patterns. Service elapsed must use ServiceClock snapshot (not `serviceEventStore` wall delta) for VRS-174 honesty.

### Interface proposal

- `StageProfile` / `StageWidget` / `StageProfileLibrary` with `formatVersion`
- `STAGE_WIDGET_TYPES` registry (no chord type; comment → VRS-183)
- `STAGE_MULTI_PROFILE_CAPABILITY = 'outputs.stage.multiProfile'`
- `WidgetDataResult` = `live | empty | missing | stale | degraded`
- Selectors for current/next slide (slide ids), next section (`LyricTrackingDocument`), notes, clocks, countdown, message, scripture reference
- Migration: synthesize default profile matching current StageApp chrome (clock, countdown, current slide on black)
- Core Free: exactly one `activeProfileId`; additional profiles may exist as library copies for edit/export; simultaneous multi-active deferred to VRS-177 + VRS-187

### Edge cases / failure modes

- No live slides / end of deck → empty next slide
- No lyric tracking doc → empty/missing next section (not text-parse fallback)
- No ACTIVE service run → empty/degraded service elapsed
- Timer inactive → empty countdown (hide or placeholder per widget policy)
- Operator message domain absent until VRS-177 → empty/degraded honest state
- Import malformed JSON → validation reject, library unchanged
- Built-in reset restores preset widgets without touching Audience templates
- Aspect ratio changes: %-bounds scale; safe-area overlays in editor

### Test plan

- Unit: migrate VRS-056 → default profile; validate/normalize; each selector live/empty/missing/stale; library duplicate/reset/import/export; capability key constant present; Stage edits do not change display templates
- Component: Stage widget render for empty/live; default profile visual parity guards where feasible
- Gates: typecheck, lint, test

### VRS-187 soft-unblock

Ticket listed VRS-187 as blocker. Catalogue/`requireCapability` do not exist yet (VRS-184/187 Not started). Proceeding with:

1. Stable capability key constant (no plan-name branches)
2. Single `activeProfileId` in Core Free path
3. Explicit out-of-scope for domain enforcement → VRS-187

Hard-blocking would stall Epic 33 Stage work indefinitely. Multi-window activation remains VRS-177.

### Scope note

MVP visual editor ships (library + canvas + inspector + undo). Full Epic 26 drag-snap canvas
parity is not required for AC. Chord widgets absent with deferred reference only.

## Implementation Review — Iteration 1

**Date:** 2026-09-01  
**Reviewers:** generalPurpose (UX/arch), bugbot  
**Verdict:** CHANGES_REQUIRED

Findings addressed in iteration 2:

- Restored media “Video Playing” remaining-time path and top gradient chrome band
- Removed 1Hz all-output resync; StageApp polls ServiceClock locally for `service_elapsed`
- Countdown overtime (`+`) warning styling; `overflow: shrink` CSS floor
- LyricTrackingDocument next-section unit tests; compositor empty/live/degraded tests
- Softened operator-facing capability messaging; editor safe-area guide; plan narrowed for MVP editor

## Implementation Review — Iteration 2

**Date:** 2026-09-01  
**Verdict after fixes:** Media overlay no longer replaces compositor (clock/countdown remain during Video Playing).

## Implementation Review — Iteration 3 (final)

**Date:** 2026-09-01  
**Verdict:** PASS

Evidence:

- `npm run typecheck` / `npm run lint` clean
- `npm test`: 1613 passed, 1 skipped
- Media + chrome: StageApp keeps StageProfileCompositor mounted; Video Playing is an overlay (`StageApp.tsx`)
- ServiceClock: Stage-local 1Hz poll; no serviceEventStore in output sync
- Selectors + compositor tests: `tests/unit/stageProfiles.test.ts`, `stageProfileCompositor.test.tsx`
- Capability: `STAGE_MULTI_PROFILE_CAPABILITY`; chords deferred `STAGE_CHORD_WIDGET_DEFERRED_TO`

---

## Completion Summary

**Shipped in PR #121** (merged 2026-09-01).

Added `src/shared/stageProfiles/` — versioned profiles, widget registry, validation, migrate/normalize, built-in
presets, duplicate/import/export, selectors, and `outputs.stage.multiProfile` key (enforcement → VRS-187).

Persisted `AppSettings.stageProfiles`; `StagePayload` + `StageProfileCompositor`; Stage profile editor in Settings.
Audience templates unchanged. Media overlay fix keeps clock/countdown during Video Playing.

Deferred to VRS-177: multi-window routing, operator messages, service-time countdowns, disconnect recovery.
