## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed (fail-closed field freeze)

### Blast radius

| Area        | Files                                                                       |
| ----------- | --------------------------------------------------------------------------- |
| Policy      | `capabilityRecord.ts`, `capability-policy.v1.json`                          |
| Gates       | `scripts/lyric-field-benchmark/field-gates.v1.json`, corpus manifest schema |
| Eval        | `evaluateFieldCalibration.ts`                                               |
| CLI         | `scripts/lyric-field-benchmark/`                                            |
| Gate wiring | `automation.ts`, `lyricAutomationPolicy.ts`                                 |

### Interface proposal

- Upgrade lyric capability record with `evidenceDesignation: synthetic-regression-only` and empty `listApprovedLyricAutomationCapabilities`
- Freeze worship-condition field gates before held-out (min held-out 0, packagedProfiles [])
- Corpus manifest schema requires separate rights + privacy fields; local media never committed
- Auto-select/display stay BLOCKED; Suggestions available_unvalidated

### Out of scope

Packaged PCM pipeline measurement, real consented corpus acquisition, VRS-319/320/321 enablement.

## Implementation notes

**Date:** 2026-09-02

Fail-closed field freeze shipped without inventing PASS from synthetic evidence:

- Added `scripts/lyric-field-benchmark/` with frozen `field-gates.v1.json`,
  `capability-policy.v1.json`, corpus manifest schema/validator, and
  `npm run benchmark:lyric-field -- --validate-only`.
- Local corpus media stays under gitignored `scripts/lyric-field-benchmark/local/`.
- Lyric capability record marks `evidenceDesignation: synthetic-regression-only`;
  `listApprovedLyricAutomationCapabilities()` returns `[]`.
- `lyricAutomationPolicy` / live-suggestions automation deny Auto-select/display with
  `calibration_not_approved` before status checks (mirrors scripture).
- Packaged/held-out measurement deferred: `heldOut.minCaseCount: 0`, `packagedProfiles: []`.

Quality gates: typecheck, lint, and unit coverage for calibration + automation green.
One unrelated `DisplayTemplateEditor` timeout on a full `npm test` run; isolated re-run passed.
