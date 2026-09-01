# VRS-178 NDI benchmark spike (throwaway)

Isolated harness for measuring native NDI High Bandwidth SDR send on VersAI target platforms.
**Do not import this folder from `src/main`, `src/renderer`, or `src/shared`.**
`electron-builder.yml` excludes `scripts/ndi-benchmark/**` from the shipped app.

Product decision outputs live in `docs/tickets/logs/vrs-178-log.md` (go/no-go table + Base vs Advanced).

## Quick start (Linux x64)

```bash
# From repo root
bash scripts/ndi-benchmark/setup-sdk.sh
npm --prefix scripts/ndi-benchmark install
npm --prefix scripts/ndi-benchmark run build-native
npm run spike:ndi
```

Optional long soak (60s default sustained case; use a machine you can leave running for 2h with `--case` + higher `--seconds` via native binary):

```bash
npm run spike:ndi -- --sustained
```

Windows / macOS: install the NDI SDK from ndi.video, set `NDI_SDK_DIR`, adapt `native/Makefile` or build with the SDK examples toolchain, then run the same `npm run spike:ndi`.

## What is measured

| Case id                             | Intent                      |
| ----------------------------------- | --------------------------- |
| `720p60-opaque`                     | Baseline cadence            |
| `1080p30-opaque` / `1080p60-opaque` | Primary service resolutions |
| `1080p60-alpha`                     | BGRA alpha                  |
| `1080p60-multisend-2`               | Two simultaneous sends      |
| `4k30-opaque`                       | Representative 4K           |
| `1080p60-sustained-short`           | 60s soak (`--sustained`)    |

Each run emits frame-interval p50/p95/p99, achieved FPS, and optional **local find+recv** verification (real NDI receive path, not inferred from send return codes).

## Reading results

- `results/ndi-matrix-*.json` — per-case metrics
- `results/platform-table-*.json` — PASS / CONDITIONAL / DEFER per OS/arch
- Unmeasured platforms are **DEFER** with remediation — never invented PASS

## Production UI

This spike must not enable or advertise NDI in the VersAI UI. That is VRS-179.
