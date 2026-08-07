import { execFile } from 'child_process'
import { promisify } from 'util'
import { existsSync } from 'fs'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'

const execFileAsync = promisify(execFile)

const SOFFICE_CANDIDATES = [
  process.env.LIBREOFFICE_PATH,
  process.env.SOFFICE_PATH,
  'soffice',
  'soffice.exe',
  path.join(
    process.env['PROGRAMFILES'] || 'C:\\Program Files',
    'LibreOffice',
    'program',
    'soffice.exe'
  ),
  path.join(
    process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)',
    'LibreOffice',
    'program',
    'soffice.exe'
  ),
  '/usr/bin/soffice',
  '/usr/local/bin/soffice',
  '/Applications/LibreOffice.app/Contents/MacOS/soffice'
].filter((p): p is string => typeof p === 'string' && p.trim().length > 0)

let cachedSoffice: string | null | undefined

/**
 * Resolve LibreOffice soffice binary, or null if not installed.
 */
export async function resolveSofficePath(): Promise<string | null> {
  if (cachedSoffice !== undefined) return cachedSoffice

  for (const candidate of SOFFICE_CANDIDATES) {
    if (candidate === 'soffice' || candidate === 'soffice.exe') {
      try {
        await execFileAsync(candidate, ['--version'], { timeout: 8000 })
        cachedSoffice = candidate
        return cachedSoffice
      } catch {
        continue
      }
    }
    if (existsSync(candidate)) {
      cachedSoffice = candidate
      return cachedSoffice
    }
  }

  cachedSoffice = null
  return null
}

/**
 * Convert a presentation (PPTX/PPT/ODP) to PDF via LibreOffice headless.
 * Returns the absolute path of the generated PDF, or null on failure.
 */
export async function convertPresentationToPdf(
  inputPath: string,
  outputDir: string
): Promise<{ pdfPath: string } | { error: string }> {
  const soffice = await resolveSofficePath()
  if (!soffice) {
    return { error: 'LibreOffice (soffice) not found' }
  }

  await fs.mkdir(outputDir, { recursive: true })

  const absInput = path.resolve(inputPath)
  const absOut = path.resolve(outputDir)
  const base = path.basename(absInput, path.extname(absInput))
  const expectedPdf = path.join(absOut, `${base}.pdf`)

  try {
    // Isolate user profile so concurrent/headless runs do not collide
    const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'versai-lo-'))
    const profileUri = `file:///${profileDir.replace(/\\/g, '/')}`

    await execFileAsync(
      soffice,
      [
        '--headless',
        '--nologo',
        '--nofirststartwizard',
        `-env:UserInstallation=${profileUri}`,
        '--convert-to',
        'pdf',
        '--outdir',
        absOut,
        absInput
      ],
      { timeout: 180000, windowsHide: true }
    )

    if (existsSync(expectedPdf)) {
      return { pdfPath: expectedPdf }
    }

    // LibreOffice may sanitize the output filename
    const entries = await fs.readdir(absOut)
    const pdf = entries.find((f) => f.toLowerCase().endsWith('.pdf'))
    if (pdf) {
      return { pdfPath: path.join(absOut, pdf) }
    }

    return { error: 'LibreOffice finished but produced no PDF' }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return { error: `LibreOffice convert failed: ${message}` }
  }
}
