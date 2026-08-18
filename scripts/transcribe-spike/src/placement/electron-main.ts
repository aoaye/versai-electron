import { BrowserWindow, app, utilityProcess } from 'electron'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeFileSync, mkdirSync } from 'node:fs'

const root = dirname(fileURLToPath(import.meta.url))
const PLACEMENTS = ['main', 'renderer-worker', 'utility-process'] as const
type Placement = (typeof PLACEMENTS)[number]

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  if (sorted.length === 0) return 0
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[idx]
}

const SPIN = `let x = 0; for (let i = 0; i < 2e6; i++) x += Math.sqrt(i); void x`

function busyWork(): void {
  let x = 0
  for (let i = 0; i < 2e6; i++) x += Math.sqrt(i)
  void x
}

function startMainSpin(): NodeJS.Timeout {
  return setInterval(busyWork, 16)
}

async function measure(placement: Placement): Promise<void> {
  await app.whenReady()
  const win = new BrowserWindow({
    width: 640,
    height: 360,
    show: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, backgroundThrottling: false }
  })
  await win.loadFile(join(root, 'paint-load.html'))
  let mainSpin: NodeJS.Timeout | null = null
  let utility: Electron.UtilityProcess | null = null

  if (placement === 'main') {
    mainSpin = startMainSpin()
  } else if (placement === 'renderer-worker') {
    await win.webContents.executeJavaScript(`
      window.__spinWorker = new Worker(URL.createObjectURL(new Blob([
        ${JSON.stringify(`setInterval(() => { ${SPIN} }, 16)`)}
      ], { type: 'text/javascript' })))
    `)
  } else {
    utility = utilityProcess.fork(join(root, 'spin-load.mjs'))
  }

  await new Promise((r) => setTimeout(r, 1500))
  const frames = (await win.webContents.executeJavaScript('window.__frames')) as number[]
  if (mainSpin) clearInterval(mainSpin)
  if (utility) utility.kill()
  await win.webContents.executeJavaScript('window.__spinWorker && window.__spinWorker.terminate()')

  const result = {
    placement,
    p50Ms: percentile(frames, 50),
    p95Ms: percentile(frames, 95),
    droppedPct: frames.filter((ms) => ms > 18).length / Math.max(1, frames.length),
    thresholdMs: 18,
    sample: frames.length,
    load: placement
  }
  const outDir = join(root, '../../results')
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, `frames-${placement}.json`), `${JSON.stringify(result, null, 2)}\n`)
  win.close()
  app.quit()
}

const raw = process.argv[2] ?? 'main'
const placement: Placement = PLACEMENTS.includes(raw as Placement) ? (raw as Placement) : 'main'
void measure(placement)
