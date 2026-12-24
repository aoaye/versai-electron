import { BrowserWindow } from 'electron'
import { z } from 'zod'

export const printGuideSchema = z.tuple([
  z
    .object({
      serviceRunId: z.string().min(1).max(128),
      text: z
        .string()
        .max(128_000)
        .refine(
          (value) => value.trim().length > 0 && value.split(/\r\n?|\n/, 3001).length <= 3000,
          'Provide a study guide with up to 3,000 lines.'
        )
    })
    .strict()
])

function guideHtml(text: string): string {
  const escaped = text
    .trim()
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  const [title, ...lines] = escaped.split(/\r\n?|\n/)
  return `<!doctype html><html><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <title>Study Guide</title>
    <style>
      @page { margin: 20mm }
      body { margin: 0; color: #172433; font: 12pt/1.55 Georgia, serif; overflow-wrap: anywhere }
      h1 { font: bold 22pt/1.25 sans-serif; border-bottom: 1pt solid #53687c;
        padding-bottom: 10pt; margin: 0 0 12pt; break-after: avoid }
      main { white-space: pre-wrap; orphans: 3; widows: 3 }
    </style></head><body><h1 dir="auto">${title}</h1><main dir="auto">${lines.join('\n')}</main></body></html>`
}

let printing = false

/** Render a single bounded, text-only handout. Never navigate the operator or output windows. */
export async function printGuide(text: string): Promise<Uint8Array> {
  if (printing) throw new Error('Another study guide is printing. Try again shortly.')
  printing = true
  let window: BrowserWindow | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    window = new BrowserWindow({
      show: false,
      webPreferences: {
        partition: 'study-guide',
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: false,
        images: false,
        devTools: false
      }
    })
    const contents = window.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => event.preventDefault())
    const html = Buffer.from(guideHtml(text)).toString('base64')
    const render = contents
      .loadURL('data:text/html;charset=utf-8;base64,' + html)
      .then(() => contents.printToPDF({ pageSize: 'A4' }))
    const pdf = await Promise.race([
      render,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Print timeout')), 30_000)
      })
    ])
    if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('Invalid PDF')
    return new Uint8Array(pdf)
  } catch {
    // Electron load errors can contain the entire guide URL.
    throw new Error('Could not create the study guide PDF. Try again or export Markdown.')
  } finally {
    clearTimeout(timer)
    printing = false
    if (window && !window.isDestroyed()) window.destroy()
  }
}
