export const SAMPLE_RATE = 16000

export type HardwareTier = 'low' | 'mid' | 'high'
export type Placement = 'main' | 'renderer-worker' | 'utility-process'
export type Policy = 'local-agreement-2' | 'alignatt' | 'vad-gated' | 'moonshine-stream'
export type Runtime = 'transformers-js' | 'whisper-cpp' | 'fake'
export type Family = 'whisper' | 'moonshine'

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
}

export interface SpikeMetrics {
  configId: string
  status: 'ok' | 'fail-rtf' | 'skipped-missing-model' | 'capability-gap'
  rtfSustained: number
  latencyMs: { p50: number; p95: number }
  wer: WerBreakdown
  correctionChurn: number
  peakRssBytes: number
  cpuPct: number
  modelDownloadBytes: number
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
  notes: string[]
}

export interface TaggedReference {
  text: string
  scripture: string[]
  properNouns: string[]
}

export interface TranscriptionBackend {
  readonly id: string
  load(): Promise<void>
  transcribeWindow(pcm: Float32Array, sampleRate: number): Promise<string>
  stop(): Promise<void>
}

const POLICIES: Policy[] = ['local-agreement-2', 'alignatt', 'vad-gated', 'moonshine-stream']
const RUNTIMES: Runtime[] = ['transformers-js', 'whisper-cpp', 'fake']
const FAMILIES: Family[] = ['whisper', 'moonshine']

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
