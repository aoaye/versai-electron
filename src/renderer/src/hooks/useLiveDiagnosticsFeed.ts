import type React from 'react'
import { useEffect } from 'react'
import type { StabilizedTranscriptSnapshot } from '../../../shared/transcriptStabilization'
import type { TranscriptionHypothesis } from '../../../shared/transcription'
import { useAudioCaptureStore } from '../stores/audioCaptureStore'
import { useLiveSuggestionStore } from '../stores/liveSuggestionStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useStabilizedTranscript } from './useStabilizedTranscript'

const POLL_MS = 400

/** Polls audio/VAD and subscribes to raw hypotheses while live diagnostics are enabled. */
export function useLiveDiagnosticsFeed(snapshot: StabilizedTranscriptSnapshot): void {
  const enabled = useSettingsStore((s) => s.liveSuggestionDiagnosticsEnabled)
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const levelRms = useAudioCaptureStore((s) => s.levelRms)
  const patchRuntimeDiagnostics = useLiveSuggestionStore((s) => s.patchRuntimeDiagnostics)

  const active = enabled === true && audioCaptureEnabled === true

  useEffect(() => {
    if (!active) return

    let cancelled = false
    let lastHypothesis: TranscriptionHypothesis | null = null

    const pushTranscription = (): void => {
      patchRuntimeDiagnostics({
        transcription: {
          lastHypothesis,
          displayCommitted: snapshot.display.committedText,
          displayProvisional: snapshot.display.provisionalTail,
          retrievalCommitted: snapshot.retrieval.committedText
        }
      })
    }

    pushTranscription()

    const api = window.api
    const offHypothesis = api?.transcription?.onHypothesis?.((hypothesis) => {
      lastHypothesis = hypothesis
      pushTranscription()
    })

    const poll = async (): Promise<void> => {
      if (cancelled || !api?.audio) return
      const [statsRes, vadRes] = await Promise.all([
        api.audio.getStats(),
        api.audio.getVadSnapshot()
      ])
      if (cancelled) return

      patchRuntimeDiagnostics({
        audio:
          statsRes.success && statsRes.data
            ? {
                droppedFrames: statsRes.data.droppedFrames,
                queueLength: statsRes.data.queueLength,
                queueCapacity: statsRes.data.capacity,
                levelRms,
                consumerPaused: statsRes.data.consumerPaused
              }
            : null,
        vad:
          vadRes.success && vadRes.data
            ? {
                enabled: vadRes.data.enabled,
                inSpeech: vadRes.data.inSpeech,
                audioTimeMs: vadRes.data.audioTimeMs,
                recentEvents: vadRes.data.recentEvents
              }
            : null
      })
      pushTranscription()
    }

    void poll()
    const timer = window.setInterval(() => {
      void poll()
    }, POLL_MS)

    return () => {
      cancelled = true
      window.clearInterval(timer)
      offHypothesis?.()
    }
  }, [
    active,
    levelRms,
    patchRuntimeDiagnostics,
    snapshot.display.committedText,
    snapshot.display.provisionalTail,
    snapshot.retrieval.committedText
  ])
}

/** Root-level bridge feeding live diagnostics independently of panel visibility. */
export const LiveDiagnosticsFeedBridge: React.FC = () => {
  const snapshot = useStabilizedTranscript()
  useLiveDiagnosticsFeed(snapshot)
  return null
}
