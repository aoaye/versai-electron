## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed (fail-closed enablement scaffolding)

### Blast radius

| Area            | Files                                                                  |
| --------------- | ---------------------------------------------------------------------- |
| Policy/executor | `scriptureAutomationPolicy.ts`, `scriptureAutomationExecutor.ts`       |
| Gate            | `automation.ts`, `types.ts`, AudioSection                              |
| Calibration     | Consumes VRS-216 `listApprovedScriptureAutomationCapabilities` (empty) |
| Tests           | `scriptureAutomation.test.ts`                                          |

### Interface proposal

- `evaluateScriptureAutomationDecision` / `tryExecuteScriptureAutomation` mirror lyric VRS-171
- Auto-select → `cuePreview` (Preview only); Auto-display → `takeLive` (ordinary Take)
- New settings level `auto_select_scripture` for independent enablement
- Suppression window helper for manual override; no live subscriber while blocked
- Never invent PASS; approvedCapabilities stays empty under synthetic evidence

### Out of scope

Live auto subscriber until real VRS-216 PASS; INTERPRETED service-event schema expansion deferred.

## Implementation notes

- Policy/executor mirror lyric VRS-171; VRS-216 empty approved list keeps all actions denied.
- New settings level `auto_select_scripture` for independent enablement.
- Suppression window helper tested; no live subscriber ships while blocked.
- Simulated PASS unit tests prove Preview/Take hook separation and fail-closed reasons.
