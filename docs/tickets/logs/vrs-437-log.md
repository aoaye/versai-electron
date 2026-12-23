# VRS-437

## Design Review

Independent design review approved a test-only change at operator-workflows.test.ts 240–283. Retain the enclosing OperatorAudit.assertContinuousText and task/click helpers. Exercise immediate local filtering, clearing and restoration of the known rehearsal. Check the service heading, empty transcript, missing recording and inspector bounds. The nightly Playwright workflow is the caller. Run both widths explicitly since PR smoke does not include them. No production APIs change.

### Amended design review

The new geometry assertion reproduced a production defect at both sizes. Two fixed rails reserved 640px inside 456px and 659px docks. Independent review approved a responsive fix in the same workflow. Use the existing useElementWidth hook on ArchiveWorkspace (App.tsx 2700). Keep list, transcript/player and inspector accessible through a compact switcher, preserving mounted playback and draft state. Wide controls stay independent. ServiceHeaderBar has one production caller. Verify compact and wide transitions, empty selection, search and inspector, plus layout and live monitor on both widths.

## Implementation Review 1 — CHANGES_REQUIRED

Two independent reviewers found UX, correctness, edge case and coverage gaps. Performance, architecture and consistency passed. The 1024px wrapped Export menu could clip. The hidden wide inspector could unmount after a compact resize. A timestamp with no audio could navigate to a useless pane. Right-align controls, preserve the mounted inspector and disable unplayable timestamps. Both operator widths passed before the playback guard. Typecheck and lint passed (four existing warnings), 3,630 unit tests passed with one skip.

## Implementation Review 2 — CHANGES_REQUIRED

Two fresh reviewers verified the layout changes and identified a remaining navigation and test gap. A transcript search could exclude a saved marker. On explicit jump, clear only a conflicting filter and scroll once when the row mounts. Test both conflicting and matching searches. The build, both operator workflows, ten focused tests and typecheck passed. The focused run missed global coverage thresholds. Lint terminated with 143 before the full suite, so both gates need a fresh run.
