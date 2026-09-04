/**
 * Energy-VAD heuristic adapter (VRS-275).
 *
 * Reuses the `EnergyVad` timing philosophy from `src/shared/energyVad` — hop
 * length, min-speech/silence hangover — to segment gold turns into speech and
 * non-speech regions. It does NOT attempt speaker identity: every speech
 * segment is emitted as `speakerId: 'unknown'` with `unknown: true`, matching
 * the honest limitation of a VAD-only heuristic.
 *
 * There is no live audio in the benchmark, so we run the VAD against a
 * synthetic RMS trace derived from the gold segments. The point is to prove
 * the adapter shape reuses existing timing constants + hop math rather than
 * to measure a real signal.
 */

import {
  VAD_DEFAULT_HOP_MS,
  VAD_DEFAULT_MIN_SILENCE_MS,
  VAD_DEFAULT_MIN_SPEECH_MS,
  hopSamples,
  rmsThresholdFromSensitivity,
  VAD_DEFAULT_SENSITIVITY
} from '../../../../src/shared/audioVad'
import { AUDIO_SAMPLE_RATE } from '../../../../src/shared/audioCapture'
import { assertPostServiceOnly } from '../../../../src/shared/speakerDiarization/diarizationProfile'
import type { DiarizationSyntheticSession } from '../corpus'
import type {
  DiarizationAdapter,
  DiarizationAdapterRunResult,
  DiarizationPredictedSegment
} from './types'
import { estimateRssBytes } from './types'

/**
 * Build a synthetic PCM16-style RMS trace deterministically from gold: speech
 * segments emit a high RMS above the sensitivity threshold; music emits a
 * medium RMS below the speech threshold; silence is near-zero.
 */
function synthesizeRmsTrace(session: DiarizationSyntheticSession): {
  rms: number[]
  hopMs: number
} {
  const hopMs = VAD_DEFAULT_HOP_MS
  const hopSamplesCount = hopSamples(hopMs)
  const totalHops = Math.max(
    1,
    Math.floor((session.durationMs / 1000) * (AUDIO_SAMPLE_RATE / hopSamplesCount))
  )
  const threshold = rmsThresholdFromSensitivity(VAD_DEFAULT_SENSITIVITY)
  const rms = new Array<number>(totalHops).fill(0)
  for (let i = 0; i < totalHops; i += 1) {
    const tMs = i * hopMs
    // Find any gold segment overlapping this hop.
    let value = 0
    for (const seg of session.gold) {
      if (tMs >= seg.startMs && tMs < seg.endMs) {
        if (seg.speakerId === null) {
          // Music/non-speech: below threshold, but non-zero.
          value = Math.max(value, threshold * 0.6)
        } else {
          value = Math.max(value, threshold * 1.4)
        }
      }
    }
    rms[i] = value
  }
  return { rms, hopMs }
}

function detectSpeechSegments(
  rms: number[],
  hopMs: number
): Array<{ startMs: number; endMs: number }> {
  const threshold = rmsThresholdFromSensitivity(VAD_DEFAULT_SENSITIVITY)
  const minSpeech = VAD_DEFAULT_MIN_SPEECH_MS
  const minSilence = VAD_DEFAULT_MIN_SILENCE_MS

  const segments: Array<{ startMs: number; endMs: number }> = []
  let inSpeech = false
  let speechAccum = 0
  let silenceAccum = 0
  let startMs = 0
  let pendingStart = 0

  for (let i = 0; i < rms.length; i += 1) {
    const tMs = i * hopMs
    const speaking = (rms[i] ?? 0) >= threshold
    if (speaking) {
      silenceAccum = 0
      if (!inSpeech) {
        if (speechAccum === 0) pendingStart = tMs
        speechAccum += hopMs
        if (speechAccum >= minSpeech) {
          inSpeech = true
          startMs = pendingStart
          speechAccum = 0
        }
      }
    } else {
      speechAccum = 0
      if (inSpeech) {
        silenceAccum += hopMs
        if (silenceAccum >= minSilence) {
          inSpeech = false
          segments.push({ startMs, endMs: tMs })
          silenceAccum = 0
        }
      }
    }
  }
  if (inSpeech) {
    segments.push({ startMs, endMs: rms.length * hopMs })
  }
  return segments
}

export const energyVadHeuristicAdapter: DiarizationAdapter = {
  profileId: 'energy_vad_heuristic',
  async run(session) {
    assertPostServiceOnly('post_service')
    const started = performance.now()
    const { rms, hopMs } = synthesizeRmsTrace(session)
    const speechSpans = detectSpeechSegments(rms, hopMs)

    const predictions: DiarizationPredictedSegment[] = []
    let cursor = 0
    for (const span of speechSpans) {
      if (span.startMs > cursor) {
        predictions.push({
          startMs: cursor,
          endMs: span.startMs,
          speakerId: null,
          overlap: false,
          unknown: false
        })
      }
      predictions.push({
        startMs: span.startMs,
        endMs: span.endMs,
        speakerId: 'unknown',
        overlap: false,
        unknown: true
      })
      cursor = span.endMs
    }
    if (cursor < session.durationMs) {
      predictions.push({
        startMs: cursor,
        endMs: session.durationMs,
        speakerId: null,
        overlap: false,
        unknown: false
      })
    }
    const processingMs = performance.now() - started

    const result: DiarizationAdapterRunResult = {
      profileId: 'energy_vad_heuristic',
      // DEFER: adapter completed but cannot claim speaker identity.
      status: 'DEFER',
      unavailableReason:
        'Energy VAD segments speech vs non-speech only; cannot cluster speakers. Ship as manual-assignment helper only, not as an automatic profile.',
      predictions,
      runtime: {
        processingMs,
        audioSecs: session.durationMs / 1000,
        rssBytes: estimateRssBytes(predictions.length, 96),
        diskBytes: predictions.length * 24,
        packageDeltaBytes: 0
      }
    }
    return result
  }
}
