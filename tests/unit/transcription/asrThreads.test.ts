import { resolveAsrNumThreads } from '../../../src/main/transcription/asrThreads'

describe('resolveAsrNumThreads', () => {
  it('keeps Nemotron at 2 threads on <= 8 logical cores (2026-12-13 i7-8565U RTF benchmark)', () => {
    for (const cores of [2, 4, 8]) {
      for (const mode of ['basic', 'standard', 'high', 'ultra'] as const) {
        expect(resolveAsrNumThreads(mode, 'nemotron-en', cores)).toBe(2)
        expect(resolveAsrNumThreads(mode, 'nemotron-multi', cores)).toBe(2)
      }
    }
  })

  it('scales qwen-mixed up to 6 threads on 12+ cores while keeping basic mode conservative', () => {
    expect(resolveAsrNumThreads('basic', 'qwen-mixed', 16)).toBe(2)
    expect(resolveAsrNumThreads('high', 'qwen-mixed', 12)).toBe(6)
    expect(resolveAsrNumThreads('high', 'qwen-mixed', 16)).toBe(6)
    expect(resolveAsrNumThreads('high', 'qwen-mixed', 8)).toBe(4)
    expect(resolveAsrNumThreads('high', 'qwen-mixed', 4)).toBe(2)
  })

  it('scales zipformer, parakeet, and whisper safely across 2-16 cores', () => {
    expect(resolveAsrNumThreads('basic', 'zipformer-en', 16)).toBe(2)
    expect(resolveAsrNumThreads('standard', 'zipformer-en', 12)).toBe(4)
    expect(resolveAsrNumThreads('high', 'parakeet-tdt-en', 4)).toBe(2)
    expect(resolveAsrNumThreads('high', 'parakeet-tdt-en', 8)).toBe(4)
    expect(resolveAsrNumThreads('ultra', 'parakeet-second-pass', 4)).toBe(1)
    expect(resolveAsrNumThreads('ultra', 'parakeet-second-pass', 8)).toBe(2)
    expect(resolveAsrNumThreads('ultra', 'parakeet-second-pass', 16)).toBe(4)
    expect(resolveAsrNumThreads('standard', 'whisper-second-pass', 8)).toBe(4)
    expect(resolveAsrNumThreads('basic', 'whisper-second-pass', 2)).toBe(1)
  })
})
