import type { SpokenLanguage, TranscriptionLanguageProfile } from './languagePolicy'

export const ASR_PACK_IDS = [
  'nemotron-en',
  'nemotron-multi',
  'qwen-mixed',
  'parakeet-tdt-en'
] as const
export type AsrPackId = (typeof ASR_PACK_IDS)[number]

export type AsrStreamPolicy = 'per-utterance' | 'continuous'

export interface AsrStreamingConfig {
  /** Native streaming chunk size in ms (e.g. 560 ms = 8,960 samples at 16 kHz). */
  chunkMs: number
  /** Silence tail-padding appended on speech end in ms (at most one chunk). */
  tailMs: number
  /** Whether the native stream is recreated per VAD pause or kept alive across pauses. */
  streamPolicy: AsrStreamPolicy
}

export interface AsrPack {
  label: string
  modelId: string
  language: SpokenLanguage
  capability: TranscriptionLanguageProfile
  streaming?: AsrStreamingConfig
  attribution?: string
  operatorNote?: string
}

const NEMOTRON_STREAMING_CONFIG: AsrStreamingConfig = {
  chunkMs: 560,
  tailMs: 560,
  streamPolicy: 'continuous'
}

export const ASR_PACKS: Record<AsrPackId, AsrPack> = {
  'nemotron-en': {
    label: 'Nemotron English',
    modelId: 'sherpa-onnx-nemotron-speech-streaming-en-0.6b-560ms-int8-2026-04-25',
    language: { mode: 'fixed', language: 'en' },
    capability: { id: 'nemotron-en', languages: ['en'], autoDetect: false, mixedLanguageSets: [] },
    streaming: NEMOTRON_STREAMING_CONFIG
  },
  'nemotron-multi': {
    label: 'Nemotron multilingual',
    modelId: 'sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11',
    language: { mode: 'auto' },
    streaming: NEMOTRON_STREAMING_CONFIG,
    capability: {
      id: 'nemotron-multi',
      languages: [
        'en',
        'es',
        'fr',
        'it',
        'pt',
        'nl',
        'de',
        'tr',
        'ru',
        'ar',
        'hi',
        'ja',
        'ko',
        'vi',
        'uk',
        'pl',
        'sv',
        'cs',
        'nb',
        'da',
        'bg',
        'fi',
        'hr',
        'sk',
        'zh',
        'hu',
        'ro',
        'et'
      ],
      autoDetect: true,
      mixedLanguageSets: [['en', 'zh']]
    }
  },
  'qwen-mixed': {
    label: 'Qwen English–Mandarin',
    modelId: 'sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25',
    language: { mode: 'mixed', languages: ['en', 'zh'] },
    capability: {
      id: 'qwen-mixed',
      languages: [],
      autoDetect: false,
      mixedLanguageSets: [['en', 'zh']]
    }
  },
  'parakeet-tdt-en': {
    label: 'Parakeet TDT English',
    modelId: 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8',
    language: { mode: 'fixed', language: 'en' },
    capability: {
      id: 'parakeet-tdt-en',
      languages: ['en'],
      autoDetect: false,
      mixedLanguageSets: []
    },
    attribution: 'NVIDIA Parakeet-TDT 0.6B v2 (CC-BY-4.0) · sherpa-onnx export (Apache-2.0)',
    operatorNote: 'English only, finalizes after each pause.'
  }
}

export function isAsrPackId(id: unknown): id is AsrPackId {
  return typeof id === 'string' && Object.hasOwn(ASR_PACKS, id)
}

export interface AsrPackStatus {
  id: AsrPackId
  bytes: number
  installed: boolean
  progress: number | null
}
