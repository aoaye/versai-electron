# VRS-461 Log

## Design Review (2026-12-25)

### Blast radius

- **New isolated shared module:** `src/shared/liveSuggestions/voiceDirectiveBenchmark.ts` — pure types, labeled shadow-mode evaluation corpus, reusable `VoiceNavigationCueGuard`-backed replay engine, and metric aggregator. **Zero imports from presentation, output, or audio stores** (guarantees zero presentation writes).
- **New unit test suite:** `tests/unit/liveSuggestions/voiceDirectiveBenchmark.test.ts` — tests replay metrics, validation/deduplication preservation, abstention on weak/quoted/negated/commentary cues, unfiltered vs filtered comparison, and zero presentation capability.
- **No production live behavior changed.** `src/shared/liveSuggestions/voiceNavigationCues.ts` and `src/renderer/src/hooks/useFastPass1LiveActions.ts` remain untouched.

### Duplication check

- Reuses `detectVoiceNavigationCue` and `VoiceNavigationCueGuard` directly from `src/shared/liveSuggestions/voiceNavigationCues.ts` instead of duplicating grammar or cooldown logic.
- Reuses `matchInstalledTranslation` directly for translation validation and canonical code normalization.

### Interface proposal

- `VoiceDirectiveExample`: labeled cue with category (`positive` | `negative` | `quoted` | `negated` | `corrected` | `commentary` | `compound`), utterance text, context (`liveScriptureRef`, `recentSpeech`, `installedTranslations`, `elapsedMs`), expected intent/slots or `null` (abstention).
- `ShadowDirectiveCandidate`: typed intent + slots + `confidence` + `action` (`execute_shadow` | `suggest` | `abstain`).
- `ShadowModeClassifier`: pluggable evaluator `(example) => ShadowDirectiveCandidate`.
- `runVoiceDirectiveReplay(examples, classifier, options)`: runs isolated replay enforcing `VoiceNavigationCueGuard` duplicate suppression / cooldown (`VOICE_CUE_COOLDOWN_MS`, bounded 64-entry FIFO eviction) and computes `falseActivationsPerHour`, `misses`, `intentAccuracy`, `slotAccuracy`, latency (`p50`/`p95`), `cpuTimeMs` (`process.cpuUsage()` delta), and `rssDeltaBytes`.
- `compareFilteredVsUnfiltered(unfiltered, filtered)`: compares a semantic pre-filtered approach against an unfiltered approach to expose misses introduced and false activations prevented by the filter.
- `createCachedExampleSimilarityClassifier`: held-out paraphrased intent-example token Jaccard similarity proxy with `execute_shadow` / `suggest` / `abstain` thresholds (no verbatim corpus leakage).

### Hardware, Contention & Reuse Assessment

- **Available in this run:** CPU (`process.cpuUsage()` delta), RAM (`process.memoryUsage().rss` delta), and deterministic latency (`performance.now()`).
- **Unavailable in this run:** Local GPU/NPU, embedding model weights, and instruction SLM GGUF weights (`granite-4.0-h-1b` / `qwen3-1.7b`) are unavailable while `huggingface.co` is experiencing an outage. Concurrent live ASR + retrieval contention measurements require those models and must be completed once Hugging Face recovers (tracked alongside `VRS-366`).
- **Reuse assessment:** The shadow-mode replay contract (`ShadowModeClassifier` + bounded guard + `execute_shadow`/`suggest`/`abstain` routing + `compareFilteredVsUnfiltered`) is domain-agnostic and directly reusable for lyrics cues, agenda transitions, media triggers, archive markers, and service intelligence suggestions without coupling to presentation output.

## Implementation Review

### Pass 1 — `CHANGES_REQUIRED`

- Findings: log described char-trigram/cosine & `compareApproaches` instead of `jaccardSimilarity` & `compareFilteredVsUnfiltered`; `INTENT_EXAMPLES` overlapped corpus verbatim; missing `cpuTimeMs` / contention & reuse assessment; unbounded `handledIds` for non-rule classifiers; `toExpectedDirective` did not normalize via `matchInstalledTranslation`; missing tests for unrecognized translation cooldown safety, non-rule guard, `useGuard: false`, and empty corpus.
- Fixes: reconciled log, paraphrased held-out `INTENT_EXAMPLES`, added `cpuTimeMs` + contention/reuse notes, bounded `handledIds` (64-entry FIFO), normalized translation IDs with `matchInstalledTranslation`, added `neg-unrecognized-translation` fixture and expanded unit tests.

### Pass 2 — `PASS`

- All 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`) passed.
- Minor non-blocking doc nit noted: `action` in Design Review above corresponds to `decision` in code.

## Completion Summary

- Added isolated shadow-mode replay module `src/shared/liveSuggestions/voiceDirectiveBenchmark.ts` (zero presentation/IPC/audio imports; leaves `voiceNavigationCues.ts` and `useFastPass1LiveActions.ts` untouched).
- Includes 7-category corpus (`positive`, `negative`, `quoted`, `negated`, `corrected`, `commentary`, `compound`) plus unrecognized translation validation, held-out paraphrased `INTENT_EXAMPLES`, bounded 64-entry guard/cooldown matching `VoiceNavigationCueGuard`, `compareFilteredVsUnfiltered`, and CPU (`cpuTimeMs`), RAM (`rssDeltaBytes`), and latency (`p50`/`p95`) reporting.
- Added unit tests in `tests/unit/liveSuggestions/voiceDirectiveBenchmark.test.ts` (4/4 passing).
- **Verification:** `npm run typecheck` (0 errors), `eslint` (0 errors, 0 warnings), Jest (`1/1` suite, `4/4` tests).
- **Follow-up:** Live GPU/embedding/SLM hardware benchmarks and concurrent ASR/search contention runs remain pending until `huggingface.co` is back online (alongside `VRS-366`).
