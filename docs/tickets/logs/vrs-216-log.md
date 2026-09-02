## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed (fail-closed first slice)

### Blast radius

| Area             | Files                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Policy           | `src/shared/liveSuggestions/automation/capabilityRecord.ts`, `scripts/live-scripture-benchmark/capability-policy.v1.json` |
| Gate             | `src/shared/liveSuggestions/automation.ts`, `AudioSection.tsx`                                                            |
| Calibration eval | `src/shared/liveSuggestions/replay/evaluateCalibration.ts` (consumes VRS-317 traces)                                      |
| Gates pointer    | `end-to-end-gates.v1.json` → capability policy                                                                            |
| Tests            | automation + capability + calibration eval                                                                                |

### Interface proposal

- Versioned scripture capability record: suggestions `available_unvalidated`; auto_select + auto_display `blocked`
- `isScriptureCapabilityCalibratedPass` — VRS-217 only enables when status === `pass`
- Settings: `auto_display_scripture` / `fully_automatic` → `blocked` (not roadmap)
- Evaluator maps synthetic e2e report → independent PASS/BLOCKED; synthetic designation cannot emit automation `pass`
- Default export: hashes/refs/scores/IDs; raw transcript opt-in

### Out of scope (VRS-217)

Enabling Preview/Take automation, executor, suppression windows.

## Implementation notes

- `scriptureCapabilityRecord.ts` + `capability-policy.v1.json` freeze Suggestions available*unvalidated and auto*\* blocked.
- Settings treat scripture auto-display / fully automatic as calibration-blocked.
- `evaluateScriptureCalibration` builds redacted causal traces and metrics from VRS-317 harness output.
- Synthetic evidence can never approve automation PASS for VRS-217.

## Implementation Review — final

**Date:** 2026-09-02  
**Verdict:** PASS (CI build-and-test green on PR #162)

## Completion summary

Shipped a fail-closed scripture automation capability policy for VRS-217 consumption.

**Policy:** Suggestions Only `available_unvalidated`; Auto-select and Auto-display `blocked` under
`synthetic-regression-only` evidence. `listApprovedScriptureAutomationCapabilities()` returns empty.

**Runtime/settings:** Scripture auto-display and fully-automatic levels are calibration-blocked;
Suggestions Only unchanged.

**Evaluation:** `evaluateScriptureCalibration` turns VRS-317 harness traces into redacted causal
reports (hashes/refs/IDs, no raw transcript/audio) plus independent capability decisions.

**Deferred:** Consented field PASS for auto-select/auto-display (VRS-217 enablement).
