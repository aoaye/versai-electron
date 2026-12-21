# VRS-392 review

## Design Review

Not recorded in original log.

The live indicator lives in TitleBar. It now toggles the transcript without changing capture. Lock persists across restarts and protects docking, resizing and closing. Unlock before hiding a panel if doing so would change the locked layout.

Manual edits preserve the selected preset as the reset target. Reset restores the built-in or saved layout, falling back to Default / Live when there is no selection. The separate factory reset still asks for confirmation. Preset expansion and microphone consumer separation remain in VRS-397 and VRS-365.

Typecheck, targeted ESLint with zero warnings, build, 64 Jest tests and 15 Electron tests passed. Electron ran under Xvfb with fixture audio. Tests included a drag attempt, relaunch, both reset paths, capture continuity and viewport checks. Physical microphones and separate pop-out windows were not exercised.

## Implementation Review

Not recorded in original log.

## Completion Summary

See log entries above for recorded implementation details.
