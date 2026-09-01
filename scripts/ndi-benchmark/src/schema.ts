export type NdiRunStatus =
  | 'ok'
  | 'fail-cpu'
  | 'fail-send-create'
  | 'fail-verify'
  | 'fail-discovery'
  | 'fail-cadence'
  | 'fail-spawn'
  | 'skipped-missing-sdk'
  | 'skipped-missing-harness'

export type PlatformVerdict = 'PASS' | 'CONDITIONAL' | 'DEFER'

export interface NdiMatrixCase {
  id: string
  width: number
  height: number
  fps: number
  seconds: number
  alpha: boolean
  sends: number
  verify: boolean
  /** When true, treated as optional long soak (not default matrix). */
  sustained?: boolean
}

export interface NdiHarnessMetrics {
  status: NdiRunStatus
  platform?: string
  arch?: string
  width?: number
  height?: number
  fps?: number
  seconds?: number
  alpha?: boolean
  sends?: number
  framesSent?: number
  wallMs?: number
  expectedMs?: number
  achievedFps?: number
  intervalMs?: { p50: number; p95: number; p99: number }
  verify?: {
    enabled: boolean
    videoFrames: number
    audioFrames: number
    discoverySources?: number
    recvConnected?: boolean
  }
  fourcc?: string
  sdk?: string
  error?: string
  caseId?: string
  hostPlatform?: string
  hostArch?: string
  startedAt?: string
}

export interface PlatformDecision {
  platform: string
  arch: string
  verdict: PlatformVerdict
  evidence: string[]
  remediation?: string
}

export const DEFAULT_MATRIX: NdiMatrixCase[] = [
  {
    id: '720p60-opaque',
    width: 1280,
    height: 720,
    fps: 60,
    seconds: 5,
    alpha: false,
    sends: 1,
    verify: true
  },
  {
    id: '1080p30-opaque',
    width: 1920,
    height: 1080,
    fps: 30,
    seconds: 5,
    alpha: false,
    sends: 1,
    verify: true
  },
  {
    id: '1080p60-opaque',
    width: 1920,
    height: 1080,
    fps: 60,
    seconds: 8,
    alpha: false,
    sends: 1,
    verify: true
  },
  {
    id: '1080p60-alpha',
    width: 1920,
    height: 1080,
    fps: 60,
    seconds: 5,
    alpha: true,
    sends: 1,
    verify: true
  },
  {
    id: '1080p60-multisend-2',
    width: 1920,
    height: 1080,
    fps: 60,
    seconds: 5,
    alpha: false,
    sends: 2,
    verify: true
  },
  {
    id: '4k30-opaque',
    width: 3840,
    height: 2160,
    fps: 30,
    seconds: 3,
    alpha: false,
    sends: 1,
    verify: true
  },
  {
    id: '1080p60-sustained-short',
    width: 1920,
    height: 1080,
    fps: 60,
    seconds: 60,
    alpha: false,
    sends: 1,
    verify: false,
    sustained: true
  }
]
