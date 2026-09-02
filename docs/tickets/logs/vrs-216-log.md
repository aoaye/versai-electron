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
