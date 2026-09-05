# Post-service speaker recognition evaluation procedure (VRS-279)

This document is the **procedural** gate checklist. CI automates the
synthetic regression for `manual_baseline` only. Do **not** invent packaged
OS PASS numbers, real-model PASS numbers, or live-recognition PASS numbers.

## Pins (synthetic regression)

| Pin                  | Value                                                                     |
| -------------------- | ------------------------------------------------------------------------- |
| Corpus               | `fixtures/synthetic-corpus.v1.json` (procedural, 8 enrolled + 4 open-set) |
| Policy               | `capability-policy.v1.json` (`policyVersion: v1`)                         |
| Thresholds           | `thresholds.v1.json` (`thresholdsVersion: v1`)                            |
| Selected profile     | `src/shared/speakerRecognition/recognitionProfile.ts` (`v1.0.0`)          |
| Model (CI)           | `none-shipped`                                                            |
| Runtime              | `nodejs-tsx-offline`                                                      |
| Evidence designation | `synthetic-regression-only`                                               |

## Selected profile decision (frozen)

| Profile               | Decision        | Notes                                                            |
| --------------------- | --------------- | ---------------------------------------------------------------- |
| `manual_baseline`     | **PASS**        | Reviewer assigns turns; zero fabricated biometric recognition    |
| `hash_embedding_stub` | **DEFER**       | Stub over synthetic vectors; not a real speaker representation   |
| `enrollment_agg_stub` | **DEFER**       | Same limitation as the hash stub with centroid aggregation       |
| `real_model_shipped`  | **UNAVAILABLE** | No model in the app; packaging + licence + drift/open-set is new |

**Selected profile:** `manual_baseline`
**Recognition capability:** `BLOCKED`
**Suggestion-only mode:** true (never mutates identity without reviewer accept)
**Fallback for UNAVAILABLE/BLOCKED/DEFER:** `manual_baseline`
**Live recognition:** disabled (`liveRecognition.allowed: false`)
**VRS-280 status:** **remains blocked** until a real profile PASSes in an
independent ticket.

**Privacy:** audio + embeddings + templates never leave the device;
templates are excluded from telemetry/export; voice enrolment consent
(VRS-277) _and_ retained-recording opt-in (VRS-141) required; leakGuard
trips on any outbound network attempt.

## Metrics reported

- **FAR** — False accept rate at the equal-error operating point
- **FRR** — False reject rate at the equal-error operating point
- **EER** — Equal error rate (mean of FAR / FRR at the crossover)
- **Top-1 / Top-5** — Closed-set identification accuracy
- **Open-set unknown reject** — fraction of unknown-speaker trials the
  profile correctly rejected
- **Open-set unknown false accept** — fraction of unknown-speaker trials
  the profile silently accepted as an enrolled speaker
- **Calibration error** — expected calibration error over 10 bins of the
  top-1 confidence axis
- **Session drift** — FAR delta between `sameSession` and `nextMonth`
- **Latency (ms per audio second, p95)** — enrol+score time normalised
  by audio duration
- **RSS bytes / disk bytes / package delta bytes** — resource footprint
  estimates
- **Per-condition breakdowns** — mic, room, noise, session age, language

## Licence and deletion

- Corpus: procedurally generated — **licence n/a** (no third-party media,
  no copyrighted speech, no consented recordings in CI).
- Adapters: in-tree — VersAI licence.
- Real model: **UNAVAILABLE** — no licence obligation to review because
  nothing is shipped.
- Deletion path: `deleteTemplate(speakerId)` drops a single template;
  `deleteAllTemplates()` clears the whole adapter cache. The harness
  asserts every adapter reports `templatesEmpty()` at end of run and
  flips `templatesDeletedAfterRun: false` if not. VRS-277 identity
  deletion generation and consent revocation must cascade to VRS-280
  templates when they exist.

## Commands

```bash
# Fixture byte parity
npm run benchmark:recognition -- --validate-only

# Synthetic harness + capability gate evaluation
npm run benchmark:recognition:gates

# Or explicitly:
npm run benchmark:recognition -- --evaluate-gates
```

## Procedural gates (DEFER / BLOCKED until run)

| Gate                     | Decision | How to complete                                                                            |
| ------------------------ | -------- | ------------------------------------------------------------------------------------------ |
| `packagedWindows`        | DEFER    | Packaged app: exercise recognition harness on retained recordings; record in ticket log    |
| `packagedMacOS`          | DEFER    | Same checklist on macOS                                                                    |
| `packagedLinux`          | DEFER    | Same checklist on Linux                                                                    |
| `consentedEnrolmentSoak` | DEFER    | Consented reviewer enrolment soak; local only, not a CI gate                               |
| `realModelPackagingSoak` | BLOCKED  | Requires an independent ticket to select a model, verify licence + drift + open-set + soak |
| `liveRecognition`        | BLOCKED  | Live recognition is not shipped in v1                                                      |

## Template inversion / attack surface

The harness bundles a static attack-surface table (`attackSurface.ts`) and
renders it into every markdown report. Any real profile shipped in a
future ticket must append entries or supersede this file before it can be
enabled. Highlights:

- **Template inversion (high)** — templates never leave the device;
  excluded from telemetry/export; deletion cascades from VRS-277 identity
  deletion + consent revocation.
- **Replay attack (high)** — recognition remains suggestion-only in v1
  (BLOCKED); VRS-280 must add liveness/challenge before enabling.
- **Open-set blindspot (high)** — enforced via
  `minOpenSetUnknownReject` + `maxOpenSetUnknownFalseAccept` alongside
  FAR/FRR.
- **Reporting leak (high)** — report schema forbids vectors; scoring
  layer scans for large numeric arrays and flips
  `templateVectorLeakedInReport`.

## Fail-closed / honesty rules

- Unsupported native/runtime combinations report **UNAVAILABLE** /
  **BLOCKED** and the app falls back to manual assignment — never
  fabricates a speaker match.
- No-pass on any automatic profile keeps `manual_baseline` as the safe
  default and `recognitionCapability: 'BLOCKED'`; thresholds are never
  lowered to "make a profile PASS".
- Synthetic PASS ≠ packaged PASS.
- The harness never claims a packaged OS PASS or a real-model PASS.
- Any adapter attempting a `fetch` / `http.request` / `https.request`
  trips the leak guard, sets `leakGuardTripped: true`, and exits the CLI
  non-zero.
- Any adapter that returns without dropping its template cache fails the
  `templatesDeletedAfterRun` gate.

## Out of scope

- Production enrolment / recognition wiring → VRS-280
- Bounded reviewed adaptation profiles → VRS-281
- Live recognition → separate ticket not yet scoped
