import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { SpikeMetrics, TranscriptionBackend } from '../schema'
import { encodeWavPcm16 } from '../wav'
import { findSpikeRoot, huggingfaceHubBytes, pytorchVenvBytes } from './modelBytes'

export interface QwenLoadResult {
  backend: TranscriptionBackend | null
  notes: string[]
  modelDownloadBytes: number
  packagedRuntimeBytes: number
  skipped: SpikeMetrics['status']
  accelerator: string
}

export function qwenPytorchPackagingCost(): string[] {
  return [
    'Official non-Apple Qwen3-ASR path is Python + PyTorch (transformers>=5.13 AutoModelForMultimodalLM), not an Electron native addon.',
    'Shipping it means a long-lived sidecar process plus a Python runtime and torch wheel in the installer (hundreds of MB), model weights (~1.2 GiB for 0.6B), and a separate update channel from the JS app.',
    'Community ONNX/Rust engines exist but this spike measures the official Transformers/PyTorch lane the ticket names.',
    'Official streaming is vLLM/CUDA accumulated-audio prefix-rollback; it is not a packable desktop streaming runtime on CPU Linux.',
    'Weights: Qwen/Qwen3-ASR-0.6B-hf (Apache-2.0). 1.7B is quality reference only and is not loaded in this spike.'
  ]
}

export function qwenMlxPackagingCost(): string[] {
  return [
    'MLX Qwen3-ASR (dictate.sh reference) is Apple-Silicon-only. It is not a Linux or Windows runtime.',
    'dictate.sh is a reference for bounded ring-buffer / VAD-reset / warm-up, not a production dependency.',
    'A macOS-only MLX win must not silently become the product backend (decision 7).'
  ]
}

function resolvePython(): string {
  const venv = join(findSpikeRoot(), '.venv/bin/python')
  if (existsSync(venv)) return venv
  return 'python3'
}

function attachLineReader(child: ChildProcessWithoutNullStreams): {
  readJson: (timeoutMs: number) => Promise<Record<string, unknown>>
} {
  let buf = ''
  const queued: string[] = []
  const pending: Array<(line: string) => void> = []
  const take = (line: string): void => {
    const waiter = pending.shift()
    if (waiter) waiter(line)
    else queued.push(line)
  }
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    buf += chunk
    let nl = buf.indexOf('\n')
    while (nl >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (line) take(line)
      nl = buf.indexOf('\n')
    }
  })
  return {
    readJson: (timeoutMs: number): Promise<Record<string, unknown>> =>
      new Promise((resolve, reject) => {
        const consume = (line: string): void => {
          try {
            resolve(JSON.parse(line) as Record<string, unknown>)
          } catch (err) {
            reject(err instanceof Error ? err : new Error(String(err)))
          }
        }
        if (queued.length > 0) {
          consume(queued.shift()!)
          return
        }
        const timer = setTimeout(() => {
          reject(new Error(`qwen sidecar timeout after ${String(timeoutMs)}ms`))
        }, timeoutMs)
        pending.push((line) => {
          clearTimeout(timer)
          consume(line)
        })
      })
  }
}

/**
 * Persistent official Transformers/PyTorch Qwen3-ASR sidecar. Model loaded once.
 */
export async function tryCreateQwenPytorchBackend(modelId: string): Promise<QwenLoadResult> {
  const notes = [...qwenPytorchPackagingCost()]
  const sidecar = join(findSpikeRoot(), 'python/qwen_sidecar.py')
  const packagedRuntimeBytes = pytorchVenvBytes()
  const modelDownloadBytes = huggingfaceHubBytes(modelId)
  if (!existsSync(sidecar)) {
    notes.push(`qwen sidecar missing at ${sidecar}`)
    return {
      backend: null,
      notes,
      modelDownloadBytes,
      packagedRuntimeBytes,
      skipped: 'skipped-missing-model',
      accelerator: 'cpu'
    }
  }

  const python = resolvePython()
  const child = spawn(python, ['-u', sidecar], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PYTHONUNBUFFERED: '1',
      TRANSFORMERS_VERBOSITY: 'error',
      HF_HUB_DISABLE_PROGRESS_BARS: '1'
    }
  }) as ChildProcessWithoutNullStreams
  const reader = attachLineReader(child)

  const stderrChunks: string[] = []
  child.stderr.on('data', (buf: Buffer) => {
    stderrChunks.push(buf.toString('utf8'))
  })

  let seq = 0
  const tmpDir = join(tmpdir(), `vrs-134-qwen-${String(process.pid)}`)
  mkdirSync(tmpDir, { recursive: true })

  try {
    child.stdin.write(`${JSON.stringify({ cmd: 'load', modelId })}\n`)
    const loaded = await reader.readJson(600_000)
    if (!loaded.ok) {
      const err = String(loaded.error ?? stderrChunks.join('') ?? 'load failed')
      notes.push(`Qwen PyTorch load failed: ${err}`)
      child.kill('SIGTERM')
      const skipped: SpikeMetrics['status'] = /oom|out of memory|killed/i.test(err)
        ? 'fail-gate'
        : /import|modulenotfound|no module/i.test(err)
          ? 'skipped-missing-model'
          : 'fail-gate'
      return {
        backend: null,
        notes,
        modelDownloadBytes,
        packagedRuntimeBytes,
        skipped,
        accelerator: String(loaded.device ?? 'cpu')
      }
    }
    notes.push(
      `Qwen PyTorch sidecar ready device=${String(loaded.device)} loadMs=${String(loaded.loadMs)} provenance=${String(loaded.provenance)}`
    )
    const accelerator = String(loaded.device ?? 'cpu')
    const packaged =
      typeof loaded.packagedRuntimeBytes === 'number' && loaded.packagedRuntimeBytes > 0
        ? loaded.packagedRuntimeBytes
        : packagedRuntimeBytes

    const backend: TranscriptionBackend = {
      id: `qwen-pytorch:${modelId}`,
      async load(): Promise<void> {
        return
      },
      async transcribeWindow(pcm, sampleRate, contextPrompt): Promise<string> {
        seq += 1
        const wavPath = join(tmpDir, `window-${String(seq)}.wav`)
        writeFileSync(wavPath, encodeWavPcm16(pcm, sampleRate))
        try {
          child.stdin.write(
            `${JSON.stringify({ cmd: 'transcribe', wavPath, context: contextPrompt ?? '' })}\n`
          )
          const res = await reader.readJson(180_000)
          if (!res.ok) {
            notes.push(`Qwen transcribe failed: ${String(res.error)}`)
            return ''
          }
          return typeof res.text === 'string' ? res.text.trim() : ''
        } finally {
          if (existsSync(wavPath)) unlinkSync(wavPath)
        }
      },
      async stop(): Promise<void> {
        try {
          child.stdin.write(`${JSON.stringify({ cmd: 'stop' })}\n`)
        } catch {
          /* gone */
        }
        child.kill('SIGTERM')
      }
    }
    await backend.load()
    return {
      backend,
      notes,
      modelDownloadBytes:
        typeof loaded.modelBytes === 'number' ? loaded.modelBytes : modelDownloadBytes,
      packagedRuntimeBytes: packaged,
      skipped: 'ok',
      accelerator
    }
  } catch (err) {
    notes.push(err instanceof Error ? err.message : String(err))
    if (stderrChunks.length > 0) notes.push(stderrChunks.join('').slice(0, 2000))
    child.kill('SIGTERM')
    return {
      backend: null,
      notes,
      modelDownloadBytes,
      packagedRuntimeBytes,
      skipped: 'skipped-missing-model',
      accelerator: 'cpu'
    }
  }
}

export async function tryCreateQwenMlxBackend(modelId: string): Promise<QwenLoadResult> {
  const notes = [...qwenMlxPackagingCost(), `modelId requested=${modelId}`]
  const apple = process.platform === 'darwin' && process.arch === 'arm64'
  if (!apple) {
    notes.push(
      `MLX lane capability-gap: host is ${process.platform}/${process.arch}, not Apple Silicon. No invented MLX numbers.`
    )
    return {
      backend: null,
      notes,
      modelDownloadBytes: 0,
      packagedRuntimeBytes: 0,
      skipped: 'capability-gap',
      accelerator: 'none'
    }
  }
  notes.push(
    'Apple Silicon detected but this spike does not vendor dictate.sh or mlx-audio; install mlx in the spike venv to measure. Until then this is still a capability-gap on packaging, not a silent skip.'
  )
  return {
    backend: null,
    notes,
    modelDownloadBytes: 0,
    packagedRuntimeBytes: 0,
    skipped: 'capability-gap',
    accelerator: 'mlx'
  }
}
