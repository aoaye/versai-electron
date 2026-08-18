export const SAMPLE_RATE = 16000

export type HardwareTier = 'low' | 'mid' | 'high'
export type Placement = 'main' | 'renderer-worker' | 'utility-process'
export type Policy =
  | 'local-agreement-2'
  | 'alignatt'
  | 'vad-gated'
  | 'moonshine-stream'
  | 'rolling-window'
  | 'prefix-rollback'
export type Runtime = 'transformers-js' | 'whisper-cpp' | 'fake' | 'qwen-pytorch' | 'qwen-mlx'
export type Family = 'whisper' | 'moonshine' | 'qwen'

export interface SpikeConfig {
  id: string
  family: Family
  modelId: string
  runtime: Runtime
  device: 'wasm' | 'webgpu' | 'cpu' | 'native'
  policy: Policy
  chunkMs: number
  audioCtx: number | 'default'
  placement: Placement
  queue: { capacityMs: number }
  twoTier?: { display: string; retrieval: string }
  hardware: {
    tier: HardwareTier
    approximated: boolean
    restriction?: string
    actual?: string
  }
  audioPath: string
  referencePath?: string
  contendEmbedding?: boolean
  /** Provider vocabulary / hotword / context prompt. Empty or omitted = off. */
  contextPrompt?: string
  /** Pair id for with/without context A/B in the CLI. */
  contextPairId?: string
  /** When true, this row is a Qwen feasibility gate. Later qwen-pytorch rows skip if a prior gate failed. */
  qwenGate?: boolean
}

export interface Hypothesis {
  tWallMs: number
  tAudioMs: number
  text: string
  committed: string
  isStable: boolean
}

export interface WerBreakdown {
  all: number
  scripture: number
  properNouns: number
  sungLyrics: number
  singingWithBgm: number
  adLibs: number
  spokenToSung: number
}

export interface ReadinessMetrics {
  coldLoadMs: number
  warmupMs: number
  firstHypothesisMs: number
  coldStartToFirstHypothesisMs: number
}

export interface ContextAbMetrics {
  recovered: string[]
  falseInsertions: string[]
}

export interface SpikeMetrics {
  configId: string
  status: 'ok' | 'fail-rtf' | 'fail-gate' | 'skipped-missing-model' | 'capability-gap'
  rtfSustained: number
  latencyMs: { p50: number; p95: number }
  wer: WerBreakdown
  correctionChurn: number
  peakRssBytes: number
  cpuPct: number
  modelDownloadBytes: number
  packagedRuntimeBytes: number
  dropped: { chunks: number; audioMs: number; bytes: number }
  alignAtt: 'measured' | 'capability-gap' | 'not-applicable'
  alignAttGap?: string
  frames?: {
    placement: Placement
    p50Ms: number
    p95Ms: number
    droppedPct: number
    thresholdMs: number
  }
  consumers?: {
    display: { latencyMs: { p50: number; p95: number } }
    retrieval: { wer: WerBreakdown }
  }
  readiness: ReadinessMetrics
  accelerator: string
  gpuMemoryBytes?: number
  finalText: string
  contextAb?: ContextAbMetrics
  notes: string[]
}

export interface TaggedReference {
  text: string
  scripture: string[]
  properNouns: string[]
  sungLyrics?: string[]
  singingWithBgm?: string[]
  adLibs?: string[]
  spokenToSung?: string[]
}

export interface TranscriptionBackend {
  readonly id: string
  load(): Promise<void>
  transcribeWindow(pcm: Float32Array, sampleRate: number, contextPrompt?: string): Promise<string>
  stop(): Promise<void>
}

export function emptyWerBreakdown(): WerBreakdown {
  return {
    all: 0,
    scripture: 0,
    properNouns: 0,
    sungLyrics: 0,
    singingWithBgm: 0,
    adLibs: 0,
    spokenToSung: 0
  }
}

export function emptyReadiness(): ReadinessMetrics {
  return {
    coldLoadMs: 0,
    warmupMs: 0,
    firstHypothesisMs: 0,
    coldStartToFirstHypothesisMs: 0
  }
}

const POLICIES: Policy[] = [
  'local-agreement-2',
  'alignatt',
  'vad-gated',
  'moonshine-stream',
  'rolling-window',
  'prefix-rollback'
]
const RUNTIMES: Runtime[] = ['transformers-js', 'whisper-cpp', 'fake', 'qwen-pytorch', 'qwen-mlx']
const FAMILIES: Family[] = ['whisper', 'moonshine', 'qwen']

export function parseSpikeConfig(raw: unknown): SpikeConfig {
  if (!raw || typeof raw !== 'object') {
    throw new Error('SpikeConfig must be an object')
  }
  const c = raw as Record<string, unknown>
  if (typeof c.id !== 'string' || !c.id) throw new Error('id required')
  if (!FAMILIES.includes(c.family as Family)) throw new Error(`unknown family: ${String(c.family)}`)
  if (typeof c.modelId !== 'string') throw new Error('modelId required')
  if (!RUNTIMES.includes(c.runtime as Runtime))
    throw new Error(`unknown runtime: ${String(c.runtime)}`)
  if (!POLICIES.includes(c.policy as Policy)) throw new Error(`unknown policy: ${String(c.policy)}`)
  if (typeof c.chunkMs !== 'number' || c.chunkMs <= 0) throw new Error('chunkMs must be > 0')
  if (c.family === 'moonshine' && c.policy === 'alignatt') {
    throw new Error('AlignAtt is not applicable to Moonshine; use moonshine-stream')
  }
  if (c.family === 'qwen' && c.policy === 'alignatt') {
    throw new Error('AlignAtt is not applicable to Qwen3-ASR; use rolling-window or vad-gated')
  }
  if (c.family === 'qwen' && c.policy === 'moonshine-stream') {
    throw new Error('moonshine-stream is not applicable to Qwen3-ASR; use rolling-window')
  }
  const queue = c.queue as { capacityMs?: unknown } | undefined
  if (!queue || typeof queue.capacityMs !== 'number' || queue.capacityMs <= 0) {
    throw new Error('queue.capacityMs must be > 0')
  }
  if (typeof c.audioPath !== 'string' || !c.audioPath) throw new Error('audioPath required')
  const hardware = c.hardware as { tier?: unknown; approximated?: unknown } | undefined
  if (
    !hardware ||
    (hardware.tier !== 'low' && hardware.tier !== 'mid' && hardware.tier !== 'high')
  ) {
    throw new Error('hardware.tier must be low, mid, or high')
  }
  if (typeof hardware.approximated !== 'boolean') throw new Error('hardware.approximated required')
  const placement = c.placement
  if (placement !== 'main' && placement !== 'renderer-worker' && placement !== 'utility-process') {
    throw new Error('placement must be main, renderer-worker, or utility-process')
  }
  return c as unknown as SpikeConfig
}
