import { existsSync } from 'node:fs'
import path from 'node:path'
import type { RecordingTools } from '../shared/recordingLink'

export interface BundledOcrLocation {
  langPath: string
  gzip: boolean
}

interface TesseractWorker {
  recognize: (
    image: string,
    options?: Record<string, unknown>,
    output?: Record<string, boolean>
  ) => Promise<{ data?: { tsv?: string | null } }>
  terminate: () => Promise<unknown>
}

let cachedWorker: TesseractWorker | null = null
let cachedLangPath: string | null = null

const FRAME_TIMEOUT_MS = 10_000

export function resolveBundledOcrLocation(options?: {
  resourcesPath?: string
  cwd?: string
}): BundledOcrLocation | null {
  const candidates: Array<{ dir: string; file: string; gzip: boolean }> = []
  const resourcesPath =
    options?.resourcesPath ?? (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
  const cwd = options?.cwd ?? process.cwd()

  if (resourcesPath) {
    const packagedRoots = [
      path.join(resourcesPath, 'models', 'ocr'),
      path.join(
        resourcesPath,
        'app.asar.unpacked',
        'node_modules',
        '@tesseract.js-data',
        'eng',
        '4.0.0_best_int'
      ),
      path.join(
        resourcesPath,
        'app.asar.unpacked',
        'node_modules',
        '@tesseract.js-data',
        'eng',
        '4.0.0'
      )
    ]
    for (const dir of packagedRoots) {
      candidates.push(
        { dir, file: 'eng.traineddata.gz', gzip: true },
        { dir, file: 'eng.traineddata', gzip: false }
      )
    }
  }

  const devOcrDir = path.join(cwd, 'resources', 'models', 'ocr')
  candidates.push(
    { dir: devOcrDir, file: 'eng.traineddata.gz', gzip: true },
    { dir: devOcrDir, file: 'eng.traineddata', gzip: false }
  )

  const pkgRoots = [
    path.join(cwd, 'node_modules', '@tesseract.js-data', 'eng', '4.0.0_best_int'),
    path.join(cwd, 'node_modules', '@tesseract.js-data', 'eng', '4.0.0')
  ]
  for (const pkgDir of pkgRoots) {
    candidates.push(
      { dir: pkgDir, file: 'eng.traineddata.gz', gzip: true },
      { dir: pkgDir, file: 'eng.traineddata', gzip: false }
    )
  }

  for (const candidate of candidates) {
    if (existsSync(path.join(candidate.dir, candidate.file))) {
      return { langPath: candidate.dir, gzip: candidate.gzip }
    }
  }
  return null
}

export function probeBundledOcr(options?: {
  resourcesPath?: string
  cwd?: string
}): RecordingTools['ocrStatus'] {
  const location = resolveBundledOcrLocation(options)
  if (!location) return 'missing'
  try {
    require.resolve('tesseract.js')
    return 'ready'
  } catch {
    return 'missing'
  }
}

export async function recognizeFrameTsv(imagePath: string, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted()
  const location = resolveBundledOcrLocation()
  if (!location) {
    throw new Error('Bundled English OCR data was not found.')
  }

  if (!cachedWorker || cachedLangPath !== location.langPath) {
    await disposeOcrWorker()
    const tesseract = await import('tesseract.js')
    const worker = (await tesseract.createWorker('eng', 1, {
      langPath: location.langPath,
      gzip: location.gzip,
      cacheMethod: 'none'
    })) as unknown as TesseractWorker
    cachedWorker = worker
    cachedLangPath = location.langPath
  }

  signal?.throwIfAborted()
  let timer: ReturnType<typeof setTimeout> | null = null
  let onAbort: (() => void) | undefined
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = (): void => {
      void disposeOcrWorker()
      reject(signal?.reason ?? new Error('OCR aborted.'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    timer = setTimeout(() => {
      void disposeOcrWorker()
      reject(new Error('OCR frame timed out.'))
    }, FRAME_TIMEOUT_MS)
  })
  try {
    const result = await Promise.race([
      cachedWorker.recognize(imagePath, {}, { tsv: true }),
      abortPromise
    ])
    signal?.throwIfAborted()
    return result.data?.tsv ?? ''
  } finally {
    if (timer) clearTimeout(timer)
    if (onAbort) signal?.removeEventListener('abort', onAbort)
  }
}

export async function disposeOcrWorker(): Promise<void> {
  const worker = cachedWorker
  cachedWorker = null
  cachedLangPath = null
  if (worker) {
    await worker.terminate().catch(() => undefined)
  }
}
