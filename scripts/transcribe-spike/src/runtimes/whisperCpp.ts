import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import type { TranscriptionBackend } from '../schema'
import { encodeWavPcm16 } from '../wav'

export interface WhisperCppLoadResult {
  backend: TranscriptionBackend | null
  packagingCost: string[]
  notes: string[]
  modelDownloadBytes: number
  peakRssBytes?: () => number | undefined
  gpuBackend?: string
}

export function whisperCppPackagingCost(): string[] {
  return [
    'A standalone sidecar needs per-platform binaries and native dependencies outside asar.',
    'An in-process Node addon also needs Electron-compatible builds and native library unpacking.',
    'GGML weights can be distributed as extraResources or downloaded as a checksummed optional model.'
  ]
}

export function parseWhisperServerText(body: unknown): string {
  if (!body || typeof body !== 'object') return ''
  const text = (body as { text?: unknown }).text
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : ''
}

export function resolveWhisperVendorDir(spikeRoot: string): string | null {
  const dir = join(spikeRoot, 'vendor/whisper-bin-ubuntu-x64')
  return existsSync(join(dir, 'whisper-server')) ? dir : null
}

export function resolveWhisperModelPath(spikeRoot: string, modelId: string): string | null {
  const direct = join(spikeRoot, 'models', modelId)
  if (existsSync(direct)) return direct
  const tiny = join(spikeRoot, 'models/ggml-tiny.en.bin')
  if (modelId.includes('tiny.en') && existsSync(tiny)) return tiny
  return null
}

export function findSpikeRoot(): string {
  const candidates = [join(process.cwd(), 'scripts/transcribe-spike'), process.cwd()]
  for (const dir of candidates) {
    if (existsSync(join(dir, 'package.json'))) return dir
  }
  return join(process.cwd(), 'scripts/transcribe-spike')
}

function spikeRootFromModule(): string {
  return findSpikeRoot()
}

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

interface WhisperCppOptions {
  serverPath?: string
  modelPath?: string
  threads?: number
  gpu?: boolean
}

async function loopbackPort(): Promise<number> {
  const socket = createServer()
  return new Promise((resolve, reject) => {
    socket.once('error', reject)
    socket.listen(0, '127.0.0.1', () => {
      const address = socket.address()
      socket.close((error) => {
        if (error || !address || typeof address === 'string') reject(error ?? new Error('No port'))
        else resolve(address.port)
      })
    })
  })
}

/**
 * Persistent whisper.cpp adapter: one whisper-server process per config (model
 * loaded once), windowed PCM posted as WAV. Not a CLI subprocess per segment.
 */
export async function tryCreateWhisperCppBackend(
  modelId: string,
  audioCtx: number | 'default',
  options: WhisperCppOptions = {}
): Promise<WhisperCppLoadResult> {
  const notes: string[] = []
  const packagingCost = whisperCppPackagingCost()
  const spikeRoot = spikeRootFromModule()
  const vendor = resolveWhisperVendorDir(spikeRoot)
  const modelPath = options.modelPath ?? resolveWhisperModelPath(spikeRoot, modelId)
  const serverPath = options.serverPath ?? (vendor ? join(vendor, 'whisper-server') : null)
  if (!serverPath || !modelPath || !existsSync(serverPath) || !existsSync(modelPath)) {
    notes.push(
      `whisper-server or model missing (server=${serverPath ?? 'none'} model=${modelPath ?? modelId}).`
    )
    notes.push(`audio_ctx requested=${String(audioCtx)} — cannot apply without the C API / server.`)
    return { backend: null, packagingCost, notes, modelDownloadBytes: 0 }
  }

  let port: number
  let child: ChildProcess | null = null
  let startupError: string | undefined
  let stderr = ''
  let gpuBackend: string | undefined
  let gpuInitFailed = false
  const modelDownloadBytes = statSync(modelPath).size

  const backend: TranscriptionBackend = {
    id: `whisper-cpp:${modelId}:ac=${String(audioCtx)}`,
    async load(): Promise<void> {
      gpuBackend = undefined
      gpuInitFailed = false
      port = await loopbackPort()
      const args = [
        '-m',
        modelPath,
        '-l',
        'en',
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '-nt'
      ]
      if (!options.gpu) args.push('--no-gpu')
      if (options.threads) args.push('--threads', String(options.threads))
      if (audioCtx !== 'default') {
        args.push('--audio-ctx', String(audioCtx))
      }
      child = spawn(serverPath, args, {
        env: {
          ...process.env,
          LD_LIBRARY_PATH: `${dirname(serverPath)}${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ''}`
        },
        stdio: ['ignore', 'ignore', 'pipe']
      })
      child.stderr?.on('data', (data) => {
        stderr = (stderr + String(data)).slice(-3000)
        gpuBackend ??= /whisper_backend_init_gpu: using ([^\r\n]+) backend/i.exec(stderr)?.[1]
        gpuInitFailed ||= /whisper_backend_init_gpu: failed to initialize/i.test(stderr)
      })
      child.once('error', (error) => {
        startupError = error.message
      })
      notes.push(
        `Started persistent whisper-server pid=${String(child.pid)} port=${String(port)} audio_ctx=${String(audioCtx)}`
      )
      const deadline = Date.now() + 30_000
      let lastErr = 'timeout waiting for whisper-server'
      let ready = false
      while (Date.now() < deadline) {
        if (startupError || child.exitCode !== null || child.signalCode !== null) {
          throw new Error(startupError ?? `whisper-server exited: ${stderr.trim()}`)
        }
        try {
          const silence = encodeWavPcm16(new Float32Array(4800))
          const form = new FormData()
          form.append('file', new Blob([silence]), 'warmup.wav')
          form.append('response_format', 'json')
          const infer = await fetch(`http://127.0.0.1:${port}/inference`, {
            method: 'POST',
            body: form,
            signal: AbortSignal.timeout(8000)
          })
          if (infer.ok) {
            ready = true
            break
          }
          lastErr = `HTTP ${String(infer.status)}`
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err)
        }
        await wait(250)
      }
      if (!ready) throw new Error(`whisper-server failed to become ready: ${lastErr}`)
      if (options.gpu && (!gpuBackend || gpuInitFailed)) {
        throw new Error(`GPU was requested but no GPU backend initialized: ${stderr.trim()}`)
      }
      notes.push(`whisper-server ready; model loaded once on ${options.gpu ? gpuBackend : 'CPU'}`)
    },
    async transcribeWindow(pcm, sampleRate): Promise<string> {
      const wav = encodeWavPcm16(pcm, sampleRate)
      const form = new FormData()
      form.append('file', new Blob([new Uint8Array(wav)]), 'window.wav')
      form.append('response_format', 'json')
      const infer = await fetch(`http://127.0.0.1:${port}/inference`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(60_000)
      })
      if (!infer.ok)
        throw new Error(`whisper-server inference HTTP ${infer.status}: ${stderr.trim()}`)
      return parseWhisperServerText(await infer.json())
    },
    async stop(): Promise<void> {
      const process = child
      child = null
      if (!process?.pid || process.exitCode !== null || process.signalCode !== null) return
      const exited = once(process, 'exit')
      process.kill('SIGTERM')
      await Promise.race([exited, wait(500)])
      if (process.exitCode === null && process.signalCode === null) {
        process.kill('SIGKILL')
        await exited
      }
    }
  }

  try {
    await backend.load()
    return {
      backend,
      packagingCost,
      notes,
      modelDownloadBytes,
      gpuBackend,
      peakRssBytes: () => {
        if (process.platform !== 'linux' || !child?.pid) return undefined
        try {
          const status = readFileSync(`/proc/${child.pid}/status`, 'utf8')
          const match = /^VmHWM:\s+(\d+) kB$/m.exec(status)
          return match ? Number(match[1]) * 1024 : undefined
        } catch {
          return undefined
        }
      }
    }
  } catch (err) {
    notes.push(err instanceof Error ? err.message : String(err))
    await backend.stop()
    return { backend: null, packagingCost, notes, modelDownloadBytes }
  }
}
