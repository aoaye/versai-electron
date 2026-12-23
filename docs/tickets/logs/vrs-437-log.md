# VRS-437

## Design Review

Independent design review approved a test-only change at operator-workflows.test.ts 240–283. Retain the enclosing OperatorAudit.assertContinuousText and task/click helpers. Exercise immediate local filtering, clearing and restoration of the known rehearsal. Check the service heading, empty transcript, missing recording and inspector bounds. The nightly Playwright workflow is the caller. Run both widths explicitly since PR smoke does not include them. No production APIs change.

### Amended design review

The new geometry assertion reproduced a production defect at both sizes. Two fixed rails reserved 640px inside 456px and 659px docks. Independent review approved a responsive fix in the same workflow. Use the existing useElementWidth hook on ArchiveWorkspace (App.tsx 2700). Keep list, transcript/player and inspector accessible through a compact switcher, preserving mounted playback and draft state. Wide controls stay independent. ServiceHeaderBar has one production caller. Verify compact and wide transitions, empty selection, search and inspector, plus layout and live monitor on both widths.
