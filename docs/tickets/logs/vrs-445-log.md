# VRS-445

## Design Review

Independent review recommended separate Camera and Notices launch actions beside output controls with a menu fallback. Keep a single mounted delivery controller and video, a common destination locked while sending, independent clear controls and an explicit private preview. Use a dedicated capture hook with exact video device selection, no audio, stale grant cleanup, disconnect protection and playable-frame gating. Add operator help, device simulations and compact and default desktop tests. Two fresh reviews, local gates and green CI apply.

## Implementation review 1 — CHANGES_REQUIRED

Security passed. The UX reviewer reproduced Space taking the preview live from the new Camera button. Disabled placement labels were too faint at both sizes. Scoped Outputs and both launchers to public controls, increased locked label contrast and size, added a placement readout and included keyboard activation and legibility assertions in the desktop workflow. The first run passed typecheck, lint (four existing warnings), build, 46 focused tests, two Electron tests and 3,672 unit tests with one skip. Camera enumeration initially returned blank IDs even after permission. The implementation therefore also limits device label access to the approving main document, with a new permission test and two simulated camera inputs.

## Implementation review 2 — PASS

Both fresh reviewers passed all dimensions at 1d532763. The independent camera permission probe confirmed two requests prompted separately, denial on cancel and no device details before approval, after reload or in Audience. The build, manual sync check, typecheck, lint with four existing warnings, 46 focused tests and two X11 workflows passed. After an interrupted test process, full serial Jest passed 3,672 tests with one skip on the unchanged revision.

## Completion summary

Outputs, Edit and Help now launch Camera and Notices separately. The camera operator can preview an exact video input privately, choose a placement and send explicitly. Clear keeps preview available, and Stop releases capture without clearing a notice. Tests exercise Space activation, both simulated inputs, independent layers, interruptions, stale grants and 1024×768 and 1440×900 layouts. Real hardware and other OS builds remain unverified. Notice editing follows in VRS-446.
