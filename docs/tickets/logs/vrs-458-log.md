# VRS-458

## Design Review

design458 identified a single existing picker path for embedded and detached Suggestions. Preserve delayed chapter provenance on hydrated cards through Recent and translation changes, keep explicit verse 1 distinct and share live eligibility between UI, accept handler and store. Reuse VRS-455 navigation and presentation guards, check typing during load and avoid changing debounce, IPC or Agenda actions. Exercise genuine delayed cards, mixed modes, explicit verse 1 and history with unit and X11 tests. Two independent reviews required.

## Implementation review — PASS

review458a and safety458a independently passed all seven dimensions on 80e8049b. Both verified the chapter preview label, VRS-455 picker selection, shared Live guard, cancellation on a new draft and preserved explicit verse behavior. Typecheck and lint passed (two existing formatting warnings), build passed, 275 focused and 3,983 full Jest passed, one skipped. All five Linux X11 voice-navigation workflows passed using a muted fake input to avoid interference with stabilized transcript replay. Initial checks compared DOM and transformed text and expected distant virtualized verses. Final checks compare rendered Live text and inspect the adjacent verse.

## Completion summary

A delayed chapter carries explicit provenance through recall. Selecting it opens verse one in the picker and protects Live even in Direct Live. Explicit citations still follow the presentation mode. The monitor stayed on Ephesians 6:14 when opening chapter six in Direct Live. Synthetic transcript coverage does not measure microphone accuracy or physical display behavior.
