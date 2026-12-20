import { recordInference } from './inferenceDiagnostics'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  normalizeInferenceDevicePreference,
  type InferenceDevicePreference
} from '../../shared/types'

export { normalizeInferenceDevicePreference, type InferenceDevicePreference }

type Device = 'cuda' | 'dml' | 'coreml' | 'cpu'

export const INFERENCE_DEVICE_PREFERENCE_ENV = 'VERSAI_INFERENCE_DEVICE_PREFERENCE'

let devicePreference: InferenceDevicePreference = normalizeInferenceDevicePreference(
  process.env[INFERENCE_DEVICE_PREFERENCE_ENV]
)

/**
 * Update the local inference device preference for this process and propagate it via
 * `process.env` so newly forked utility processes inherit the setting (VRS-349).
 */
export function setInferenceDevicePreference(preference: InferenceDevicePreference): void {
  const normalized = normalizeInferenceDevicePreference(preference)
  devicePreference = normalized
  process.env[INFERENCE_DEVICE_PREFERENCE_ENV] = normalized
}

export function getInferenceDevicePreference(): InferenceDevicePreference {
  return devicePreference
}

export type PackageResolver = (id: string) => string
const defaultPackageResolver: PackageResolver = (id) => require.resolve(id)

function resolveSherpaWinDir(resolvePkg: PackageResolver = defaultPackageResolver): string | null {
  try {
    const pkgPath = resolvePkg('sherpa-onnx-win-x64/package.json')
    return dirname(pkgPath).replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked')
  } catch {
    return null
  }
}

/** Check whether DirectML binaries are staged inside `sherpa-onnx-win-x64` (VRS-349). */
export function isSherpaDirectMlStaged(
  resolvePkg: PackageResolver = defaultPackageResolver
): boolean {
  const dir = resolveSherpaWinDir(resolvePkg)
  return dir !== null && existsSync(join(dir, 'DirectML.dll'))
}

/** Sherpa owns a separate ONNX Runtime from Transformers.js. Never infer one from the other. */
export function preferredProvider(
  runtime: 'sherpa' | 'transformers',
  resolvePkg: PackageResolver = defaultPackageResolver
): Device {
  if (devicePreference === 'cpu') return 'cpu'
  if (process.platform === 'win32') {
    if (runtime === 'transformers') return 'dml'
    return isSherpaDirectMlStaged(resolvePkg) ? 'dml' : 'cpu'
  }
  if (process.platform === 'darwin') return runtime === 'sherpa' ? 'coreml' : 'cpu'
  if (process.platform !== 'linux' || process.arch !== 'x64') return 'cpu'
  try {
    const dir =
      runtime === 'sherpa'
        ? dirname(require.resolve('sherpa-onnx-linux-x64/package.json'))
        : join(dirname(require.resolve('onnxruntime-node/package.json')), 'bin/napi-v3/linux/x64')
    return existsSync(join(dir, 'libonnxruntime_providers_cuda.so')) ? 'cuda' : 'cpu'
  } catch {
    return 'cpu'
  }
}

export interface SherpaModel<T> {
  readonly current: T
  readonly requestedProvider: string
  run<R>(operation: (model: T) => R): R
  runAsync<R>(operation: (model: T) => Promise<R>): Promise<R>
}

export function createSherpaModel<T>(
  model: string,
  create: (provider: string) => T,
  preferred = preferredProvider('sherpa')
): SherpaModel<T> {
  let requested = preferred === 'dml' ? 'directml' : preferred
  let current: T
  const started = performance.now()
  let reason: string | undefined
  const fallback = (error: unknown): T => {
    if (requested === 'cpu') throw error
    console.warn(`[sherpa] ${requested} failed. Retrying the same model on CPU.`, error)
    reason = error instanceof Error ? error.message : String(error)
    requested = 'cpu'
    const cpuStarted = performance.now()
    const cpu = create(requested)
    recordInference(model, requested, true, cpuStarted, reason)
    return cpu
  }
  try {
    current = create(requested)
    recordInference(model, requested, requested === 'cpu', started)
  } catch (error) {
    current = fallback(error)
  }
  return {
    get current() {
      return current
    },
    get requestedProvider() {
      return requested
    },
    run(operation) {
      try {
        return operation(current)
      } catch (error) {
        current = fallback(error)
        return operation(current)
      }
    },
    async runAsync(operation) {
      try {
        return await operation(current)
      } catch (error) {
        current = fallback(error)
        return await operation(current)
      }
    }
  }
}

export interface DevicePipeline<T> {
  run<R>(infer: (pipeline: T) => Promise<R>): Promise<R>
  dispose(): Promise<void>
}

/** Serialize session replacement with inference so an active session is never disposed under a caller. */
export async function createDevicePipeline<T extends { dispose?: () => Promise<unknown> | void }>(
  model: string,
  create: (device: Device) => Promise<T>,
  preferred = preferredProvider('transformers')
): Promise<DevicePipeline<T>> {
  let started = performance.now()
  let reason: string | undefined
  let device = preferred
  const loadCpu = (error: unknown): Promise<T> => {
    console.warn(`[transformers] ${device} failed. Retrying the selected model on CPU.`, error)
    reason = error instanceof Error ? error.message : String(error)
    started = performance.now()
    device = 'cpu'
    return create(device)
  }
  let session: T | undefined = await create(device).catch((error) => {
    if (device === 'cpu') throw error
    return loadCpu(error)
  })
  recordInference(model, device, device === 'cpu', started, reason)
  let pending = Promise.resolve()
  let closed = false
  return {
    run<R>(infer: (pipeline: T) => Promise<R>): Promise<R> {
      if (closed) return Promise.reject(new Error('Inference pipeline disposed'))
      const task = pending.then(async () => {
        session ??= await create(device)
        try {
          return await infer(session)
        } catch (error) {
          if (device === 'cpu') throw error
          const failed = session
          session = undefined
          try {
            await failed.dispose?.()
          } catch (disposeError) {
            console.warn('[transformers] Failed to release pipeline', disposeError)
          }
          session = await loadCpu(error)
          recordInference(model, 'cpu', true, started, reason)
          return infer(session)
        }
      })
      pending = task.then(
        () => undefined,
        () => undefined
      )
      return task
    },
    async dispose(): Promise<void> {
      closed = true
      await pending
      const old = session
      session = undefined
      await old?.dispose?.()
    }
  }
}
