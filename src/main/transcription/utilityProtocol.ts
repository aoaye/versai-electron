import type {
  SystemPerformanceMode,
  TranscriptionConfig,
  TranscriptionAudioFrameTiming,
  TranscriptionHypothesis
} from '../../shared/transcription'
import type { TranscriptionContext } from '../../shared/transcriptionContext'

export type UtilityToHost =
  | { type: 'ready' }
  | { type: 'hypothesis'; hypothesis: TranscriptionHypothesis }
  | { type: 'error'; message: string }
  | { type: 'decode-error'; message: string }
  | { type: 'stopped' }
  | { type: 'ml-lock'; held: boolean }

export type HostToUtility =
  | { type: 'start'; config: TranscriptionConfig; context?: TranscriptionContext }
  | { type: 'audio-port' }
  | { type: 'second-pass-port' }
  | { type: 'pcm'; samples: ArrayBuffer; timing: TranscriptionAudioFrameTiming }
  | { type: 'speech-end' }
  | { type: 'reset' }
  | { type: 'ml-lock-ack' }
  | { type: 'update-context'; context: TranscriptionContext }
  | { type: 'set-performance-mode'; performanceMode: SystemPerformanceMode }
  | { type: 'stop' }

export type SecondPassRequest =
  | { type: 'init'; initId?: string; modelDir: string; numThreads: number }
  | { type: 'transcribe'; id: string; sampleRate: number; samples: ArrayBuffer }
  | { type: 'abort'; id: string }
  | { type: 'stop' }

export type SecondPassResponse =
  | { type: 'ready'; initId?: string; available: boolean }
  | { type: 'result'; id: string; text: string }
  | { type: 'stopped' }
