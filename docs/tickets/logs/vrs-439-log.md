# VRS-439

## Design Review

design439 confirmed a single renderer change. WorkspaceNavigation is the only rail, OperatorHelp opens from App through the rail or title menu. Reuse appearance gap and spacing tokens, keep button minima and bottom Help anchor, preserve forced labels and automatic icon mode. Make the workflow region focusable and scrollable with an inset focus indicator. Verify keyboard access through the final instruction, rail gaps at both target windows across labels and densities, large text, disclosure wiring and unchanged Live. Run typecheck, lint, build, Jest, desktop flows and independent implementation review before PR. No IPC or shared API change.
