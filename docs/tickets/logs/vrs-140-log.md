# VRS-140 — Add transcription context layers

**Ticket:** VRS-140
**Epic:** 28 — Live Audio & Transcription
**Status:** Complete
**Opened:** 2026-08-19

## Design Review

**Date:** 2026-08-19
**Tree:** `vrs-140` from `origin/main` at `d0d8994` (VRS-139 merged, PR #58)
**Verdict:** **Proceed as scoped.** Provider-independent layered context; Moonshine v1 advertises `contextPrompt: false` and no-ops updates without error.

### Blast radius

| Module                                                        | Why                                                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **New** `src/shared/transcriptionContext.ts`                  | Layers + merged `TranscriptionContext` + merge helper                                |
| `src/shared/transcription.ts`                                 | Optional `updateContext` on `TranscriptionEngine`                                    |
| **New** `src/main/transcription/transcriptionContextStack.ts` | Stack state; scripture book aliases from VRS-111                                     |
| `bookAliasRepository.ts`                                      | `listBookDisplayNames` for global scripture vocabulary                               |
| `transcriptionHost` + utility protocol/entry                  | `updateContext` without restart                                                      |
| `decodeScheduler` / Moonshine                                 | Capability-aware no-op                                                               |
| IPC / preload / `VersaiTranscriptionApi`                      | `transcription:update-context`, `get-context`                                        |
| Renderer hook                                                 | Push session/mode/current/recent from service flow + stabilizer                      |
| Tests                                                         | Merge precedence; scripture books; unsupported no-op; session update without restart |

**Must not:** restart engine on plan title change; inject entire Bible text; retrieval query context (VRS-142); multilingual (VRS-149).

### Duplication check

- No existing context stack. Reuse `book_aliases` DISPLAY_NAME (VRS-111), not a hardcoded book list in the engine.
- Do not duplicate stabilizer committed text; read via `getStabilized` / store snapshot in the renderer hook.

### Interface proposal

```text
Renderer (service flow + recent committed)
  → transcription:update-context { layers }
Main TranscriptionContextStack
  → merge GLOBAL/SESSION/MODE/CURRENT/RECENT
  → when mode=scripture: vocabulary includes book display names
  → TranscriptionEngine.updateContext?(merged)  // no-op if unsupported
```

Precedence (build order, later layers win on conflict / append for vocabulary):
`global → session → mode labels → current → recent`.

### Edge cases

- Engine not running: stack still accepts updates; applies on next start if we pass last context… Prefer: store last merged context; `start` applies if engine supports it; `updateContext` while running forwards.
- Unsupported backend: resolve successfully, leave capabilities flag false.
- Empty layers: empty vocabulary/prompt, no throw.
- DB unavailable in unit tests: inject book names into builder.

### Test plan

- Unit: merge precedence and scripture-mode book aliases in payload.
- Host/engine: unsupported `updateContext` does not throw; session layer change does not call `start` again.
- No e2e required for v1 (Moonshine ignores context).

**Verdict:** Proceed.

## Implementation Review — iteration 1

**Date:** 2026-08-19
**Reviewers:** Bugbot, security-review, independent generalPurpose
**Overall:** **CHANGES_REQUIRED** (Performance, Edge cases)

Quality gates (pre-fix): typecheck 0; lint 0; tests ~883 passed.

### Findings

1. Recent-layer updates on every stabilizer snapshot (including provisional-only) caused live-path IPC.
2. Vocabulary `.slice(0, max)` dropped later layers (current/recent) under scripture book load.
3. Stale `recent` tokens survived capture stop/restart.

Security: no medium+ issues.

### Fixes applied

- Gate recent updates on `snapshot.revision`.
- Cap vocabulary from the tail; `uniqueLastWins` de-dupe.
- Clear `recent` in `TranscriptionHost.stop`.

## Implementation Review — iteration 2–3

**Date:** 2026-08-19 / 2026-08-20
**Overall after liveId fix:** **PASS**

Additional Bugbot finding: mode/current used `activeId` (preview) instead of `liveId`. Fixed with `focusId = liveId || activeId` and regression test.

Final quality gates: typecheck 0; lint 0; `npm test` 140 passed / 887 tests / 1 skipped.

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

Security: no medium+ issues. Bugbot: no bugs after liveId fix.

## Summary (ready for merge)

Shipped layered `TranscriptionContext` (global/session/mode/current/recent) with VRS-111 book display names in scripture mode, IPC update/get without engine restart, Moonshine no-op when unsupported, and renderer push from agenda + committed revisions. Context follows live agenda item over preview selection.

## Completion Summary

**Merged:** 2026-08-20 — PR #61 (`b5dec2f`)

Layered transcription context with scripture book aliases, session updates without ASR restart, Moonshine no-op, liveId-preferred mode/current, revision-gated recent tokens. Implementation review PASS after several defect iterations.
