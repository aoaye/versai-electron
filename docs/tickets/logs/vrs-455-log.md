# VRS-455

## Design Review

Independent design455 review selected shared viewer navigation, hydrated selections and a non-selecting Agenda insert (including empty plans). Preserve drafts, guard stale async operations, test both presentation modes, failed hydration, legacy plans and promotion versus Add. Two fresh reviewers and full CI required.

## Implementation review 1 — CHANGES_REQUIRED

Baseline reproduction in /tmp/vr455-red showed an undefined Agenda selection. Linux Electron also reproduced a blur resubmission replacing chapter 5 with 3. Removed redundant blur submission. Typecheck signature fixed in 3ac37ee8, typecheck and lint exited 0 (two existing warnings), build passed, 401 focused Jest and eight X11 flows passed. review455a and safety455a found viewport, missing legacy location, pending search and adjacent chapter-row selection gaps. Repeat with late selected verse visibility, post-promotion navigation and deferred loads.

## Implementation review 2 — CHANGES_REQUIRED

169a8691 fixed the first review findings. Confirmed continuous list measurement required correcting the initial estimated row position. Both modes now show Ephesians 6:13, allow advancing to 14 and restore 13. 407 focused tests, build, eight X11, typecheck and lint passed. review455b and safety455b flagged stale external preview state after changing books or translations, duplicated pending preview loads and a delayed Add after replacing a plan. Recheck all gates with new regressions.

## Implementation review 3 — CHANGES_REQUIRED

17c322f3 shares pending requests, resets after navigation and tests a manual ASV change and deferred Add. Typecheck, lint, build, 408 focused tests and eight X11 scenarios passed. review455c and safety455c raised a return from song preview, old continuous cross-chapter labels and concurrent non-selecting additions. Continue under the user's explicit queue-wide authorization for additional independent review rounds.
