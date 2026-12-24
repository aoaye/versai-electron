# VRS-460

## Design Review

design460 reviewed the only legacy selector caller, operator-help.test.ts, against liveSuggestionStore and SuggestionCardStrip. Deliver the legacy hint to the actual operator window and assert dotted IDs, accessible actions and Live invariance. In workspace-viewport.test.ts check autoFocus inside the named MediaBrowser Radix dialog before one Escape. Observe the persisted Dockview snapshot through settings instead of sleeping. Separate persistence, graceful quit and same-profile restoration with failure-only cleanup using existing launcher helpers. No new product handler or launcher API. The initial local probe reproduced the John 3:7 timeout only. Runs 51580370242 and six preceding mainline runs all failed at that control. Repeat all three workflows and run full Linux suite, component coverage, build, typecheck, lint and Jest. Also record the requested future shadow benchmark in VRS-461, with no change in live behavior or priority.

## Implementation review 1 — CHANGES_REQUIRED

review460 found two missing assertions at 8eefb806. Recent can be populated by Pin alone and Playwright can emit close after a crash. Check every dismissed row disappears before the next injection and require exit code zero before restoring. The local three-workflow probe passed and the repeat batch passed 12/12. Final assertions were added during that batch, before the full suite began. Production build, typecheck, lint (two unrelated warnings) and 207 focused tests passed.

## Implementation review 2 — CHANGES_REQUIRED

second460 verified 76 Linux desktop passes, one skip and two failures. Playwright discarded the process handle after shutdown and the missing-monitor test timed out without a step identifying the phase. Added expectCleanQuit to capture the handle before quitting and check the exit code in a dedicated step for restored layout, splash persistence and missing-monitor recovery. Disposable viewport sessions use closeRehearsal. Review of the repeated relaunch then isolated an intermittent dashboard click during startup. Reuse the packaged dashboard contract for both suites, waiting for visibility and the dialog animation before a single click. Preserve the mandatory packaged check. In one further run a resize drag failed while the window was changing. Resize before detaching and hit-test the divider. The final batch passed all five cases three times (15/15). No product or permission change. The original missing-monitor timeout has no confirmed root cause.

## Implementation review 3 — PASS

third460 and third460sec independently passed all seven dimensions at aa281c78. Confirmed the real operator window, canonical IDs, recent and keyboard screenshots, unchanged Live monitor text, clean process status and actual persisted panel state. No new privileges. The temporary microphone toast overlaps part of the snippet at minimum size, to revisit in the product audit.

## Completion summary

Production build, typecheck, lint (two unrelated warnings), focused Jest 207 and full Jest 4219 passed with one opt-in Moonshine integration skipped. Five workflows repeated three times passed. An initial full desktop run aborted during GTK initialization with temporary filesystem quota exceeded. Same revision on a disk-backed output directory passed 78 with the speaker fixture skipped. With the fixture enabled all four speaker cases passed separately. No production code change. VRS-461 records a future shadow-only comparison.
