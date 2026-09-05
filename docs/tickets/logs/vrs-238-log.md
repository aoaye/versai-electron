# VRS-238 — Define managed catalogue, manifest, package, and trust contracts

**Ticket:** VRS-238 | **Epic:** 40 | **Status:** Complete

## Design Review

**Date:** 2026-09-05 | **Tree:** `vrs-238` from `origin/main` at `4e9928b`
**Verdict:** Proceed — shared contracts only (types + validation + trust honesty). No providers, download, install, IPC, or UI.

### Blast radius

| Area                                   | Change                                                                                        |
| -------------------------------------- | --------------------------------------------------------------------------------------------- |
| **New** `src/shared/managedContent/**` | Types, parse/validate, trust, dependency cycles, last-usable / pin / revoke / supersede rules |
| **Optional** `src/shared/crypto/**`    | Extract canonicalizeJson + Ed25519 verify; entitlements re-export                             |
| Tests                                  | `tests/unit/managedContent/**`                                                                |
| Barrel                                 | `src/shared/index.ts`                                                                         |

**Do not touch:** updateManager, modelManager, bibleIO, capabilities/entitlements evaluators (reference only), preflight catalogue, renderer/IPC.

### Duplication

Reuse entitlements signing primitives — extract shared crypto if package verify would copy `canonicalizeJson` / Ed25519. Do not invent a second entitlement evaluator; link via `CapabilityKey`.

### Interface proposal

`ManagedChannelKind`, `CatalogueEntry`, `ImmutableArtifact`, `SignedPackageManifest`, `PackageCompatibility`, `PackageDependency` + `detectDependencyCycles`, `PackageEntitlementRequirement`, territory/provenance, revocation/withdrawal/supersession/pin, `InstalledPackageState`, `PackageTrustLevel`, `evaluatePackageTrust`, parse/validate with fail-closed unknown versions and additive-field round-trip, `assertCoreNotRemotelyReclassified`.

### Edge cases

Unknown version/type → reject; unsigned never auto-entitled; unknown key → not trusted; tamper → fail; dependency cycle → detect; last-usable revoke refuse; pin beats supersession; Core Free remote reclass → hard reject; channel identities stay separate.

### Test plan

Unit only: contract distinctions, compatibility, round-trip, trust fixtures, cycles, last-usable, core reclass. No component/e2e in 238.

### MVP cut

Ship contracts + validators + trust honesty. Defer providers (239), download (240), install (241), policy UI (242), offline import UX (243), adapters (244).

### Not Blocked

VRS-184 Complete.

## Implementation notes (MVP)

**Date:** 2026-09-05

Shipped shared contracts + pure validators + trust honesty per design review.

- Extracted `src/shared/crypto/` (`canonicalizeJson` barrel-safe; `ed25519` deep-import). Entitlements `signing.ts` consumes shared Ed25519 helpers.
- Added `src/shared/managedContent/**` (types, parse, dependencies, lifecycle, coreGuard; `trust.ts` Node-only deep path).
- Barrel: `src/shared/index.ts` exports `crypto` + `managedContent` (renderer-safe only — trust not re-exported).
- Tests: `tests/unit/managedContent/**` — 14 passed.
- No providers/download/install/IPC/UI; no adapters; no second entitlement evaluator; test fixture keys only.

## Implementation Review — Iteration 1

**Date:** 2026-09-05 | **Verdict:** CHANGES_REQUIRED

Lint unused `artifactBytes`; Ed25519 still duplicated in entitlements vs crypto; quality-gate AC open. Bugbot: no bugs.

## Implementation Review — Iteration 2

**Date:** 2026-09-05 | **Verdict:** PASS

Removed unused var; prettier --fix; routed entitlements signing through `crypto/ed25519`. All seven dimensions PASS. Bugbot: no bugs.

## Completion Summary

**Date:** 2026-09-05

Shipped Epic 40 managed-content contracts:

- `src/shared/crypto/` — shared canonicalize + Ed25519 (deep-import for Node crypto).
- `src/shared/managedContent/**` — catalogue/manifest/artifact/install/policy/entitlement types; parse fail-closed; lifecycle last-usable/pin/revoke; core reclass guard; trust honesty.
- Unit suite covering ACs; entitlements regression green after crypto extract.

**Quality gates:** typecheck exit 0; lint exit 0; npm test 407 suites / 2694 tests passed.

**Deferred:** providers (239), download (240), install (241), policy UI (242), offline import (243), channel adapters (244).
