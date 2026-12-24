# Instrumental silence grace (VRS-449)

Use **2,500 ms** from the detector's speechEnd notification. This gives another half second for singers to resume before the tracked highlight disappears. Of the delays compared it prevented the most false transitions while retaining all five controlled breaks. A 3 s delay missed the shortest break. Keep the existing override for experiments. Speech detection, transcript endpointing and early cue expiry are unchanged.

## Bound coordinator replay

The fake clock in `tests/unit/shared/lyricFollowingReplay.test.ts` starts each case with a manually anchored song in TRACKING. It delivers speechEnd, advances the timer, observes INSTRUMENTAL, then delivers speechStart and checks reacquisition or uninterrupted tracking. Timer wins ties in this test. Pauses of 250, 1500, 2000, 2112, 2499 and 2800 ms and breaks of 2500, 3500, 4000, 8000 and 16000 ms deliberately straddle candidate thresholds. These are boundary tests, so their frequencies do not estimate worship performance.

| Grace in ms | False instrumental | Missed instrumental | Draft lyric gap triggers | Draft observable instrumental regions missed |
| ---: | ---: | ---: | ---: | ---: |
| 1500 | 5/6 | 0/5 | 24/147 | 0/2 |
| 2000 (previous) | 4/6 (67%) | 0/5 (0%) | 14/147 (9.5%) | 0/2 |
| 2500 (selected) | 1/6 (17%) | 0/5 (0%) | 8/147 (5.4%) | 0/2 |
| 3000 | 0/6 | 1/5 | 5/147 | 0/2 |
| 4000 | 0/6 | 2/5 | 3/147 | 0/2 |

## Audio diagnostic

Run from the root with a trusted, authorized local corpus of small regular files (no symlinks) containing bootstrap/labels.draft.json and audio under bootstrap/ and loveworld/.

```sh
node_modules/.bin/tsx scripts/lyric-field-benchmark/silenceGrace.ts /path/to/local
npm test -- --runInBand --coverage=false 'lyricFollowingReplay|lyricTrackingCoordinator|vadInstrumentalBridge|vadPipeline|serviceEventInstrumentation'
npm run benchmark:lyric-following -- --tracker adaptive-tracker-v1 --out /tmp/lyric-report
```

Bundled FFmpeg decoded mono PCM at 16 kHz. Production Silero at sensitivity 0.35 processed 512-sample frames. Count a closed speechEnd to speechStart gap once when wholly inside contiguous lyric labels. Ignore intervals spanning label types, unclassified, spoken or ad-lib material and open ends (158 excluded). The 14 bootstrap recordings contributed 142 gaps (13 → 8 triggers), six LoveWorld excerpts contributed five (1 → 0). Median 544 ms, nearest-rank p90 1888 ms and p95 2528 ms. A long gap can reflect undetected singing. Labels are drafts.

Count an observable instrumental region as missed when none of its complete gaps reaches the threshold. Three draft regions contain respectively [2144, 10592, 128896], [13280] and no complete gaps in ms. The third is unscorable. Including it as a failure gives 1/3 without a qualifying gap both before and after. On the accompaniment clip the first possible indication moves from 4592 to 8228 ms after the region starts because a detection resets the timer. The other observable region moves from 2472 to 2972 ms. Recheck short breaks and interruptions with reviewed live performances.

The clips contain instrumental openings or accompaniment without a confirmed prior anchor. Actual field false and missed transition rates are unknown. Only TRACKING and AD_LIB start the delay. The separate ten-case duration benchmark sends a direct silence command bypassing debounce and remains unchanged. Under `src/shared/lyricTracking/automation/capabilityRecord.ts` Suggestions remain available and unvalidated. Automatic selection and display stay blocked.

## Navigation

An output may split one Live slide into multiple pages while another shows it whole. A lyricStep changes output payloads only. It must preserve the tracker anchor and produce no new service event. Crossing the actual Live slide boundary records one SLIDE_DISPLAYED including when returning to the last step. Materialized slide IDs remain distinct even when sourceSlideId groups them. The service instrumentation test exercises both directions with different Audience and Stage limits.
