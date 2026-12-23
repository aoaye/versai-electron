# VRS-439

## Design Review

design439 confirmed a single renderer change. WorkspaceNavigation is the only rail, OperatorHelp opens from App through the rail or title menu. Reuse appearance gap and spacing tokens, keep button minima and bottom Help anchor, preserve forced labels and automatic icon mode. Make the workflow region focusable and scrollable with an inset focus indicator. Verify keyboard access through the final instruction, rail gaps at both target windows across labels and densities, large text, disclosure wiring and unchanged Live. Run typecheck, lint, build, Jest, desktop flows and independent implementation review before PR. No IPC or shared API change.

## Implementation review 1 — PASS

ux439a passed all seven dimensions at a817a182. Typecheck and lint passed (four unrelated warnings), build passed, four focused tests, 3764 unit tests with one skip on a complete rerun after SIGTERM, and 13 desktop workflows passed. Inspected last-topic screenshots. Both target sizes exercised all nine combinations for rail spacing and focus. End-to-end help traversal used spacious icons with large text.

## Completion summary

Rail and help use density-aware spacing. The instructions region now accepts keyboard focus, has a visible outline and scrolls to the final step. Existing workflow actions, label overrides and bottom Help placement remain intact.
