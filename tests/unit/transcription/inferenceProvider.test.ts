import * as actualFs from 'node:fs'
import {
  INFERENCE_DEVICE_PREFERENCE_ENV,
  createDevicePipeline,
  createSherpaModel,
  getInferenceDevicePreference,
  isSherpaDirectMlStaged,
  normalizeInferenceDevicePreference,
  preferredProvider,
  setInferenceDevicePreference
} from '../../../src/main/ml/inferenceProvider'
import { inferenceChecks } from '../../../src/main/ml/inferenceDiagnostics'

const fakeWinSherpaResolver = (): string =>
  '/virtual/app.asar/node_modules/sherpa-onnx-win-x64/package.json'
const missingPackageResolver = (): string => {
  throw new Error('MODULE_NOT_FOUND')
}

jest.mock('node:fs', () => {
  const actual = jest.requireActual<typeof import('node:fs')>('node:fs')
  return {
    ...actual,
    existsSync: jest.fn((p: actualFs.PathLike) => actual.existsSync(p))
  }
})

const mockedExistsSync = actualFs.existsSync as jest.MockedFunction<typeof actualFs.existsSync>

function withPlatform<T>(platform: NodeJS.Platform, arch: string, fn: () => T): T {
  const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')
  const originalArch = Object.getOwnPropertyDescriptor(process, 'arch')
  Object.defineProperty(process, 'platform', { value: platform, configurable: true })
  Object.defineProperty(process, 'arch', { value: arch, configurable: true })
  try {
    return fn()
  } finally {
    if (originalPlatform) Object.defineProperty(process, 'platform', originalPlatform)
    if (originalArch) Object.defineProperty(process, 'arch', originalArch)
  }
}

describe('inference provider selection & preference (VRS-349)', () => {
  const originalEnv = process.env[INFERENCE_DEVICE_PREFERENCE_ENV]

  beforeEach(() => {
    mockedExistsSync.mockReset()
    mockedExistsSync.mockReturnValue(false)
    setInferenceDevicePreference('auto')
  })

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env[INFERENCE_DEVICE_PREFERENCE_ENV]
      setInferenceDevicePreference('auto')
    } else {
      process.env[INFERENCE_DEVICE_PREFERENCE_ENV] = originalEnv
      setInferenceDevicePreference(normalizeInferenceDevicePreference(originalEnv))
    }
  })

  it('normalizes unknown inference device preference values to auto', () => {
    expect(normalizeInferenceDevicePreference('cpu')).toBe('cpu')
    expect(normalizeInferenceDevicePreference('auto')).toBe('auto')
    expect(normalizeInferenceDevicePreference('gpu')).toBe('auto')
    expect(normalizeInferenceDevicePreference(undefined)).toBe('auto')
    expect(normalizeInferenceDevicePreference(null)).toBe('auto')
  })

  it('normalizes app.asar to app.asar.unpacked and handles missing packages safely', () => {
    mockedExistsSync.mockImplementation(
      (p) =>
        String(p).includes('app.asar.unpacked') &&
        !String(p).includes('app.asar.unpacked.unpacked') &&
        String(p).endsWith('DirectML.dll')
    )
    expect(isSherpaDirectMlStaged(fakeWinSherpaResolver)).toBe(true)
    expect(isSherpaDirectMlStaged(missingPackageResolver)).toBe(false)
    mockedExistsSync.mockReturnValue(false)
    expect(isSherpaDirectMlStaged(fakeWinSherpaResolver)).toBe(false)
  })

  it('selects cpu for sherpa on win32 when DirectML.dll is absent, and dml when present', () => {
    withPlatform('win32', 'x64', () => {
      mockedExistsSync.mockReturnValue(false)
      expect(preferredProvider('sherpa', fakeWinSherpaResolver)).toBe('cpu')

      mockedExistsSync.mockImplementation((p) => String(p).endsWith('DirectML.dll'))
      expect(preferredProvider('sherpa', fakeWinSherpaResolver)).toBe('dml')
      expect(preferredProvider('sherpa', missingPackageResolver)).toBe('cpu')
    })
  })

  it('keeps transformers on dml on win32 even when sherpa lacks DirectML.dll', () => {
    withPlatform('win32', 'x64', () => {
      mockedExistsSync.mockReturnValue(false)
      expect(preferredProvider('sherpa', fakeWinSherpaResolver)).toBe('cpu')
      expect(preferredProvider('transformers', fakeWinSherpaResolver)).toBe('dml')
    })
  })

  it('forces cpu for both runtimes and propagates env var when preference is cpu', () => {
    withPlatform('win32', 'x64', () => {
      mockedExistsSync.mockImplementation((p) => String(p).endsWith('DirectML.dll'))
      setInferenceDevicePreference('cpu')
      expect(getInferenceDevicePreference()).toBe('cpu')
      expect(process.env[INFERENCE_DEVICE_PREFERENCE_ENV]).toBe('cpu')
      expect(preferredProvider('sherpa', fakeWinSherpaResolver)).toBe('cpu')
      expect(preferredProvider('transformers', fakeWinSherpaResolver)).toBe('cpu')
    })
  })

  it('preserves linux and darwin provider selection when preference is auto', () => {
    withPlatform('darwin', 'arm64', () => {
      expect(preferredProvider('sherpa')).toBe('coreml')
      expect(preferredProvider('transformers')).toBe('cpu')
    })
    withPlatform('linux', 'x64', () => {
      mockedExistsSync.mockReturnValue(false)
      expect(preferredProvider('sherpa')).toBe('cpu')
      expect(preferredProvider('transformers')).toBe('cpu')
    })
  })
})

describe('same-model provider fallback', () => {
  it('falls back to CPU on init-time directml failure and records the reason in diagnostics', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const build = jest.fn((device: string) => {
        if (device === 'directml') throw new Error('dml init failed')
        return 'cpu-session'
      })
      const session = createSherpaModel('vrs349-init-test', build, 'dml')
      expect(session.current).toBe('cpu-session')
      expect(session.requestedProvider).toBe('cpu')
      expect(build.mock.calls).toEqual([['directml'], ['cpu']])

      const check = inferenceChecks().find((c) => c.id === 'local-inference-vrs349-init-test')
      expect(check).toBeDefined()
      expect(check?.level).toBe('warn')
      expect(check?.detail).toContain('cpu')
      expect(check?.detail).toContain('dml init failed')
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('replays a failed operation once on CPU and stays there', () => {
    const build = jest.fn((device: string) => device)
    const session = createSherpaModel('test', build, 'dml')
    const result = session.run((device) => {
      if (device === 'directml') throw new Error('device lost')
      return 'transcript'
    })
    expect(result).toBe('transcript')
    expect(session.run((device) => device)).toBe('cpu')
    expect(build.mock.calls).toEqual([['directml'], ['cpu']])
    expect(() =>
      session.run(() => {
        throw new Error('cpu failure')
      })
    ).toThrow('cpu failure')
    expect(build).toHaveBeenCalledTimes(2)
  })

  it('replays a failed async operation once on CPU via runAsync and stays there', async () => {
    const build = jest.fn((device: string) => device)
    const session = createSherpaModel('test-async', build, 'dml')
    const result = await session.runAsync(async (device) => {
      if (device === 'directml') throw new Error('async device lost')
      return 'async transcript'
    })
    expect(result).toBe('async transcript')
    expect(await session.runAsync(async (device) => device)).toBe('cpu')
    expect(build.mock.calls).toEqual([['directml'], ['cpu']])
    await expect(
      session.runAsync(async () => {
        throw new Error('async cpu failure')
      })
    ).rejects.toThrow('async cpu failure')
    expect(build).toHaveBeenCalledTimes(2)
  })

  it('releases the GPU pipeline before replay and serializes overlapping requests', async () => {
    const events: string[] = []
    const session = await createDevicePipeline(
      'test',
      async (device) => {
        events.push('load ' + device)
        return {
          device,
          dispose: () => {
            events.push('dispose ' + device)
          }
        }
      },
      'cuda'
    )
    const first = session.run(async (model) => {
      if (model.device === 'cuda') throw new Error('device lost')
      events.push('first ' + model.device)
      return 1
    })
    const second = session.run(async (model) => {
      events.push('second ' + model.device)
      return 2
    })
    expect(await Promise.all([first, second])).toEqual([1, 2])
    await session.dispose()
    expect(events).toEqual([
      'load cuda',
      'dispose cuda',
      'load cpu',
      'first cpu',
      'second cpu',
      'dispose cpu'
    ])
  })
})
