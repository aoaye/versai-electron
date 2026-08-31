# VRS-160 — Verify authoring fidelity, accessibility, migration, and performance

**Ticket:** VRS-160
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In progress
**Updated:** 2026-08-31

---

## Design Review

**Date:** 2026-08-31
**Tree:** `vrs-160` from latest `main` (post VRS-124 merge `718a1d6`)
**Verdict:** **Split** — do not implement as a single ticket. Acceptance criteria bundle at least five
independently reviewable concerns plus an epic-close gate. Per `agentic-review` / ticket-standard
("one ticket, one concern"), re-scope before writing suite code.

### Blocker status

| Ticket                                                        | Status      | Notes                                                               |
| ------------------------------------------------------------- | ----------- | ------------------------------------------------------------------- |
| VRS-122, VRS-123, VRS-124, VRS-154, VRS-157, VRS-158, VRS-159 | Complete    | Feature substrate is present                                        |
| VRS-091                                                       | Complete    | E2E harness exists; visual regression explicitly out of scope there |
| VRS-184                                                       | Not started | Real capability catalogue / evaluator does not exist yet            |
| VRS-215                                                       | Not started | Downstream AI authoring verification; blocked by this epic close    |

### Blast radius (if implemented as written)

| Area                     | Existing substrate (do not reinvent)                                                                                                                                         | New work this ticket would touch                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Deck migrate / parse     | `src/shared/slideDocuments/migrate.ts` (`LegacySlideDeck` L16–20, `migrateNativeDeckDocument` / `migrateDeckDocumentToLatest`), `parse.ts`, `compatibility.ts`, `project.ts` | Fixture corpus under `tests/fixtures/`; e2e migrate→save→reopen→present   |
| Display-template migrate | `src/shared/displayTemplates/migrate.ts`; unit coverage in `tests/unit/shared/displayTemplates.test.ts`                                                                      | Corpus entries for settings→template migration                            |
| Import / export          | `src/main/presentationImport.ts`; `src/shared/slideDocuments/importExport.ts` (missingFonts/Assets)                                                                          | Round-trip e2e; checked-in synthetic `.pptx`/deck JSON (none today)       |
| Compositor / outputs     | `SlideStageContent.tsx`; `AudienceApp` / `StageApp` / `StreamApp`; `outputPayloads.ts`; workspace Preview                                                                    | Visual baseline matrix × aspect families                                  |
| Authoring UI             | `SlideDeckEditor.tsx`, `DesignCanvas.tsx`, rich-text / format toolbar / inspectors, `DisplayTemplateEditor.tsx`, `DesignResourcesPanel.tsx`, pagination carousel             | Keyboard-only and Unicode/IME e2e paths                                   |
| Measurement boundary     | `tests/unit/shared/textMeasurementBoundary.test.ts` L35–45 (compositor must not measure/fit/paginate)                                                                        | Live-isolation benches that exercise runtime, not only static grep        |
| E2E harness              | `playwright.config.ts` L1–13; `tests/e2e/helpers/launchElectron.ts` L15–54; smoke specs only                                                                                 | Shared fixture loaders; authoring helpers; screenshot config              |
| Capability markers       | Widespread `data-capability-gate="none"`; unit asserts in rich-text / VRS-158 / template editor tests                                                                        | Static audit + “fresh profile” e2e; **not** a parallel entitlement system |
| Perf                     | `src/renderer/src/boot/perfMetrics.ts` (diagnostics); retrieval `scripts/retrieval-benchmark/` (Epic 25 — unrelated)                                                         | Authoring/live budgets + hardware profile in log                          |

Files that would be **added** (indicative): `tests/fixtures/decks/**`, `tests/e2e/helpers/fixtures.ts`, visual snapshot dirs, new e2e specs (migration, keyboard, a11y, recovery, capability), optional `scripts/authoring-benchmark/`, axe/devDependency if adopted.

### Duplication check

1. **DOM “parity” ≠ visual regression.** `tests/unit/richTextOutputParity.test.tsx` L27–58 asserts shared `textContent` via `SlideStageContent`; `TemplatePreviewFixtures.tsx` feeds in-editor previews. Ticket decision: “DOM snapshots alone do not verify presentation fidelity.” Do not promote these to AC evidence.
2. **Go-live fixture is legacy-only.** `tests/e2e/go-live.test.ts` L33–61 creates `JSON.stringify([{ id, text }])`, not `NativeDeckDocument` schemaVersion 2. Extending that path without a native corpus misses Epic 26 migrate/project paths (`migrate.ts`, `projectNativeDeckForPresentation`).
3. **Two migrate surfaces.** Deck (`slideDocuments/migrate.ts`) and display templates (`displayTemplates/migrate.ts`) are correct separate modules; the corpus must cover both, not fold them into one helper.
4. **Capability system.** Do not invent a second catalogue. Until VRS-184 ships, Core Free proof is: marker/`data-capability-gate="none"` audit, static grep that no paid-gate helpers appear on Epic 26 authoring paths, and e2e that a clean userData profile can author/present. Real entitlement evaluation stays Epic 34.
5. **Benchmarks.** Do not reuse `scripts/retrieval-benchmark/` or ASR paint notes for authoring/live budgets.

### Interface proposal (after split — named explicitly)

Shared foundations (land once, consumed by child tickets):

- `tests/fixtures/decks/` — synthetic legacy / native v1→v2 / rich-text multi-element / generated-content / malformed / future-schema / RTL-Unicode JSON (and optional tiny synthetic PPTX).
- `tests/e2e/helpers/fixtures.ts` — load corpus into temp userData; open deck; save; reopen; take live; capture Audience/Stage/Stream pages.
- Playwright visual config — `expect.toHaveScreenshot` (or agreed pixel tool), snapshot directory, aspect matrix helpers; extend `playwright.config.ts` (today has no screenshot settings — L1–13).

Per concern (recommended ticket boundaries):

| Proposed concern                                   | Interfaces / deliverables                                                                                                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A — Migration & recovery corpus**                | Fixture set + e2e migrate/save/reopen/present; malformed/future → `compatibility` UI; missing font/asset recovery without live crash                                                                               |
| **B — Visual compositor baselines**                | Rendered baselines for Preview / Audience / Stage / Stream × supported aspect families; fail on pixel/layout drift                                                                                                 |
| **C — Keyboard, a11y, complex script**             | Keyboard-only authoring→present e2e; named RTL / combining / emoji / IME tests; optional axe on authoring shells                                                                                                   |
| **D — Performance budgets**                        | Baseline run on documented hardware; thresholds recorded in that ticket’s log **before** CI gates; large-deck / undo-redo / template-preview / live-isolation benches; extend boundary tests with runtime evidence |
| **E — Core Free audit**                            | Grep/marker audit of Epic 26 authoring surfaces; fresh-profile create/edit/save/export/reopen/present for every Epic 26 artifact type; document VRS-184 handoff                                                    |
| **F — Epic close (narrowed VRS-160 or successor)** | Depends on A–E; independent UX/correctness/edge/perf/testing/architecture/consistency reviews with evidence; quality gates                                                                                         |

### Edge cases / failure modes

- Legacy flat slides, layout-image/text groups (`LEGACY_*` constants in `migrate.ts` L26–29), and already-native schemaVersion 2 decks.
- Future / unknown schema → compatibility mode; must not mutate live output payload.
- Missing fonts/assets on import and on reopen after delete-from-disk.
- Empty deck, zero slides, locked/grouped elements under keyboard reorder.
- IME composition interrupted by undo/save; RTL bidi + emoji ZWJ + combining marks in rich text and split-rules paths.
- Large decks: editor history growth, template multi-output preview cost, measurement thrash — must not enter per-frame live compositor (reinforce `textMeasurementBoundary.test.ts` L35–45 with runtime isolation).
- Insufficient space / overflow pagination: carousel navigation still keyboard-reachable (VRS-122 substrate).
- “Core Free profile” without VRS-184: cannot assert evaluator decisions; only absence of gates + functional access.
- Visual baselines flake on font/OS differences — pin fonts in fixtures and record OS/DPI in log.
- Hardware profile unset: **no performance thresholds may be fixed until a baseline run is recorded** (ticket decision).

### Test plan (by layer, after split)

**Unit (extend existing):** migration corpus driven through `migrateDeckDocumentToLatest` / parse / compatibility; importExport missing-asset reports; static capability-gate audit; keep boundary grep tests.

**Component:** rich-text RTL/IME already partially covered (`tests/unit/components/richTextEditor.test.tsx`); add recovery UI states; do not treat as visual AC.

**E2E (new):** migration round-trip; keyboard authoring path; Unicode scenarios; Go Live with native fixtures; optional screenshot suite; fresh userData Core Free smoke across artifact types.

**Perf:** dedicated benchmark script or Playwright timings; thresholds only after baseline; CI gate on the budgets ticket.

**Independent reviews:** required on the epic-close ticket only after A–E land; UX + consistency + output-rendering reviewers for shared compositor / live path changes.

### Size / split recommendation

**Too large as written.** Eight AC bullets span infrastructure invention (visual harness deferred from VRS-091 L129), corpus assembly, a11y e2e, perf science, and commercial-gate audit. Implementing together would produce an unreviewable mega-diff and conflate failures across owning tickets.

**Recommended action before any suite code:**

1. Split into tickets A–E above (assign new VRS numbers; wire `Blocked by` / `Blocks` both ways).
2. Narrow VRS-160 to epic-close gate **F** (or supersede with a new close ticket and annotate this file).
3. For Core Free AC: accept convention/static + fresh-profile e2e until VRS-184; note soft dependency in child ticket E.
4. Performance child ticket must record hardware profile + baseline numbers in its design/implementation log **before** locking thresholds (cannot invent numbers in this review without a run).

### Performance thresholds

**Not fixed in this design review.** No authoring/live baseline exists on a documented hardware profile in-repo. Child ticket D owns the baseline run and then records thresholds in its log before implementation review.

### Overall verdict

**Split.** Feature blockers for Epic 26 are Complete; verification demand is real; the ticket as scoped violates one-concern and would mix greenfield harness work with epic closure. Stop before implementation until the split is approved and tickets are filed.

---

## Parked (2026-08-31)

User directed: park VRS-160 and start VRS-133. Design-review **Split** verdict stands; no suite code was written. Resume by approving child tickets A–F, then continue from this log — do not delete the log or reset status to `Not started`.
