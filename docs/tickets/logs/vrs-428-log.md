# VRS-428

## Design Review

design428 recommends one Settings change. Use existing hotword parser and serializer, accessible removable chips, tier plans and pack sizes, searchable rows. Voice navigation is independent from automatic presentation, on for all new profiles per user and preserve explicit preferences. Gate tracking at the main coordinator while keeping factual events, stage chords and speaker suppression. Separate diagnostics from tracking. Auto-stage and Auto-Live are calibration blocked, with no executor caller. Keep suggestion availability independent. Test saved choices, actual sessions, suppression, operators and desktop flows, then fresh security and implementation reviews.

## Implementation review 1 — changes required

review428a found the filtered follow-along label promised manual-only operation despite separate voice cues. A failed preference write could also reactivate voice navigation. safety428a found no security blocker but lacked full Jest evidence after SIGTERM. Typecheck, lint (two unrelated warnings), build, 282 focused tests and seven X11 workflows passed. Scoped the label to follow-along, disable cues immediately even on failure with restart guidance and wait for confirmation when enabling. Added refusal and filtered settings coverage. User confirmed the new-profile default.

## Implementation review 2 — changes required

review428b passed all dimensions including 1024×768 evidence. safety428b reproduced voice activation after a rejected profile read and microphone enable. Full Jest 3,978 passed and one skipped, typecheck, lint (two unrelated warnings), build, 284 focused tests and seven X11 passed. Main now owns the new-profile default. The renderer waits for confirmation and ignores stale reads after a newer action. Added tests for refused and disconnected reads.

Scripture automation uses VRS-216 calibration. Both automatic choices remain unavailable with the reason shown. Existing blocked scripture choices can be reset to Suggestions only. Enabling either automatic action would require consented field evidence and wiring the presentation handler. Voice commands during Live are separate.
