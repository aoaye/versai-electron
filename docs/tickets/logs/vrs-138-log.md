# VRS-138 — Add transcript normalization and stabilization

**Ticket:** VRS-138
**Epic:** 28 — Live Audio & Transcription
**Status:** In review
**Opened:** 2026-08-19

## Design Review

**Date:** 2026-08-19
**Tree:** `vrs-138` from `origin/main` at `2088c10` (VRS-137 merged, PR #55)
**Verdict:** **Proceed as scoped.** Stabilizer lives in main, consumes VRS-137 hypotheses, exposes display + retrieval tiers. No panel UI. AlignAtt is a documented stub (VRS-134 did not select it for v1).

### Blast radius

| Module                                                       | Why                                                              |
| ------------------------------------------------------------ | ---------------------------------------------------------------- |
| **New** `src/shared/transcriptStabilization.ts`              | Snapshot, revision, policy ids, two-tier types                   |
| **New** `src/main/transcription/normalizeEnglish.ts`         | English whitespace / optional fillers / light casing             |
| **New** `src/main/transcription/policies/localAgreement2.ts` | Word-level LCP of last two hypotheses                            |
| **New** `src/main/transcription/policies/alignAttStub.ts`    | Explicit unimplemented adapter                                   |
| **New** `src/main/transcription/transcriptStabilizer.ts`     | Policy adapter + dual-tier snapshots                             |
| `src/main/ipc/handlers/transcription.ts`                     | Ingest hypotheses; emit `transcription:stabilized`; get snapshot |
| `src/main/ipc/handlers/audio.ts`                             | Reset stabilizer with VAD session / pause                        |
| `src/shared/ipc/versaiApi.ts` + preload                      | `onStabilized` / `getStabilized`                                 |
| Tests under `tests/unit/transcription/`                      | Scripted LA-2 sequences, revision, tail vs committed             |

**Must not touch:** live transcript panel (VRS-139), retrieval search trigger (VRS-142), utility ASR internals, output compositor.

### Duplication check

- Do not reimplement decode policy (that is VRS-137 `DecodeScheduler`). Stabilizer consumes `TranscriptionHypothesis` text.
- Do not put LA-2 in the renderer. Ticket rejected renderer placement.
- Keep raw `transcription:hypothesis` for diagnostics; UI contract is the stabilized snapshot.

### Interface proposal

```text
TranscriptionHost.onHypothesis
  → TranscriptStabilizer.ingest
      → display { committedText, provisionalTail }  // tail excludes committed
      → retrieval { committedText }                 // v1 delay = 0, same commit
      → revision when committedText changes
  → IPC transcription:stabilized (operator window only)
```

- Default policy: **local-agreement-2**. Word LCP of the last two hypotheses when they share a prefix; when they share none (typical of non-overlapping 500 ms windows), freeze the previous hypothesis into committed and start a new provisional tail. `final` appends to frozen committed and starts a new utterance.
- AlignAtt: stub adapter; VRS-134 selected Moonshine windowed decode, not AlignAtt.
- Two-tier types always present even though v1 retrieval equals display committed.

### Edge cases

- Empty / whitespace-only hypotheses: no emit.
- One hypothesis: all provisional, committed empty until a second agrees or `final`.
- Committed shrink (correction): emit `revision`.
- Start/stop / VAD reset / capture pause: reset stabilizer.
- Non-operator windows do not receive snapshots (same gate as hypotheses).

### Test plan

- Scripted LA-2 sequence: monotonic growing committed prefix.
- Provisional tail does not include committed words.
- Revision event when committed changes (extension and correction).
- AlignAtt stub does not throw; finals commit.
- IPC operator gate for `transcription:get-stabilized`.

### Too large?

No. Panel and search stay later tickets.

**Verdict:** Proceed with implementation.

## Implementation Review

### Iteration 1 — 2026-08-19 — **CHANGES_REQUIRED**

[Bugbot](910ebb29-8965-4b8b-ad38-651e8d73ebb8): LA-2 never commits non-overlapping windows; `final` leaked word count into the next utterance. [Security](a6c297d7-55c8-4555-a18a-96dacd49b16f): no medium+ IPC issues. [Dimensions](e68ce4c3-5f2d-4484-9363-1b119797d6d1): empty ingest still broadcast.

### Iteration 2 — 2026-08-19 — **CHANGES_REQUIRED**

Broken `normalizeEnglish.ts` (duplicate LCP / missing `capitalizeEnglish`) after a botched edit.

### Iteration 3 — 2026-08-19 — **PASS**

[Dimensions](9f927065-d6da-4f0b-a75e-f90b6c580f42): all seven PASS. Follow-up from [Bugbot](25d9aa5c-a9b4-4456-836c-794979a5fa75): reset stabilizer **after** host start/stop so detach finals cannot leave stale snapshots; broadcast empty snapshot on stop.

Quality gates: `npm run typecheck` 0; `npm run lint` 0; `npm test` 823 passed / 1 skipped.

## Implementation summary

Added `TranscriptStabilizer` in main between VRS-137 hypotheses and operator IPC. Default LocalAgreement-2: word LCP when consecutive hyps agree; freeze the previous window into committed when they do not (live 500 ms non-overlap). `final` appends and starts a new tail. Display `{ committedText, provisionalTail }` never duplicates committed in the tail; retrieval tier equals committed (delay 0). AlignAtt is a documented stub. Snapshot events go to the main window only; no transcript panel.
