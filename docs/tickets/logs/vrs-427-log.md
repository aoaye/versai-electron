# VRS-427

## Design Review

design427 reviewed scope and production call paths. Follow-along, editor sync and semantic ranking independently testable in VRS-454–456, retained in queue. Reuse English number parser, existing history, installed translations and slide builders. Gate ambiguous partials and stale completions. Explicit voice navigation operates on already-live scripture, superseding VRS-361 translation staging. Keep operator preview and its background out of the voice path. Test missing passages, boundaries, streaming revisions, consent, hold and output changes. Require two fresh implementation reviews and full gates.

## Implementation review 1 — CHANGES_REQUIRED

review427a and safety427a identified that same-deck voice steps could relock queued Preview, a jump could clear Agenda identity, and a late revision could execute a blocked utterance. Holding and releasing during a slow fetch also needed to invalidate the request. The translation path needed to disallow disjoint or multi-chapter ranges and preserve whole chapter bounds. Added live-only steps, a pause generation, bounded discarded utterances and range guards with focused regressions. Typecheck and lint passed (two existing warnings), 72 focused and four Electron X11 tests passed on the first implementation. Full Jest remained in progress at review. Repeat all gates on the corrected tree.

## Implementation review 2 — CHANGES_REQUIRED

review427b and safety427b independently reproduced a duplicate command after disabling and re-enabling cues between the endpoint and final. Typecheck and lint passed, production build and four X11 scenarios passed, 75 focused tests passed. Full serial suite queued for the new head. Preserve bounded utterance IDs across toggles and record IDs only while disabled. A mounted hook test verifies replay protection for acted-on and suppressed endpoints across separate toggle renders and accepts a fresh cue.
