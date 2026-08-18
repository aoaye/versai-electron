import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TranscriptionBackend } from '../schema'
import { encodeWavPcm16 } from '../wav'

export interface WhisperCppLoadResult {
  backend: TranscriptionBackend | null
  packagingCost: string[]
  notes: string[]
  modelDownloadBytes: number
}

export function whisperCppPackagingCost(): string[] {
  return [
    'Native addon must be rebuilt for Electron ABI (electron-rebuild / electron-builder install-app-deps).',
    'Per-platform prebuilds required (win/mac/linux × x64/arm64) or compile-from-source on first run.',
    'electron-builder.yml currently sets npmRebuild: false; a whisper.cpp addon would need asarUnpack and a dedicated rebuild step, independent of better-sqlite3.',
    'Model files (ggml) must ship as extraResources, not inside asar.',
    'audio_ctx is whisper_full_params / whisper-cli -ac; the spike measures it on a persistent whisper-server started with -ac, not via nodejs-whisper.',
    'nodejs-whisper is file-oriented and fights @huggingface/transformers in the same node_modules; this spike uses the official whisper-server binary instead, loaded once per config.'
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

/**
 * Persistent whisper.cpp adapter: one whisper-server process per config (model
 * loaded once), windowed PCM posted as WAV. Not a CLI subprocess per segment.
 */
export async function tryCreateWhisperCppBackend(
  modelId: string,
  audioCtx: number | 'default'
): Promise<WhisperCppLoadResult> {
  const notes: string[] = []
  const packagingCost = whisperCppPackagingCost()
  const spikeRoot = spikeRootFromModule()
  const vendor = resolveWhisperVendorDir(spikeRoot)
  const modelPath = resolveWhisperModelPath(spikeRoot, modelId)
  if (!vendor || !modelPath) {
    notes.push(
      `whisper.cpp node binding unavailable (Cannot find package 'nodejs-whisper'). Official whisper-server/model missing (vendor=${vendor ?? 'none'} model=${modelPath ?? modelId}).`
    )
    notes.push(`audio_ctx requested=${String(audioCtx)} — cannot apply without the C API / server.`)
    return { backend: null, packagingCost, notes, modelDownloadBytes: 0 }
  }

  const serverPath = join(vendor, 'whisper-server')
  const port = 19000 + (process.pid % 800)
  const tmpDir = join(tmpdir(), `vrs-134-whisper-${process.pid}`)
  mkdirSync(tmpDir, { recursive: true })
  let child: ChildProcess | null = null
  let seq = 0
  const modelDownloadBytes = statSync(modelPath).size

  const backend: TranscriptionBackend = {
    id: `whisper-cpp:${modelId}:ac=${String(audioCtx)}`,
    async load(): Promise<void> {
      const args = [
        '-m',
        modelPath,
        '-l',
        'en',
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--no-gpu',
        '-nt'
      ]
      if (audioCtx !== 'default') {
        args.push('--audio-ctx', String(audioCtx))
      }
      child = spawn(serverPath, args, {
        env: {
          ...process.env,
          LD_LIBRARY_PATH: `${vendor}${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ''}`
        },
        stdio: ['ignore', 'pipe', 'pipe']
      })
      notes.push(
        `Started persistent whisper-server pid=${String(child.pid)} port=${String(port)} audio_ctx=${String(audioCtx)}`
      )
      const deadline = Date.now() + 30_000
      let lastErr = 'timeout waiting for whisper-server'
      while (Date.now() < deadline) {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(500) })
          void res
        } catch {
          /* server may 404 once up; try inference */
        }
        try {
          const silence = encodeWavPcm16(new Float32Array(1600))
          const form = new FormData()
          form.append('file', new Blob([silence]), 'warmup.wav')
          form.append('response_format', 'json')
          const infer = await fetch(`http://127.0.0.1:${port}/inference`, {
            method: 'POST',
            body: form,
            signal: AbortSignal.timeout(8000)
          })
          if (infer.ok) {
            notes.push('whisper-server ready; model loaded once')
            return
          }
          lastErr = `HTTP ${String(infer.status)}`
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err)
        }
        await wait(250)
      }
      throw new Error(`whisper-server failed to become ready: ${lastErr}`)
    },
    async transcribeWindow(pcm, sampleRate): Promise<string> {
      seq += 1
      const wavPath = join(tmpDir, `window-${String(seq)}.wav`)
      const wav = encodeWavPcm16(pcm, sampleRate)
      writeFileSync(wavPath, wav)
      try {
        const form = new FormData()
        form.append('file', new Blob([new Uint8Array(wav)]), 'window.wav')
        form.append('response_format', 'json')
        const infer = await fetch(`http://127.0.0.1:${port}/inference`, {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(60_000)
        })
        if (!infer.ok) {
          notes.push(`whisper-server inference HTTP ${String(infer.status)}`)
          return ''
        }
        return parseWhisperServerText(await infer.json())
      } finally {
        if (existsSync(wavPath)) unlinkSync(wavPath)
      }
    },
    async stop(): Promise<void> {
      if (!child) return
      child.kill('SIGTERM')
      await wait(200)
      if (child.exitCode === null && child.pid) {
        try {
          process.kill(child.pid, 'SIGKILL')
        } catch {
          /* already gone */
        }
      }
      child = null
    }
  }

  try {
    await backend.load()
    return { backend, packagingCost, notes, modelDownloadBytes }
  } catch (err) {
    notes.push(err instanceof Error ? err.message : String(err))
    await backend.stop()
    return { backend: null, packagingCost, notes, modelDownloadBytes }
  }
}
