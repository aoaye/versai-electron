import fs from 'node:fs'
import path from 'node:path'

/**
 * Guard: plan↔actual alignment modules must not import Live / Preview / presentation control
 * surfaces. Alignment is post-service advisory only (VRS-222 AC).
 */

const FORBIDDEN = [
  /['"].*presentationStore/,
  /['"].*slideStore/,
  /['"].*outputStore/,
  /['"].*mediaStore/,
  /['"].*goLive/,
  /['"].*serviceFlow/,
  /['"].*\/live\//,
  /['"].*stageRuntime/,
  /ipcMain\.handle\(['"]stage:/,
  /ipcMain\.handle\(['"]audience:/,
  /ipcMain\.handle\(['"]stream:/,
  /ipcMain\.handle\(['"]serviceEvents:(startRun|append|appendBatch)/,
  /window\.api\.audience/,
  /window\.api\.stage/,
  /window\.api\.stream/
]

const rootFiles = [
  path.resolve(__dirname, '../../../../src/main/ipc/handlers/servicePlanAlignment.ts'),
  path.resolve(__dirname, '../../../../src/main/serviceUnderstanding/planActualAlignmentHost.ts'),
  path.resolve(__dirname, '../../../../src/db/repositories/planActualAlignmentRepository.ts')
]

function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectFiles(full))
    } else if (/\.(ts|tsx|js)$/.test(entry.name)) {
      files.push(full)
    }
  }
  return files
}

describe('planActual Live-mutation invariant (VRS-222)', () => {
  it('alignment IPC/handler modules do not import presentation or Live control paths', () => {
    const offenders: string[] = []
    const files = [
      ...rootFiles,
      ...collectFiles(
        path.resolve(__dirname, '../../../../src/shared/serviceUnderstanding/planActual')
      )
    ]
    for (const file of files) {
      if (!fs.existsSync(file)) continue
      const contents = fs.readFileSync(file, 'utf-8')
      for (const pattern of FORBIDDEN) {
        if (pattern.test(contents)) {
          offenders.push(`${file}: matched ${pattern}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('registers only advisory plan-alignment IPC channels', () => {
    const handlerPath = path.resolve(
      __dirname,
      '../../../../src/main/ipc/handlers/servicePlanAlignment.ts'
    )
    const contents = fs.readFileSync(handlerPath, 'utf-8')
    expect(contents).toMatch(/servicePlanAlignment:getCurrent/)
    expect(contents).toMatch(/servicePlanAlignment:regenerate/)
    expect(contents).not.toMatch(/serviceEvents:startRun/)
    expect(contents).not.toMatch(/lyricTracking:bindLiveSong/)
  })
})
