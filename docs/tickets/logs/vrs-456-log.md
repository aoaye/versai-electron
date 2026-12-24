# VRS-456

## Design Review

design456 recommends an opt-in topical replay using the production Electron harness, bundled BGE and WEB pivot with KJV display. Preserve existing benchmark defaults. Freeze separate unseen topical, quotation and negative controls before running. Distinguish manual and live hydrated ranks, debug retrieval sources and actual newly visible current cards. Track timing, missing targets and stale cards. Use silent fake input because the current renderer requires active capture. Run focused, integration, full gates and independent reviews.

## Held-out evaluation

Frozen in 79b4fb2c before replay. Run from the repository root with the desktop dependencies, bundled retrieval resources, available local ASR and a trusted KJV OpenSong XML. Tested on Linux X11, Node 22.23.5. Output path must be new.

```sh
node_modules/.bin/electron-vite build
node --test scripts/live-scripture-benchmark/topical-score.test.mjs
node --import tsx scripts/live-scripture-benchmark/topical-ranks.mjs
node scripts/live-scripture-benchmark/topical-replay.mjs "$KJV_XML" "$REPORT"
```

The measured KJV file has SHA-256 `1064ca8a071250ff595dc226a78a27f20cfa461c04bc7ed6231faa632e9e6a72` and 31,102 verses. KJV supplies wording and displayed text. The semantic index is bundled WEB. The offline diagnostic sorts all 31,102 quantized dot products in canonical order for ties, using the BGE small English q8 query prefix and mean pooling. The first two scores match the actual desktop semantic hits exactly. No lexical hit for “peace in anxious times”.

| Raw rank | Passage | Score | Hydrated rank on both surfaces |
| --- | --- | --- | --- |
| 1 | Matthew 6:34 | .659495 | 1 |
| 2 | Ecclesiastes 3:8 | .653667 | 2 |
| 3 | Job 25:2 | .631533 | absent |
| 4 | Ephesians 4:3 | .628309 | absent |
| 5 | John 14:27 | .625085 | absent |
| 94 | Isaiah 26:3 | .545601 | absent |
| 99 | Philippians 4:7 | .543617 | absent |
| 106 | Philippians 4:6 | .542501 | absent |
| 1263 | Psalm 94:19 | .467915 | absent |
| 2205 | 1 Peter 5:7 | .451609 | absent |

The short-query floor in calibratedSemanticHits is .65. Both Philippians verses already miss semanticK=20 before calibration. Lowering the floor to .625 would admit John but also raw hits for a microphone request (.631) and a break announcement (.639). Going to .542 would admit raw hits for six of eight negatives. Neither predicts eventual promotion. Keep the existing policy. Test passage-level embeddings spanning adjacent verses on a new set of topics before considering a rollout. No query-specific rewrite or production change.

### First complete punctuated replay

Manual and live retrieval each hit 7 of 9 positive prompts at five. This counts a match on the leading verse ID of any of the first five hydrated results. Labels were fixed before testing, so Matthew 6:34, arguably useful, earns no credit on the target. A dash means no labelled hit. The final column counts newly visible current verse IDs in order of appearance, excluding retained cards even if regrouped.

| Prompt in fixture order, omitting negatives | First labelled passage | Manual rank | Live retrieval rank | New card rank |
| --- | --- | --- | --- | --- |
| Peace in anxious times | — | — | — | — |
| Worry and gratitude | Philippians 4:6 | 1 | 1 | — |
| Guard our hearts and minds | Philippians 4:7 | 1 | 1 | — |
| Anxious about tomorrow | Matthew 6:34 behind Proverbs 27:1 | 2 | 2 | — |
| Lasting peace and troubled thoughts | — | — | — | — |
| Lack wisdom | James 1:5 | 1 | 1 | 1 |
| Nothing can separate us | Romans 8:39 | 1 | 1 | 1 |
| Come unto me | Matthew 11:28 | 1 | 1 | 1 |
| Explicit reference | Philippians 4:6 | 1 | 1 | 1 |

All eight negatives had zero hydrated results and zero new cards. Three still displayed the preceding answer. These are small synthetic samples, with one continuous sequence and 1.8 seconds per observation. Earlier exploratory revision snapshots incorrectly treated every append as a correction and are excluded. The renderer receives cumulative punctuated stabilized text with a preceding speech gap and no revision. Its context, promotion and history can differ from direct per-query live retrieval. No per-stage attribution of the missing cards. Rehearsal audio and partial corrections remain untested here.

Nearest-rank p50/p95 including hydration in milliseconds were 39.8/45.8 manual and 24.4/32.8 live (17 each). The actual Semantic input showed both target results in 47 ms after Enter. Newly visible correct cards took 113.3/153.1 ms from just before IPC dispatch (4 successes, 5 misses excluded). Manual ran first, then live, cards and typed smoke, so caches may be warm. These timings exclude speech recognition and startup. The p95 is the maximum at this sample size.

## Implementation review 1 — PASS

review456 and safety456 independently passed all seven dimensions at bcaa7c8a, including filesystem handling. Both recommended earlier cleanup registration, now verified before launch and after exit. Three complete replays reproduced ranks and negative counts. Final typed smoke 39 ms. Node scorer 2 passed including regrouped cards and incomplete/degraded/silent runs. Typecheck, lint (two existing warnings), build, 468 focused Jest, 3,964 full Jest (one skipped), 8 X11 workflows including suggestion promotion in both modes passed.

## Completion summary

Reproducible benchmark and baseline. No runtime change. Retest passage retrieval and card promotion on independent service examples before tuning.

## Revised design review

Upstream f7791825 revised the ticket before merge. The prior completion summary applies only to the initial measurement. Draft #370 stays gated. ranking456 recommends an independent frozen multi-topic set, persistence of semantic, fusion, span and hydration order, separate exact and near gaps, repeated replays and deterministic FTS ordering before LIMIT. Review live ordering independently of retrieval because promotion and dwell state can change the visible leader. Keep thresholds, model and UI unchanged. Test production ranking, scorer, broad SQL queries, negative exposure and X11.

Predeclared adjacent gaps on descending scores. Exact means numeric equality. Near means positive and at most .01 for semantic cosine or .0003 for RRF (roughly one top-rank step at k=60). These are descriptive bins only. Use separate fixture runs to avoid mixing speaker context.

## Revised ranking evaluation

Run the earlier commands with an additional final argument `ranking` on topical-replay.mjs and a fresh output filename. The frozen operator-ranking.v1.json (89dc0c14) adds 13 queries, six negatives, parallel accounts from different books, paraphrases and a spoken reference. The report includes contributing ranks, pre-expansion fusion and post-expansion scores, span ends, hydrated order, current-card transitions and timings. Use the same Bible, model and index when comparing. The historical table above used the original ordinal ranking. An exploratory replay exposed a single-verse-only assertion in the typed smoke test. The assertion now includes the end of each passage.

### Ordering policy

1. Preserve explicit citation resolution. For FTS, sort ascending BM25 then canonical ID, source and chunk ID before the per-translation cutoff. For vectors, retain descending quantized dot product and stable index order on a cutoff tie. Budgets still bound the number of results. Assign identical raw scores in each returned source list the same competition rank (1, 1, 3). Distinct scores stay distinct.
2. Sum reciprocal ranks with k=60 and the existing agreement cap. Spans take their strongest score. Order exact fusion ties by reference evidence then ASCII canonical ID, consistently in diagnostics and after expansion. A stable ID is only a fallback, never confidence. Do not equate tiny RRF gaps with equal wording or equal cosine.
3. For visible live cards, current evidence precedes retained history. Anchor each band to its highest smoothed score, grouping scores strictly less than .05 below that anchor by default. Within a band prefer earlier promotion, then higher score, wording evidence, raw RRF and stable ID. This removes a nontransitive pairwise comparison when newer scores rise in small steps. Single queries keep the existing two-card cap and alternative gates. Multi-query triggers can show more. No automated output or threshold change.

### Measurements at cb900bb9

Both fresh ranking profiles produced identical manual and live retrieval JSON per row excluding time, and identical end-of-window current verse order. Leading verse recall at five was 6/7 on each surface and 4/7 for new visible cards. The first span for the enemies prompt already contained Matthew 5:44 but began at 5:43, so the first credited lead was Luke 6:27 at rank 2. The golden rule paraphrase missed its labels. Negative exposure was 0/6 for either isolated retrieval surface and 0/6 newly visible IDs. Prior cards can remain or reorder on subsequent context, including a change of leader on the side entrance prompt. This is a limitation of the new-ID metric. No inference about general service accuracy from these samples.

| Query cue | Leading post-expansion RRF scores on both surfaces | Fresh current cards in first appearance order |
| --- | --- | --- |
| Ask and seek | MAT.7.7 .0327869, LUK.11.9 .0322581 | Both, same order |
| Love enemies | MAT.5.43 .0163934, LUK.6.27 .0161290 | None |
| Voice in the wilderness | MRK.1.3 .0327869, JHN.1.23 .0322581, LUK.3.4 and MAT.3.3 tied .0314980 | None |
| Save life | LUK.9.24 .0163934, LUK.17.33 .0161290, MAT.16.25 .0158730 | LUK.9.24, MAT.16.25 |
| Heaven and earth | MRK.13.31 .0327869, MAT.24.35 .0325225, LUK.21.33 .0322665 | MAT.24.35, MRK.13.31, LUK.21.33 |
| Treat others | LUK.11.4 .0163934, EXO.18.22 .0161290 | None |
| Spoken citation | PSA.23.1 .0163934 | PSA.23.1 |

The wilderness tie swaps lexical/semantic ranks 3 and 4. In the heaven and earth example KJV BM25 was identical at −46.624036. With deterministic SQL alone, alphabetical position still gave unequal lexical ranks and a misleading Luke/Mark fusion tie at .0322665. Sharing lexical rank 1 lets semantic similarity (.903962, .902288, .886354 respectively) distinguish all three. No change in labelled hit counts from that intermediate run. Actual cards use cumulative context and separate promotion logic, so a different visible leader is possible. Across all adjacent pairs, both surfaces had 56 near and zero exact cosine gaps. Post-expansion RRF had one exact pair each and 60 manual vs 24 live near pairs, reflecting limits of 20 vs 8.

First and second p50/p95 milliseconds were 48.0/85.9 and 46.6/80.1 manual, 40.1/67.2 and 38.1/64.4 live retrieval, 104.9/166.1 and 114.7/139.6 for four successful fresh cards. Typed smoke took 76 and 66 ms. A separate read-only SQLite probe on this KJV profile (eight warm/repeated queries per variant, median, limit 50) showed a temporary sort for secondary keys. “love” rose from 0.59 to 0.80 ms, “peace” 0.55 to 0.77, “for” 8.95 to 14.43, “the” 36.24 to 48.22. Broad prefix queries cost more, especially across translations. Timings are local observations during tests.

## Revised implementation review 1 — PASS

review456s and safety456s verified all seven dimensions at b9393e28, including SQL, filesystem, stable retrieval and ending card order across profiles. The separate BM25 probe used the full quoted heaven and earth query tokenized by prefix-AND against scripture_fts in the disposable KJV database. Both reviewers confirmed shared lexical rank from report contributions. Typecheck, lint (two unrelated warnings), build, 313 focused, 3 Node, 3,969 full Jest (one skipped), 8 X11 scenarios passed including Direct Live and Preview promotion. Topical rerun retained 7/9 retrieval and 4/9 fresh cards, zero new hits on eight negatives.

## Revised completion summary

Equal raw evidence now shares rank. Secondary sort keys and anchored live score bands stabilize competing passages. Limits, latency and retained-context caveats above still apply.

## Revised implementation review 2 — PASS

Intel Mac packaged smoke twice hit the Welcome overlay at the workspace menu. The optional helper could silently skip dismissal. Packaged smoke now requires the Continue action and verifies overlay removal on both launches. This does not establish a production reopen. Fresh reviews review456p and safety456p passed all dimensions at 41286373. Typecheck and lint passed, two existing warnings. Rebuilt Linux package passed all phases in 9.5 seconds. Production and Jest unchanged from the revised full gates.
