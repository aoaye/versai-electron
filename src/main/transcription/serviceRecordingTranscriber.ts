import { existsSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import { assertServiceTimeUs } from '../../shared/serviceClockMapping'
import type {
  TranscribeRecordingProgress,
  TranscribeRecordingResult
} from '../../shared/serviceRecording'
import {
  getSessionForRun,
  listSegments,
  openOrGetTranscriptSession,
  appendCommittedSegment,
  closeTranscriptSession
} from '../../db/repositories/transcriptRepository'
import { resolveSileroVadModelPath } from '../audio/sileroVad'
import { createSherpaModel } from '../ml/inferenceProvider'
import { decodeAudioMono16k } from '../recording/recordingDecoder'
import { getRecordingsDir } from '../recording/recordingService'
import { readWavMono16k } from '../speakerDiarization/sherpaSpeakerDiarizationRunner'
import { findFinalizedRecordingForRun } from '../speakerDiarization/speakerDiarizationHost'
import {
  clearSessionTranscriptRetentionOverride,
  setSessionTranscriptRetentionOverride
} from './sessionRetentionOverride'
import {
  ParakeetOfflineDecoder,
  PARAKEET_SILENCE_WINDOW_MAX_S,
  splitAudioAtSilenceValleys
} from './parakeetOfflineDecoder'
import { asrPackDirectory, resolveAsrPackRoot } from './packInstaller'

export interface SpeechSpan {
  startSample: number
  endSample: number
}

interface SherpaVadOfflineSegment {
  start: number
  samples: Float32Array
}

interface SherpaVadOfflineInstance {
  acceptWaveform(samples: Float32Array): void
  flush(): void
  isEmpty(): boolean
  front(enableExternalBuffer?: boolean): SherpaVadOfflineSegment
  pop(): void
}

interface SherpaVadOfflineModule {
  Vad: new (
    config: Record<string, unknown>,
    bufferSizeInSeconds: number
  ) => SherpaVadOfflineInstance
}

const VAD_WINDOW_SAMPLES = 512
const MIN_SPAN_SAMPLES = Math.round(AUDIO_SAMPLE_RATE * 0.35)
const MAX_SPAN_SAMPLES = Math.round(AUDIO_SAMPLE_RATE * PARAKEET_SILENCE_WINDOW_MAX_S)
const MERGE_GAP_SAMPLES = Math.round(AUDIO_SAMPLE_RATE * 0.4)

import { interruptCleanup } from '../structuredGeneration/cleanupJob'

const activeControllers = new Map<string, AbortController>()

export function isRecordingTranscriptionActive(serviceRunId?: string): boolean {
  return serviceRunId === undefined
    ? activeControllers.size > 0
    : activeControllers.has(serviceRunId)
}

export function cancelRecordingTranscription(serviceRunId: string): boolean {
  const ctrl = activeControllers.get(serviceRunId)
  if (!ctrl) return false
  ctrl.abort()
  return true
}

/**
 * Pure helper to merge tiny gaps between adjacent speech spans and split long
 * spans (> 18 s) at silence valleys so Parakeet never hits truncation limits.
 */
export function normalizeSpeechSpans(
  samples: Float32Array,
  rawSpans: readonly SpeechSpan[],
  sampleRate = AUDIO_SAMPLE_RATE
): SpeechSpan[] {
  const merged: SpeechSpan[] = []
  for (const span of rawSpans) {
    const start = Math.max(0, Math.min(samples.length, Math.round(span.startSample)))
    const end = Math.max(start, Math.min(samples.length, Math.round(span.endSample)))
    if (end - start < MIN_SPAN_SAMPLES) continue
    const prev = merged[merged.length - 1]
    if (
      prev &&
      start - prev.endSample <= MERGE_GAP_SAMPLES &&
      end - prev.startSample <= MAX_SPAN_SAMPLES
    ) {
      prev.endSample = end
    } else {
      merged.push({ startSample: start, endSample: end })
    }
  }

  const out: SpeechSpan[] = []
  for (const span of merged) {
    if (span.endSample - span.startSample <= MAX_SPAN_SAMPLES) {
      out.push(span)
      continue
    }
    const slice = samples.subarray(span.startSample, span.endSample)
    const chunks = splitAudioAtSilenceValleys(slice, sampleRate)
    let offset = span.startSample
    for (const chunk of chunks) {
      if (chunk.length >= MIN_SPAN_SAMPLES) {
        out.push({ startSample: offset, endSample: offset + chunk.length })
      }
      offset += chunk.length
    }
  }
  return out
}

function detectSpeechSpansWithSilero(samples: Float32Array, signal?: AbortSignal): SpeechSpan[] {
  const modelPath = resolveSileroVadModelPath(app.getAppPath())
  if (!modelPath) {
    // Fallback: slice the whole recording at silence valleys (no fixed blind cuts).
    return normalizeSpeechSpans(samples, [{ startSample: 0, endSample: samples.length }])
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sherpa = require('sherpa-onnx-node') as SherpaVadOfflineModule
  const vadModel = createSherpaModel(
    'Offline transcription · Silero VAD',
    (provider) =>
      new sherpa.Vad(
        {
          sileroVad: {
            model: modelPath,
            threshold: 0.45,
            minSilenceDuration: 0.35,
            minSpeechDuration: 0.25,
            maxSpeechDuration: PARAKEET_SILENCE_WINDOW_MAX_S,
            windowSize: VAD_WINDOW_SAMPLES
          },
          sampleRate: AUDIO_SAMPLE_RATE,
          numThreads: 1,
          provider,
          debug: 0
        },
        60
      )
  )

  const rawSpans: SpeechSpan[] = []
  try {
    const chunkSize = AUDIO_SAMPLE_RATE * 2
    vadModel.run((vad) => {
      for (let i = 0; i < samples.length; i += chunkSize) {
        if (signal?.aborted) break
        const end = Math.min(samples.length, i + chunkSize)
        vad.acceptWaveform(samples.subarray(i, end))
        while (!vad.isEmpty()) {
          const seg = vad.front(false)
          rawSpans.push({ startSample: seg.start, endSample: seg.start + seg.samples.length })
          vad.pop()
        }
      }
      vad.flush()
      while (!vad.isEmpty()) {
        const seg = vad.front(false)
        rawSpans.push({ startSample: seg.start, endSample: seg.start + seg.samples.length })
        vad.pop()
      }
    })
  } finally {
    // release handled by GC/wrapper
  }
  return normalizeSpeechSpans(samples, rawSpans)
}

function resolveInstalledParakeetDir(): string | null {
  try {
    const root = resolveAsrPackRoot(app.getPath('userData'))
    const dir = asrPackDirectory(root, 'parakeet-tdt-en')
    return existsSync(path.join(dir, 'encoder.int8.onnx')) ? dir : null
  } catch {
    return null
  }
}

export interface TranscribeServiceRecordingOptions {
  force?: boolean
  onProgress?: (progress: TranscribeRecordingProgress) => void
  signal?: AbortSignal
}

/**
 * Offline post-service transcription fallback (VRS-422).
 * Decodes any supported recording format, runs Silero VAD to slice phrase-level
 * `[start – end]` utterances, transcribes with local `parakeet-tdt-en`, and
 * persists committed segments into SQLite before rebuilding review artifacts.
 */
export async function transcribeServiceRecording(
  serviceRunId: string,
  options: TranscribeServiceRecordingOptions = {}
): Promise<TranscribeRecordingResult> {
  if (activeControllers.has(serviceRunId)) {
    throw new Error('Transcription is already running for this service.')
  }

  const controller = new AbortController()
  interruptCleanup()
  activeControllers.set(serviceRunId, controller)
  const forwardAbort = (): void => controller.abort()
  options.signal?.addEventListener('abort', forwardAbort, { once: true })

  const emit = (
    phase: TranscribeRecordingProgress['phase'],
    completed: number,
    total: number,
    message?: string
  ): void => {
    options.onProgress?.({ serviceRunId, phase, completed, total, message })
  }

  let decoder: ParakeetOfflineDecoder | null = null
  try {
    const existing = await getSessionForRun(serviceRunId)
    if (existing && !options.force) {
      const existingSegments = await listSegments(existing.id, { limit: 1 })
      if (existingSegments.length > 0) {
        return { segmentCount: existingSegments.length, cancelled: false }
      }
    }

    const parakeetDir = resolveInstalledParakeetDir()
    if (!parakeetDir) {
      throw new Error(
        'Offline speech model (Parakeet) is not installed. Download it in Settings → Audio & Transcription first.'
      )
    }

    const recording = findFinalizedRecordingForRun(serviceRunId)
    if (!recording) {
      throw new Error('No finalized audio recording found for this service.')
    }
    const audioPath = path.join(getRecordingsDir(), recording.fileName)
    if (!existsSync(audioPath)) {
      throw new Error('Recording audio file is missing from disk.')
    }

    emit('decoding', 0, 1, 'Decoding service recording…')
    let decoded: { samples: Float32Array; sampleRate: number } | null = await decodeAudioMono16k(
      audioPath,
      controller.signal
    )
    if (controller.signal.aborted) {
      emit('cancelled', 0, 0, 'Transcription cancelled.')
      return { segmentCount: 0, cancelled: true }
    }
    if (!decoded && /\.wav$/i.test(audioPath)) {
      decoded = readWavMono16k(audioPath)
    }
    if (!decoded || decoded.samples.length === 0) {
      throw new Error('Could not decode audio from the service recording.')
    }

    emit('vad', 0, 1, 'Detecting speech boundaries…')
    const spans = detectSpeechSpansWithSilero(decoded.samples, controller.signal)
    if (controller.signal.aborted) {
      emit('cancelled', 0, spans.length, 'Transcription cancelled.')
      return { segmentCount: 0, cancelled: true }
    }
    if (spans.length === 0) {
      emit('done', 0, 0, 'No speech detected in this recording.')
      return { segmentCount: 0, cancelled: false }
    }

    decoder = new ParakeetOfflineDecoder(parakeetDir, { numThreads: 4 })
    if (!decoder.isAvailable()) {
      throw new Error('Could not initialize local Parakeet transcription engine.')
    }

    const transcribed: Array<{ text: string; startUs: number; endUs: number }> = []
    for (let i = 0; i < spans.length; i += 1) {
      if (controller.signal.aborted) {
        emit('cancelled', i, spans.length, 'Transcription cancelled.')
        return { segmentCount: 0, cancelled: true }
      }
      const span = spans[i]!
      emit('transcribing', i, spans.length, `Transcribing phrase ${i + 1} of ${spans.length}…`)
      const utterance = decoded.samples.subarray(span.startSample, span.endSample)
      const text = (
        await decoder.transcribe(utterance, AUDIO_SAMPLE_RATE, controller.signal)
      ).trim()
      if (text) {
        const startOffsetUs = Math.round((span.startSample / AUDIO_SAMPLE_RATE) * 1_000_000)
        const endOffsetUs = Math.round((span.endSample / AUDIO_SAMPLE_RATE) * 1_000_000)
        transcribed.push({
          text,
          startUs: assertServiceTimeUs(recording.serviceTimeOriginUs + startOffsetUs),
          endUs: assertServiceTimeUs(recording.serviceTimeOriginUs + endOffsetUs)
        })
      }
    }

    if (controller.signal.aborted) {
      emit('cancelled', spans.length, spans.length, 'Transcription cancelled.')
      return { segmentCount: 0, cancelled: true }
    }

    emit('persisting', spans.length, spans.length, 'Saving transcript segments…')
    if (transcribed.length === 0) {
      emit('done', spans.length, spans.length, 'No speech detected in this recording.')
      return { segmentCount: 0, cancelled: false }
    }

    const session = await openOrGetTranscriptSession({
      serviceRunId,
      providerId: 'offline-parakeet',
      modelId: 'parakeet-tdt-en',
      backendId: 'parakeet-tdt-en',
      language: 'en',
      policyId: 'offline-vad-v1',
      retentionMode: 'SAVE_LOCAL'
    })
    if (!session) {
      throw new Error('Could not create transcript session.')
    }

    try {
      for (const seg of transcribed) {
        await appendCommittedSegment({
          sessionId: session.id,
          serviceRunId,
          text: seg.text,
          startServiceUs: seg.startUs,
          endServiceUs: seg.endUs,
          hypothesisWindowStartMs: Math.round(seg.startUs / 1000),
          hypothesisWindowEndMs: Math.round(seg.endUs / 1000),
          language: 'en'
        })
      }
    } finally {
      await closeTranscriptSession(session.id).catch(() => undefined)
    }

    emit('rebuilding', spans.length, spans.length, 'Refreshing service review…')
    try {
      const { scheduleTimelineBuildForRun, flushTimelineBuilds } =
        await import('../serviceUnderstanding/timelineHost')
      const { scheduleTopicDetectionForRun, flushTopicDetections } =
        await import('../serviceUnderstanding/topicDetectionHost')
      const { scheduleFactExtractionForRun, flushFactExtractions } =
        await import('../serviceUnderstanding/serviceFactsHost')
      const { scheduleNotesForRun, flushNotes } =
        await import('../serviceUnderstanding/serviceNotesHost')
      const { scheduleDiarizationForRun, flushDiarization } =
        await import('../speakerDiarization/speakerDiarizationHost')
      scheduleTimelineBuildForRun(serviceRunId)
      await flushTimelineBuilds()
      scheduleTopicDetectionForRun(serviceRunId)
      await flushTopicDetections()
      scheduleFactExtractionForRun(serviceRunId)
      await flushFactExtractions()
      scheduleNotesForRun(serviceRunId)
      await flushNotes()
      setSessionTranscriptRetentionOverride(serviceRunId, 'SAVE_LOCAL')
      try {
        scheduleDiarizationForRun(serviceRunId)
        await flushDiarization()
      } finally {
        clearSessionTranscriptRetentionOverride(serviceRunId)
      }
      try {
        const { enqueueArchiveIngest } = await import('../serviceArchive/ipcFacade')
        await enqueueArchiveIngest({ serviceRunId, sourceKey: 'transcript' })
        await enqueueArchiveIngest({ serviceRunId, sourceKey: 'facts' })
        await enqueueArchiveIngest({ serviceRunId, sourceKey: 'notes' })
      } catch {
        // Non-fatal: search index can be reconciled later.
      }
    } catch {
      // Non-fatal: transcript segments are already saved.
    }

    emit('done', spans.length, spans.length, `Transcribed ${transcribed.length} phrases.`)
    return { segmentCount: transcribed.length, cancelled: false }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    emit('error', 0, 0, message)
    throw err
  } finally {
    decoder?.dispose()
    options.signal?.removeEventListener('abort', forwardAbort)
    if (activeControllers.get(serviceRunId) === controller) {
      activeControllers.delete(serviceRunId)
    }
  }
}
