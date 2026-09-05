# Professional outputs — verification matrix (VRS-326 / Epic 33)

Honest results for packaged multi-subsystem scenarios. **Synthetic unit evidence
does not promote packaged OS or sustained six-hour cells to PASS.**

Related: [Local Control verification matrix](../local-control/verification-matrix.md)
(Companion / Stream Deck). Operator platform records:
[`scripts/epic33-verification/epic33-platforms/`](../../scripts/epic33-verification/epic33-platforms/README.md).

## Capability gates (synthetic)

| Capability           | Evidence                         | Result   | Notes                                                               |
| -------------------- | -------------------------------- | -------- | ------------------------------------------------------------------- |
| corePresentation     | Unit gate + fail-closed          | **PASS** | Never gated off by optional subsystem failure                       |
| stage                | Concurrent stub (VRS-177 budget) | **PASS** | Builder &lt;50ms; Audience isolated                                 |
| ndi                  | Concurrent stub (VRS-178 floors) | **PASS** | Honest unavailable → optional BLOCKED, not fabricated PASS          |
| audio                | Fault stub (VRS-181)             | **PASS** | Device-loss silence; click isolated from MAIN                       |
| recording            | Synthetic policy/storage         | **PASS** | Secrets forbidden in report                                         |
| timecode             | Virtual ≥6h + discontinuity      | **PASS** | VRS-174 mapping via `closeAndOpenSegment` / service clock injection |
| concurrentSubsystems | Unit stub                        | **PASS** | Stage+NDI+audio+recording+timecode within budgets                   |
| faultRecovery        | Unit stub                        | **PASS** | Optional path fails closed; core remains usable                     |

## Packaged OS / sustained soak (procedural)

| Scenario                      | Expected without operator record | Result     | Notes                                                              |
| ----------------------------- | -------------------------------- | ---------- | ------------------------------------------------------------------ |
| Packaged Windows AppImage/exe | DEFER                            | **DEFER**  | Requires `epic33-platforms/local/windows.record.v1.json`           |
| Packaged macOS dmg            | DEFER                            | **DEFER**  | Requires `epic33-platforms/local/macos.record.v1.json`             |
| Packaged Linux AppImage       | DEFER                            | **DEFER**  | Requires `epic33-platforms/local/linux.record.v1.json`             |
| Sustained six-hour marathon   | DEFER                            | **DEFER**  | Virtual ≥6h covers synthetic only; wall soak needs six-hour record |
| Fabricated packaged CI PASS   | Refused                          | **refuse** | `packaged-evaluation` without records exits non-zero               |

## Operator promotion

Promote a DEFER cell only when:

1. Every checklist boolean in the operator record is strict `true`.
2. The record lives under `scripts/epic33-verification/epic33-platforms/local/` (gitignored).
3. `evaluateEpic33Gates` reports procedural PASS for that gate.

Do **not** mark Pass from CI platform alone or from unit virtual-clock advances.
