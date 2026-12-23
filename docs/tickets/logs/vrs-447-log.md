# VRS-447

## Design Review

Independent design447 recommends one qualification workflow. Use electron-builder directory payload, launch with Playwright Electron in a disposable profile with restricted PATH, verify native architecture, real FFmpeg and FFprobe calls, SQLite, captions, missing tools, save and relaunch. Reuse existing E2E helpers. Avoid production bridge changes. CI matrix on ticket branch, PR and main with phase-only evidence, no personal data. Keep installer and device checks separate. Unit test reports and environment, native packaged workflows, typecheck, lint, Jest, build and fresh independent security and UX reviews required.

## Initial package review

The previous archive contained internal instructions, tests, coverage and local reports. Switched to an allowlist and checked the rebuilt app.asar root (node_modules, out, package.json, resources). Linux directory payload passed after correcting the test to load full song detail, since library list responses intentionally omit lyrics. First native trial on a49ea533 had Ubuntu passing, Windows cleanup masking a fallback phase error, and macOS queued when superseded. Expanded to actual NSIS and Debian installs plus copied native Mac bundles. Reuse shared subtitle fixture and check embedded MP4 captions and media-library duration. Additional work includes private profile cleanup and preserving the original failure.

## Implementation review 1 — CHANGES_REQUIRED

security447a and ux447a reviewed 2c607d34. Typecheck, lint (four existing warnings), build, 3762 tests (one skip), 13 focused tests, three lyric scenarios and Linux packaged smoke passed. Run 51324027867 failed on NSIS argument parsing and macOS ARM New Song discovery. Removed the redundant compression flag, opened Library from Workspace explicitly and separated navigation from tool availability. Added a smoke step timeout and phase diagnostics. Reports identify the attempted artifact and early phase, distinguish installation from manual upgrade and uninstall, and require successful cleanup. Added regression assertions. Local extracted Debian package passed on X11 with the revised navigation.

## Implementation review 2 — PASS

security447b and ux447b independently passed all seven dimensions at ea994f1c. Typecheck and lint passed (four existing warnings), 3762 unit tests passed with one skip, 14 focused tests passed, Electron production build passed, three lyric scenarios and all 66 X11 workflows passed. Local directory package passed including on a 1024×768 display. Run 51325385918 on 07bb2782 passed all 13 phases for Windows NSIS x64, Ubuntu Debian x64 and macOS Intel app bundle. Apple Silicon remained queued at review. Removed the temporary branch trigger. All PR jobs including Apple Silicon remain mandatory before merge.

## Completion summary

Qualified package contents, unpacked FFprobe and the desktop import and restart workflow with an empty PATH. Reports distinguish skipped manual checks from automated installation, including early failures and cleanup. See docs/desktop-qualification.md for the signed distribution, physical device, optional tool and hardware matrix. No claim of manual verification.

## PR runner availability

All three x64 native PR jobs and four standard checks passed. GitHub could not allocate a macOS 15 ARM runner in three PR attempts. Keep Intel on macOS 15 and use macOS 26 for Apple Silicon with identical checks. This revises only the CI host image and corresponding documentation. All jobs must pass before merge.

## PR timing regression

macOS 26 ARM passed on 51336679877. Intel job 158597253524 showed the welcome-overlay intercepting Workspace clicks after the optional dashboard helper returned. Require the clean profile dashboard to appear before proceeding, keeping the shared optional path for existing profiles. Recheck all gates with fresh independent reviews.
