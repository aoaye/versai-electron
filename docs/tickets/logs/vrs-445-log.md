# VRS-445

## Design Review

Independent review recommended separate Camera and Notices launch actions beside output controls with a menu fallback. Keep a single mounted delivery controller and video, a common destination locked while sending, independent clear controls and an explicit private preview. Use a dedicated capture hook with exact video device selection, no audio, stale grant cleanup, disconnect protection and playable-frame gating. Add operator help, device simulations and compact and default desktop tests. Two fresh reviews, local gates and green CI apply.

## Implementation review 1 — CHANGES_REQUIRED

Security passed. The UX reviewer reproduced Space taking the preview live from the new Camera button. Disabled placement labels were too faint at both sizes. Scoped Outputs and both launchers to public controls, increased locked label contrast and size, added a placement readout and included keyboard activation and legibility assertions in the desktop workflow. The first run passed typecheck, lint (four existing warnings), build, 46 focused tests, two Electron tests and 3,672 unit tests with one skip. Camera enumeration initially returned blank IDs even after permission. The implementation therefore also limits device label access to the approving main document, with a new permission test and two simulated camera inputs.
