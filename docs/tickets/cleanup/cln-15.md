### CLN-15 — Prune dead code & move verification harnesses out of `src/shared/`

**Epic:** Consolidation & Clean-up (Wave 5)
**Status:** Not started
**Blocked by:** CLN-03
**Blocks:** None

### Background

1. `services`/`service_items` tables and `serviceRepository.ts` are unused in production; `presentationStore` has dead timer state (`countdownDuration`, `startTimer`, etc.); 40+ D7 IPC endpoints have zero callers in `src/renderer/`.
2. 30 files (~5,600+ lines) in `src/shared/` (`serviceUnderstanding/replay`, `serviceUnderstanding/gates`, `epic33Verification`, `archiveRetrievalGates`, `diarizationGates`, `recognitionGates`) are pure test/benchmark harnesses with zero production callers.

### Proposal

- Retire unused `services`/`service_items`/`serviceRepository` and dead `presentationStore` timer fields.
- Decide with product owner which of the 40+ UI-less D7 endpoints to wire vs prune.
- Move `replay/`, `gates/`, and `epic33Verification/` out of `src/shared/` into `tests/` / `scripts/`.

### Acceptance criteria

- [ ] Production `src/shared/` contains no test-only replay/gate harnesses.
- [ ] `npm run typecheck`, `npm run lint`, and `npm test` pass.
