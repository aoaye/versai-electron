# Musical-section runtime evaluation plan

Status: **VRS-319 fail-closed gate freeze** — `provider-gates.v1.json` records measured REJECT
(`corpus-unavailable-reject`) while VRS-318 held-out/packaged worship audio remains empty. Validate
with `npm run benchmark:musical-section -- --validate-only`. No MIR runtimes are installed in the
app; SELECT remains forbidden.

Candidate adapters, identical-split audio/hardware runs, and SELECT stay deferred until rights-clean
corpus and non-empty `packagedProfiles` exist. The survey below remains methodology for that
follow-up.

VRS-170 originally recorded an absence-based REJECT and shipped the bounded
`MusicalSectionEvidenceProvider` contract, safe no-op provider, and tracker safety tests. VRS-319
upgrades the strategy record to a **measured** REJECT against frozen gates (not “runtimes
unsuitable”).

## Product question

Musical evidence is only useful if it improves section continuity or vocal-return reacquisition
during lyric-poor passages without causing false section changes or competing with ASR/display work.

Tempo, energy, onset, or chroma features do not directly identify a lyric section. A useful system
must combine features with song-specific reference information, arrangement priors, or a trained
section model. Exact lyric-line inference while nobody is singing remains out of scope.

## Current production baseline

The current tracker receives explicit VAD-style commands:

- `silence_start` → `INSTRUMENTAL`;
- `silence_end` → `REACQUIRING`;
- the last confident lyric anchor is retained;
- later strong transcript evidence returns the tracker to `TRACKING`.

The production strategy record is `MUSICAL_SECTION_STRATEGY` in
`src/shared/lyricTracking/evidence/musicalSectionEvidence.ts`:

- decision: `reject`;
- retained path: `vad_only`;
- provider: disabled no-op by default.

The existing synthetic `instrumental` replay case injects `silence_start`; it does not process audio
or evaluate real VAD.

## What VRS-170 actually investigated

Repository evidence shows:

- no musical-analysis package in application dependencies;
- no onset/chroma/fingerprint implementation;
- no audio corpus for musical sections;
- no target-platform package-size, RTF, memory, or contention measurements;
- no external runtime matrix in the ticket log;
- no proof that a candidate improves VAD-only.

The decision was absence-based: because no candidate had been measured, the safe action was to ship
no musical inference and avoid making a capability claim.

## External runtime survey (2026-08-31)

This is a shortlist for experiments, not a selection.

### Essentia.js

- Project: https://github.com/mtg/essentia.js
- Documentation: https://mtg.github.io/essentia.js/docs/api/
- Research paper: https://transactions.ismir.net/articles/10.5334/tismir.111
- Runtime: WebAssembly with JavaScript/TypeScript APIs; browser and Node support.
- Relevant capabilities: onset, beat/tempo, chroma/tonal features, key/chord estimation, embeddings,
  and model inference.
- Strength: broadest single MIR toolkit in this shortlist.
- Risks: AGPLv3 licensing requires legal/product review for distribution; APIs are described as
  evolving; model/WASM size and Electron packaging/worker behavior must be measured.
- Evaluation priority: **high for a research spike**, subject to license review before product use.

### Meyda

- Project: https://github.com/meyda/meyda
- NPM: https://www.npmjs.com/package/meyda
- License: MIT.
- Runtime: pure JavaScript/Web Audio; offline Node extraction is documented.
- Relevant capabilities: RMS/energy, spectral flux/centroid/rolloff, chroma, MFCC and related
  low-level features.
- Strength: simple API and permissive license.
- Risks: its real-time analyzer still relies on deprecated `ScriptProcessorNode`; an Electron issue
  documents compatibility problems:
  https://github.com/meyda/meyda/issues/1662. Prefer pure extractor calls over the analyzer during
  evaluation.
- Evaluation priority: **medium** for a low-level-feature baseline.

### aubiojs

- Project: https://github.com/qiuxiang/aubiojs
- NPM: https://www.npmjs.com/package/aubiojs
- License: MIT.
- Runtime: aubio compiled to WebAssembly.
- Relevant capabilities: onset, tempo, and pitch.
- Strength: small, focused, and designed for streaming buffers.
- Risks: latest NPM release shown by the registry is 0.2.1 from 2022; maintenance, Electron
  packaging, sample-format assumptions, and platform behavior need verification. These features
  still do not identify worship sections by themselves.
- Evaluation priority: **medium** as a lightweight onset/tempo comparator.

### `@audio/beat` / audiojs beat

- Project: https://github.com/audiojs/beat
- Runtime: JavaScript over raw `Float32Array`/`Float64Array`, Node/browser, no Web Audio dependency.
- Relevant capabilities: onset detection, tempo estimation, beat tracking.
- Strength: easy offline baseline and no browser audio integration requirement.
- Risks: maintenance/release/license and sustained real-time behavior must be verified before
  adoption; beat events alone are not section labels.
- Evaluation priority: **medium-low**, useful as a transparent baseline.

### `@uln/impulse`

- Registry: https://registry.npmjs.org/@uln/impulse
- License: MIT.
- Runtime: WebAssembly; advertised BPM, beat, onset, frequency-band, and spectral features.
- Strength: small advertised package and real-time focus.
- Risks: very low reported adoption; claims need independent verification; API/package naming and
  Electron AudioWorklet integration require a spike.
- Evaluation priority: **exploratory only**.

### Chromaprint / fpcalc

- Project: https://github.com/acoustid/chromaprint
- Documentation: https://github.com/acoustid/chromaprint/blob/master/README.md
- Runtime: native library/`fpcalc`; wrappers/reimplementations exist for JavaScript.
- Relevant capability: identifying or locating a segment from the **same or near-identical
  recording**.
- Strength: compact fingerprints, robust to encoding changes.
- Risks: Chromaprint states that it targets near-identical audio rather than general-purpose
  similarity. A live worship arrangement may change key, tempo, instrumentation, form, and length.
  Native/FFmpeg packaging and licensing need review. It is unlikely to align arbitrary live covers
  without a rehearsal reference recorded in essentially the same arrangement.
- Evaluation priority: **only** for opt-in rehearsal-reference alignment, not generic song-section
  recognition.

## Candidate strategies to benchmark

1. **VAD-only baseline**
   - No section inference during silence.
   - Retain anchor; reacquire from lyrics after vocals return.

2. **Low-level change-point baseline**
   - RMS/energy, spectral flux, onset density, tempo stability, and chroma distance.
   - Emit only `continuity`/`section_change`, never a section identity.
   - Candidate runtimes: Meyda, aubiojs, or audiojs/beat.

3. **Song-reference chroma/feature alignment**
   - Precompute features from an opt-in rehearsal/reference recording.
   - Use tempo-tolerant local alignment (for example dynamic time warping) against live features.
   - Evaluate transposition/key shifts explicitly.

4. **Embedding/reference alignment**
   - Compare short-window embeddings with an opt-in reference timeline.
   - Requires package/model-size, CPU/GPU, and license gates.

5. **Near-identical fingerprint alignment**
   - Chromaprint only when the live source is expected to match a rehearsal/reference closely.
   - Treat as a separate capability; do not generalize results to changed arrangements.

## Required corpus

The benchmark must use real or appropriately licensed audio, not only transcript JSON.

Minimum strata:

- instrumental break with fixed form;
- repeated chorus;
- spontaneous chorus/bridge extension;
- skipped verse or reordered sections;
- key changes and transposition;
- tempo drift and deliberate tempo change;
- sparse vocals and vocal return;
- full-band mixer feed, room microphone, and noisy feed;
- different worship styles and instrumentation;
- reference recording matched and deliberately mismatched;
- wrong song/reference;
- silence, speech, crowd noise, and count-ins;
- service-length continuous runs.

For each sample, independently label:

- actual section occurrence over time;
- vocal/non-vocal intervals;
- allowed continuity/change-point windows;
- vocal-return timestamp and first correct lyric reacquisition;
- intentional arrangement deviation;
- whether a reference recording is available and consented.

Split by whole song/service, never by adjacent windows from the same recording, to prevent leakage.

## Metrics

### Safety/correctness

- section-change precision, recall, and F1 with a documented timing tolerance;
- section-occurrence accuracy over time;
- false section changes per hour;
- wrong-reference/wrong-song false positive rate;
- VAD-only versus provider vocal-return reacquisition success and latency;
- time spent in correct/incorrect/abstaining state;
- per-class and worst-class results.

### Runtime

- feature and decision latency p50/p95/p99;
- sustained real-time factor;
- CPU by process/thread;
- peak/resident memory;
- WASM/model/native artifact size;
- cold-start and model-load time;
- queue depth, dropped windows, and backpressure recovery.

### Contention

Run the provider simultaneously with:

- production ASR;
- recording;
- audience/stage/stream rendering;
- media playback;
- diagnostics enabled.

Measure ASR real-time factor, transcript latency, dropped audio, output frame timing, and UI
responsiveness with and without the provider.

## Platform matrix

At minimum:

- Windows x64 packaged build;
- macOS arm64 packaged build;
- Linux x64 packaged build;
- representative low-, mid-, and high-class CPUs;
- integrated graphics and no-GPU fallback where relevant.

Development Node results are insufficient because WASM workers, native binaries, resources, CSP,
code signing, and `asar` packaging can behave differently.

## Experimental protocol

1. Freeze corpus and labels; hash every artifact.
2. Measure the current VAD-only tracker.
3. Implement candidate adapters behind `MusicalSectionEvidenceProvider`.
4. Tune only on training/development songs.
5. Freeze candidate parameters.
6. Run once on held-out songs/services.
7. Bootstrap confidence intervals by song/service, not by audio window.
8. Compare each candidate against VAD-only on the same samples.
9. Run contention tests on every packaged target.
10. Record SELECT/REJECT independently per platform and input profile.

## Suggested SELECT gate

A candidate should be selected only if it:

- materially improves vocal-return recovery success or latency over VAD-only;
- does not increase wrong-section or false-change risk beyond a pre-agreed bound;
- fails safely on wrong reference, missing model, provider crash, and queue overflow;
- stays within sustained CPU/memory/latency budgets under simultaneous ASR/output load;
- packages reproducibly on the supported platform;
- passes dependency security and license review;
- never issues Preview/Live commands directly.

If no candidate passes, keep `MUSICAL_SECTION_STRATEGY.decision = 'reject'`.

## Privacy and licensing

- Rehearsal/service audio needs explicit consent and a retention policy.
- Commercial/copyrighted reference recordings must not be committed.
- Keep raw audio in approved local/private storage and commit only synthetic/licensed fixtures.
- Review runtime and model licenses separately; a permissive JavaScript wrapper does not guarantee
  permissive model/data licensing.
- Fingerprinting against catalog services introduces separate network, account, consent, and
  dependency concerns and is not part of the current local-only provider contract.

## Offline rehearsal estimates

`src/analyze.py` uses Python, NumPy and FFmpeg. It produces candidate tempo and key
estimates and a provisional beat grid. It processes recordings serially and caps
analysis at 15 minutes per file. These outputs are for musician review.

```sh
python3 scripts/musical-section-benchmark/src/analyze.py rehearsal.wav \
  --out /tmp/versai-musical-analysis.json
```

For an offline comparison with a manually timed chord chart, add `--chart chart.json`.
The chart is an array of sections. Each section has `label`, `startSeconds`,
`endSeconds`, and `chords` containing objects with `root` (for example `F#`) and
optional boolean `minor`. The report compares each recorded section with each chart
section using triad pitch-class energy and equal-duration chord slots. Add ground
truth and compare with the current VAD/text baseline before judging recovery gains.

Development check on 14 local recordings produced tempo, key and beat candidates.
In a synthesized rehearsal with a 120 BPM click and two distinct chord charts,
the correct chart ranked above the other chart for each section, but the strongest
tempo candidate was 60.1 BPM and the second was 117.5 BPM. This half-time ambiguity
is one reason to present estimates for review. The development recordings have
no independently checked beat/key labels or matched rehearsal charts yet.
