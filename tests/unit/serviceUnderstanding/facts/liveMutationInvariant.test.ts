import fs from 'node:fs'
import path from 'node:path'
import { liveProvisionalEnabled } from '../../../../src/main/serviceUnderstanding/serviceFactsHost'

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
  /window\.api\.stream/,
  /createTask|sendEmail|sendMessage/
]

const rootFiles = [
  path.resolve(__dirname, '../../../../src/main/ipc/handlers/serviceFacts.ts'),
  path.resolve(__dirname, '../../../../src/main/serviceUnderstanding/serviceFactsHost.ts'),
  path.resolve(__dirname, '../../../../src/db/repositories/serviceFactsRepository.ts')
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

describe('service facts Live-mutation invariant (VRS-224)', () => {
  it('hard-disables live provisional processing', () => {
    expect(liveProvisionalEnabled).toBe(false)
  })

  it('facts IPC/handler modules do not import presentation or Live control paths', () => {
    const offenders: string[] = []
    const files = [
      ...rootFiles,
      ...collectFiles(path.resolve(__dirname, '../../../../src/shared/serviceUnderstanding/facts'))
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

  it('registers only advisory serviceFacts IPC channels', () => {
    const handlerPath = path.resolve(__dirname, '../../../../src/main/ipc/handlers/serviceFacts.ts')
    const contents = fs.readFileSync(handlerPath, 'utf-8')
    expect(contents).toMatch(/serviceFacts:getCurrent/)
    expect(contents).toMatch(/serviceFacts:regenerate/)
    expect(contents).toMatch(/serviceFacts:cancel/)
    expect(contents).not.toMatch(/serviceEvents:startRun/)
    expect(contents).not.toMatch(/lyricTracking:bindLiveSong/)
    expect(contents).not.toMatch(/liveProvisionalEnabled\s*=\s*true/)
  })
})
