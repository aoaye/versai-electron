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
