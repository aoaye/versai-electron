# VRS-449

## Design Review

design449 identified direct tracker silence commands bypassing coordinator debounce. Measure VAD gaps separately from draft phrase annotations and synthetic coordinator regression. Use the existing delay override, production timer with fake time and explicit preconditions. Preserve the default unless evidence supports a change. The original checkout has a local draft field corpus for read-only VAD analysis, including instrumental intros which lack confirmed tracking. Keep capability gates unchanged and test within-source output pages and event boundaries. Full gates, replay, desktop exercise and two independent reviews apply.
