import {
  buildPlatformTable,
  decideHostPlatform
} from '../../scripts/ndi-benchmark/src/platformTable'
import { DEFAULT_MATRIX } from '../../scripts/ndi-benchmark/src/schema'
import { NDI_SDK_DECISIONS } from '../../scripts/ndi-benchmark/src/decisions'
import type { NdiHarnessMetrics } from '../../scripts/ndi-benchmark/src/schema'

describe('ndi-benchmark schema + platform table', () => {
  it('default matrix covers required resolutions without inventing OS results', () => {
    expect(DEFAULT_MATRIX.some((c) => c.width === 1920 && c.fps === 60)).toBe(true)
    expect(DEFAULT_MATRIX.some((c) => c.alpha)).toBe(true)
    expect(DEFAULT_MATRIX.some((c) => c.sends > 1)).toBe(true)
    expect(DEFAULT_MATRIX.some((c) => c.width === 3840)).toBe(true)
  })

  it('marks unmeasured platforms DEFER and measured ok as PASS', () => {
    const hostOk: NdiHarnessMetrics[] = [
      {
        status: 'ok',
        caseId: '1080p60-opaque',
        hostPlatform: 'linux',
        hostArch: 'x64',
        achievedFps: 60,
        verify: { enabled: true, videoFrames: 100, audioFrames: 100 }
      }
    ]
    const table = buildPlatformTable(hostOk)
    expect(table.find((d) => d.platform === 'linux' && d.arch === 'x64')?.verdict).toBe('PASS')
    expect(table.find((d) => d.platform === 'windows' && d.arch === 'x64')?.verdict).toBe('DEFER')
    expect(table.find((d) => d.platform === 'macos' && d.arch === 'arm64')?.verdict).toBe('DEFER')
  })

  it('decideHostPlatform returns DEFER when only skipped-missing-sdk', () => {
    const d = decideHostPlatform([
      { status: 'skipped-missing-sdk', hostPlatform: 'linux', hostArch: 'x64', caseId: 'x' }
    ])
    expect(d.verdict).toBe('DEFER')
  })

  it('records Base SDK launch decision', () => {
    expect(NDI_SDK_DECISIONS.edition).toBe('base')
    expect(NDI_SDK_DECISIONS.advancedRequiredForLaunch).toBe(false)
  })
})
