import fs from 'node:fs'
import path from 'node:path'

/**
 * Guard: service timeline modules must not import Live / Preview / presentation control
 * surfaces. Timeline is post-service advisory only (VRS-221 AC).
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
  path.resolve(__dirname, '../../../../src/main/ipc/handlers/serviceTimeline.ts'),
  path.resolve(__dirname, '../../../../src/main/serviceUnderstanding/timelineHost.ts'),
  path.resolve(__dirname, '../../../../src/db/repositories/serviceTimelineRepository.ts')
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

describe('service timeline Live-mutation invariant (VRS-221)', () => {
  it('timeline IPC/handler modules do not import presentation or Live control paths', () => {
    const offenders: string[] = []
    const files = [
      ...rootFiles,
      ...collectFiles(
        path.resolve(__dirname, '../../../../src/shared/serviceUnderstanding/timeline')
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

  it('registers only advisory timeline IPC channels', () => {
    const handlerPath = path.resolve(
      __dirname,
      '../../../../src/main/ipc/handlers/serviceTimeline.ts'
    )
    const contents = fs.readFileSync(handlerPath, 'utf-8')
    expect(contents).toMatch(/serviceTimeline:getCurrent/)
    expect(contents).toMatch(/serviceTimeline:regenerate/)
    expect(contents).not.toMatch(/serviceEvents:startRun/)
    expect(contents).not.toMatch(/lyricTracking:bindLiveSong/)
  })
})
