# VRS-460

## Design Review

design460 reviewed the only legacy selector caller, operator-help.test.ts, against liveSuggestionStore and SuggestionCardStrip. Deliver the legacy hint to the actual operator window and assert dotted IDs, accessible actions and Live invariance. In workspace-viewport.test.ts check autoFocus inside the named MediaBrowser Radix dialog before one Escape. Observe the persisted Dockview snapshot through settings instead of sleeping. Separate persistence, graceful quit and same-profile restoration with failure-only cleanup using existing launcher helpers. No new product handler or launcher API. The initial local probe reproduced the John 3:7 timeout only. Runs 51580370242 and six preceding mainline runs all failed at that control. Repeat all three workflows and run full Linux suite, component coverage, build, typecheck, lint and Jest. Also record the requested future shadow benchmark in VRS-461, with no change in live behavior or priority.
