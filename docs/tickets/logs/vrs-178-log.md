# VRS-178 Log

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed with soft-unblock of VRS-084.

### Blockers

| Ticket  | Status       | Notes                                                                                                                                        |
| ------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| VRS-057 | Complete     | Stream capture window exists                                                                                                                 |
| VRS-097 | Complete     | Shared compositor path                                                                                                                       |
| VRS-084 | Soft-unblock | Stub ticket; WorkspaceFooter no longer claims NDI; `isNdiConnected` dormant and unused. Honest connection UI for real NDI lands with VRS-179 |

### Blast radius

| Area               | Touch                                                                              |
| ------------------ | ---------------------------------------------------------------------------------- |
| New isolated spike | `scripts/ndi-benchmark/**` (mirror `transcribe-spike`)                             |
| Packaging          | Exclude spike from `electron-builder.yml` `files`                                  |
| Production `src/`  | **None** — AC forbids UI claiming NDI from this spike                              |
| Native             | Local C++ harness linked to NDI base SDK (dynamic `libndi`); vendor SDK gitignored |

### Duplication

No in-repo NDI send path. Reuse spike conventions from `scripts/transcribe-spike` (platform table, metrics JSON, README how-to-rerun). Do not wire Stream/compositor.

### Interface proposal

- `scripts/ndi-benchmark/setup-sdk.sh` — download/extract NDI SDK v6 (Linux) or point `NDI_SDK_DIR`
- `native/versai_ndi_harness.cpp` — clocked send (BGRA/PCM), optional local find+recv verify, JSON metrics line
- TS orchestrator — matrix configs → `results/` + `platform-table-*.json` with PASS / CONDITIONAL / DEFER
- Decision doc section in this log: Base vs Advanced, redistribution, attribution

### Edge cases

- Missing SDK → `skipped-missing-sdk` / DEFER (never invent PASS)
- Avahi/firewall blocking discovery → CONDITIONAL with evidence
- Multi-arch: Linux x64 measured here; win-x64 / mac-x64 / mac-arm64 DEFER until runners available
- Sustained 2h: explicit CLI flag; default matrix uses short + optional long profile
- No production UI / entitlement claims

### Test plan

- Unit: schema, platform-table merge, fixture/config validation (no SDK)
- Integration: harness dry-run without SDK exits non-zero with clear status
- Manual/matrix: Linux x64 short matrix with local recv verify when SDK present
- Out of band: Windows/macOS runners + 2h sustained before VRS-179 production enablement

### Soft-unblock VRS-084

Footer already honest (no “NDI Active”). Remaining stub debt does not block measuring native send.

## Implementation summary

**Date:** 2026-09-01

### Shipped

- Isolated spike `scripts/ndi-benchmark/` (excluded from electron-builder)
- `setup-sdk.sh` downloads NDI SDK v6 Linux; `native/versai_ndi_harness` sends BGRA+PCM with optional find+recv verify
- TS orchestrator matrix + platform PASS/CONDITIONAL/DEFER table; Base SDK decisions in `src/decisions.ts`
- Unit tests for schema/platform table; `npm run spike:ndi`

### Linux/x64 evidence (this host)

| Case                       | Status | Notes                                      |
| -------------------------- | ------ | ------------------------------------------ |
| 720p60 / 1080p30 / 1080p60 | ok     | Local recv verified                        |
| 1080p60 alpha              | ok     | BGRA alpha                                 |
| 1080p60 ×2 sends           | ok     | Multi-send                                 |
| 4K30                       | ok     | Representative 4K                          |
| 1080p60 sustained 60s      | ok     | Soak path; 2h overnight command documented |

### Go / no-go

| Platform    | Verdict   | Notes                                    |
| ----------- | --------- | ---------------------------------------- |
| linux/x64   | **PASS**  | Base SDK HB SDR send viable for VRS-179  |
| windows/x64 | **DEFER** | Same harness; needs Windows runner + SDK |
| macos/x64   | **DEFER** | Same harness; needs mac runner + SDK     |
| macos/arm64 | **DEFER** | Same harness; needs mac runner + SDK     |

### Decisions for VRS-179

- **Base SDK** only for launch; Advanced not required for HB SDR BGRA + PCM
- Dynamic load / redistributable runtime; attribution when production UI ships
- No production UI advertising from this spike

### Gates

`npm run typecheck`, `npm run lint`, `npm test` (includes `ndiBenchmark` unit tests).
